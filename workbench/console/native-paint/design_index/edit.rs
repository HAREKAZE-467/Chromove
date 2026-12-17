//! Isolated edit proposals. This module never opens storage or writes a live project.
use super::{Index,Key,Scope};
use serde_json::{json,Value};

#[derive(Clone,Copy)]
pub enum Edit<'a> {
    MoveUv { x:f64, y:f64 },
    ScaleProjection { size:f64 },
    MoveProjection { center:[f64;3] },
    Replace { image:&'a str, confirm_downgrade:bool },
}

#[derive(Debug)]
pub struct Change {
    before: Value,
    after: Value,
    pub recipients: usize,
}

impl Change {
    pub fn preview(&self) -> &Value { &self.after }

    pub fn undo(self, current:&Value) -> Result<Value,String> {
        if current != &self.after { return Err("副本已变化".into()); }
        let mut restored = self.before;
        let revision = current["revision"].as_u64().and_then(|n|n.checked_add(1)).ok_or("修订溢出")?;
        restored["revision"]=json!(revision);
        Ok(restored)
    }
}

/// Work on already imported assets. The original and candidate remain in the asset table.
pub fn propose(doc:&Value, expected:u64, key:&Key<'_>, edit:Edit<'_>) -> Result<Change,String> {
    if doc["id"].as_str()!=Some(key.project) || doc["revision"].as_u64()!=Some(expected) {
        return Err("工程或修订不匹配".into());
    }
    let index=Index::read(key.project,&doc["paint"])?;
    let target=index.layers.get(key).ok_or("找不到对象")?;
    if matches!(key.scope,Scope::Document(_)) || target["kind"]!="decal" || !target["text"].is_null() {
        return Err("仅支持普通贴花".into());
    }
    let receivers=index.projections.iter().find(|g|g.contains(key))
        .map(Vec::as_slice).unwrap_or_else(||std::slice::from_ref(key));
    let mut after=doc.clone();
    for k in receivers {
        let paint=&mut after["paint"];
        let stack=match k.scope {
            Scope::Main=>paint,
            Scope::Texture(slot)=>&mut paint["textureSets"][slot],
            Scope::Document(_)=>return Err("图像文档不可写".into()),
        };
        if stack["locked"]==true { return Err("纹理集已锁定".into()); }
        let layers=stack["layers"].as_array_mut().ok_or("栈无效")?;
        if layers.len()>crate::LAYER_LIMIT { return Err("栈已超限".into()); }
        let layer=layers.iter_mut().find(|v|v["id"]==k.id).ok_or("接收层缺失")?;
        if layer["locked"]==true || !layer["parentId"].is_null() {
            return Err("接收层已锁定或位于组内".into());
        }
        match edit {
            Edit::MoveUv{x,y} if layer["space"]=="uv" && layer["projector"].is_null()
                && [x,y].iter().all(|n|(0.0..=1.0).contains(n)) => {
                layer["x"]=json!(x);
                layer["y"]=json!(y);
            }
            Edit::MoveProjection{center} if layer["projector"].is_object() => {
                layer["projector"]["center"]=json!(center);
                crate::source_materials::check_decal(&layer["projector"])?;
            }
            Edit::ScaleProjection{size} if layer["projector"].is_object() && (0.02..=40.).contains(&size) => {
                let projector=&mut layer["projector"];
                let old=projector["size"].as_f64().ok_or("投射尺寸无效")?;
                let depth=projector["depth"].as_f64().ok_or("投射深度无效")?;
                projector["size"]=json!(size);
                projector["depth"]=json!(super::admission::scaled_depth(depth,old,size));
                crate::source_materials::check_decal(projector)?;
            }

            Edit::Replace{image,confirm_downgrade} => {
                let old=layer["image"].as_str().ok_or("缺少原稿")?;
                let new=index.assets.get(image).ok_or("候选未导入")?;
                if new.digest!=Some(image) || index.assets.get(old).and_then(|v|v.digest)!=Some(old) {
                    return Err("素材摘要不匹配".into());
                }
                if index.downgrade(old,new.metadata)? && !confirm_downgrade {
                    return Err("禁止降低原稿分辨率".into());
                }
                layer["image"]=json!(image);
            }
            _=>return Err("移动参数不匹配".into()),
        }
    }
    if after==*doc { return Err("无变更".into()); }
    after["revision"]=json!(expected.checked_add(1).ok_or("修订溢出")?);
    Ok(Change{before:doc.clone(),after,recipients:receivers.len()})
}
