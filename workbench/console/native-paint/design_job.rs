// SPDX-License-Identifier: GPL-3.0-only
//! Local, stateless binary jobs. The four-byte BE length covers only the JSON header.
use std::io::{Read, Write};
use serde::Deserialize;
use crate::design_pixels as pixels;

type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

#[derive(Deserialize)]
#[serde(tag="op", rename_all="kebab-case",deny_unknown_fields)]
enum Job {
    Loft { sections: Vec<[f64;5]>, segments: usize, count: usize, position:[f64;3], twist:f64 },
    Select {width:usize,height:usize,seed:usize,tolerance:f64,connected:bool},
    Repair {width:usize,height:usize},
    Material {width:usize,height:usize,flags:u32,strength:f64,flip_y:bool},
    Dds {width:usize,height:usize,verify:bool},
}

fn plane(input:&mut impl Read,len:usize)->Result<Vec<u8>>{
    let mut data=vec![0;len];
    input.read_exact(&mut data)?;
    Ok(data)
}
fn end(input:&mut impl Read)->Result<()>{
    if input.read(&mut [0])?!=0 {return Err("输入有多余数据".into());}
    Ok(())
}
fn pixels(w:usize,h:usize)->Result<usize>{
    if !(1..=4096).contains(&w)||!(1..=4096).contains(&h){return Err("图像尺寸无效".into());}
    Ok(w*h)
}

pub fn run(mut input:impl Read,mut output:impl Write)->Result<()>{
    let mut prefix=[0;4];
    input.read_exact(&mut prefix)?;
    let len=u32::from_be_bytes(prefix) as usize;
    if len>1024*1024 {return Err("计算参数过大".into());}
    let job=serde_json::from_slice::<Job>(&plane(&mut input,len)?)?;
    match job {
        Job::Loft{sections,segments,count,position,twist}=>{
            end(&mut input)?;
            let n=sections.len().saturating_sub(1).checked_mul(count)
                .and_then(|s|s.checked_add(1)).and_then(|r|r.checked_mul(segments))
                .filter(|&n|n<=1_000_000).ok_or("放样顶点过多")?;
            let mut points=vec![[0.;6];n];
            arachne_paint::loft::generate(&sections,segments,count,position,twist,&mut points)?;
            for v in points.iter().flatten(){output.write_all(&v.to_le_bytes())?;}
        }
        Job::Select{width,height,seed,tolerance,connected}=>{
            let n=pixels(width,height)?;
            if seed>=n || !(0.0..=255.0).contains(&tolerance){return Err("选区参数无效".into());}
            let src=plane(&mut input,4*n)?;
            end(&mut input)?;
            let mut mask=vec![0;n];
            pixels::select(&src,&mut mask,width,seed,tolerance,connected);
            output.write_all(&mask)?;
        }
        Job::Repair{width,height}=>{
            let n=pixels(width,height)?;
            let mut src=plane(&mut input,4*n)?;
            let mut mask=plane(&mut input,n)?;
            end(&mut input)?;
            if mask.iter().any(|&v|v>1){return Err("掩码只能包含零或一".into());}
            if !pixels::repair(&mut src,&mut mask,width){return Err("没有相邻的可见像素用于推断".into());}
            output.write_all(&src)?;
        }
        Job::Material{width,height,flags,strength,flip_y}=>{
            let n=pixels(width,height)?;
            if flags>=16 || strength.abs()>16. || (strength!=0. && flags&8==0){return Err("材质参数无效".into());}
            let stride=(flags&11).count_ones()+(flags&4);
            let mut base=plane(&mut input,4*n)?;
            let layers=plane(&mut input,n*stride as usize)?;
            end(&mut input)?;
            pixels::material(&mut base,&layers,width,flags,strength,flip_y);
            output.write_all(&base)?;
        }
        Job::Dds{width,height,verify}=>{
            let n=pixels(width,height)?;
            if !width.is_power_of_two()||!height.is_power_of_two(){return Err("DDS 需要二次幂尺寸".into());}
            let (mut w,mut h,mut len)=(width,height,4*n);
            while w>1 || h>1 {w=(w/2).max(1);h=(h/2).max(1);len+=4*w*h;}
            let src=plane(&mut input,4*n)?;
            let mut chain=if verify{plane(&mut input,len)?}else{vec![0;len]};
            end(&mut input)?;
            if !pixels::dds(&src,&mut chain,width,height,verify){return Err("DDS 数据不一致".into());}
            if verify {output.write_all(b"ok")?;}else{output.write_all(&chain)?;}
        }
    }
    output.flush()?;
    Ok(())
}
