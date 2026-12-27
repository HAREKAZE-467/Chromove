// SPDX-License-Identifier: GPL-3.0-only
//! Private, sequential and local transport. No paths, sockets or persistence.
//! A zero geometry length reuses the immediately preceding successful geometry.
use super::*;
use std::io::Write;
use std::time::Duration;

struct Cache {
    width: usize,
    height: usize,
    stats: Stats,
    bits: Vec<u8>,
    mask: String,
    payload_bytes: usize,
}

impl Cache {
    fn prepare(r: Input, payload_bytes: usize) -> Result<Self> {
        let (stats, bits) = calculate(&r)?;
        let mask = STANDARD.encode(encode(r.width, r.height, &bits)?);
        Ok(Self { width:r.width, height:r.height, stats, bits, mask, payload_bytes })
    }
    fn answer(&self, art: Option<&str>, parse: Duration, compute: Duration, hit: bool) -> Result<Vec<u8>> {
        let stats = &self.stats;
        let mut out = serde_json::json!({
            "width":self.width,"height":self.height,"riskPixels":stats.pixels,
            "riskyOwners":stats.risky_owners,"omittedOwners":stats.omitted_owners,
            "selectedFaces":stats.selected,"degenerateOwners":stats.degenerate,"prunedOwners":stats.skipped,
            "parseUs":parse.as_micros(),"computeUs":compute.as_micros(),"maskPng":self.mask,
            "cachedGeometry":hit
        });
        if let Some(art) = art {
            guard_layers(&mut out,art,self.width,self.height,&self.bits,&stats.group_masks)?;
        }
        let bytes=serde_json::to_vec(&out).map_err(|e|e.to_string())?;
        if bytes.len()>MAX_OUTPUT {return Err("UV 响应超过上限".into());}
        Ok(bytes)
    }
}

pub fn once()->Result<()> {
    let mut bytes=Vec::new();
    io::stdin().lock().take(MAX_INPUT+1).read_to_end(&mut bytes).map_err(|e|e.to_string())?;
    if bytes.len() as u64>MAX_INPUT {return Err("UV 风险输入超过 160 MiB".into())}
    let start=Instant::now();
    let mut r:Input=serde_json::from_slice(&bytes).map_err(|e|format!("UV 输入无效: {e}"))?;
    drop(bytes);
    let art=r.art_png.take();
    let parse=start.elapsed();
    let t=Instant::now();
    let cache=Cache::prepare(r,0)?;
    let output=cache.answer(art.as_deref(),parse,t.elapsed(),false)?;
    io::stdout().lock().write_all(&output).map_err(|e|e.to_string())
}

const ROW:usize=56;
fn read_payload(reader:&mut impl Read, n:usize) -> Result<Vec<u8>>{
    let mut bytes=vec![0;n];
    reader.read_exact(&mut bytes).map_err(|e|e.to_string())?;
    Ok(bytes)
}
fn prepare_input(meta:&[u8], rows:&[u8])->Result<Input>{
    let mut r:Input=serde_json::from_slice(meta).map_err(|e|format!("UV 输入无效: {e}"))?;
    if r.art_png.is_some() || rows.len()%ROW!=0 {
        return Err("UV 分帧所有者数量或数据无效".into());
    }
    r.faces.try_reserve(rows.len()/ROW).map_err(|_| "UV 数据内存不足".to_string())?;
    for b in rows.chunks_exact(ROW){
        let mut game_uv=[[0.0;2];3];
        for (v,bytes) in game_uv.iter_mut().flatten().zip(b[8..].chunks_exact(8)){
            *v=f64::from_le_bytes(bytes.try_into().unwrap());
        }
        r.faces.push(Face{id:u64::from_le_bytes(b[..8].try_into().unwrap()),group:0,game_uv,design_uv:None,coverage:None});
    }
    Ok(r)
}

