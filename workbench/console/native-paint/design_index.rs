//! Borrowed views over legacy paint JSON. No filesystem or project mutations.
use serde_json::Value;
use crate::material_rules::project_space::project_space;

pub fn working_space(paint: &Value) -> Result<String, String> {
    if !paint.is_object() {
        return Err("paint 必须是对象".into());
    }
    let mut spaces = std::collections::BTreeSet::new();
    for (key, doc) in entries(paint, "imageDocuments")? {
        let s = doc["colorSpace"].as_str()
            .ok_or_else(||format!("{key} 色域无效 {}", doc["colorSpace"]))?;
        spaces.insert(s.to_owned());
    }
    let inferred = project_space(spaces.clone())
        .map_err(|_| format!("图像文档色域无效 {spaces:?}"))?;
    let Some(v) = paint.get("workingColorSpace") else { return Ok(inferred); };
    let s = v.as_str().filter(|s| *s != "linear")
        .ok_or_else(||format!("工程色域无效 {v}"))?;
    project_space([s.to_owned()].into()).map_err(|_|format!("工程色域无效 {v}"))
}

#[test]
fn color_view(){
 use serde_json::json;
 let p=json!({"revision":7});
 let bytes=serde_json::to_vec(&p).unwrap();
 for _ in 0..2{assert_eq!(working_space(&p),working_space(&json!({"workingColorSpace":"srgb"})));}
 assert_eq!(working_space(&p).unwrap(),"srgb");
 assert_eq!(serde_json::to_vec(&p).unwrap(),bytes);
 let mut mixed=json!({"imageDocuments":{"a":{"colorSpace":"srgb"},"b":{"colorSpace":"display-p3"},"c":{"colorSpace":"linear"}}});
 assert_eq!(working_space(&mixed).unwrap(),"display-p3");
 mixed["workingColorSpace"]=json!("srgb");
 assert_eq!(working_space(&mixed).unwrap(),"srgb");
 mixed["imageDocuments"]["c"]["colorSpace"]=json!("future");
 assert!(working_space(&mixed).unwrap_err().contains("future"));
 for s in [json!("future"),json!("linear"),Value::Null]{assert!(working_space(&json!({"workingColorSpace":s})).is_err());}
}
use std::collections::BTreeMap;

#[derive(Clone, Debug, Eq, PartialEq, Ord, PartialOrd)]
pub enum Scope<'a> {
    Main,
    Texture(&'a str),
    Document(&'a str),
}

#[derive(Clone, Debug, Eq, PartialEq, Ord, PartialOrd)]
pub struct Key<'a> {
    pub project: &'a str,
    pub scope: Scope<'a>,
    pub id: &'a str,
}

#[derive(Debug, PartialEq)]
pub struct Index<'a> {
    pub space: String,
    pub layers: BTreeMap<Key<'a>, &'a Value>,
    pub documents: BTreeMap<&'a str, &'a Value>,
    pub assets: BTreeMap<&'a str, Version<'a>>,
    pub instances: BTreeMap<&'a str, Vec<Key<'a>>>,
    pub projections: Vec<Vec<Key<'a>>>,
    pub bindings: &'a Value,
}

fn entries<'a>(value: &'a Value, name: &str) -> Result<impl Iterator<Item=(&'a String,&'a Value)>, String> {
    let map = value.get(name).map(|v| v.as_object().ok_or_else(||format!("{name} 无效"))).transpose()?;
    Ok(map.into_iter().flatten())
}

fn stable(s: &str) -> bool { !s.trim().is_empty() }

impl<'a> Index<'a> {
    pub fn read(project: &'a str, paint: &'a Value) -> Result<Self,String> {
        if !stable(project) { return Err("缺少工程 ID".into()); }
        let mut index = Self {
            space: working_space(paint)?,
            layers: BTreeMap::new(),
            documents: BTreeMap::new(),
            assets: BTreeMap::new(),
            instances: BTreeMap::new(),
            projections: Vec::new(),
            bindings: &paint["surfaceBindings"],
        };
        index.stack(project, Scope::Main, paint)?;
        for (slot, stack) in entries(paint,"textureSets")? {
            if !stable(slot) { return Err("纹理集 ID 为空".into()); }
            index.stack(project, Scope::Texture(slot), stack)?;
        }
        for (id, doc) in entries(paint,"imageDocuments")? {
            if !stable(id) { return Err("文档 ID 为空".into()); }
            index.documents.insert(id,doc);
            index.stack(project, Scope::Document(id), doc)?;
        }
        for (id, meta) in entries(paint,"assets")? {
            index.assets.insert(id, Version::from_meta(meta));
        }
        index.relations()?;
        Ok(index)
    }

