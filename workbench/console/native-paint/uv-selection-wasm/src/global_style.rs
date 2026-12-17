// SPDX-License-Identifier: GPL-3.0-only
//! Resolve only the properties covered by a palette binding. Local values
//! that diverged from the last applied value stay local until explicitly reset.
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::BTreeSet;
type Result<T> = std::result::Result<T, &'static str>;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Palette {
    primary: String,
    accent: String,
    width: u8,
    angle: i16,
    font: String,
    weight: u16,
    tracking: i16,
}
#[derive(Deserialize)]
struct Target {
    key: String,
    mode: String,
    current: Value,
    previous: Option<Value>,
    reset: bool,
}
#[derive(Deserialize)]
struct Request {
    palette: Palette,
    targets: Vec<Target>,
}
fn color(s: &str) -> bool {
    s.len() == 7 && s.starts_with('#') && s.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)
}
fn resolve(
    Request {
        palette: p,
        targets,
    }: Request,
) -> Result<Value> {
    if !color(&p.primary)
        || !color(&p.accent)
        || p.width == 0
        || p.width > 64
        || !(-180..=180).contains(&p.angle)
        || p.font.is_empty()
        || p.font.len() > 128
        || !(100..=900).contains(&p.weight)
        || !(-100..=200).contains(&p.tracking)
    {
        return Err("全局样式参数无效");
    }
    if targets.len() > 128 {
        return Err("一次最多关联 128 个图层");
    }
    let mut used = BTreeSet::new();
    let mut edits = Vec::new();
    for t in targets {
        if !used.insert(t.key) {
            return Err("请勿重复绑定同一图层");
        }
        let desired = match t.mode.as_str() {
            "primary" => json!({"color":p.primary}),
            "accent" => json!({"color":p.accent}),
            "stroke" => json!({"stroke":p.accent,"strokeWidth":p.width}),
            "gradient" => json!({"enabled":true,"start":p.primary,"end":p.accent,"angle":p.angle}),
            "outline" => {
                json!({"enabled":true,"color":p.accent,"width":p.width,"position":"outside"})
            }
            "overlay" => json!({"enabled":true,"color":p.primary}),
            "text" => {
                json!({"font":p.font,"weight":p.weight,"tracking":p.tracking,"color":p.primary})
            }
            _ => return Err("不支持的全局样式"),
        };
        let mut patch = json!({});
        let mut applied = json!({});
        let mut overrides = Vec::new();
        for (key, value) in desired.as_object().unwrap() {
            let previous = t.previous.as_ref().and_then(|v| v.get(key));
            if !t.reset && previous.is_some() && previous != t.current.get(key) {
                applied[key] = previous.unwrap().clone();
                overrides.push(key);
            } else {
                applied[key] = value.clone();
                if t.current.get(key) != Some(value) {
                    patch[key] = value.clone();
                }
            }
        }
        edits.push(json!({"patch":patch,"applied":applied,"overrides":overrides}));
    }
    Ok(json!({"edits":edits}))
}
pub(super) fn process(bytes: &[u8]) -> Value {
    serde_json::from_slice(bytes)
        .map_err(|_| "无效的全局样式")
        .and_then(resolve)
        .unwrap_or_else(|error| json!({"error":error}))
}
