// SPDX-License-Identifier: GPL-3.0-only
use super::*;
use std::collections::{HashMap, HashSet};
use wt_unpack::texlib::texture_key;

// Preserve the actual t0 / t2 pairs. The upstream preview bakes extra colour into t0.
pub(super) fn bindings(
    root: &Path,
    name: &str,
    records: &mut BTreeMap<String, Vec<Value>>,
) -> Result<Vec<(String, String)>> {
    let mut selected = None;
    for dir in ["patch/content/base/res", "content/base/res"] {
        let path = root.join(dir).join("dynModelDesc.bin");
        if !path.exists() {
            continue;
        }
        ensure!(
            child(root, dir).is_some() && safe(&path, false) && path.metadata()?.len() < 512 << 20,
            "模型描述文件异常"
        );
        if selected.is_none() {
            selected = blk::parse(&fs::read(path)?, None)?
                .blocks
                .into_iter()
                .find(|b| b.name == name);
        }
    }
    let desc = selected.context("缺少模型描述")?;
    let block = |key: &str| desc.blocks.iter().find(|b| b.name == key);
    let names: Vec<_> = block("tex")
        .context("无纹理表")?
        .params
        .iter()
        .filter_map(|(_, v)| match v {
            blk::Value::Str(s) => Some(texture_key(s)),
            _ => None,
        })
        .collect();
    let mut out = vec![];
    for list in ["matR", "matS"].into_iter().filter_map(block) {
        for m in &list.blocks {
            let tex = |key: &str| {
                m.params
                    .iter()
                    .find(|(k, _)| k == key)
                    .and_then(|(_, v)| match v {
                        blk::Value::Int(i) => names.get(*i as usize).copied(),
                        _ => None,
                    })
                    .unwrap_or("")
                    .to_owned()
            };
            for (slot, _) in &m.params {
                if slot.strip_prefix('t').is_some_and(|n| {
                    !n.is_empty() && n.len() <= 3 && n.bytes().all(|b| b.is_ascii_digit())
                }) {
                    let value = tex(slot);
                    if !value.is_empty() {
                        ensure!(value.len() <= 512, "绑定表异常");
                        records
                            .entry(value)
                            .or_default()
                            .push(json!({"material":out.len(),"slot":slot,"list":list.name}));
                    }
                }
            }
            out.push((tex("t0"), tex("t2")));
        }
    }
    Ok(out)
}
fn key(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 96
        && name
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"_-".contains(&c))
}
pub(super) fn unpack(mut img: vehicle::Image) -> (vehicle::Image, vehicle::Image) {
    let mut orm = vehicle::Image {
        width: img.width,
        height: img.height,
        rgba: Vec::with_capacity(img.rgba.len()),
    };
    for px in img.rgba.chunks_exact_mut(4) {
        let [r, g, b, a] = [px[0], px[1], px[2], px[3]];
        let (x, y) = (a as f32 / 127.5 - 1., 1. - g as f32 / 127.5);
        orm.rgba.extend_from_slice(&[255, 255 - r, b, 255]);
        px.copy_from_slice(&[
            a,
            255 - g,
            ((1. - x * x - y * y).max(0.).sqrt() * 127.5 + 127.5).round() as u8,
            255,
        ]);
    }
    (img, orm)
}
fn audit(mesh: &vehicle::Mesh) -> Result<(usize, usize)> {
    let n = mesh.positions.len();
    ensure!(
        mesh.uvs.len() == n
            && mesh.normals.len() == n
            && mesh.indices.len() % 3 == 0
            && mesh
                .positions
                .iter()
                .flatten()
                .chain(mesh.normals.iter().flatten())
                .chain(mesh.uvs.iter().flatten())
                .all(|f| f.is_finite()),
        "模型顶点或 UV 异常"
    );
    let mut valid = 0;
    let mut wrapped = 0;
    for tri in mesh.indices.chunks_exact(3) {
        ensure!(tri.iter().all(|i| (*i as usize) < n), "模型索引异常");
        let [a, b, c] = [0, 1, 2].map(|k| mesh.uvs[tri[k] as usize]);
        if [a, b, c].iter().flatten().any(|x| !(0.0..=1.).contains(x)) {
            wrapped += 1;
        } else if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])).abs() > 1e-12 {
            valid += 1;
        }
    }
    Ok((valid, wrapped))
}

