// SPDX-License-Identifier: GPL-3.0-only
//! Optional offline desktop adapter. No network, project store or shell invocation.
use anyhow::{bail, ensure, Context, Result};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Arc,
};
use wt_formats::grp::{class_id, GrpPack};
use wt_unpack::{blk, vehicle};
const GROUPS: [&str; 3] = ["aircrafts", "tanks", "ships"];

fn safe(path: &Path, dir: bool) -> bool {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return false;
    };
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return false;
        }
    }
    if dir {
        meta.is_dir()
    } else {
        meta.is_file() && meta.len() > 0
    }
}
fn child(root: &Path, rel: &str) -> Option<PathBuf> {
    let mut p = root.to_owned();
    for part in rel.split('/') {
        if matches!(part, "" | "." | "..") || part.contains(['\\', ':']) {
            return None;
        }
        p.push(part);
        if !safe(&p, true) {
            return None;
        }
    }
    Some(p)
}
fn packs(root: &Path) -> BTreeMap<String, PathBuf> {
    let mut all = BTreeMap::new();
    for base in ["content/base/res", "patch/content/base/res"] {
        for group in GROUPS {
            let Some(dir) = child(root, &format!("{base}/{group}")) else {
                continue;
            };
            let Ok(entries) = fs::read_dir(dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().into_owned();
                if name.ends_with(".grp") && safe(&entry.path(), false) {
                    all.insert(format!("{group}/{name}"), entry.path());
                }
            }
        }
    }
    all
}
fn stamp(p: &Path) -> Result<String> {
    let m = fs::metadata(p)?;
    Ok(format!(
        "{}:{}",
        m.len(),
        m.modified()?
            .duration_since(std::time::UNIX_EPOCH)?
            .as_nanos()
    ))
}
fn id(rel: &str, model: &str, stamp: &str) -> String {
    format!("{:x}", Sha256::digest(format!("{rel}\0{model}\0{stamp}")))
}
// Unit directory mapping adapted from MinatoJT, WarThunder-Camo-Translator
// src/catalog.rs at 51f5e761 (MIT). Reuse our bounded GRP scan, not a second search service.
fn units(path: &Path) -> Result<BTreeMap<(String, String), Vec<String>>> {
    use wt_unpack::vromfs::{shared_context, Vromfs};
    ensure!(
        safe(path, false) && path.metadata()?.len() < 512 << 20,
        "无可用的载具表"
    );
    let db = Vromfs::parse(&fs::read(path)?)?;
    let shared = shared_context(&db)?;
    let dirs = [
        ("gamedata/units/tankmodels/", "tanks"),
        ("gamedata/flightmodels/", "aircrafts"),
        ("gamedata/units/ships/", "ships"),
    ];
    let mut out: BTreeMap<(String, String), Vec<String>> = BTreeMap::new();
    for file in &db.files {
        let Some((id, group)) = dirs.iter().find_map(|(base, group)| {
            Some((file.name.strip_prefix(*base)?.strip_suffix(".blk")?, group))
        }) else {
            continue;
        };
        if id.len() > 96 || id.contains('/') {
            continue;
        }
        let Ok(desc) = blk::parse(&file.data, shared.as_ref()) else {
            continue;
        };
        for (k, v) in desc.params {
            if let ("model", blk::Value::Str(model)) = (k.as_str(), v) {
                out.entry((group.to_string(), model.to_ascii_lowercase()))
                    .or_default()
                    .push(id.to_owned());
                break;
            }
        }
    }
    Ok(out)
}
fn catalog(root: &Path) -> Result<Value> {
    let aliases = units(&root.join("aces.vromfs.bin")).unwrap_or_default();
    let mut items = Vec::new();
    let mut errors = 0;
    for (rel, path) in packs(root) {
        let version = stamp(&path)?;
        let Ok(bytes) = vehicle::map(&path) else {
            errors += 1;
            continue;
        };
        let Ok(group) = GrpPack::parse(&bytes) else {
            errors += 1;
            continue;
        };
        let (category, name) = rel.split_once('/').unwrap();
        for entry in &group.resources {
            let model = &entry.name;
            if entry.class_id != class_id::DYN_MODEL
                || model.len() > 200
                || model.is_empty()
                || ["_dmg", "_xray", "_dm"]
                    .iter()
                    .any(|suffix| model.ends_with(suffix))
                || group
                    .find(&format!("{model}_skeleton"), class_id::GEOM_NODE_TREE)
                    .is_none()
            {
                continue;
            }
            let units = aliases.get(&(category.into(), model.to_ascii_lowercase()));
            items.push(json!({"units":units,"group":category,"pack":name.trim_end_matches(".grp"),"model":model,"token":id(&rel,model,&version)}));
        }
    }
    Ok(json!({"version":1,"items":items,"skipped":errors}))
}
fn select(root: &Path, rel: &str, name: &str, token: &str) -> Result<PathBuf> {
    let path = packs(root).remove(rel).context("模型资源已变化")?;
    ensure!(
        id(rel, name, &stamp(&path)?) == token,
        "资源版本已变，请重新检索"
    );
    let bytes = vehicle::map(&path)?;
    let group = GrpPack::parse(&bytes)?;
    ensure!(
        group.find(name, class_id::DYN_MODEL).is_some()
            && group
                .find(&format!("{name}_skeleton"), class_id::GEOM_NODE_TREE)
                .is_some(),
        "模型与骨架不匹配"
    );
    Ok(path)
}

