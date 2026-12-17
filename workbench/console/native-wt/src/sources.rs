// SPDX-License-Identifier: GPL-3.0-only
//! Local DXP discovery. The cache is only a list of names per pack. It never
//! supplies a path to open, a byte offset, an image, or a material binding.
use super::*;
use std::collections::{BTreeSet, HashSet};
use wt_formats::dxp::DxpPack;
use wt_unpack::texlib::{shrink, texture_key, Rgba};

type Cache = BTreeMap<String, (String, Vec<String>)>;
const LIMIT: u64 = 64 << 20;
const BASES: [&str; 4] = ["content", "content.hq", "patch/content", "patch/content.hq"];

#[derive(Clone)]
struct Source {
    path: PathBuf,
    rel: String,
    version: String,
    priority: u8,
    hq: bool,
}
pub(super) struct Inventory {
    entries: BTreeMap<String, Vec<Source>>,
    pub scan: Value,
}

fn list(file: &Path) -> Result<Vec<String>> {
    let bytes = vehicle::map(file)?;
    let pack = DxpPack::parse(&bytes).map_err(|_| anyhow::anyhow!("DXP"))?;
    let mut names = Vec::new();
    for e in pack.entries {
        if e.header.is_empty() {
            continue;
        }
        let k = texture_key(&e.name);
        ensure!(k.len() <= 512, "名称过长");
        names.push(k.to_owned());
    }
    names.sort_unstable();
    names.dedup();
    Ok(names)
}
fn cached(file: &Path) -> Option<Cache> {
    if !safe(file, false) || file.metadata().ok()?.len() > LIMIT {
        return None;
    }
    serde_json::from_slice(&fs::read(file).ok()?).ok()
}
fn save(file: &Path, table: &Cache) -> Result<()> {
    let bytes = serde_json::to_vec(table)?;
    ensure!(bytes.len() as u64 <= LIMIT, "缓存过大");
    let temp = file.with_extension(format!("{}.tmp", std::process::id()));
    let mut sink = fs::File::create_new(&temp)?;
    let result = (|| -> Result<()> {
        sink.write_all(&bytes)?;
        sink.sync_all()?;
        drop(sink);
        fs::rename(&temp, file)?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}
pub(super) fn scan(root: &Path, wanted: &HashSet<&str>, cache: Option<&Path>) -> Result<Inventory> {
    let mut old = cache.and_then(cached).unwrap_or_default();
    let mut next = Cache::new();
    let mut entries = BTreeMap::<String, Vec<Source>>::new();
    let (mut count, mut reused, mut refreshed, mut skipped) = (0, 0, 0, 0);
    let mut errors = Vec::new();
    let mut total = 0usize;
    for (priority, base) in BASES.iter().enumerate() {
        let Some(dir) = child(root, base) else {
            continue;
        };
        let mut stack = vec![(dir, 0)];
        while let Some((dir, depth)) = stack.pop() {
            let Ok(files) = fs::read_dir(dir) else {
                skipped += 1;
                continue;
            };
            for file in files {
                let Ok(file) = file else {
                    skipped += 1;
                    continue;
                };
                count += 1;
                ensure!(count <= 250000, "纹理目录超限");
                let path = file.path();
                if safe(&path, true) {
                    if depth < 12 {
                        stack.push((path, depth + 1))
                    } else {
                        skipped += 1
                    }
                    continue;
                }
                if !file
                    .file_name()
                    .to_string_lossy()
                    .to_ascii_lowercase()
                    .ends_with(".dxp.bin")
                {
                    continue;
                }
                let rel = path
                    .strip_prefix(root)?
                    .to_str()
                    .context("路径编码无效")?
                    .replace('\\', "/");
                if !safe(&path, false) {
                    skipped += 1;
                    continue;
                }
                let Ok(version) = stamp(&path) else {
                    skipped += 1;
                    continue;
                };
                let names =
                    if let Some((_, names)) = old.remove(&rel).filter(|(v, _)| v == &version) {
                        reused += 1;
                        names
                    } else {
                        match list(&path) {
                            Ok(names) if stamp(&path).ok() == Some(version.clone()) => {
                                refreshed += 1;
                                names
                            }
                            _ => {
                                skipped += 1;
                                if errors.len() < 128 {
                                    errors.push(rel)
                                }
                                continue;
                            }
                        }
                    };
                total += names.len();
                ensure!(total <= 2_000_000, "索引超限");
                for name in &names {
                    let key = name.strip_suffix("$hq").unwrap_or(name);
                    if wanted.contains(key) {
                        let hits = entries.entry(key.to_owned()).or_default();
                        hits.push(Source {
                            rel: rel.clone(),
                            path: path.clone(),
                            version: version.clone(),
                            priority: priority as u8,
                            hq: key != name,
                        });
                    }
                }
                next.insert(rel, (version, names));
            }
        }
    }
    for sources in entries.values_mut() {
        sources.sort_by_key(|s| (!s.hq, std::cmp::Reverse(s.priority), s.rel.clone()));
    }
    let saved = cache.is_some_and(|file| {
        (old.is_empty() && refreshed == 0 && reused > 0) || save(file, &next).is_ok()
    });
    errors.sort();
    Ok(Inventory {
        entries,
        scan: json!({"packs":next.len(),"names":total,"reused":reused,"refreshed":refreshed,
 "skipped":skipped,"failures":errors,"cache":saved,"removed":old.len()}),
    })
}

struct Payload {
    info: Value,
    data: Vec<u8>,
    image: Result<wt_formats::ddsx::Texture>,
}
fn read_word(data: &[u8], at: usize) -> Result<usize> {
    Ok(u32::from_le_bytes(data.get(at..at + 4).context("DXP 表越界")?.try_into()?) as usize)
}
fn fetch(src: &Source, key: &str, decode: bool) -> Result<Payload> {
    ensure!(
        safe(&src.path, false) && stamp(&src.path)? == src.version,
        "资源已更改"
    );
    let file = vehicle::map(&src.path).map_err(|_| anyhow::anyhow!("无法打开资源包"))?;
    let pack = DxpPack::parse(&file).map_err(|_| anyhow::anyhow!("资源包异常"))?;
    let full = if src.hq {
        format!("{key}$hq")
    } else {
        key.to_owned()
    };
    let mut candidates = pack
        .entries
        .iter()
        .enumerate()
        .filter(|(_, e)| texture_key(&e.name) == full && !e.header.is_empty());
    let (i, entry) = candidates.next().context("纹理名称已变")?;
    ensure!(candidates.next().is_none(), "包内同名冲突");
    let h = entry.header;
    // The upstream API exposes decompressed surface data. Retain the original
    // 32-byte DDSx header and its exact stored record separately for provenance.
    let table = file.get(16..).context("DXP 表缺失")?;
    let header = read_word(table, 16)? + i * 32;
    let record = read_word(table, 32)? + i * 24;
    let start = read_word(table, record + 12)?;
    let length = match read_word(table, record + 16)? {
        0 => h.mem_size as usize,
        n => n,
    };
    ensure!(
        length > 0 && length <= 256 << 20 && start >= 16 + read_word(&file, 12)?,
        "记录范围异常"
    );
    let mut data = table.get(header..header + 32).context("缺少头部")?.to_vec();
    data.extend_from_slice(file.get(start..start + length).context("数据越界")?);
    let info = json!({"pack":src.rel,"stamp":src.version,"entry":entry.name,"hq":src.hq,"width":h.width,"height":h.height,
 "mips":h.levels,"hqPartLevels":h.hq_part_levels,"kind":if h.is_cubemap(){"cube"}else if h.is_volume(){"volume"}else{"2d"},"format":h.format_name(),"compression":format!("{:?}",h.compression()),
 "bytes":data.len(),"sha256":format!("{:x}",Sha256::digest(&data))});
    let image = if !decode || h.is_volume() || h.is_cubemap() {
        Err(anyhow::anyhow!("非二维纹理"))
    } else if h.width.min(h.height) > 0
        && h.width.max(h.height) <= 8192
        && h.mem_size <= 360 << 20
        && !h.is_volume()
        && !h.is_cubemap()
    {
        pack.texture(i)
            .map_err(|_| anyhow::anyhow!("存储格式或依赖不支持"))
    } else {
        Err(anyhow::anyhow!("非二维贴图或超过解码上限"))
    };
    ensure!(stamp(&src.path)? == src.version, "解码期间资源已变");
    Ok(Payload { info, data, image })
}
pub(super) struct Store<'a> {
    out: &'a Path,
    saved: BTreeSet<String>,
}
impl Store<'_> {
    pub(super) fn put(&mut self, bytes: &[u8], ext: &str) -> Result<String> {
        let name = format!("{:x}.{ext}", Sha256::digest(bytes));
        if !self.saved.contains(&name) {
            fs::File::create_new(self.out.join(&name))?.write_all(bytes)?;
            self.saved.insert(name.clone());
        }
        Ok(name)
    }
}
impl Inventory {
    #[cfg(test)]
    fn resolve(
        &self,
        key: &str,
        side: u32,
        store: Option<&mut Store>,
    ) -> Result<(Option<vehicle::Image>, Value)> {
        self.choose(key, side, store, None)
    }
    pub(super) fn selected(
        &self,
        key: &str,
        side: u32,
        mut store: Option<&mut Store>,
        pin: Option<&String>,
        files: &supplement::Files,
    ) -> Result<(Option<vehicle::Image>, Value)> {
        let Some(local) = files.get(key) else {
            return self.choose(key, side, store, pin);
        };
        ensure!(pin.is_none(), "同一贴图不能同时选择本地文件和游戏包");
        let (img, mut info) = supplement::resolve(key, local, side, store.as_deref_mut())?;
        if side == 0 {
            // Keep original DXP evidence and the chosen file separately.
            let (_, mut base) = self.choose(key, 0, store, None)?;
            info["variants"] = base["variants"].take();
            info["failures"] = base["failures"].take();
            info["gameStatus"] = base["status"].take();
            info["gameSource"] = base["source"].take();
        }
        Ok((img, info))
    }
    pub(super) fn choose(
        &self,
        key: &str,
        side: u32,
        mut store: Option<&mut Store>,
        pin: Option<&String>,
    ) -> Result<(Option<vehicle::Image>, Value)> {
        let sources = self.entries.get(key).map(Vec::as_slice).unwrap_or_default();
        let mut failures = Vec::new();
        let mut report = json!({"key":key,"status":"missing","candidates":sources.iter().map(|s|&s.rel).collect::<Vec<_>>()});
        let mut variants = Vec::new();
        let mut choice = None;
        if side == 0 || pin.is_some() {
            for src in sources {
                match fetch(src, key, false) {
                    Ok(mut hit) => {
                        if let Some(s) = store.as_deref_mut() {
                            hit.info["raw"] = json!(s.put(&hit.data, "ddsx")?);
                        }
                        if choice.is_none()
                            && pin.is_some_and(|digest| hit.info["sha256"] == digest.as_str())
                        {
                            choice = Some(src);
                        }
                        variants.push(hit.info);
                    }
                    Err(e) => variants.push(json!({"pack":src.rel,"reason":e.to_string()})),
                }
            }
            report["variants"] = json!(variants);
        }
        let sources = if let Some(digest) = pin {
            report["choice"] = json!(digest);
            std::slice::from_ref(choice.context("选定的来源已变化，请重新核对")?)
        } else {
            sources
        };
        for peers in sources.chunk_by(|a, b| a.hq == b.hq && a.priority == b.priority) {
            let mut found: Option<Payload> = None;
            let mut conflict = false;
            for src in peers {
                match fetch(src, key, true) {
                    Ok(hit) => {
                        if let Some(digest) = pin {
                            ensure!(hit.info["sha256"] == digest.as_str(), "来源已变化")
                        }
                        if let Some(first) = &found {
                            if first.info["sha256"] != hit.info["sha256"] {
                                conflict = true;
                            }
                        } else {
                            found = Some(hit)
                        }
                    }
                    Err(e) => {
                        failures.push(json!({"pack":src.rel,"reason":e.to_string()}));
                        if peers.len() > 1 || e.to_string() == "包内同名冲突" {
                            conflict = true
                        }
                    }
                }
            }
            if conflict {
                report["status"] = json!("conflict");
                report["failures"] = json!(failures);
                return Ok((None, report));
            }
            let Some(mut hit) = found else { continue };
            if let Some(s) = store.as_deref_mut() {
                hit.info["raw"] = json!(s.put(&hit.data, "ddsx")?);
            }
            let texture = match hit.image {
                Ok(t) => t,
                Err(e) => {
                    hit.info["reason"] = json!(e.to_string());
                    failures.push(hit.info);
                    continue;
                }
            };
            let Ok(rgba) = texture.to_rgba() else {
                hit.info["reason"] = json!("无法转换 RGBA");
                failures.push(hit.info);
                continue;
            };
            if let Some(s) = store.as_deref_mut() {
                let png = texture
                    .to_png()
                    .map_err(|_| anyhow::anyhow!("PNG 转换失败"))?;
                hit.info["png"] = json!(s.put(&png, "png")?);
            }
            report["status"] = json!(if failures.is_empty() {
                "decoded"
            } else {
                "fallback"
            });
            report["source"] = hit.info;
            report["failures"] = json!(failures);
            if side == 0 {
                return Ok((None, report));
            }
            let preview = shrink(
                Rgba {
                    width: texture.width(),
                    height: texture.height(),
                    rgba,
                },
                side,
            );
            report["preview"] = json!([preview.width, preview.height]);
            return Ok((
                Some(vehicle::Image {
                    width: preview.width,
                    height: preview.height,
                    rgba: preview.rgba,
                }),
                report,
            ));
        }
        if !failures.is_empty() {
            report["status"] = json!("unavailable");
        }
        report["failures"] = json!(failures);
        Ok((None, report))
    }
}