fn material_name(
    color: &str,
    i: usize,
    originals: &HashSet<String>,
    used: &mut HashSet<String>,
) -> String {
    if key(color) && used.insert(color.to_owned()) {
        return color.to_owned();
    }
    let mut alias = format!("wt_part_{i}");
    while originals.contains(&alias) || used.contains(&alias) {
        alias.push('_');
    }
    used.insert(alias.clone());
    alias
}
#[test]
fn mixed_uv_and_shared_color_keep_source_identity() {
    let m = vehicle::Mesh {
        indices: vec![0, 1, 2, 2, 1, 3, 0, 2, 4],
        positions: (0..5).map(|i| [i as f32, 2., 0.]).collect(),
        normals: vec![[0., 0., 1.]; 5],
        uvs: vec![[0., 0.], [1., 0.], [0., 1.], [1.0001, 1.], [-8., 0.]],
        ..Default::default()
    };
    assert_eq!(audit(&m).unwrap(), (1, 2));
    let names = HashSet::from(["body_a".to_string(), "wt_part_1".to_string()]);
    let mut used = HashSet::new();
    assert_eq!(material_name("body_a", 0, &names, &mut used), "body_a");
    assert_eq!(material_name("body_a", 1, &names, &mut used), "wt_part_1_");
    assert_eq!(
        material_name("wt_part_1", 2, &names, &mut used),
        "wt_part_1"
    );
}

pub(super) fn build(
    root: &Path,
    rel: &str,
    name: &str,
    token: &str,
    out: &Path,
    cache: Option<&Path>,
    choices: &BTreeMap<String, String>,
    files: &supplement::Files,
) -> Result<Value> {
    let path = select(root, rel, name, token)?;
    let pairs = bindings(root, name, &mut BTreeMap::new())?;
    let mut v = vehicle::Library::with_index(root, Arc::new(Default::default()))?
        .load_geometry(&path, name, 0)?;
    ensure!(v.materials.len() == pairs.len(), "材质顺序不一致");
    // Keep the descriptor's t0/t2 pairs. Two surfaces can share a colour but
    // use different packed maps. Equal names alone do not merge their shaders.
    let mut stats: HashMap<(String, String), (usize, usize)> = HashMap::new();
    let mut triangles = 0;
    for m in &v.meshes {
        let pair = pairs.get(m.material).context("缺少材质索引")?;
        let (valid, wrapped) = audit(m)?;
        let info = stats.entry(pair.clone()).or_default();
        info.0 += valid;
        info.1 += wrapped;
        triangles += m.indices.len() / 3;
    }
    ensure!(triangles > 0 && triangles <= 2000000, "模型规模异常");
    let wanted: HashSet<&str> = stats
        .keys()
        .flat_map(|(a, b)| [a.as_str(), b.as_str()])
        .filter(|s| !s.is_empty())
        .collect();
    ensure!(
        files.keys().all(|key| wanted.contains(key.as_str())),
        "WT_LOCAL_FILE 绑定已变化"
    );
    let inventory = sources::scan(root, &wanted, cache)?;
    let mut order: Vec<_> = stats.into_iter().collect();
    order.sort_by_key(|((s, t), (n, _))| {
        (
            !key(s) || *n == 0,
            !(s.ends_with("_c") || s.ends_with("_a")),
            std::cmp::Reverse(*n),
            s.clone(),
            t.clone(),
        )
    });
    let mut used = HashSet::new();
    let originals: HashSet<_> = order.iter().map(|((s, _), _)| s.clone()).collect();
    let mut indices = HashMap::new();
    let mut slots = vec![];
    let mut display = vec![];
    let mut repeated = 0usize;
    let mut image_keys = HashMap::new();
    v.materials.clear();
    for (i, ((c, t), (valid, wrapped))) in order.into_iter().enumerate() {
        let name = material_name(&c, i, &originals, &mut used);
        // Limit preview resolution instead of dropping a material. The game
        // sources and all mip levels remain available in the DXP catalogue.
        let side = match i {
            0 => 2048,
            1..=7 => 1024,
            8..=23 => 512,
            24..=63 => 256,
            _ => 128,
        };
        let (color, color_info) = if !c.is_empty() {
            inventory.selected(&c, side, None, choices.get(&c), files)?
        } else {
            (None, Value::Null)
        };
        let (packed, normal_info) = if !t.is_empty() {
            inventory.selected(&t, side, None, choices.get(&t), files)?
        } else {
            (None, Value::Null)
        };
        let (normal, metal_rough) = match packed {
            Some(img) => {
                let (n, orm) = unpack(img);
                (Some(n), Some(orm))
            }
            None => (None, None),
        };
        let color_key = color.as_ref().map(|_| {
            image_keys
                .entry(("c", c.clone()))
                .or_insert_with(|| format!("c{i}"))
                .clone()
        });
        let pbr_key = normal.as_ref().map(|_| {
            image_keys
                .entry(("n", t.clone()))
                .or_insert_with(|| format!("n{i}"))
                .clone()
        });
        let item = json!({"slot":name,"color":c,"normal":key(&t).then_some(&t),"valid":valid,"wrapped":wrapped,
            "colorLoaded":color.is_some(),"normalLoaded":normal.is_some(),"colorSource":color_info,"normalSource":normal_info});
        repeated += wrapped;
        // Tiled-only surfaces still have a usable game texture: expose them
        // for direct 2D edits even when they cannot anchor a 3D projection.
        if key(&c) {
            slots.push(item);
        } else {
            display.push(item);
        }
        indices.insert((c, t), i);
        v.materials.push(vehicle::Material {
            name,
            color,
            normal,
            metal_rough,
            double_sided: true,
            alpha: vehicle::Alpha::Opaque,
            color_key,
            pbr_key,
        });
    }
    ensure!(
        slots
            .first()
            .is_some_and(|s| s["valid"].as_u64().unwrap_or(0) > 0),
        "没有可绘制的 0–1 UV"
    );
    // Registration and the atlas already check UVs triangle by triangle.
    // Keep the original mesh, including tiled faces, on its actual material.
    for m in &mut v.meshes {
        m.material = indices[&pairs[m.material]];
    }
    v.name = "surface".into();
    fs::create_dir(out)?;
    wt_unpack::gltf::write(&v, out)?;
    embed(out, &slots)?;
    ensure!(id(rel, name, &stamp(&path)?) == token, "模型包已更新");
    Ok(
        json!({"version":1,"embedded":true,"triangles":triangles,"scan":inventory.scan,"context":v.materials.len()-slots.len(),"wrapped":repeated,"display":display,"slots":slots}),
    )
}

