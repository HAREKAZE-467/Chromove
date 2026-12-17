// SPDX-License-Identifier: GPL-3.0-only
//! Local user skin intake. Never extract names from an archive to disk.
use super::*;
use std::collections::{HashMap, HashSet};
use zip::ZipArchive;

fn valid(path: &str) -> bool {
    !path.is_empty()
        && path.len() <= 512
        && path.split('/').count() <= 12
        && path.split('/').all(|s| {
            let stem = s
                .split('.')
                .next()
                .unwrap_or_default()
                .trim()
                .to_ascii_lowercase();
            !stem.is_empty()
                && !s.ends_with([' ', '.'])
                && !s.contains(['\\', ':', '?', '*', '<', '>', '"', '|'])
                && !s.chars().any(char::is_control)
                && !matches!(stem.as_str(), "con" | "prn" | "aux" | "nul")
                && !(stem.len() == 4
                    && (stem.starts_with("com") || stem.starts_with("lpt"))
                    && stem.as_bytes()[3].is_ascii_digit())
        })
}
struct Input {
    root: PathBuf,
    zip: Option<ZipArchive<fs::File>>,
    files: BTreeMap<String, (String, usize)>,
    used: u64,
}
impl Input {
    fn open(file: &Path) -> Result<Self> {
        ensure!(
            safe(file, false) && file.metadata()?.len() <= 512 << 20,
            "文件不可读或过大"
        );
        let mut files = BTreeMap::new();
        let root = file.parent().context("目录不可用")?.to_owned();
        let zip = if file
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("zip"))
        {
            let mut z = ZipArchive::new(fs::File::open(file)?)?;
            ensure!(!z.is_empty(), "ZIP 为空");
            let mut size = 0;
            for i in 0..z.len() {
                let entry = z.by_index(i)?;
                let key = entry.name().trim_end_matches('/');
                ensure!(!entry.is_symlink() && valid(key), "无效的路径");
                if entry.is_dir() {
                    continue;
                }
                ensure!(entry.is_file() && entry.size() <= 360 << 20, "无效的文件");
                size += entry.size();
                ensure!(size <= 1024u64 << 20, "展开大小超限");
                ensure!(
                    files
                        .insert(key.to_lowercase(), (key.to_owned(), i))
                        .is_none(),
                    "同名冲突"
                );
            }
            Some(z)
        } else {
            let name = file
                .file_name()
                .and_then(|x| x.to_str())
                .context("非 UTF8 文件名")?;
            ensure!(
                valid(name) && name.to_lowercase().ends_with(".blk"),
                "请选择 BLK 或 ZIP"
            );
            files.insert(name.to_lowercase(), (name.to_owned(), 0));
            None
        };
        Ok(Self {
            root,
            files,
            zip,
            used: 0,
        })
    }
    fn read(&mut self, key: &str, limit: u64) -> Result<Vec<u8>> {
        ensure!(valid(key), "无效映射");
        let mut buf = Vec::new();
        let size;
        if let Some(z) = self.zip.as_mut() {
            let (_, idx) = self.files.get(&key.to_lowercase()).context("包中缺失")?;
            let entry = z.by_index(*idx)?;
            size = entry.size();
            ensure!(size <= limit, "文件过大");
            self.used += size;
            ensure!(self.used <= 1024u64 << 20, "读取超限");
            entry.take(size + 1).read_to_end(&mut buf)?;
        } else {
            ensure!(!key.contains('/'), "仅允许同目录");
            let path = self.root.join(key);
            ensure!(safe(&path, false), "缺失或重定向");
            let f = fs::File::open(path)?;
            size = f.metadata()?.len();
            ensure!(size <= limit, "文件过大");
            self.used += size;
            ensure!(self.used <= 1024u64 << 20, "读取超限");
            f.take(size + 1).read_to_end(&mut buf)?;
        }
        ensure!(buf.len() as u64 == size, "文件长度异常");
        Ok(buf)
    }
}
pub(super) fn decode(bytes: &[u8], dds: bool) -> Result<(vehicle::Image, Value)> {
    let (w, h, levels, format, raw) = if dds {
        install::dds(bytes, bytes.len() as u64)?;
        let u = |i: usize| u32::from_le_bytes(bytes[i..i + 4].try_into().unwrap());
        (
            u(16),
            u(12),
            u(28).max(1),
            image::ImageFormat::Dds,
            u(80) & 4 == 0,
        )
    } else {
        ensure!(
            bytes.len() >= 18 && matches!(bytes[2], 2 | 10) && matches!(bytes[16], 24 | 32),
            "TGA 格式不支持"
        );
        let u = |i: usize| u16::from_le_bytes([bytes[i], bytes[i + 1]]) as u32;
        (u(12), u(14), 1, image::ImageFormat::Tga, false)
    };
    ensure!(w.min(h) > 0 && w.max(h) <= 8192, "尺寸异常");
    let rgba = if raw {
        let mut data = bytes[128..128 + 4 * (w * h) as usize].to_vec();
        if bytes[92] == 0 {
            for px in data.chunks_exact_mut(4) {
                px.swap(0, 2);
            }
        }
        data
    } else {
        let img = image::load_from_memory_with_format(bytes, format)?;
        ensure!(img.width() == w && img.height() == h, "解码尺寸不符");
        img.into_rgba8().into_raw()
    };
    Ok((
        vehicle::Image {
            width: w,
            height: h,
            rgba,
        },
        json!({"width":w,"height":h,"mips":levels,
             "alpha":if dds { raw || matches!(&bytes[84..88],b"DXT3"|b"DXT5") }else{ bytes[16]==32 },
             "encoding":if raw { "RGBA8" }else if dds { std::str::from_utf8(&bytes[84..88])? }else{ "TGA" },"sha256":format!("{:x}",Sha256::digest(bytes))}),
    ))
}

