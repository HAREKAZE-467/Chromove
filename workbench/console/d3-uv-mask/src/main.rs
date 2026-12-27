// SPDX-License-Identifier: GPL-3.0-only
//! Screen-space advisory mask. The authoritative owner check stays in D2.
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Deserialize;
use std::{collections::HashSet, io::{self, Read}, time::Instant};

type Triangle = [[f64; 2]; 3];
type Piece = [[f64; 3]; 3];
type Result<T> = std::result::Result<T, String>;
const MAX_INPUT: u64 = 160 * 1024 * 1024;

const MAX_WORK: u64 = 450_000_000;
const EPS: f64 = 1e-7;
const TILE: usize = 32;

#[derive(Deserialize)]
#[serde(rename_all="camelCase")]
struct Face {
    id: u64,
    #[serde(default)]
    group: usize,
    game_uv: Triangle,
    design_uv: Option<Triangle>,
    coverage: Option<Vec<Piece>>,
}

#[derive(Deserialize)]
#[serde(rename_all="camelCase")]
struct Input {
    width: usize,
    height: usize,
    side: usize,
    faces: Vec<Face>,
    art_png: Option<String>,
    #[serde(default)]
    omit_fully_shared: bool,
    padding: Option<usize>,
    tile_mode: Option<String>,
}

struct Stats {
    pixels: usize,
    degenerate: usize,
    skipped: usize,
    selected: usize,
    omitted_owners: Vec<u64>,
    risky_owners: Vec<u64>,
    group_masks: Vec<Vec<u8>>,
}

fn determinant([[a,b],[c,d],[e,f]]: &Triangle) -> f64 {
    (d-f)*(a-e)+(e-c)*(b-f)
}

struct Raster {
    p: Triangle,
    det: f64,
    x0: usize, x1: usize,
    y0: usize, y1: usize,
}
impl Raster {
    fn new(points:&Triangle, side:usize) -> Self {
        let p=points.map(|v| v.map(|a| a*side as f64));
        let min=|i:usize| p[0][i].min(p[1][i]).min(p[2][i]).floor() as usize;
        let max=|i:usize| ((p[0][i].max(p[1][i]).max(p[2][i]).ceil() as usize)+1).min(side);
        Self {p, det:determinant(&p), x0:min(0), x1:max(0), y0:min(1), y1:max(1)}
    }
    fn area(&self)->u64 { ((self.x1-self.x0)*(self.y1-self.y0)) as u64 }
    fn tiles(&self, pitch:usize, mut visit: impl FnMut(usize)->bool)->bool {
        for y in self.y0/TILE..self.y1.div_ceil(TILE) {
            for x in self.x0/TILE..self.x1.div_ceil(TILE) {
                if visit(y*pitch+x) {return true}
            }
        }
        false
    }
    fn scan(&self, side:usize, mut visit:impl FnMut(usize,[f64;3])) {
        let [[a,b],[c,d],[e,f]]=self.p;
        for y in self.y0..self.y1 {
            let dy=y as f64+0.5-f;
            for x in self.x0..self.x1 {
                let dx=x as f64+0.5-e;
                let u=((d-f)*dx+(e-c)*dy)/self.det;
                let v=((f-b)*dx+(a-e)*dy)/self.det;
                let w=1.0-u-v;
                if u>=-EPS && v>=-EPS && w>=-EPS {visit(y*side+x,[u,v,w]);}
            }
        }
    }
}

