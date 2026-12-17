// SPDX-License-Identifier: GPL-3.0-only
//! Resolve one virtual group frame into independent editable projectors.
//! Input members come from the current revision held by the writer.
use crate::mesh_vectors::{cross, difference, dot, unit, Point};
use crate::source_materials::check_decal;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::io::{Read, Write};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Frame {
    center: Point,
    normal: Point,
    up: Point,
    size: f64,
    rotation: f64,
}

impl Frame {
    fn axes(&self) -> Result<[Point; 3], &'static str> {
        if !(1e-9..=1e5).contains(&self.size)
            || self.rotation.abs() > 36000.0
            || self.center.iter().any(|x| x.abs() > 1e5)
            || !(0.01..=12.0).contains(&dot(self.normal, self.normal))
            || !(0.01..=12.0).contains(&dot(self.up, self.up))
        {
            return Err("组合坐标无效");
        }
        let z = unit(self.normal);
        let x = cross(self.up, z);
        if dot(x, x) < 1e-6 {
            return Err("组合朝向无效");
        }
        let x = unit(x);
        let y = cross(z, x);
        let (s, c) = self.rotation.to_radians().sin_cos();
        let right = std::array::from_fn(|k| x[k] * c + y[k] * s);
        Ok([right, cross(z, right), z])
    }
}

#[derive(Deserialize)]
struct Member {
    id: String,
    projector: Value,
}

#[derive(Deserialize)]
struct Request {
    start: Frame,
    end: Frame,
    members: Vec<Member>,
    contacts: Option<Vec<Contact>>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Contact {
    id: String,
    point: Point,
    normal: Point,
}

fn conform(p: &mut Value, contact: &Contact) -> Result<(), &'static str> {
    let n = unit(point(&p["normal"])?);
    let up = unit(point(&p["up"])?);
    let v = unit(contact.normal);
    let offset = difference(contact.point, point(&p["center"])?);
    let depth = p["depth"].as_f64().ok_or("贴花深度无效")?;
    let side = cross(n, offset);
    let cos = dot(n, v);
    if !(0.999..=1.001).contains(&dot(contact.normal, contact.normal))
        || cos <= 0.15 || dot(side, side) > 1e-12 || dot(n, offset).abs() > depth + 1e-8 {
        return Err("贴合位置超出投射深度或朝向无效");
    }
    // Transport the in-plane tangent by the shortest rotation between normals.
    let tangent = unit(std::array::from_fn(|i| up[i] - dot(n, up) * n[i]));
    let axis = cross(n, v);
    let turn = cross(axis, tangent);
    let second = cross(axis, turn);
    let rotated: Point = std::array::from_fn(|i| tangent[i] + turn[i] + second[i] / (1. + cos));
    p["center"] = json!(contact.point);
    p["normal"] = json!(v);
    p["up"] = json!(rotated);
    Ok(())
}

fn point(v: &Value) -> Result<Point, &'static str> {
    serde_json::from_value(v.clone()).map_err(|_| "贴花坐标无效")
}

