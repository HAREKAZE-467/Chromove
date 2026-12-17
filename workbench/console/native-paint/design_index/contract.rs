//! Read-only bridge for the workbench. No file paths or edits are accepted by the query.
use super::{Index,Key,Scope};
use serde_json::{json,Value};
use std::io::{Read,Write};
use sha2::{Digest,Sha256};

mod references;
fn address(key:&Key<'_>)->Value {
    let (scope,name)=match key.scope {
        Scope::Main=>("main",None),
        Scope::Texture(s)=>("texture",Some(s)),
        Scope::Document(s)=>("document",Some(s))
    };
    json!({"project":key.project,"scope":scope,"name":name,"id":key.id})
}

// Mirror unifyProjectImageColors on an owned view. Preserve the authored
// composition space of legacy documents even when their display space changes.
fn normalized(paint:&Value,space:&str)->Value {
    let mut view=paint.clone();
    view["workingColorSpace"]=json!(space);
    if let Some(docs)=view.get_mut("imageDocuments").and_then(Value::as_object_mut) {
        for doc in docs.values_mut(){
            if doc["colorSpace"]=="linear" || doc["colorSpace"]==space {continue}
            if doc["compositionColorSpace"].is_null() {
                doc["compositionColorSpace"]=doc["colorSpace"].clone();
            }
            if doc["compositionColorSpace"]==space {
                doc.as_object_mut().unwrap().remove("compositionColorSpace");
            }
            doc["colorSpace"]=json!(space);
        }
    }
    view
}

pub fn query(doc:&Value)->Result<Value,String>{
    let project=doc["id"].as_str().ok_or("工程 ID 无效")?;
    let paint=&doc["paint"];
    let index=Index::read(project,paint)?;
    let view=normalized(paint,&index.space);
    let digest=crate::file_hash::digest_hex(Sha256::digest(serde_json::to_vec(&view).map_err(|e|e.to_string())?));
    let layers=index.layers.iter().map(|(key,layer)|{
        let params=index.parameters(key).unwrap();
        json!({"key":address(key),"kind":layer["kind"],"rasterOnly":params.raster_only,
            "sources":params.fields.keys().collect::<Vec<_>>(),"image":layer["image"],
            "instanceId":layer["instanceId"],"surfaceBinding":layer["surfaceBinding"],
            "geometryMask":layer["geometryMask"],"projector":layer["projector"]})
    }).collect::<Vec<_>>();
    let group=|keys:&Vec<Key<'_>>|keys.iter().map(address).collect::<Vec<_>>();
    let assets=index.assets.iter().map(|(id,v)|json!({"id":id,"size":v.size,"digest":v.digest,
        "missingMetadata":v.metadata.is_null(),"users":group(&v.users)})).collect::<Vec<_>>();
    Ok(json!({"project":project,"revision":doc["revision"],"workingColorSpace":index.space,
        "semanticSha256":digest,"logicalCount":index.logical_count(),"layers":layers,
        "assets":assets,"projections":index.projections.iter().map(group).collect::<Vec<_>>(),
        "instances":index.instances.iter().map(|(id,keys)|(*id,group(keys))).collect::<std::collections::BTreeMap<_,_>>()}))
}

pub fn run(input:impl Read,output:impl Write)->Result<(),Box<dyn std::error::Error>> {
    let doc:Value=serde_json::from_reader(input)?;
    let reply=if let Some(asset)=doc.get("assetId"){
        references::report(&doc,asset.as_str().ok_or("无效素材标识")?)?
    } else {query(&doc)?};
    serde_json::to_writer(output,&reply)?;
    Ok(())
}

#[test]
fn implicit_color_is_semantically_equal(){
    let original=json!({"id":"p","revision":0,"paint":{"imageDocuments":{"a":{"colorSpace":"srgb"},"b":{"colorSpace":"display-p3"}}}});
    let mut explicit=original.clone();
    explicit["paint"]["workingColorSpace"]=json!("display-p3");
    explicit["paint"]["imageDocuments"]["a"]=json!({"colorSpace":"display-p3","compositionColorSpace":"srgb"});
    assert_ne!(original,explicit);
    assert_eq!(query(&original),query(&explicit));
    assert_eq!(query(&original).unwrap()["workingColorSpace"],"display-p3");
    assert!(original["paint"].get("workingColorSpace").is_none());
}