fn coverage(rows: &[Value]) -> Value {
    let mut counts = BTreeMap::new();
    let mut missing = Vec::new();
    let mut unresolved = Vec::new();
    for row in rows {
        let state = row["status"].as_str().unwrap_or("unknown");
        *counts.entry(state).or_insert(0usize) += 1;
        if !matches!(state, "decoded" | "local") {
            unresolved.push(&row["key"]);
        }
        if row["source"].is_null() {
            missing.push(&row["key"]);
        }
    }
    json!({"expected":rows.len(),"available":rows.len()-missing.len(),"unresolved":unresolved,
       "without2d":missing,"byStatus":counts,"scope":"model-materials","allSkinsVerified":false})
}
pub fn inspect(
    root: &Path,
    rel: &str,
    name: &str,
    token: &str,
    cache: &Path,
    out: Option<&Path>,
    choices: &BTreeMap<String, String>,
    files: &supplement::Files,
) -> Result<Value> {
    let path = select(root, rel, name, token)?;
    let mut records = BTreeMap::new();
    model::bindings(root, name, &mut records)?;
    ensure!(!records.is_empty(), "模型纹理数量异常");
    let wanted = records.keys().map(String::as_str).collect();
    ensure!(
        choices
            .keys()
            .chain(files.keys())
            .all(|k| records.contains_key(k)),
        "材质绑定已更改"
    );
    let inventory = scan(root, &wanted, Some(cache))?;
    if let Some(dir) = out {
        fs::create_dir(dir)?;
    }
    let mut store = out.map(|dir| Store {
        out: dir,
        saved: BTreeSet::new(),
    });
    let mut textures = Vec::new();
    for (key, refs) in records {
        let (_, mut info) =
            inventory.selected(&key, 0, store.as_mut(), choices.get(&key), files)?;
        info.as_object_mut().unwrap().remove("preview");
        info["bindings"] = json!(refs);
        textures.push(info);
    }
    ensure!(id(rel, name, &stamp(&path)?) == token, "模型已更新");
    let coverage = coverage(&textures);
    let result = json!({"version":1,"coverage":coverage,"scope":"model-materials","model":name,"group":rel,"token":token,"scan":inventory.scan,
 "gameVerified":false,"textures":textures,"fileCount":store.as_ref().map(|s|s.saved.len())});
    if let Some(dir) = out {
        fs::File::create_new(dir.join("textures.json"))?
            .write_all(&serde_json::to_vec_pretty(&result)?)?;
    }
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    // Single 4x4 DXT1 block with a variable source label and payload.
    fn fixture(label: &str, value: u8) -> Vec<u8> {
        let mut bytes = vec![0; 176];
        bytes[0..4].copy_from_slice(b"DxP2");
        for (pos, v) in [
            (4, 2u32),
            (8, 1),
            (12, 152),
            (16, 48),
            (20, 1),
            (32, 56),
            (36, 1),
            (48, 88),
            (52, 1),
            (64, 112),
            (96, 8),
            (116, 168),
            (120, 8),
        ] {
            bytes[pos..pos + 4].copy_from_slice(&v.to_le_bytes());
        }
        bytes[72..80].copy_from_slice(b"DDSxDXT1");
        bytes[84] = 4;
        bytes[86] = 4;
        bytes[88] = 1;
        bytes[95] = 3;
        bytes[128..128 + label.len()].copy_from_slice(label.as_bytes());
        bytes[168..].fill(value);
        bytes
    }
    #[test]
    fn player_sources_preserve_rgba_originals_and_reject_changed_bytes() -> Result<()> {
        let dir = Sandbox::new("external");
        let input = dir.0.join("my.custom.PNG");
        let pixel = [11, 58, 67, 0];
        image::RgbaImage::from_pixel(4, 4, image::Rgba(pixel)).save(&input)?;
        let bytes = fs::read(&input)?;
        let digest = format!("{:x}", Sha256::digest(&bytes));
        let files =
            supplement::Files::from([("paint".to_owned(), (input.clone(), digest.clone()))]);
        let wanted = HashSet::from(["paint"]);
        let inv = scan(&dir.0, &wanted, None)?;
        let mut store = Store {
            out: &dir.0,
            saved: BTreeSet::new(),
        };
        let (_, meta) = inv.selected("paint", 0, Some(&mut store), None, &files)?;
        assert_eq!(meta["status"], "local");
        assert_eq!(meta["gameStatus"], "missing");
        let src = &meta["source"];
        assert_eq!(src["file"], "my.custom.PNG");
        assert_eq!(src["sha256"], digest);
        assert_eq!(src["alpha"], true);
        assert_eq!(fs::read(dir.0.join(src["raw"].as_str().unwrap()))?, bytes);
        let loaded = image::open(dir.0.join(src["png"].as_str().unwrap()))?.into_rgba8();
        assert_eq!(loaded.as_raw(), &pixel.repeat(16));
        let (img, _) = inv.selected("paint", 4, None, None, &files)?;
        assert_eq!(img.unwrap().rgba, pixel.repeat(16));
        assert!(inv
            .selected("paint", 4, None, Some(&digest), &files)
            .is_err());
        let summary = coverage(&[
            meta,
            json!({"status":"conflict","key":"prop"}),
            json!({"status":"fallback","key":"wire","source":{"width":1}}),
        ]);
        assert_eq!(summary["available"], 2);
        assert_eq!(summary["without2d"], json!(["prop"]));
        assert_eq!(summary["unresolved"], json!(["prop", "wire"]));
        let mut changed = bytes;
        changed[24] ^= 1;
        fs::write(input, changed)?;
        assert!(inv.selected("paint", 4, None, None, &files).is_err());
        Ok(())
    }
    struct Sandbox(PathBuf);
    impl Sandbox {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!(
                "test-wt-{name}-{}-{}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ));
            fs::create_dir(&dir).unwrap();
            fs::create_dir(dir.join("content")).unwrap();
            Self(dir)
        }
    }
    impl Drop for Sandbox {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }
    #[test]
    fn cold_warm_change_remove_and_corrupt_cache() -> Result<()> {
        let dir = Sandbox::new("index");
        let root = &dir.0;
        let cache = root.join("index.json");
        let wanted = HashSet::from(["paint", "new"]);
        let run = || scan(root, &wanted, Some(&cache));
        let a = root.join("content/main.dxp.bin");
        let b = root.join("content/b.dxp.bin");
        fs::write(&a, fixture("paint*", 8))?;
        fs::write(&b, fixture("other*", 9))?;
        let first = run()?;
        assert_eq!(first.scan["refreshed"], 2);
        assert_eq!(run()?.scan["reused"], 2);
        let mut data = fixture("new*", 4);
        data.push(0);
        fs::write(&a, data)?;
        let second = run()?;
        assert_eq!(second.scan["reused"], 1);
        assert_eq!(second.scan["refreshed"], 1);
        assert_eq!(first.resolve("paint", 64, None)?.1["status"], "unavailable");
        assert_eq!(second.resolve("paint", 64, None)?.1["status"], "missing");
        assert_eq!(second.resolve("new", 64, None)?.1["status"], "decoded");
        fs::remove_file(b)?;
        assert_eq!(run()?.scan["removed"], 1);
        fs::write(&cache, b"bad")?;
        assert_eq!(run()?.scan["refreshed"], 1);
        fs::write(root.join("content/broken.dxp.bin"), b"DxP2")?;
        assert_eq!(run()?.scan["skipped"], 1);
        Ok(())
    }
    #[test]
    fn ambiguous_names_patch_priority_fallback_and_raw_dedup() -> Result<()> {
        let dir = Sandbox::new("candidates");
        let root = &dir.0;
        let wanted = HashSet::from(["paint"]);
        let run = || scan(root, &wanted, None);
        let a = root.join("content/a.dxp.bin");
        let b = root.join("content/b.dxp.bin");
        fs::write(&a, fixture("paint*", 1))?;
        fs::write(&b, fixture("paint*", 2))?;
        assert_eq!(run()?.resolve("paint", 4, None)?.1["status"], "conflict");
        fs::create_dir_all(root.join("patch/content"))?;
        let patched = root.join("patch/content/a.dxp.bin");
        fs::write(&patched, fixture("paint*", 3))?;
        assert_eq!(
            run()?.resolve("paint", 4, None)?.1["source"]["pack"],
            "patch/content/a.dxp.bin"
        );
        fs::remove_file(patched)?;
        let (_, conflict) = run()?.resolve("paint", 0, None)?;
        let selected = conflict["variants"][1]["sha256"]
            .as_str()
            .unwrap()
            .to_owned();
        let (_, binding) = run()?.choose("paint", 4, None, Some(&selected))?;
        assert_eq!(binding["source"]["pack"], "content/b.dxp.bin");
        fs::write(&b, fixture("paint*", 1))?;
        assert!(run()?.choose("paint", 4, None, Some(&selected)).is_err());
        let mut store = Store {
            saved: BTreeSet::new(),
            out: root,
        };
        let (_, report) = run()?.resolve("paint", 0, Some(&mut store))?;
        assert_eq!(report["status"], "decoded");
        assert_eq!(report["variants"].as_array().unwrap().len(), 2);
        assert_eq!(store.saved.len(), 2);
        let raw = fs::read(root.join(report["source"]["raw"].as_str().unwrap()))?;
        assert_eq!(raw.len(), 40);
        assert_eq!(&raw[32..], &[1; 8]);
        let hq = root.join("content/hq.dxp.bin");
        let mut bad = fixture("paint$hq*", 7);
        bad[76..80].copy_from_slice(b"XXXX");
        fs::write(&hq, bad)?;
        let (_, fallback) = run()?.resolve("paint", 4, None)?;
        assert_eq!(fallback["status"], "fallback");
        assert_eq!(fallback["source"]["hq"], false);
        fs::write(hq, fixture("paint$hq*", 7))?;
        let (img, hi) = run()?.resolve("paint", 2, None)?;
        assert_eq!(hi["source"]["hq"], true);
        assert_eq!(img.unwrap().width, 2);
        Ok(())
    }
}