fn resolve(request: Request) -> Result<Vec<Value>, &'static str> {
    let Request { start, end, members, contacts } = request;
    if contacts.as_ref().is_some_and(|hits| hits.len() != members.len()) {
        return Err("贴合位置不完整");
    }
    if members.is_empty() || members.len() > 128 {
        return Err("请选择 1–128 张投射贴花");
    }
    let from = start.axes()?;
    let to = end.axes()?;
    let ratio = end.size / start.size;
    // Only in-plane distances scale. Local relief, crop and guard positions survive.
    let map = |v: Point, scale: f64| -> Point {
        let local = [dot(v, from[0]) * scale, dot(v, from[1]) * scale, dot(v, from[2])];
        std::array::from_fn(|i| local[0] * to[0][i] + local[1] * to[1][i] + local[2] * to[2][i])
    };
    let mut seen = HashSet::new();
    let mut ops = Vec::with_capacity(members.len());
    for Member { id, mut projector } in members {
        if id.is_empty() || !seen.insert(id.clone()) {
            return Err("重复或缺失贴花编号");
        }
        check_decal(&projector)?;
        let offset = difference(point(&projector["center"])?, start.center);
        let delta = map(offset, ratio);
        let center: Point = std::array::from_fn(|i| end.center[i] + delta[i]);
        projector["center"] = json!(center);
        if from != to {
            for field in ["normal", "up"] {
                projector[field] = json!(map(point(&projector[field])?, 1.0));
            }
        }
        if ratio != 1.0 {
            let old = projector["size"].as_f64().ok_or("原尺寸无效")?;
            let depth = projector["depth"].as_f64().ok_or("原深度无效")?;
            let size = old * ratio;
            if !(0.02 - 1e-10..=40.0 + 1e-10).contains(&size) {
                return Err("组合缩放超出成员允许范围");
            }
            projector["size"] = json!(size.clamp(0.02, 40.0));
            projector["depth"] = json!(super::admission::scaled_depth(depth, old, size));
        }
        if let Some(hits) = &contacts {
            let contact = &hits[ops.len()];
            if contact.id != id { return Err("贴合对象顺序有误"); }
            conform(&mut projector, contact)?;
        }
        check_decal(&projector)?;
        ops.push(json!({"op":"update","id":id,"patch":{"projector":projector}}));
    }
    Ok(ops)
}

pub fn run(input: impl Read, output: impl Write) -> Result<(), Box<dyn std::error::Error>> {
    let request = serde_json::from_reader(input)?;
    serde_json::to_writer(output, &resolve(request)?)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn contact_transport_is_axial_and_atomic() {
        let mut input = request();
        input["contacts"] = json!([
            {"id":"a","point":[1.35,2.,1.],"normal":[0.8,0.6,0.]},
            {"id":"b","point":[1.25,2.,1.],"normal":[1.,0.,0.]}
        ]);
        let ops = resolve(serde_json::from_value(input.clone()).unwrap()).unwrap();
        let up = point(&ops[0]["patch"]["projector"]["up"]).unwrap();
        assert!((up[0] + 0.6).abs() < 1e-12 && (up[1] - 0.8).abs() < 1e-12);
        for bad in [json!([1.25,2.1,1.]),json!([4.,2.,1.])] {
            input["contacts"][1]["point"] = bad;
            assert!(resolve(serde_json::from_value(input.clone()).unwrap()).is_err());
        }
    }

    fn request() -> Value {
        let p = json!({"center":[1,0,0.25],"normal":[0,0,1],"up":[0,1,0],
            "size":1,"depth":0.5,"rotation":23,"crop":[0.1,0.2,0.9,1],"bend":[2,3]});
        json!({
            "start":{"center":[0,0,0],"normal":[0,0,1],"up":[0,1,0],"size":2,"rotation":0},
            "end":{"center":[1,2,3],"normal":[1,0,0],"up":[0,1,0],"size":4,"rotation":0},
            "members":[{"id":"a","projector":p},{"id":"b","projector":p}]
        })
    }

    #[test]
    fn frame_preserves_relief_and_authored_settings() {
        let input = request();
        let ops = resolve(serde_json::from_value(input.clone()).unwrap()).unwrap();
        let p = &ops[0]["patch"]["projector"];
        assert_eq!(p["center"], json!([1.25,2.0,1.0]));
        assert_eq!(p["normal"], json!([1.0,0.0,0.0]));
        assert_eq!(p["depth"], 1.0);
        for field in ["rotation","crop","bend"] {
            assert_eq!(p[field], input["members"][0]["projector"][field]);
        }
    }

    #[test]
    fn rejects_degenerate_and_partial_commands() {
        for (path, value) in [
            ("/members/1/id", json!("a")), ("/end/up", json!([1,0,0])),
            ("/end/size", json!(0)), ("/members/1/projector/size", json!(30))
        ] {
            let mut input = request();
            *input.pointer_mut(path).unwrap() = value;
            assert!(resolve(serde_json::from_value(input).unwrap()).is_err());
        }
    }
}