pub fn scan(file: &Path) -> Result<Value> {
    let mut src = Input::open(file)?;
    let mut items = Vec::new();
    let names = src
        .files
        .values()
        .filter(|(s, _)| s.to_lowercase().ends_with(".blk"))
        .map(|x| x.0.clone())
        .collect::<Vec<_>>();
    ensure!(!names.is_empty(), "未找到 BLK");
    for name in names {
        let data = src.read(&name, 1 << 20)?;
        let text = std::str::from_utf8(&data).ok();
        items.push(json!({"name":name,"text":text,"digest":format!("{:x}",Sha256::digest(&data))}));
    }
    Ok(json!({"version":1,"items":items}))
}

pub fn build(file: &Path, config: &Path, out: &Path) -> Result<Value> {
    let mut src = Input::open(file)?;
    let spec: Value = serde_json::from_slice(&fs::read(config)?)?;
    let name = spec["name"].as_str().context("缺少模板")?;
    ensure!(src.files.contains_key(&name.to_lowercase()), "未知方案");
    let blk = src.read(name, 1 << 20)?;
    ensure!(
        spec["digest"] == format!("{:x}", Sha256::digest(&blk)),
        "模板已变"
    );
    let prefix = name
        .rsplit_once('/')
        .map(|(d, _)| format!("{d}/"))
        .unwrap_or_default();
    let maps = spec["maps"].as_array().context("无映射")?;
    ensure!(!maps.is_empty(), "需要贴图映射");
    let mut issue = Vec::new();
    let mut keys = HashSet::new();
    let mut available = HashMap::new();
    let mut order = vec![];
    for m in maps {
        let from = m["from"]
            .as_str()
            .context("缺源名")?
            .trim_end_matches('*')
            .to_ascii_lowercase();
        let target = m["to"].as_str().context("缺目标")?;
        ensure!(
            valid(target)
                && !target.contains('/')
                && matches!(
                    target.to_lowercase().rsplit('.').next(),
                    Some("dds" | "tga")
                ),
            "目标名异常"
        );
        if m["type"] != "replace_tex"
            || !m["param"].is_null()
            || from.len() > 96
            || !from
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
            || !(from.ends_with("_c") || from.ends_with("_n"))
        {
            issue.push(format!("{from} · 非标准映射，保留待核对"));
            continue;
        }
        ensure!(keys.insert(from.clone()), "同名源冲突");
        if from.ends_with("_c") {
            order.push(from.clone());
        }
        available.insert(from, format!("{prefix}{target}"));
    }
    ensure!(!order.is_empty(), "需要标准颜色贴图");
    // Share the existing preview memory budget across all colour/normal pairs.
    let side = (((148u64 << 20) / (12 * order.len() as u64)) as f64).sqrt() as u32;
    let side = side.clamp(1, 2048);
    let mut v = vehicle::Vehicle {
        name: "surface".into(),
        materials: vec![],
        meshes: vec![],
        nodes: vec![],
    };
    let mut slots = Vec::new();
    let mut budget = 0usize;
    for slot in order {
        let mut load = |path: &str, is_normal: bool| -> Result<_> {
            let data = src.read(path, 360 << 20)?;
            let dds = path.to_lowercase().ends_with(".dds");
            let (mut img, mut info) = decode(&data, dds)?;
            let max = img.width.max(img.height);
            if max > side {
                let (w, h) = (img.width, img.height);
                let pixels = image::RgbaImage::from_raw(w, h, img.rgba).context("无效图像")?;
                let small = image::imageops::resize(
                    &pixels,
                    (w * side / max).max(1),
                    (h * side / max).max(1),
                    image::imageops::FilterType::Triangle,
                );
                img = vehicle::Image {
                    width: small.width(),
                    height: small.height(),
                    rgba: small.into_raw(),
                };
            }
            budget += img.rgba.len() * if !is_normal { 1 } else { 2 };
            ensure!(budget <= 148 << 20, "预览超限");
            info["file"] = json!(path);
            info["preview"] = json!([img.width, img.height]);
            Ok((img, info))
        };
        let dest = available.remove(&slot).unwrap();
        let (color, meta) = match load(&dest, false) {
            Ok(pair) => pair,
            Err(e) => {
                issue.push(format!("{dest} · {e}"));
                continue;
            }
        };
        let n = format!("{}_n", slot.strip_suffix("_c").unwrap());
        let mut normal = None;
        let mut metal_rough = None;
        let mut normal_info = Value::Null;
        if let Some(path) = available.remove(&n) {
            match load(&path, true) {
                Ok((img, info))
                    if meta["width"] == info["width"]
                        && meta["height"] == info["height"]
                        && info["alpha"] == true =>
                {
                    let (nm, orm) = model::unpack(img);
                    normal = Some(nm);
                    metal_rough = Some(orm);
                    normal_info = info;
                }
                _ => issue.push(format!(
                    "{path} · 材质缺失、无独立 Alpha、尺寸不符或解码失败"
                )),
            }
        }
        let i = slots.len();
        let x = (i % 4) as f32 * 2.2;
        let y = -((i / 4) as f32) * 2.2;
        let r = color.width as f32 / color.height as f32;
        let (w, h) = (r.min(1.), (1. / r).min(1.));
        v.nodes.push(vehicle::Node {
            name: slot.clone(),
            parent: None,
            pivot: [0.; 3],
        });
        v.meshes.push(vehicle::Mesh {
            node: i,
            material: i,
            skinned: false,
            bones: vec![],
            joints: vec![],
            weights: vec![],
            positions: vec![
                [x - w, y - h, 0.],
                [x + w, y - h, 0.],
                [x + w, y + h, 0.],
                [x - w, y + h, 0.],
            ],
            indices: vec![0, 1, 2, 0, 2, 3],
            normals: vec![[0., 0., 1.]; 4],
            uvs: vec![[0., 1.], [1., 1.], [1., 0.], [0., 0.]],
        });
        slots.push(json!({"slot":slot,"normal":normal.as_ref().map(|_|n),"colorLoaded":true,"normalLoaded":normal.is_some(),"colorSource":meta,"normalSource":normal_info}));
        v.materials.push(vehicle::Material {
            name: slot,
            double_sided: true,
            alpha: vehicle::Alpha::Opaque,
            color: Some(color),
            color_key: Some(format!("c{i}")),
            normal,
            metal_rough,
            pbr_key: Some(format!("n{i}")),
        });
    }
    for key in available.keys() {
        issue.push(format!("{key} · 未找到匹配颜色图"));
    }
    issue.sort();
    if !slots.is_empty() {
        fs::create_dir(out)?;
        wt_unpack::gltf::write(&v, out)?;
        model::embed(out, &slots)?;
    }
    Ok(json!({"version":1,"embedded":true,"slots":slots,"issues":issue}))
}
