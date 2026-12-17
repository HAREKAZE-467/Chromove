// SPDX-License-Identifier: GPL-3.0-only
//! A portable UV layout is attached to a user-specified target anchor.
use crate::Point;
use serde::Deserialize;
use serde_json::{json, Value};
#[derive(Deserialize)]
struct Item {
    x: f64,
    y: f64,
    scale: f64,
    rotation: f64,
    aspect: Point,
    shift: Point,
}
#[derive(Deserialize)]
struct Request {
    origin: Point,
    anchor: Point,
    scale: f64,
    rotation: f64,
    items: Vec<Item>,
}
fn coverage(data: &[u8], x: f64, y: f64, w: f64, h: f64, s: f64, c: f64) -> Option<[usize; 3]> {
    if data.is_empty() {
        return None;
    }
    let mut counts = [0; 3];
    for j in 0..32 {
        for i in 0..32 {
            let u = ((i as f64 + 0.5) / 32. - 0.5) * w;
            let v = ((j as f64 + 0.5) / 32. - 0.5) * h;
            let px = ((x + u * c - v * s) * 256.).floor() as i32;
            let py = ((y + u * s + v * c) * 256.).floor() as i32;
            if (0..256).contains(&px) && (0..256).contains(&py) {
                let byte = data[((py * 256 + px) * 15 + 5) as usize];
                if byte & 4 != 0 {
                    counts[0] += 1
                } else if byte & 3 == 2 {
                    counts[1] += 1
                } else if byte & 3 == 1 {
                    counts[2] += 1
                }
            }
        }
    }
    Some(counts)
}
fn layout(req: Request, frame: &[u8]) -> Result<Value, &'static str> {
    let Request {
        origin,
        anchor,
        scale,
        rotation,
        items,
    } = req;
    if items.len() > 128
        || !(0.01..=10.).contains(&scale)
        || rotation.abs() > 360.
        || origin
            .iter()
            .chain(&anchor)
            .any(|v| !(0.0..=1.).contains(v))
    {
        return Err("布局参数超出范围");
    }
    let (s, c) = rotation.to_radians().sin_cos();
    let mut out = Vec::new();
    for item in items {
        if item.shift.iter().any(|v| v.abs() > 2.)
            || item.aspect.iter().any(|v| v.abs() > 64.)
            || item.rotation.abs() > 3600.
            || item.scale.abs() > 4.
            || item.x.abs() > 4.
            || item.y.abs() > 4.
        {
            return Err("贴花布局无效");
        }
        let dx = item.x - origin[0];
        let dy = item.y - origin[1];
        let x = anchor[0] + scale * (dx * c - dy * s) + item.shift[0];
        let y = anchor[1] + scale * (dx * s + dy * c) + item.shift[1];
        let r = (item.rotation + rotation + 180.).rem_euclid(360.) - 180.;
        let (sr, cr) = r.to_radians().sin_cos();
        let size = item.scale * scale;
        let [w, h] = item.aspect.map(|a| a.abs() * size);
        let rx = (w * cr.abs() + h * sr.abs()) / 2.;
        let ry = (w * sr.abs() + h * cr.abs()) / 2.;
        let invalid =
            !(0.0..=1.).contains(&x) || !(0.0..=1.).contains(&y) || !(0.01..=4.).contains(&size);
        out.push(json!({"x":x,"y":y,"scale":size,"rotation":r,"width":w,"height":h,
    "coverage":coverage(frame,x,y,w,h,sr,cr),"invalid":invalid,"clipped":x<rx||x+rx>1.||y<ry||y+ry>1.}));
    }
    Ok(json!({"items":out}))
}
pub(super) fn process(bytes: &[u8], n: usize) -> Value {
    if n > bytes.len() || !(bytes.len() == n || bytes.len() - n == 256 * 256 * 15) {
        return json!({"error":"覆盖率图尺寸无效"});
    }
    let (bytes, frame) = bytes.split_at(n);
    serde_json::from_slice(bytes)
        .map_err(|_| "主题布局数据无效")
        .and_then(|req| layout(req, frame))
        .unwrap_or_else(|error| json!({"error":error}))
}