fn charge(left:&mut u64,n:u64)->Result<()> {
    *left=left.checked_sub(n).ok_or("UV 遮罩计算超出上限，请缩小选区")?;
    Ok(())
}
fn check_uv(t:&Triangle)->bool {
    t.iter().flatten().all(|v|(0.0..=1.0).contains(v))
}
fn piece_plane(p:&Piece)->Triangle {p.map(|[x,y,_]|[x,y])}
fn covered(p:&Piece,[x,y,_]:[f64;3])->bool{
    let t=piece_plane(p);
    let [[a,b],[c,d],[e,f]]=t;
    let det=determinant(&t);
    let u=((d-f)*(x-e)+(e-c)*(y-f))/det;
    let v=((f-b)*(x-e)+(a-e)*(y-f))/det;
    u>=-EPS && v>=-EPS && 1.0-u-v>=-EPS
}
fn validate(r:&Input)->Result<()> {
    if ![r.width,r.height,r.side].iter().all(|x|(1..=4096).contains(x)) || r.padding.unwrap_or(4)>32 {
        return Err("画布和贴图尺寸须在 1–4096，保护半径上限为 32".into());
    }
    if r.tile_mode.as_deref().unwrap_or("clip")!="clip" {return Err("暂不支持跨瓦片或重复 UV".into());}
    if r.faces.is_empty() {return Err("UV 所有者数量超出范围".into())}
    let mut ids=HashSet::with_capacity(r.faces.len());
    let mut any=false;
    for f in &r.faces {
        if f.group>3 {return Err("遮罩分组编号限 0–3".into())}
        if !ids.insert(f.id){return Err(format!("重复的 UV 所有者 {}",f.id))}
        if !check_uv(&f.game_uv) {return Err(format!("面 {} 的原 UV 越界，暂不支持跨瓦片或重复 UV",f.id))}
        if let Some(t)=&f.design_uv {
            any=true;
            if !check_uv(t) || determinant(t).abs()<1e-16 {
                return Err(format!("面 {} 的设计 UV 无效或已退化",f.id))
            }
            if let Some(pieces)=&f.coverage {
                if pieces.is_empty() || pieces.len()>1024 || pieces.iter().any(|p|
                    p.iter().any(|v| v.iter().any(|x| *x < -EPS || *x>1.0+EPS) || (v.iter().sum::<f64>()-1.0).abs()>1e-6)
                    || determinant(&piece_plane(p)).abs()<1e-16) {
                    return Err(format!("面 {} 的局部选区无效",f.id))
                }
            }
        }
    }
    if !any {return Err("缺少选中面".into())}
    Ok(())
}

