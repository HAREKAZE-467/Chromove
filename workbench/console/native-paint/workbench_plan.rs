// SPDX-License-Identifier: GPL-3.0-only
//! Pure plans for both the local assistant CLI and the workbench WASM module.
//! The host resolves indices against the current scene and enforces write guards.
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashSet;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Transform {
    node: u32,
    pivot: [f64; 3],
    rotation: [f64; 3],
    scale: [f64; 3],
    offset: [f64; 3],
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Fill {
    slot: u32,
    color: String,
    metallic: f64,
    roughness: f64,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Paint { fills: Vec<Fill> }
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Decal {
    asset: u32,
    slots: Vec<u32>,
    x: f64,
    y: f64,
    scale: f64,
}

fn transform(t: Transform) -> Option<Value> {
    if !t.pivot.iter().chain(&t.offset).all(|x| x.abs() <= 1000.)
        || !t.rotation.iter().all(|x| x.abs() <= 360.)
        || !t.scale.iter().all(|x| (0.001..=1000.).contains(x)) {
        return None;
    }
    // Column-major XYZ rotation about a fixed pivot. Translate after scaling.
    let [(x,a),(y,b),(z,c)] = t.rotation.map(|v| v.to_radians().sin_cos());
    let mut m = [
        b*c, a*z+x*y*c, x*z-a*y*c, 0.,
        -b*z, a*c-x*y*z, x*c+a*y*z, 0.,
        y, -x*b, a*b, 0.,
        0., 0., 0., 1.,
    ];
    for i in 0..3 {
        for j in 0..3 { m[i*4+j] *= t.scale[i]; }
    }
    for i in 0..3 {
        let p = t.pivot;
        m[12+i] = p[i]+t.offset[i] - (m[i]*p[0]+m[4+i]*p[1]+m[8+i]*p[2]);
    }
    Some(json!({"route":"model-step","body":{"matrix":m,"targets":[{"id":t.node}]}}))
}

pub fn compile(name:&str, args:Value, slots:&[(u32,String)], asset:Option<&(u32,String)>) -> Option<Value> {
    let key = |s:&str| !s.is_empty() && !s.chars().any(char::is_control);
    if slots.len()>64 || slots.iter().any(|(_,s)| !key(s))
        || slots.iter().map(|(i,_)|i).collect::<HashSet<_>>().len()!=slots.len()
        || slots.iter().map(|(_,s)|s).collect::<HashSet<_>>().len()!=slots.len() { return None; }
    let mut used = HashSet::new();
    let mut operations = vec![];
    let mut add = |slot:u32,kind:&str,patch:Value| {
        if !used.insert(slot) { return None; }
        let (_,id)=slots.iter().find(|(i,_)|*i==slot)?;
        operations.push(json!({"op":"textureSet","name":id,"edit":{"op":"add","kind":kind,"patch":patch}}));
        Some(())
    };
    match name {
        "chromove_transform" if slots.is_empty() && asset.is_none() =>
            return transform(serde_json::from_value(args).ok()?),
        "chromove_paint" if asset.is_none() => {
            let p:Paint=serde_json::from_value(args).ok()?;
            for f in p.fills {
                if !(0.0..=1.).contains(&f.metallic) || !(0.0..=1.).contains(&f.roughness)
                    || f.color.len()!=7 || !f.color.starts_with('#')
                    || !f.color[1..].bytes().all(|b| b.is_ascii_hexdigit()) { return None; }
                add(f.slot,"fill",json!({"name":"AI 填充","values":{
                    "color":f.color,"metallic":f.metallic,"roughness":f.roughness}}))?;
            }
        }
        "chromove_decal" => {
            let p:Decal=serde_json::from_value(args).ok()?;
            let (index,image)=asset?;
            if p.asset!=*index || !key(image) || !(0.0..=1.).contains(&p.x)
                || !(0.0..=1.).contains(&p.y) || !(0.001..=1.).contains(&p.scale) { return None; }
            for i in p.slots {
                add(i,"decal",json!({"name":"AI 贴花","image":image,"space":"uv",
                    "x":p.x,"y":p.y,"scale":p.scale}))?;
            }
        }
        _=>return None,
    }
    if operations.is_empty() || operations.len()!=slots.len() {return None;}
    Some(json!({"route":"commands","body":{"operations":operations}}))
}