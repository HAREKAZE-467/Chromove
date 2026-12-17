// SPDX-License-Identifier: GPL-3.0-only
// Keep large per-face data in the optional Rust process.
use anyhow::{Context, Result, ensure};
use camo_translator::{bake::CAMO_SCALE_PERCENTS, scene::Project, uv2::Uv2Scan};
use serde_json::json;
use std::{env, path::Path};

fn main() -> Result<()> {
    let args: Vec<_> = env::args_os().skip(1).collect();
    if let [cmd] = args.as_slice() {
        if cmd == "capabilities" {
            println!("{}",json!({"plugin":"camo","protocol":1,"version":env!("CARGO_PKG_VERSION"),"features":["parts","prepare","review","export","archive"]}));
            return Ok(());
        }
    }
    if let [cmd, game, id, dir, indices] = args.as_slice() {
        if cmd == "parts" {
            let selection: Vec<usize> =
                serde_json::from_str(indices.to_str().context("Invalid selection")?)?;
            let report = camo_translator::chromove::parts(
                Path::new(game),
                id.to_str().context("Invalid unit")?,
                Path::new(dir),
                &selection,
            )?;
            println!("{report}");
            return Ok(());
        }
    }
    if let [cmd, dir, scale] = args.as_slice() {
        if cmd == "archive" {
            return archive(Path::new(dir), scale.to_str().context("Invalid unit")?);
        }
        if cmd == "review" {
            let scale: u16 = scale.to_str().context("Invalid scale")?.parse()?;
            ensure!(CAMO_SCALE_PERCENTS.contains(&scale), "Unsupported scale");
            let project = Project::load(Path::new(dir))?;
            let profile = project.profile()?;
            let report = project.report()?;
            let scene = &project.scene;
            let scan = Uv2Scan::new(scene, &profile, |_| None);
            let result = scan.check(scale)?;
            let mut eligible = vec![0usize; scene.slots.len()];
            for face in &scene.faces {
                if !scene.objects[face.object].is_reused() {
                    continue;
                }
                if let Some([a, b, c]) = face.camo {
                    let area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
                    if area.abs() > 1e-12 && [a, b, c].iter().flatten().all(|v| v.abs() <= 16.) {
                        eligible[face.slot] += 1;
                    }
                }
            }
            let slots:Vec<_>=report.slots.iter().enumerate().map(|(i,slot)| {
                let binding=profile.slots.get(slot.name);
                json!({"name":slot.name,"tiles":slot.tiles,"matched":slot.matched_uv2,
                    "triangles":slot.triangles,"reused":slot.reused_triangles,
                    "eligible":if binding.is_some_and(|b|b.camouflage.is_some()){eligible[i]}else{0}})
            }).collect();
            let mut overlaps: Vec<_> = result.overlaps.iter().collect();
            overlaps.sort_by(|a, b| b.area.total_cmp(&a.area));
            let worst: Vec<_> = overlaps
                .iter()
                .take(12)
                .map(|pair| {
                    json!({
                        "slots":pair.sides.each_ref().map(|side| &side.block.material_slot),
                        "objects":pair.sides.each_ref().map(|side| &side.block.object),
                        "area":pair.area,"native":pair.native.is_some(),"tiled":pair.tiled.is_some()
                    })
                })
                .collect();
            println!(
                "{}",
                json!({"version":1,"unit":profile.unit,"slots":slots,"scale":scale,
                "missing":result.reused_without_uv2,"triangles":result.scanned_triangles,
                "overlaps":result.overlaps.len(),"worst":worst})
            );
            return Ok(());
        }
    }
    ensure!(
        matches!(
            args.first().and_then(|s| s.to_str()),
            Some("extract" | "prepare" | "export" | "--version")
        ),
        "Unknown action"
    );
    camo_translator::cli::run()
}

fn archive(dir: &Path, id: &str) -> Result<()> {
    use std::{
        fs,
        io::{BufWriter, Write},
    };
    use zip::{ZipWriter, write::SimpleFileOptions};
    ensure!(
        !id.is_empty()
            && id
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"_-".contains(&c)),
        "Invalid unit"
    );
    let mut files = Vec::new();
    let mut bytes = 0;
    for item in fs::read_dir(dir)? {
        let entry = item?;
        let name = entry
            .file_name()
            .into_string()
            .map_err(|_| anyhow::anyhow!("Invalid filename"))?;
        if name == "export-report.json" {
            continue;
        }
        ensure!(
            entry.file_type()?.is_file()
                && name.len() <= 126
                && !name.starts_with('.')
                && !name.contains("..")
                && name
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || b"_-.".contains(&c))
                && (name == format!("{id}.blk") || name.ends_with(".dds")),
            "Unexpected game output"
        );
        bytes += entry.metadata()?.len();
        ensure!(
            bytes <= 1024u64 << 20 && files.len() < 65,
            "Archive too large"
        );
        files.push(name);
    }
    ensure!(
        files.contains(&format!("{id}.blk")) && files.len() >= 2,
        "Incomplete game output"
    );
    files.sort();
    let parent = dir.parent().context("Missing parent")?;
    let mut stage = tempfile::NamedTempFile::new_in(parent)?;
    let mut zip = ZipWriter::new(BufWriter::new(&mut stage));
    for name in &files {
        zip.start_file(
            name,
            SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated),
        )?;
        std::io::copy(&mut fs::File::open(dir.join(name))?, &mut zip)?;
    }
    zip.finish()?.flush()?;
    stage.persist_noclobber(parent.join(format!("{id}.zip")))?;
    Ok(())
}
