//! Reuse raw compositing bands only. Gutter propagation and guide packing
//! still run over the entire restored frame, just as on a cold render.
use super::{BakePixels, PaintLayer, ProjectionScene, Result, Stack};
use indexmap::IndexMap;
use serde_json::Value;
use sha2::{Digest, Sha256};

type Key = [u8; 32];
const BAND: usize = 8;
const LIMIT: usize = 4; // at most four 512² x 16-byte raw frames

struct Frame {
    hashes: Vec<Key>,
    pixels: BakePixels<15>,
}

#[derive(Default)]
pub(super) struct Bands {
    pending: Option<Key>,
    frames: IndexMap<Key, Frame>,
}

impl Bands {
    pub(super) fn start(&mut self, config: &mut Value, checked: bool) {
        self.pending = None;
        if !checked || config["liveFormat"] != "pbr8" || !config["inspectMask"].is_null()
            || !config["isolatedLayer"].is_null() || config["liveResolution"] == 4096 {
            return;
        }
        // Keep all dependency fingerprints, stack order, slot and asset IDs.
        // Compare actual rasterized paint below, including old pixels erased
        // by the new stroke. Do not clone a potentially large brush history.
        let Some(layers) = config.pointer_mut("/paint/layers").and_then(Value::as_array_mut) else { return };
        let mut ink = Vec::new();
        for (i, layer) in layers.iter_mut().enumerate() {
            if layer["kind"] == "paint" {
                if let Some(strokes) = layer.get_mut("strokes") {
                    ink.push((i, strokes.take()));
                }
            }
        }
        if ink.is_empty() { return; }
        let revision = config.get_mut("revision").map(Value::take);
        let encoded = serde_json::to_vec(&config);
        if let Some(value) = revision { config["revision"] = value; }
        for (i, strokes) in ink { config["paint"]["layers"][i]["strokes"] = strokes; }
        self.pending = encoded.ok().map(|bytes| Sha256::digest(bytes).into());
    }

    pub(super) fn compose(&mut self, stack: &Stack, scene: &ProjectionScene) -> Result<BakePixels<15>> {
        let side = scene.atlas.side;
        let full = || stack.bake::<15>(side, Some(scene), false);
        let Some(key) = self.pending.take() else { return full() };
        // Context-sensitive layers may change pixels outside the ink bounds.
        if side > 512 || stack.graph.is_some() || stack.layers.iter().flatten().any(|l|
            l.color_filters.is_some() || !l.data_filters.is_empty() || l.mask_plan.active() || l.graph.is_some()) {
            return full();
        }
        let hashes = fingerprints(stack, side);
        let mut changed = side;
        let pixels = if let Some(last) = self.frames.shift_remove(&key) {
            let ranges = differences(&last.hashes, &hashes);
            changed = ranges.iter().map(|r| r.len()).sum();
            if changed > side / 2 || ranges.len() > 6 {
                changed = side;
                full()?
            } else {
                let mut pixels = last.pixels;
                for rows in ranges {
                    let target = rows.start * side..rows.end * side;
                    let patch = stack.bake_rows::<15>(side, Some(scene), false, rows)?;
                    pixels.maps[target.clone()].copy_from_slice(&patch.maps);
                    pixels.written[target].copy_from_slice(&patch.written);
                }
                pixels
            }
        } else { full()? };
        if changed < side && std::env::var_os("CHROMOVE_VERIFY_BANDS").is_some() {
            let reference = full()?;
            if pixels.maps != reference.maps || pixels.written != reference.written {
                return Err("局部合成与全量结果不一致".into());
            }
            eprintln!("Chromove verified {changed}/{side} rows");
        }
        if self.frames.len() >= LIMIT { self.frames.shift_remove_index(0); }
        self.frames.insert(key, Frame { hashes, pixels: BakePixels {
            maps: pixels.maps.clone(), written: pixels.written.clone(), graph_source: None,
        }});
        Ok(pixels)
    }
}

fn fingerprints(stack: &Stack, side: usize) -> Vec<Key> {
    let mut hashes = vec![Sha256::new(); side / BAND];
    for (index, layer) in stack.layers.iter().enumerate() {
        let Some(PaintLayer::Sampled(paint)) = layer.as_ref().and_then(|l|l.paint.as_ref()) else { continue };
        let mut a = 0;
        while a < paint.ids.len() {
            let band = paint.ids[a] as usize / (BAND * side);
            let b = a + paint.ids[a..].partition_point(|id| (*id as usize) < (band + 1) * BAND * side);
            let hash = &mut hashes[band];
            hash.update(index.to_le_bytes());
            hash.update((b-a).to_le_bytes());
            for id in &paint.ids[a..b] { hash.update(id.to_le_bytes()); }
            for channel in &paint.channels {
                hash.update([channel.is_some() as u8]);
                if let Some(c) = channel {
                    let width = c.values.len() / paint.ids.len();
                    for v in c.alpha[a..b].iter().chain(&c.values[a*width..b*width]) {
                        hash.update(v.to_le_bytes());
                    }
                }
            }
            a = b;
        }
    }
    hashes.into_iter().map(|h| h.finalize().into()).collect()
}

fn differences(old: &[Key], new: &[Key]) -> Vec<std::ops::Range<usize>> {
    let mut spans = Vec::<std::ops::Range<usize>>::new();
    for (i, hash) in new.iter().enumerate() {
        if old.get(i) == Some(hash) { continue; }
        let start = i * BAND;
        match spans.last_mut() {
            Some(last) if last.end == start => last.end += BAND,
            _ => spans.push(start..start + BAND),
        }
    }
    spans
}

#[test]
fn adjacent_bands_merge_but_gaps_are_not_repainted() {
    let old = [[0; 32]; 6];
    let mut new = old;
    for i in [0,1,5] {new[i][0]=1;}
    assert_eq!(differences(&old, &new), [0..16,40..48]);
    assert_eq!(differences(&new, &old), [0..16,40..48]);
}