    fn stack(&mut self, project:&'a str, scope:Scope<'a>, stack:&'a Value) -> Result<(),String> {
        if !stack.is_object() { return Err(format!("{scope:?} 栈无效")); }
        let Some(raw) = stack.get("layers") else { return Ok(()); };
        for (pos, layer) in raw.as_array().ok_or_else(||format!("{scope:?} layers 无效"))?.iter().enumerate() {
            let id = layer["id"].as_str().filter(|s|stable(s))
                .ok_or_else(||format!("{scope:?} 第 {pos} 项缺少稳定 ID"))?;
            let key = Key {project, scope:scope.clone(), id};
            if self.layers.insert(key,layer).is_some() {
                return Err(format!("{scope:?} ID 冲突 {id}"));
            }
        }
        Ok(())
    }

    fn relations(&mut self) -> Result<(),String> {
        let mut candidates: BTreeMap<&str,Vec<Vec<Key>>> = BTreeMap::new();
        for (key,layer) in &self.layers {
            for asset in references(layer) {
                let version = self.assets.entry(asset).or_insert_with(||Version::from_meta(&Value::Null));
                if version.users.last()!=Some(key) { version.users.push(key.clone()); }
            }
            if matches!(key.scope, Scope::Document(_)) { continue; }
            if let Some(v) = layer.get("instanceId") {
                let id = v.as_str().filter(|s|stable(s)).ok_or_else(||format!("{key:?} 实例无效"))?;
                self.instances.entry(id).or_default().push(key.clone());
            }
            if layer["kind"]!="decal" || layer["image"].as_str().is_none() || layer["projector"].is_null() {
                continue;
            }
            crate::source_materials::check_decal(&layer["projector"])?;
            // Only expandSurface issues linked identities. Equal imports are independent.
            if !key.id.starts_with("surface-") { continue; }
            let groups = candidates.entry(key.id).or_default();
            if let Some(group) = groups.iter_mut().find(|group| {
                let other = self.layers[&group[0]];
                ["image","projector","instanceId","text","surfaceBinding"].iter()
                    .all(|&field|other[field]==layer[field])
            }) {
                group.push(key.clone());
            } else {
                groups.push(vec![key.clone()]);
            }
        }
        self.projections = candidates.into_values().flatten().filter(|g|g.len()>1).collect();
        Ok(())
    }

    pub fn logical_count(&self) -> usize {
        self.layers.len() - self.projections.iter().map(|g|g.len()-1).sum::<usize>()
    }

    pub fn parameters(&self, key:&Key<'a>) -> Option<Parameters<'a>> {
        let layer = *self.layers.get(key)?;
        let fields = layer.as_object()?.iter().filter(|(_,v)|!v.is_null())
            .map(|(k,v)|(k.as_str(),v)).collect();
        Some(Parameters {
            fields,
            raster_only: (layer["kind"]=="pixel" || layer["image"].is_string() || layer["asset"].is_string())
                && ["shape","text","path"].iter().all(|&k|layer[k].is_null()),
        })
    }

    /// Compare a proposed version before committing. Unknown dimensions are never treated as safe.
    pub fn downgrade(&self, original:&str, incoming:&Value) -> Result<bool,String> {
        let old = self.assets.get(original).ok_or("原稿不存在")?.size.ok_or("原稿尺寸未知")?;
        let new = dimensions(incoming).ok_or("候选尺寸未知")?;
        Ok(new.0<old.0 || new.1<old.1)
    }
}

fn references(layer:&Value) -> impl Iterator<Item=&str> {
    ["image","asset","mask"].into_iter().filter_map(|k|layer[k].as_str())
        .chain(["maskEffects","layerEffects"].into_iter().flat_map(|k|layer[k].as_array().into_iter().flatten())
            .filter_map(|e|e["asset"].as_str()))
        .chain(layer["maps"].as_object().into_iter().flatten().filter_map(|(_,v)|v.as_str()))
}

pub struct Parameters<'a> {
    /// Exact source fields, including mask strokes, styles, shape, text, warp and local overrides.
    pub fields: BTreeMap<&'a str,&'a Value>,
    pub raster_only: bool,
}

fn dimensions(meta:&Value) -> Option<(u64,u64)> {
    Some((meta["width"].as_u64().filter(|&n|n>0)?,meta["height"].as_u64().filter(|&n|n>0)?))
}

#[derive(Debug,PartialEq)]
pub struct Version<'a> {
    pub metadata: &'a Value,
    pub digest: Option<&'a str>,
    pub size: Option<(u64,u64)>,
    pub users: Vec<Key<'a>>,
}

