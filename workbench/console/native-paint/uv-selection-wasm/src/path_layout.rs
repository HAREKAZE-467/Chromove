// SPDX-License-Identifier: GPL-3.0-only
//! Arc-length sampling for editable text and decal arrays on the 4K canvas.
use crate::Point;
use serde::Deserialize;
use serde_json::{json, Value};
#[derive(Deserialize)]
struct Node {
    point: Point,
    #[serde(default)]
    incoming: Point,
    #[serde(default)]
    outgoing: Point,
}
#[derive(Deserialize)]
struct Curve {
    anchors: Vec<Node>,
    #[serde(default)]
    closed: bool,
}
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum Mode {
    Array {
        count: usize,
    },
    Text {
        size: Point,
        range: Point,
        mirror: bool,
        offset: f64,
    },
}
#[derive(Deserialize)]
struct Request {
    path: Curve,
    #[serde(flatten)]
    mode: Mode,
}
fn length([x, y]: Point) -> f64 {
    x.hypot(y)
}
fn diff(a: Point, b: Point) -> Point {
    [a[0] - b[0], a[1] - b[1]]
}
struct Table {
    items: Vec<(Point, f64)>,
    total: f64,
}
impl Table {
    fn new(path: &Curve) -> Result<Self, &'static str> {
        let nodes = &path.anchors;
        if !(2..=256).contains(&nodes.len()) {
            return Err("路径节点数量无效");
        }
        let mut items = vec![(nodes[0].point, 0.)];
        let mut total = 0.;
        for i in 0..nodes.len() - usize::from(!path.closed) {
            let a = &nodes[i];
            let b = &nodes[(i + 1) % nodes.len()];
            for j in 1..=64 {
                let t = f64::from(j) / 64.;
                let s = 1. - t;
                let p = [0, 1].map(|k| {
                    s * s * s * a.point[k]
                        + 3. * s * s * t * (a.point[k] + a.outgoing[k])
                        + 3. * s * t * t * (b.point[k] + b.incoming[k])
                        + t * t * t * b.point[k]
                });
                let step = length(diff(p, items.last().unwrap().0));
                if !step.is_finite() {
                    return Err("路径坐标无效");
                }
                if step > 1e-10 {
                    total += step;
                    items.push((p, total));
                }
            }
        }
        if !total.is_finite() || total <= 0. {
            return Err("路径长度为零");
        }
        Ok(Self { items, total })
    }
    fn at(&self, t: f64) -> (Point, f64) {
        let d = self.total * t;
        let j = self
            .items
            .partition_point(|entry| entry.1 < d)
            .clamp(1, self.items.len() - 1);
        let (a, start) = self.items[j - 1];
        let (b, end) = self.items[j];
        let delta = diff(b, a);
        (
            [0, 1].map(|k| a[k] + delta[k] * (d - start) / (end - start)),
            delta[1].atan2(delta[0]),
        )
    }
}
fn plan(req: Request) -> Result<Value, &'static str> {
    let table = Table::new(&req.path)?;
    match req.mode {
        Mode::Array { count } => {
            if !(2..=48).contains(&count) {
                return Err("请选择 2 至 48 个副本");
            }
            let n = if req.path.closed { count } else { count - 1 };
            let mut points = vec![];
            for i in 0..count {
                let ([x, y], angle) = table.at(i as f64 / n as f64);
                if !(0.0..=1.).contains(&x) || !(0.0..=1.).contains(&y) {
                    return Err("路径超出 UV 范围，请调整后再试");
                }
                points.push([x, y, angle.to_degrees()]);
            }
            Ok(json!(points))
        }
        Mode::Text {
            size: [w, h],
            range: [start, end],
            mirror,
            offset,
        } => {
            if !(1.0..=8192.).contains(&w)
                || !(1.0..=8192.).contains(&h)
                || start < 0.
                || end > 1.
                || end - start < 0.02
                || offset.abs() > 2048.
            {
                return Err("请检查文字尺寸和路径起止位置");
            }
            let width = table.total * (end - start);
            let height = width * h / w;
            let scale = width.max(height);
            if !((1. / 4096.)..=4.).contains(&scale) {
                return Err("路径过长或过短，请调整起止位置");
            }
            let sample = |t: f64| {
                let [x, y] = table.at(start + (end - start) * t).0;
                [if mirror { 1. - x } else { x }, y]
            };
            // Maintain reading order when the opposite side is reflected.
            let backwards = sample(0.)[0] > sample(1.)[0];
            let along = |s: f64| sample(if backwards { 1. - s } else { s });
            let center = along(0.5);
            let axis = diff(along(1.), along(0.));
            if length(axis) < width * 0.15 {
                return Err("请选取一段不回绕的路径");
            }
            let angle = axis[1].atan2(axis[0]);
            let (sin, cos) = angle.sin_cos();
            let u: Vec<_> = (0..=12).map(|i| f64::from(i) / 12.).collect();
            let v = [0., 0.5, 1.];
            let mut points = vec![];
            for row in v {
                for &t in &u {
                    let p = along(t);
                    let delta = diff(along((t + 0.005).min(1.)), along((t - 0.005).max(0.)));
                    let l = length(delta);
                    if l < 1e-10 {
                        return Err("路径转角过急");
                    }
                    let distance = (row - 0.5) * height + offset / 4096.;
                    let q = [
                        p[0] - distance * delta[1] / l,
                        p[1] + distance * delta[0] / l,
                    ];
                    if q.iter().any(|x| !(-1e-9..=1.000000001).contains(x)) {
                        return Err("文字超出画布，请缩短区段或调整偏移");
                    }
                    let [x, y] = diff(q, center);
                    points.push([
                        0.5 + (x * cos + y * sin) / width,
                        0.5 + (y * cos - x * sin) / height,
                    ]);
                }
            }
            let warp = json!({"mode":"smooth","points":points,"u":u,"v":v});
            if !crate::warp::valid_saved_warp(&warp) {
                return Err("文字网格会折叠，请缩短路径区段或减小偏移");
            }
            Ok(
                json!({"x":center[0],"y":center[1],"scale":scale,"stretch":[1.,1.],"rotation":angle.to_degrees(),"warp":warp}),
            )
        }
    }
}
pub(super) fn process(input: &[u8]) -> Value {
    serde_json::from_slice(input)
        .map_err(|_| "路径排版参数无效")
        .and_then(plan)
        .unwrap_or_else(|error| json!({"error":error}))
}
