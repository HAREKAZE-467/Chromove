//! Inventory of references in the current working revision. Does not authorize deletion.
use super::{address,Index};
use crate::design_index::lineage;
use serde_json::{json,Value};

fn walk(value:&Value,id:&str,path:&mut Vec<String>,paths:&mut Vec<Vec<String>>){
    match value {
        Value::String(s) if s==id => paths.push(path.clone()),
        Value::Object(map) => for (field,child) in map {
            // Asset metadata is not a use of itself.
            if path.is_empty() && field=="assets" {continue}
            path.push(field.clone());
            walk(child,id,path,paths);
            path.pop();
        },
        Value::Array(items) => for (i,item) in items.iter().enumerate(){
            path.push(i.to_string());
            walk(item,id,path,paths);
            path.pop();
        },
        _=>{}
    }
}

pub(super) fn report(doc:&Value,id:&str)->Result<Value,String>{
    if !crate::file_hash::valid_sha256(id){return Err("无效素材标识".into())}
    let project=doc["id"].as_str().ok_or("工程 ID 无效")?;
    let paint=&doc["paint"];
    let index=Index::read(project,paint)?;
    let version=index.assets.get(id).ok_or("素材未登记")?;
    let mut paths=Vec::new();
    walk(paint,id,&mut vec![],&mut paths);
    let mut versions=vec![];
    for link in doc["links"].as_array().into_iter().flatten(){
        for (role,digest) in lineage(link){
            if digest!=id {continue}
            let downgrade=link["source"].as_str().zip(link["output"].as_str())
                .and_then(|(source,output)|index.downgrade(source,index.assets.get(output)?.metadata).ok());
            versions.push(json!({"document":link["documentId"],"role":format!("{role:?}"),
                "source":link["source"],"output":link["output"],"downgrade":downgrade}));
        }
    }
    Ok(json!({"project":project,"revision":doc["revision"],"asset":id,"size":version.size,
        "digest":version.digest,"users":version.users.iter().map(address).collect::<Vec<_>>(),
        "references":paths,"versions":versions,"storage":"embedded","scope":"currentRevision"}))
}

#[test]
fn provenance_and_nested_references(){
    let a="a".repeat(64);
    let b="b".repeat(64);
    let doc=json!({"id":"project","revision":3,"paint":{"assets":{
        (&a):{"sha256":a,"width":2048,"height":2048},(&b):{"sha256":b,"width":256,"height":256}},
        "layers":[{"id":"l","image":a,"maps":{"color":a}}],
        "materialGraph":{"nodes":[{"params":{"asset":a}}]}},
        "links":[{"documentId":"art","source":a,"output":b}]});
    let result=report(&doc,&a).unwrap();
    assert_eq!(result["users"].as_array().unwrap().len(),1);
    assert_eq!(result["references"].as_array().unwrap().len(),3);
    assert_eq!(result["versions"][0]["role"],"Original");
    assert_eq!(result["versions"][0]["downgrade"],true);
    assert_eq!(report(&doc,&b).unwrap()["versions"][0]["role"],"Output");
    assert!(report(&doc,"../missing").is_err());
}
