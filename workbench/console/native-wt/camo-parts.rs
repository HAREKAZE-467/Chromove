// SPDX-License-Identifier: GPL-3.0-only
// Compiled inside the pinned Camo Translator library. Keep its native UV
// correspondence, coordinate conversion, mesh order and shader eligibility.
use crate::{catalog::Catalog, game, materials::ModelMaterials, obj::Obj};
use anyhow::{Result, ensure};
use serde_json::{Value, json};
use std::{
    collections::BTreeSet,
    fs::File,
    io::{BufRead, BufReader, BufWriter, Write},
    path::Path,
};

pub fn parts(game_root: &Path, id: &str, scratch: &Path, selection: &[usize]) -> Result<Value> {
    let catalog = Catalog::scan(game_root)?;
    let unit = catalog.vehicle(id)?;
    ensure!(unit.id == id, "Ambiguous unit");
    let stock = wt_unpack::vehicle::Library::with_index(game_root, Default::default())?
        .load_geometry(&unit.pack, &unit.model, 0)?;
    let mut source = tempfile::NamedTempFile::new_in(scratch)?;
    {
        let mut writer = BufWriter::new(&mut source);
        crate::extract::write_obj(&mut writer, id, &stock)?;
        writer.flush()?;
    }
    drop(stock);
    let (_, mut scene) = Obj::read(source.path())?;
    let materials = ModelMaterials::read(game_root, unit)?;
    let attached = game::attach(&mut scene, unit, &materials, &[])?;
    let mut counts = vec![(0usize, 0usize); scene.objects.len()];
    for face in &scene.faces {
        let (total, eligible) = &mut counts[face.object];
        *total += 1;
        if let Some([a, b, c]) = face.camo {
            let area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
            if area.abs() > 1e-12
                && attached
                    .skin
                    .slots
                    .get(&scene.slots[face.slot])
                    .is_some_and(|b| b.camouflage.is_some())
            {
                *eligible += 1;
            }
        }
    }
    let parts: Vec<_> = scene
        .objects
        .iter()
        .enumerate()
        .map(|(i, o)| {
            json!({
             "index":i,"name":o.path.join("/"),"total":counts[i].0,"eligible":counts[i].1
            })
        })
        .collect();
    let selected: BTreeSet<_> = selection.iter().copied().collect();
    if !selected.is_empty() {
        ensure!(
            selected.len() == selection.len()
                && selected
                    .iter()
                    .all(|i| counts.get(*i).is_some_and(|x| x.1 > 0)),
            "UV2 not available"
        );
        let mut output = BufWriter::new(File::create_new(scratch.join("Source.obj"))?);
        let mut next = 0;
        for line in BufReader::new(File::open(source.path())?).lines() {
            let line = line?;
            if line.starts_with("mtllib ") {
                continue;
            }
            if let Some(name) = line.strip_prefix("o ") {
                ensure!(
                    scene
                        .objects
                        .get(next)
                        .and_then(|o| o.path.first())
                        .map(String::as_str)
                        == Some(name),
                    "Object order changed"
                );
                next += 1;
                if selected.contains(&(next - 1)) {
                    writeln!(output, "o Reused")?;
                    continue;
                }
            }
            writeln!(output, "{line}")?;
        }
        ensure!(next == parts.len(), "Incomplete object list");
        output.flush()?;
    }
    Ok(json!({"version":1,"parts":parts}))
}