pub(super) fn embed(out: &Path, slots: &[Value]) -> Result<()> {
    let mut doc: Value = serde_json::from_slice(&fs::read(out.join("surface.gltf"))?)?;
    // Put the source map in the GLB, so its length is independent of URL limits.
    let bindings = slots
        .iter()
        .map(|s| {
            let mut pair = vec![s["slot"].clone(), s["normal"].clone()];
            if s["color"].is_string() && s["color"] != s["slot"] {
                pair.push(s["color"].clone());
            }
            pair
        })
        .collect::<Vec<_>>();
    doc["extras"] = json!({"chromoveWtBindings":bindings});
    // Store the import selection once per source, never the chooser path or ticket.
    let mut origins = BTreeMap::new();
    for slot in slots {
        for field in ["colorSource", "normalSource"] {
            let info = &slot[field];
            let src = &info["source"];
            if src["origin"] != "player" && !info["choice"].is_string() {
                continue;
            }
            if let Some(key) = info["key"].as_str() {
                let mut entry = json!({"key":key, "width":src["width"],"height":src["height"],
                    "sha256":src["sha256"],"origin":"game"});
                if src["origin"] == "player" {
                    entry["origin"] = json!("player");
                    entry["file"] = src["file"].clone();
                }
                origins.insert(key, entry);
            }
        }
    }
    if !origins.is_empty() {
        doc["extras"]["chromoveWtSources"] = json!(origins.into_values().collect::<Vec<_>>());
    }
    let mut bin = fs::read(out.join("surface.bin"))?;
    let mut views = doc["bufferViews"].take();
    let list = views.as_array_mut().context("无缓冲区")?;
    for img in doc["images"].as_array_mut().context("无贴图")? {
        let uri = img["uri"].as_str().context("无图像地址")?;
        ensure!(
            uri.ends_with(".png") && key(&uri[..uri.len() - 4]),
            "图像地址异常"
        );
        let png = fs::read(out.join(uri))?;
        while bin.len() % 4 != 0 {
            bin.push(0);
        }
        *img = json!({"bufferView":list.len(),"mimeType":"image/png"});
        list.push(json!({"buffer":0,"byteOffset":bin.len(),"byteLength":png.len()}));
        bin.extend_from_slice(&png);
    }
    doc["bufferViews"] = views;
    doc["buffers"] = json!([{"byteLength":bin.len()}]);
    if doc["images"].as_array().is_some_and(Vec::is_empty) {
        for k in ["textures", "images", "samplers"] {
            doc.as_object_mut().unwrap().remove(k);
        }
    }
    let mut header = serde_json::to_vec(&doc)?;
    while header.len() % 4 != 0 {
        header.push(b' ');
    }
    while bin.len() % 4 != 0 {
        bin.push(0);
    }
    let size = 28 + header.len() + bin.len();
    ensure!(size <= 256 << 20, "模型过大");
    let mut f = fs::File::create_new(out.join("surface.glb"))?;
    for word in [
        0x46546c67u32,
        2,
        size as u32,
        header.len() as u32,
        0x4e4f534a,
    ] {
        f.write_all(&word.to_le_bytes())?;
    }
    f.write_all(&header)?;
    f.write_all(&(bin.len() as u32).to_le_bytes())?;
    f.write_all(b"BIN\0")?;
    f.write_all(&bin)?;
    Ok(())
}