mod install;
mod model;
mod skin;
mod sources;
mod supplement;
fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (args, files): (&[String], supplement::Files) = match args.as_slice() {
        [rest @ .., flag, file] if flag == "--supplements" => (
            rest,
            serde_json::from_reader(std::io::BufReader::new(fs::File::open(file)?))?,
        ),
        other => (other, BTreeMap::new()),
    };
    let (args, choices) = match args {
        [rest @ .., flag, raw] if flag == "--choices" || flag == "--choices-file" => {
            let map: BTreeMap<String, String> = if flag == "--choices-file" {
                serde_json::from_reader(std::io::BufReader::new(fs::File::open(raw)?))?
            } else {
                serde_json::from_str(raw)?
            };
            ensure!(
                map.values()
                    .all(|s| s.len() == 64 && s.bytes().all(|c| c.is_ascii_hexdigit())),
                "无效的候选摘要"
            );
            (rest, map)
        }
        other => (other, BTreeMap::new()),
    };
    let value = match args {
        [cmd] if cmd == "capabilities" => {
            json!({"plugin":"wt","protocol":1,"version":env!("CARGO_PKG_VERSION"),"features":["catalog","texture-files","inspect","acquire","build","skin-list","skin-build","install"]})
        }
        [cmd, file] if cmd == "texture-files" => supplement::probe(Path::new(file))?,
        [cmd, file] if cmd == "skin-list" => skin::scan(Path::new(file))?,
        [cmd, file, config, out] if cmd == "skin-build" => {
            skin::build(Path::new(file), Path::new(config), Path::new(out))?
        }
        [cmd, root] if cmd == "catalog" => catalog(Path::new(root))?,
        [cmd, root, rel, name, key, out] if cmd == "build" => model::build(
            Path::new(root),
            rel,
            name,
            key,
            Path::new(out),
            None,
            &choices,
            &files,
        )?,
        [cmd, root, rel, name, key, out, cache] if cmd == "build" => model::build(
            Path::new(root),
            rel,
            name,
            key,
            Path::new(out),
            Some(Path::new(cache)),
            &choices,
            &files,
        )?,
        [cmd, root, rel, name, key, cache] if cmd == "inspect" => sources::inspect(
            Path::new(root),
            rel,
            name,
            key,
            Path::new(cache),
            None,
            &choices,
            &files,
        )?,
        [cmd, root, rel, name, key, cache, out] if cmd == "acquire" => sources::inspect(
            Path::new(root),
            rel,
            name,
            key,
            Path::new(cache),
            Some(Path::new(out)),
            &choices,
            &files,
        )?,
        [cmd, root, name, file] if cmd == "install" => {
            install::install(Path::new(root), name, Path::new(file))?
        }
        _ => bail!("未知插件命令"),
    };
    serde_json::to_writer(std::io::stdout().lock(), &value)?;
    Ok(())
}