impl<'a> Version<'a> {
    fn from_meta(metadata:&'a Value) -> Self {
        Self {metadata, digest:metadata["sha256"].as_str(), size:dimensions(metadata), users:vec![]}
    }
}

#[derive(Debug,PartialEq)]
pub enum Role { Original, Output, Proxy, Candidate }

/// The artwork-links sidecar supplies provenance. Scratch versions are explicitly labelled by the caller.
pub fn lineage(link:&Value) -> impl Iterator<Item=(Role,&str)> {
    [("source",Role::Original),("output",Role::Output)].into_iter()
        .filter_map(|(key,role)|link[key].as_str().map(|id|(role,id)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    pub(super) fn fixture() -> Value {
        let projected=json!({"id":"surface-stripe","kind":"decal","image":"a","projector":{
            "center":[0,0,0],"normal":[0,0,1],"up":[0,1,0],"size":1,"depth":1,"rotation":0,
            "guards":[[0,0,0,0.1]]}});
        json!({"assets":{"a":{"sha256":"a","width":2048,"height":2048}},
            "layers":[projected,{"id":"other","kind":"decal","image":"a","space":"uv","instanceId":"i"}],
            "textureSets":{"b":{"layers":[projected,{"id":"other","kind":"decal","space":"uv","image":"a"}]},
                "c":{"layers":[projected]}},
            "imageDocuments":{"d":{"colorSpace":"srgb","layers":[{"id":"other","asset":"a",
                "kind":"image","warp":{"steps":[]},"styles":[],"maskStrokes":[]}]}}})
    }

    #[test]
    fn identity() {
        let mut p=fixture();
        let before=serde_json::to_vec(&p).unwrap();
        let mut reordered=p.clone();
        reordered["layers"].as_array_mut().unwrap().reverse();
        fn read(p:&Value)->Index<'_> {Index::read("p",p).unwrap()}
        assert_eq!(read(&p),read(&reordered));
        assert_eq!(read(&p),read(&p));
        assert_eq!(before,serde_json::to_vec(&p).unwrap());
        p["layers"][1]["id"]=json!("surface-stripe");
        assert!(Index::read("p",&p).unwrap_err().contains("冲突"));
        p["layers"][1]["id"]=Value::Null;
        assert!(Index::read("p",&p).unwrap_err().contains("稳定 ID"));
    }

    #[test]
    fn versions() {
        let p=fixture();
        let index=Index::read("p",&p).unwrap();
        assert_eq!(index.assets["a"].users.len(),6);
        assert!(index.downgrade("a",&json!({"width":256,"height":256})).unwrap());
        assert!(!index.downgrade("a",&p["assets"]["a"]).unwrap());
        assert_eq!(lineage(&json!({"source":"a","output":"b"})).collect::<Vec<_>>(),
            vec![(Role::Original,"a"),(Role::Output,"b")]);
    }

    #[test]
    fn receivers() {
        let mut p=fixture();
        p["textureSets"]["b"]["layers"][0]["geometryMask"]=json!({"enabled":true,"exclude":true,"objects":[7]});
        let index=Index::read("p",&p).unwrap();
        assert_eq!(index.projections[0].len(),3);
        let mut independent = p.clone();
        independent["layers"][0]["id"]=json!("same");
        for slot in ["b","c"] { independent["textureSets"][slot]["layers"][0]["id"]=json!("same"); }
        assert!(Index::read("p",&independent).unwrap().projections.is_empty());
        assert_eq!(index.layers[&index.projections[0][1]]["geometryMask"]["objects"][0],7);
        p["layers"][0]["projector"]["depth"]=json!(2);
        assert_eq!(Index::read("p",&p).unwrap().projections[0].len(),2);
    }

    #[test]
    fn instances() {
        let mut p=fixture();
        assert_eq!(Index::read("p",&p).unwrap().instances["i"].len(),1);
        p["textureSets"]["b"]["layers"][1]["instanceId"]=json!("i");
        p["textureSets"]["b"]["layers"][1]["opacity"]=json!(0.4);
        let index=Index::read("p",&p).unwrap();
        assert_eq!(index.instances["i"].len(),2);
        assert_eq!(index.logical_count(),4);
        assert_eq!(index.layers[&index.instances["i"][1]]["opacity"],0.4);
    }

    #[test]
    fn parameters() {
        let mut p=fixture();
        p["imageDocuments"]["d"]["layers"].as_array_mut().unwrap().push(
            json!({"id":"path","shape":{"path":[1,2]},"text":{"value":"A"}}));
        let index=Index::read("p",&p).unwrap();
        let mut key=Key{project:"p",scope:Scope::Document("d"),id:"other"};
        let image=index.parameters(&key).unwrap();
        assert!(image.raster_only && image.fields.contains_key("warp") && image.fields.contains_key("maskStrokes"));
        key.id="path";
        let source=index.parameters(&key).unwrap();
        assert!(!source.raster_only);
        assert_eq!(source.fields["shape"]["path"][1],2);
        assert_eq!(source.fields["text"]["value"],"A");
    }
}


#[test]
fn hundred_and_reopen() {
    use serde_json::json;
    use std::fs;
    let layers = (0..100).map(|i|json!({"id":format!("d{i}"),"kind":"decal","image":"shared","space":"uv"})).collect::<Vec<_>>();
    let project = json!({"id":"synthetic","revision":8,"paint":{"layers":layers}});
    let bytes = serde_json::to_vec_pretty(&project).unwrap();
    let dir = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
    fs::create_dir(&dir).unwrap();
    let source = dir.join("old.json");
    let copy = dir.join("copy");
    fs::create_dir(&copy).unwrap();
    fs::write(&source,&bytes).unwrap();
    let expected = Index::read("synthetic",&project["paint"]).unwrap();
    assert_eq!(expected.logical_count(),100);
    for path in [&source,&copy.join("saved.json")] {
        if *path!=source { fs::rename(&source,path).unwrap(); }
        for _ in 0..2 {
            let doc:Value = serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
            assert_eq!(doc["revision"],8);
            assert_eq!(Index::read(doc["id"].as_str().unwrap(),&doc["paint"]).unwrap(),expected);
            assert_eq!(fs::read(path).unwrap(),bytes);
        }
    }
    fs::remove_file(copy.join("saved.json")).unwrap();
    fs::remove_dir(copy).unwrap();
    fs::remove_dir(dir).unwrap();
}

impl Role {
    /// Scratch images have no persistent asset ID. Bind the supplied bytes to a version.
    pub fn identify(&self, bytes:&[u8]) -> Result<Value,String> {
        use sha2::{Digest,Sha256};
        let reader = png::Decoder::new(std::io::Cursor::new(bytes)).read_info()
            .map_err(|e|e.to_string())?;
        let info = reader.info();
        Ok(serde_json::json!({"sha256":Sha256::digest(bytes).iter().map(|b|format!("{b:02x}")).collect::<String>(),
            "width":info.width,"height":info.height,"role":format!("{self:?}")}))
    }
}

#[test]
fn r07_png() {
    fn png(n:u32)->Vec<u8> {
        let mut bytes=vec![];
        {
            let enc=png::Encoder::new(&mut bytes,n,n);
            enc.write_header().unwrap().write_image_data(&vec![0;(n*n) as usize]).unwrap();
        }
        bytes
    }
    let master=Role::Original.identify(&png(2048)).unwrap();
    let small=png(256);
    let proxy=Role::Proxy.identify(&small).unwrap();
    let candidate=Role::Candidate.identify(&small).unwrap();
    assert_eq!(proxy["sha256"],candidate["sha256"]);
    assert_ne!(proxy["role"],candidate["role"]);
    let id=master["sha256"].as_str().unwrap();
    let paint=serde_json::json!({"assets":{(id):master},"layers":[{"id":"a","image":id},{"id":"b","image":id}]});
    let index=Index::read("synthetic",&paint).unwrap();
    assert!(index.downgrade(id,&candidate).unwrap());
    assert_eq!(index.assets[id].users.len(),2);
}

pub mod edit;
pub mod group;
pub mod contract;
pub mod admission;

#[cfg(test)]
mod copy_tests {
    use super::{*,edit::*};
    use serde_json::json;

    #[test]
    fn move_replace_undo() {
        let mut doc=json!({"id":"p","revision":3,"paint":tests::fixture()});
        doc["paint"]["assets"]["b"]=json!({"sha256":"b","width":256,"height":256});
        let key=Key{project:"p",scope:Scope::Main,id:"other"};
        let moved=propose(&doc,3,&key,Edit::MoveUv{x:0.2,y:0.3}).unwrap();
        let current=moved.preview().clone();
        assert_eq!(current["paint"]["layers"][1]["x"],0.2);
        let swap=|confirm_downgrade|Edit::Replace{image:"b",confirm_downgrade};
        assert!(propose(&current,3,&key,swap(true)).is_err());
        assert!(propose(&current,4,&key,swap(false)).is_err());
        let changed=propose(&current,4,&key,swap(true)).unwrap();
        let next=changed.preview().clone();
        assert_eq!(next["paint"]["assets"],doc["paint"]["assets"]);
        assert_eq!(next["paint"]["layers"][1]["image"],"b");
        assert_eq!(next["paint"]["textureSets"]["b"]["layers"][1]["image"],"a");
        assert_eq!(changed.undo(&next).unwrap()["paint"],current["paint"]);
        assert_eq!(moved.undo(&current).unwrap()["paint"],doc["paint"]);
    }

    #[test]
    fn locked_last_receiver() {
        let mut doc=json!({"id":"p","revision":7,"paint":tests::fixture()});
        let key=Key{project:"p",scope:Scope::Texture("b"),id:"surface-stripe"};
        let action=Edit::MoveProjection{center:[1.,2.,3.]};
        let change=propose(&doc,7,&key,action).unwrap();
        assert_eq!(change.recipients,3);
        let next=change.preview().clone();
        assert_eq!(next["revision"],8);
        let index=Index::read("p",&next["paint"]).unwrap();
        for k in &index.projections[0] {
            assert_eq!(index.layers[k]["projector"]["center"],json!([1.,2.,3.]));
        }
        assert_eq!(change.undo(&next).unwrap()["paint"],doc["paint"]);
        doc["paint"]["textureSets"]["c"]["layers"][0]["locked"]=json!(true);
        let before=doc.clone();
        assert!(propose(&doc,7,&key,action).unwrap_err().contains("锁定"));
        assert_eq!(doc,before);
    }
}

#[test]
fn projection_scale_and_takeover() {
    use edit::*;
    let doc=serde_json::json!({"id":"p","revision":3,"paint":tests::fixture()});
    let key=Key{project:"p",scope:Scope::Main,id:"surface-stripe"};
    let scale=Edit::ScaleProjection{size:2.};
    let change=propose(&doc,3,&key,scale).unwrap();
    let current=change.preview();
    let index=Index::read("p",&current["paint"]).unwrap();
    assert_eq!(change.recipients,3);
    for k in &index.projections[0] {
        assert_eq!(index.layers[k]["projector"]["depth"],2.);
    }
    assert!(propose(current,3,&key,scale).is_err());
    let large=propose(current,4,&key,Edit::ScaleProjection{size:40.}).unwrap();
    assert_eq!(large.preview()["paint"]["layers"][0]["projector"]["depth"],15.);
}

#[test]
#[ignore = "requires an explicit independent source directory"]
fn relocated_copy() {
    use std::fs;
    let root=std::env::var_os("CHROMOVE_TEST_SOURCE").unwrap();
    let id=uuid::Uuid::new_v4().to_string();
    let src=std::path::PathBuf::from(root).join(&id);
    let dst=std::env::temp_dir().join(&id);
    fs::create_dir(&src).unwrap();
    fs::create_dir(&dst).unwrap();
    let mut bytes=vec![];
    png::Encoder::new(&mut bytes,2,2).write_header().unwrap()
        .write_image_data(&[0,1,2,3]).unwrap();
    let meta=Role::Original.identify(&bytes).unwrap();
    let hash=meta["sha256"].as_str().unwrap();
    let mut p=tests::fixture();
    p["assets"]=serde_json::json!({(hash):meta});
    for slot in ["","b","c"] {
        let stack=if slot.is_empty(){&mut p}else{&mut p["textureSets"][slot]};
        for l in stack["layers"].as_array_mut().unwrap() { l["image"]=serde_json::json!(hash); }
    }
    p["imageDocuments"]["d"]["layers"][0]["asset"]=serde_json::json!(hash);
    fs::write(src.join("paint.json"),serde_json::to_vec(&p).unwrap()).unwrap();
    fs::write(src.join("original.png"),&bytes).unwrap();
    for name in ["paint.json","original.png"] {
        fs::copy(src.join(name),dst.join(name)).unwrap();
        fs::remove_file(src.join(name)).unwrap();
    }
    fs::remove_dir(src).unwrap();
    let saved:Value=serde_json::from_slice(&fs::read(dst.join("paint.json")).unwrap()).unwrap();
    let image=fs::read(dst.join("original.png")).unwrap();
    assert_eq!(Role::Original.identify(&image).unwrap(),meta);
    assert_eq!(Index::read("p",&saved),Index::read("p",&p));
    assert_eq!(image,bytes);
    fs::remove_file(dst.join("paint.json")).unwrap();
    fs::remove_file(dst.join("original.png")).unwrap();
    fs::remove_dir(dst).unwrap();
}