fn serve(mut reader:impl Read, mut writer:impl Write)->Result<()> {
    let mut slot:Option<Cache>=None;
    loop {
        let mut header=[0u8;12];
        if reader.read(&mut header[..1]).map_err(|e|e.to_string())?==0 {return Ok(())}
        reader.read_exact(&mut header[1..]).map_err(|e|e.to_string())?;
        let [meta_len,row_count,art_len]=[0,4,8].map(|i|u32::from_le_bytes(header[i..i+4].try_into().unwrap()) as usize);
        if art_len>96*1024*1024 || meta_len+row_count*ROW+art_len>MAX_INPUT as usize
            || (meta_len==0 && row_count!=0) {
            return Err("UV 分帧大小无效".into());
        }
        let mut parse=Duration::ZERO;
        let mut compute=Duration::ZERO;
        if meta_len!=0 {
            drop(slot.take());
            let meta=read_payload(&mut reader,meta_len)?;
            let rows=read_payload(&mut reader,row_count*ROW)?;
            let start=Instant::now();
            let geometry=prepare_input(&meta,&rows)?;
            drop((rows,meta));
            parse=start.elapsed();
            let t=Instant::now();
            slot=Some(Cache::prepare(geometry,meta_len+row_count*ROW)?);
            compute=t.elapsed();
        }
        let cache=slot.as_ref().ok_or("UV 缓存未初始化")?;
        if cache.payload_bytes+art_len>MAX_INPUT as usize {return Err("UV 风险输入超过 160 MiB".into())}
        let art=read_payload(&mut reader,art_len)?;
        let art=if art.is_empty(){None}else{Some(std::str::from_utf8(&art).map_err(|e|e.to_string())?)};
        let answer=cache.answer(art,parse,compute,meta_len==0)?;
        writer.write_all(&(answer.len() as u32).to_le_bytes()).map_err(|e|e.to_string())?;
        writer.write_all(&answer).map_err(|e|e.to_string())?;
        writer.flush().map_err(|e|e.to_string())?;
    }
}
pub fn resident()->Result<()> {serve(io::stdin().lock(),io::stdout().lock())}

#[cfg(test)]
mod tests{
    use super::*;
    fn request()->Vec<u8>{
        let meta=br#"{"width":2,"height":2,"side":2,"faces":[{"id":1,"gameUv":[[0,0],[1,0],[0,1]],"designUv":[[0,0],[1,0],[0,1]]}]}"#;
        let mut bytes=(meta.len() as u32).to_le_bytes().to_vec();
        bytes.extend_from_slice(&[1,0,0,0,0,0,0,0]);
        bytes.extend_from_slice(meta);
        bytes.extend_from_slice(&2u64.to_le_bytes());
        for x in [0f64,0.,1.,0.,0.,1.] {bytes.extend_from_slice(&x.to_le_bytes())}
        bytes
    }
    #[test]fn serial_framing_and_owner_preservation(){
        let mut req=request();req.extend_from_slice(&[0;12]);req.extend_from_slice(&request());
        let mut out=Vec::new();
        serve(&req[..],&mut out).unwrap();
        let mut cursor=io::Cursor::new(out);
        for hit in [false,true,false]{
            let n=u32::from_le_bytes(read_payload(&mut cursor,4).unwrap().try_into().unwrap());
            let val:serde_json::Value=serde_json::from_slice(&read_payload(&mut cursor,n as usize).unwrap()).unwrap();
            assert_eq!(val["cachedGeometry"],hit);assert_eq!(val["riskPixels"],3);
        }
    }
    #[test]fn no_stale_cold_miss_or_truncated_request(){
        for req in [vec![0;12],vec![255;12],vec![1],request()[..90].to_vec()] {
            let mut out=Vec::new();
            assert!(serve(&req[..],&mut out).is_err());assert!(out.is_empty());
        }
    }
    #[test]fn reject_duplicate_and_nan_owner(){
        for start in [1u64.to_le_bytes(), f64::NAN.to_le_bytes()] {
            let mut req=request();let n=req.len();let i=if start[0]==1{n-56}else{n-48};
            req[i..i+8].copy_from_slice(&start);
            assert!(serve(&req[..],Vec::new()).is_err());
        }
    }
}
