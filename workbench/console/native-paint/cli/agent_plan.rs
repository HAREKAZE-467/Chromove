// SPDX-License-Identifier: GPL-3.0-only
//! Compile a bounded assistant operation to an existing workbench request.
//! No project paths, network, subprocesses or writes. The host resolves targets.
#[path="../workbench_plan.rs"]
mod workbench_plan;
use serde::Deserialize;
use serde_json::{json,Value};
use std::io::{Read,Error,ErrorKind};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Input {
    revision:u64,
    name:String,
    args:Value,
    slot: Option<String>,
    layer: Option<String>,
    anchor: Option<String>,
    parent: Option<String>,
    mask: Option<bool>,
    source: Option<String>,
    second: Option<String>,
    #[serde(default)]
    bindings:Vec<(u32,String)>,
    asset:Option<(u32,String)>,
}

fn invalid()->Error {Error::new(ErrorKind::InvalidData,"invalid workbench action")}
fn check(ok:bool)->Result<(),Error>{if ok{Ok(())}else{Err(invalid())}}
fn text<'a>(v:&'a Value,key:&str)->Result<&'a str,Error>{
    v[key].as_str().filter(|s|!s.is_empty()&&s.len()<=512&&!s.chars().any(char::is_control)).ok_or_else(invalid)
}
fn scalar(v:&Value,lo:f64,hi:f64)->Result<f64,Error>{
    v.as_f64().filter(|x|(lo..=hi).contains(x)).ok_or_else(invalid)
}
fn int(v:&Value,lo:u64,hi:u64)->Result<u64,Error>{
    v.as_u64().filter(|x|(lo..=hi).contains(x)).ok_or_else(invalid)
}
fn color(v:&Value,k:&str)->Result<String,Error>{
    let s=text(v,k)?;
    check(s.len()==7&&s.starts_with('#')&&s[1..].bytes().all(|b|b.is_ascii_hexdigit()))?;
    Ok(s.to_owned())
}
// One commands transaction has at most 128 edits including mask creation.
// Ordinary UV strokes use the non-path kernel budget in stroke_command.rs.
const STAMPS_PER_EDIT:usize=1024;
fn stamps(a:&Value,r:f64)->Result<Vec<[f64;2]>,Error>{
    let points=a["points"].as_array().ok_or_else(invalid)?;
    check(!points.is_empty())?;
    let mut out=Vec::new();
    for p in points{
        check(p.as_array().is_some_and(|t|t.len()==2))?;
        let q=[scalar(&p[0],0.,1.)?,scalar(&p[1],0.,1.)?];
        let [x,y]=out.last().copied().unwrap_or(q);
        let steps=(((x-q[0]).hypot(y-q[1])/(r*0.35)).ceil() as usize).max(1);
        if out.len()+steps>128*STAMPS_PER_EDIT {
            return Err(Error::new(ErrorKind::InvalidData,"stroke exceeds transaction capacity; split the path"));
        }
        for i in 1..=steps{
            let t=i as f64/steps as f64;
            out.push([x+(q[0]-x)*t,y+(q[1]-y)*t]);
        }
    }
    Ok(out)
}
fn plan(q:Input)->Result<Value,Error>{
    if matches!(q.name.as_str(),"chromove_transform"|"chromove_paint"|"chromove_decal"){
        check(q.slot.is_none() && q.layer.is_none() && q.anchor.is_none() && q.parent.is_none()
            && q.mask.is_none() && q.source.is_none() && q.second.is_none())?;
        let mut result=workbench_plan::compile(&q.name,q.args,&q.bindings,q.asset.as_ref()).ok_or_else(invalid)?;
        result["revision"]=json!(q.revision);
        return Ok(result);
    }
    check(q.bindings.is_empty() && q.asset.is_none())?;
    let a=&q.args;
    let output=|route:&str,body:Value|Ok(json!({"revision":q.revision,"route":route,"body":body}));
    let bind=|value:&Option<String>|value.clone().filter(|s|!s.is_empty()).ok_or_else(invalid);
    let commands=|edits:Vec<Value>|{
        let name=bind(&q.slot)?;
        let operations:Vec<_>=edits.into_iter().map(|edit|json!({"op":"textureSet","name":name,"edit":edit})).collect();
        output("commands",json!({"operations":operations}))
    };
    match q.name.as_str(){
        "chromove_component"=>{
            let action=text(a,"operation")?;
            check(matches!(action,"create"|"copy"|"reset"|"detach"))?;
            int(&a["layer"],0,63)?;
            let op=json!({"op":"component","action":action,"id":bind(&q.layer)?});
            output("commands",json!({"operations":[op]}))
        }
        "chromove_save_plan"=>{
            let action=text(a,"operation")?;
            let name=text(a,"label")?.trim();
            check(matches!(action,"snapshot"|"branch")&&!name.is_empty()&&name.encode_utf16().count()<=64)?;
            let op=json!({"op":"version","action":action,"name":name});
            output("commands",json!({"operations":[op]}))
        }
        "chromove_plan"|"chromove_copy_layer"=>{
            int(&a["plan"],0,31)?;
            let mut op=json!({"op":"version","id":bind(&q.source)?});
            if q.name=="chromove_copy_layer" {
                int(&a["layer"],0,63)?;
                op["action"]=json!("copy");
                op["layerId"]=json!(bind(&q.layer)?);
            }else{
                let action=text(a,"operation")?;
                check(matches!(action,"open"|"delete"))?;
                op["action"]=json!(action);
            }
            output("commands",json!({"operations":[op]}))
        }
        "chromove_edit_mesh"=>{
            let kind=text(a,"operation")?;
            let mut op=json!({"type":kind,"node":int(&a["node"],0,u32::MAX as u64)?,"primitive":int(&a["primitive"],0,u32::MAX as u64)?});
            let selection=a["selection"].as_array().ok_or_else(invalid)?;
            check(!selection.is_empty())?;
            for x in selection {int(x,0,u32::MAX as u64)?;}
            if kind!="loop"{op["mm"]=json!(scalar(&a["mm"],-10000.,10000.)?);}
            match kind{
                "inset"|"extrude"=>op["triangles"]=json!(selection),
                "weld"=>{check(selection.len()>=2)?;op["vertices"]=json!(selection);}
                "bevel"|"loop"=>{
                    check(selection.len()==2&&selection[0]!=selection[1])?;
                    op["edge"]=json!(selection);
                    if kind=="loop"{op["factor"]=json!(scalar(&a["factor"],0.001,0.999)?);}
                    else{op["segments"]=json!(int(&a["segments"],1,u32::MAX as u64)?);}
                }
                _=>return Err(invalid())
            }
            output("mesh-edit",json!({"operation":op}))
        }
        "chromove_uv"=>{
            let method=text(a,"method")?;
            check(matches!(method,"unwrap"|"pack"))?;
            output("mesh-edit",json!({"operation":{"type":"uvAtlas","method":method,"material":bind(&q.slot)?,
                "angle":scalar(&a["angle"],1.,179.)?,"rotate":a["rotate"].as_bool().ok_or_else(invalid)?,
                "margin":int(&a["margin"],1,128)?}}))
        }
        "chromove_stack"=>{
            let action=text(a,"operation")?;
            let edit=match action{
                "paint"|"group"=>json!({"op":"add","kind":action,"patch":{"name":text(a,"label")?}}),
                "duplicate"|"remove"=>json!({"op":action,"id":bind(&q.layer)?}),
                "rename"=>json!({"op":"update","id":bind(&q.layer)?,"patch":{"name":text(a,"label")?}}),
                "above"|"below"=>json!({"op":"arrange","id":bind(&q.layer)?,"parentId":q.parent,"anchorId":bind(&q.anchor)?,"placement":action}),
                "inside"=>json!({"op":"arrange","id":bind(&q.layer)?,"parentId":bind(&q.anchor)?,"placement":"above"}),
                _=>return Err(invalid())
            };
            commands(vec![edit])
        }
        "chromove_brush"=>{
            let id=bind(&q.layer)?;
            let radius=scalar(&a["radius"],0.0001,0.125)?;
            let samples=stamps(a,radius)?;
            let mut stroke=json!({"uv":true,"radius":radius,
                "hardness":scalar(&a["hardness"],0.,1.)?,"opacity":scalar(&a["opacity"],0.,1.)?});
            let mut edits=vec![];
            let mode=text(a,"mode")?;
            let target=match mode{
                "paint"|"erase"=>{
                    stroke["erase"]=json!(mode=="erase");
                    stroke["values"]=json!({"color":color(a,"color")?,"metallic":0,"roughness":0.5});
                    stroke["channels"]=json!({"color":true,"metallic":false,"roughness":false});
                    "material"
                }
                "hide"|"reveal"=>{
                    if q.mask!=Some(true){edits.push(json!({"op":"update","id":id,"patch":{"maskEnabled":true}}));}
                    stroke["value"]=json!(if mode=="hide"{0}else{1});
                    "mask"
                }
                _=>return Err(invalid())
            };
            check(samples.len()<=(128-edits.len())*STAMPS_PER_EDIT)?;
            // Sample once before splitting so boundaries never double-stamp.
            for chunk in samples.chunks(STAMPS_PER_EDIT){
                stroke["stamps"]=json!(chunk);
                edits.push(json!({"op":"stroke","id":id,"target":target,"stroke":stroke}));
            }
            commands(edits)
        }
        "chromove_poster"=>{
            let template=text(a,"template")?;
            check(matches!(template,"poster"|"product"|"compare"|"card"))?;
            let formats=a["formats"].as_array().ok_or_else(invalid)?;
            check(!formats.is_empty()&&formats.len()<=3&&formats.iter().all(|v|matches!(v.as_str(),Some("wide"|"tall"|"square"))))?;
            output("artboards",json!({"template":template,"source":bind(&q.source)?,"second":bind(&q.second)?,
                "title":text(a,"title")?,"subtitle":text(a,"subtitle")?,"formats":formats,
                "alignment":"left","fit":"contain","background":color(a,"background")?,"accent":color(a,"accent")?,
                "artwork":false,"independent":false,"transparent":false}))
        }
        "chromove_project"=>match text(a,"operation")?{
            "copy"=>output("save-copy",json!({"name":text(a,"label")?})),
            "undo"|"redo"=>output(text(a,"operation")?,json!({"steps":1})),
            "backup"=>output("backup",json!({})),
            _=>Err(invalid())
        },
        "chromove_deliver"=>match text(a,"kind")?{
            "glb"=>output("export-glb",json!({})),
            "textures"=>output("export-textures",json!({})),
            "render"=>output("render",json!({"settings":{"width":int(&a["width"],256,4096)?,"height":int(&a["height"],256,4096)?,
                "samples":int(&a["samples"],1,128)?,"transparent":true}})),
            _=>Err(invalid())
        },
        _=>Err(invalid())
    }
}
pub fn read(r:impl Read)->Result<Value,Error>{
    let mut bytes=vec![];
    r.take(4*1024*1024+1).read_to_end(&mut bytes)?;
    check(bytes.len()<=4*1024*1024)?;
    plan(serde_json::from_slice(&bytes)?)
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn stroke_limits_and_endpoints(){
        let p=json!({"points":[[0,0],[1,0]]});
        assert!(stamps(&p,0.0001).unwrap().len()>8192);
        let result=stamps(&p,0.1).unwrap();
        let v=result;
        assert_eq!(v.len(),30);
        assert_eq!(v.last().unwrap(),&[1.0,0.0]);
    }
    #[test]
    fn long_path_is_atomic_and_lossless(){
        let pts:Vec<_>=(0..169).map(|i|json!([0.02+i as f64*0.96/168.,0.656+0.025*(i as f64*std::f64::consts::PI/3.).cos()])).collect();
        let args=json!({"points":pts,"radius":0.002,"mode":"hide","opacity":0.5,"hardness":0.95});
        let expected=stamps(&args,0.002).unwrap();
        assert_eq!(expected.len(),4313);
        let p=plan(serde_json::from_value(json!({"revision":40,"name":"chromove_brush","args":args,
            "slot":"s","layer":"l","mask":false})).unwrap()).unwrap();
        let ops=p["body"]["operations"].as_array().unwrap();
        assert_eq!(ops.len(),6);
        let mut all=vec![];
        for op in &ops[1..]{
            let a=op["edit"]["stroke"]["stamps"].as_array().unwrap();
            assert!(a.len()<=1024);
            all.extend(a.iter().cloned());
        }
        assert_eq!(json!(all),json!(expected));
    }
    #[test]
    fn no_raw_commands(){
        for b in [r#"{"name":"raw","args":{},"revision":1}"#,r#"{"name":"chromove_project","args":{"operation":"backup"},"revision":1,"path":"x"}"#]{
            assert!(read(b.as_bytes()).is_err());
        }
    }
}