// Selected pixels are marked before other owners. Never drop an owner inside
// a selected tile, even when only a corner of its bounding box is there.
fn calculate(r:&Input)->Result<(Stats,Vec<u8>)>{
    validate(r)?;
    let side=r.side;
    let mut budget=MAX_WORK;
    let pitch=side.div_ceil(TILE);
    let mut tiles=vec![false;pitch*pitch];
    // 0 = unrelated, 1 = single selected face, 2 = shared, 3 = already counted.
    let mut state=vec![0_u8;side*side];
    let mut s=Stats{pixels:0,degenerate:0,skipped:0,selected:0,omitted_owners:Vec::new(),risky_owners:Vec::new(),group_masks:Vec::new()};
    let mut queue=Vec::new();
    for f in r.faces.iter().filter(|f| f.design_uv.is_some()) {
        let tri=Raster::new(&f.game_uv,side);
        if tri.det.abs()<EPS {return Err(format!("选中面 {} 原 UV 退化，无法建立像素对应",f.id))}
        charge(&mut budget,tri.area())?;
        tri.scan(side,|i,_| state[i]=2.min(1+state[i]));
        tri.tiles(pitch,|i|{tiles[i]=true;false});
        queue.push((tri,f));
        s.selected+=1;
    }
    for f in r.faces.iter().filter(|f|f.design_uv.is_none()) {
        let tri=Raster::new(&f.game_uv,side);
        if tri.det.abs()<EPS {s.degenerate+=1;continue}
        charge(&mut budget,(tri.x1.div_ceil(TILE)-tri.x0/TILE) as u64 * (tri.y1.div_ceil(TILE)-tri.y0/TILE) as u64)?;
        if !tri.tiles(pitch,|i|tiles[i]) {s.skipped+=1;continue}
        charge(&mut budget,tri.area())?;
        tri.scan(side,|i,_| if state[i]==1 {state[i]=2});
    }
    // Padding is represented as a run of bits. Applying vertical padding
    // separately bounds work even if an entire 4K UV island is duplicated.
    let stride=r.width.div_ceil(8);
    let groups=queue.iter().map(|(_,f)| f.group).max().unwrap_or(0)+1;
    let mut masks=vec![vec![0u8;stride*r.height];groups];
    let radius=r.padding.unwrap_or(4);
    for (tri,f) in queue {
        let bits=&mut masks[f.group];
        let dst=f.design_uv.unwrap();
        let coverage=f.coverage.as_deref();
        let work=tri.area()*(1+coverage.map_or(0,|p|p.len() as u64));
        if r.omit_fully_shared {
            // Omitted faces still participate in ownership. Their shared texels
            // contribute to global risk, but never erase valid artwork beneath.
            charge(&mut budget,work)?;
            let mut hit=false;
            let mut exclusive=false;
            tri.scan(side,|i,w|{
                if exclusive || coverage.is_some_and(|a| !a.iter().any(|p|covered(p,w))) {return}
                hit=true;
                if state[i]<2 {exclusive=true;return}
                if state[i]==2 {s.pixels+=1;state[i]=3}
            });
            if hit && !exclusive {
                s.omitted_owners.push(f.id);
                s.risky_owners.push(f.id);
                continue;
            }
        }
        charge(&mut budget,work)?;
        let mut risky=false;
        tri.scan(side,|i,w|{
            if state[i]<2 || coverage.is_some_and(|a| !a.iter().any(|p|covered(p,w))) {return}
            if state[i]==2 {s.pixels+=1;state[i]=3}
            risky=true;
            let at=|k:usize,n:usize| (((dst[0][k]*w[0]+dst[1][k]*w[1]+dst[2][k]*w[2])*n as f64) as usize).min(n-1);
            let x=at(0,r.width);
            let offset=at(1,r.height)*stride;
            let lo=x.saturating_sub(radius);
            let hi=(x+radius).min(r.width-1);
            let a=offset+lo/8; let b=offset+hi/8;
            let left=0xffu8>>(lo%8);let right=0xffu8<<(7-hi%8);
            if a==b {bits[a]|=left&right} else {
                bits[a]|=left;bits[b]|=right;
                bits[a+1..b].fill(0xff);
            }
        });
        if risky {s.risky_owners.push(f.id)}
    }
    if s.pixels!=0 && radius!=0 {
      for bits in &mut masks {
        let mut out=vec![0u8;bits.len()];
        for (y,row) in bits.chunks_exact(stride).enumerate() {
            if row.iter().all(|v|*v==0) {continue}
            for j in y.saturating_sub(radius)..=(y+radius).min(r.height-1) {
                for (a,b) in out[j*stride..][..stride].iter_mut().zip(row) {*a|=*b;}
            }
        }
        *bits=out;
      }
    }
    if groups==1 {return Ok((s,masks.pop().unwrap()))}
    let mut union=vec![0u8;stride*r.height];
    for mask in &masks {
        for (dst,src) in union.iter_mut().zip(mask) { *dst|=*src; }
    }
    s.group_masks=masks;
    Ok((s,union))
}
fn encode(w:usize,h:usize,bits:&[u8])->Result<Vec<u8>> {
    let mut data=Vec::new();
    {
        let mut enc=png::Encoder::new(&mut data,w as u32,h as u32);
        enc.set_color(png::ColorType::Indexed);
        enc.set_depth(png::BitDepth::One);
        enc.set_palette(&[0,0,0,255,0,0][..]);
        enc.set_trns(&[0,255][..]);
        enc.set_compression(png::Compression::Fast);
        let mut png=enc.write_header().map_err(|e|e.to_string())?;
        png.write_image_data(bits).map_err(|e|e.to_string())?;
        png.finish().map_err(|e|e.to_string())?;
    }
    Ok(data)
}
fn decode_art(encoded:&str,w:usize,h:usize)->Result<Vec<u8>>{
    if encoded.len()>96*1024*1024 {return Err("艺术图 PNG 超过 72 MiB".into())}
    let bytes=STANDARD.decode(encoded).map_err(|_|"艺术图须为 base64 PNG")?;
    if bytes.get(0..8)!=Some(b"\x89PNG\r\n\x1a\n") || bytes.len()<33 || &bytes[12..16]!=b"IHDR" ||
        bytes[16..20]!=(w as u32).to_be_bytes() || bytes[20..24]!=(h as u32).to_be_bytes() ||
        bytes[24]!=8 || !matches!(bytes[25],2|6) {
        return Err("艺术图须与画布同尺寸，格式为 RGB8 或 RGBA8 PNG".into())
    }
    let mut decoder=png::Decoder::new_with_limits(io::Cursor::new(bytes),png::Limits{bytes:80*1024*1024});
    decoder.set_ignore_text_chunk(true);
    decoder.set_ignore_iccp_chunk(true);
    decoder.set_transformations(png::Transformations::EXPAND);
    let mut reader=decoder.read_info().map_err(|e|e.to_string())?;
    if reader.info().animation_control.is_some() {return Err("不支持动画 PNG".into())}
    let mut pixels=vec![0u8;w*h*4];
    let info=reader.next_frame(&mut pixels).map_err(|e|e.to_string())?;
    reader.finish().map_err(|e|e.to_string())?;
    if info.color_type==png::ColorType::Rgb {
        for i in (0..w*h).rev(){
            pixels.copy_within(3*i..3*i+3,4*i);
            pixels[4*i+3]=255;
        }
    }
    Ok(pixels)
}
fn guard_pixels(mut pixels:Vec<u8>,w:usize,h:usize,mask:&[u8])->Result<Vec<u8>>{
    for (y,row) in mask.chunks_exact(w.div_ceil(8)).enumerate(){
        for (b,&v) in row.iter().enumerate(){
            if v==0 {continue}
            for x in b*8..(b*8+8).min(w){
                if v & (0x80>>(x%8))!=0 {
                    let offset=4*(y*w+x);
                    pixels[offset..offset+4].fill(0)
                }
            }
        }
    }
    let mut data=Vec::new();
    {
        let mut enc=png::Encoder::new(&mut data,w as u32,h as u32);
        enc.set_color(png::ColorType::Rgba);
        enc.set_depth(png::BitDepth::Eight);
        enc.set_compression(png::Compression::Fast);
        let mut png=enc.write_header().map_err(|e|e.to_string())?;
        png.write_image_data(&pixels).map_err(|e|e.to_string())?;
        png.finish().map_err(|e|e.to_string())?;
    }
    Ok(data)
}
#[cfg(test)]
fn guarded_art(encoded:&str,w:usize,h:usize,mask:&[u8])->Result<Vec<u8>> {
    guard_pixels(decode_art(encoded,w,h)?,w,h,mask)
}

const MAX_OUTPUT:usize=110*1024*1024;
fn guard_layers(out:&mut serde_json::Value,art:&str,w:usize,h:usize,union:&[u8],groups:&[Vec<u8>])->Result<()> {
    // Measure the uncompressed JSON envelope before emitting anything. Base64
    // adds no escaped characters. Reserve key, punctuation and four pairs of quotes.
    let mut used=serde_json::to_vec(out).map_err(|e|e.to_string())?.len()+64;
    let mut encode_layer=|png:Vec<u8>| ->Result<serde_json::Value>{
        used+=png.len().div_ceil(3)*4;
        if used>=MAX_OUTPUT {return Err("分组避让图超过 110 MiB 输出上限，请减少分组或降低画布分辨率".into())}
        Ok(STANDARD.encode(png).into())
    };
    let pixels=decode_art(art,w,h)?;
    if groups.is_empty(){
        out["maskedPng"]=encode_layer(guard_pixels(pixels,w,h,union)?)?;
    }else{
        let mut layers=Vec::with_capacity(groups.len());
        for mask in groups {
            layers.push(encode_layer(guard_pixels(pixels.clone(),w,h,mask)?)?);
        }
        out["groupedPng"]=serde_json::Value::Array(layers);
    }
    Ok(())
}
mod worker;
fn run()->Result<()>{
    if std::env::args().nth(1).as_deref()==Some("--worker-v1"){worker::resident()}else{worker::once()}
}
fn main(){
    if let Err(e)=run(){eprintln!("{e}");std::process::exit(1)}
}
#[cfg(test)]
mod tests;
