// SPDX-License-Identifier: GPL-3.0-only
//! One scan per visible material. Edges survive chunk and mesh boundaries.
use std::collections::{BTreeSet, HashMap};
use serde_json::{json, Value};
type Point = [i64;3];
type Uv = [f64;2];
type Vec3 = [f64;3];
type Edge = (Point,Point);
#[derive(Clone, Copy, PartialEq)]
struct Side { a:Uv, b:Uv, inside:Uv }
impl Side {
 fn center(&self)->Uv {std::array::from_fn(|i|(self.a[i]+self.b[i])*0.5)}
}
fn sub(a:Vec3,b:Vec3)->Vec3{std::array::from_fn(|i|a[i]-b[i])}
fn dot(a:Vec3,b:Vec3)->f64{(0..3).map(|i| a[i]*b[i]).sum()}
fn values<const N:usize>(row:&[u8])->[f64;N]{
 std::array::from_fn(|i|f64::from_le_bytes(row[i*8..i*8+8].try_into().unwrap()))
}
const LABELS:[&str;4]=["接缝色差风险","UV 边缘漏色风险 · 请检查补边","接缝金属度或粗糙度差异","投射深度覆盖背面 · 请核对"];
pub struct Scan {
 size:usize,pixels:Vec<u8>,decals:Vec<[f64;8]>,count:usize,
 edges:HashMap<Edge,Side>,extra:HashMap<Edge,Vec<Side>>,
 issues:BTreeSet<(u8,u64,u64)>,
}
impl Scan {
 // Header: u32 side, u32 projector count, 8 doubles per projector, PBR15.
 pub fn new(data:&[u8])->Option<Self>{
   let size=u32::from_le_bytes(data.get(..4)?.try_into().ok()?) as usize;
   let n=u32::from_le_bytes(data.get(4..8)?.try_into().ok()?) as usize;
   let start=n.checked_mul(64)?.checked_add(8)?;
   let pixels=data.get(start..)?;
   if size==0||size.checked_mul(size)?.checked_mul(15)?!=pixels.len(){return None}
   let decals=data[8..start].chunks_exact(64).map(values).collect();
   Some(Self{size,pixels:pixels.to_vec(),decals,count:0,edges:HashMap::new(),extra:HashMap::new(),issues:BTreeSet::new()})
 }
 fn sample(&self,s:Side)->Option<([u8;5],bool)>{
   let p=s.center().map(|x|x*self.size as f64);
   let d:Uv=std::array::from_fn(|i|s.inside[i]*self.size as f64-p[i]);
   let step=0.4f64.min(1.25/d[0].hypot(d[1]).max(0.01));
   let q:Uv=std::array::from_fn(|i|(p[i]+step*d[i]).floor());
   if q.iter().any(|&x|x<0.||x>=self.size as f64){return None}
   let index=(q[1] as usize*self.size+q[0] as usize)*15;
   if self.pixels[index+5]&3==0{return None}
   let inside:[u8;5]=self.pixels[index..index+5].try_into().unwrap();
   let [x,y]=p.map(|v|v-0.5);
   let mut exposure=0.;
   for i in [x.floor(),x.floor()+1.] { for j in [y.floor(),y.floor()+1.] {
      if i<0.||j<0.||i>=self.size as f64||j>=self.size as f64{continue}
      let k=(j as usize*self.size+i as usize)*15;
      if self.pixels[k+5]&3==0{
        let contrast=(0..3).map(|c|inside[c].abs_diff(self.pixels[k+c])).max().unwrap();
        exposure+=contrast as f64*(1.-(i-x).abs())*(1.-(j-y).abs());
      }
   }}
   Some((inside,exposure>24.))
 }
 fn compare(&mut self,a:Side,b:Side){
   if a.a==b.a&&a.b==b.b{return}
   let (Some((l,lg)),Some((r,rg)))=(self.sample(a),self.sample(b)) else{return};
   let pos=if a.center()<b.center(){a.center()}else{b.center()};
   if (0..3).any(|i|l[i].abs_diff(r[i])>64){self.add(0,pos)}
   else if lg||rg{self.add(1,pos)}
   if (3..5).any(|i|l[i].abs_diff(r[i])>64){self.add(2,pos)}
 }
 fn add(&mut self,kind:u8,uv:Uv){
    self.issues.insert((kind,uv[0].to_bits(),uv[1].to_bits()));
 }
 pub fn push(&mut self,bytes:&[u8])->bool{
   if bytes.len()%120!=0{return false}
   for row in bytes.chunks_exact(120){
     let v=values::<15>(row);
     if !v.iter().all(|x|x.is_finite()){return false}
     self.count+=1;
     let xyz:[Vec3;3]=std::array::from_fn(|i|[v[i*5],v[i*5+1],v[i*5+2]]);
     let uv:[Uv;3]=std::array::from_fn(|i|[v[i*5+3],v[i*5+4]]);
     let points=xyz.map(|p|p.map(|x|(x*1e5).round() as i64));
     for i in 0..3{
       let j=(i+1)%3;
       if points[i]==points[j]{continue}
       let (l,r)=if points[i]<points[j]{(i,j)}else{(j,i)};
       let key=(points[l],points[r]);
       let side=Side{a:uv[l],b:uv[r],inside:uv[(i+2)%3]};
       if let Some(&first)=self.edges.get(&key){
         if first==side{continue}
         let mut rest=self.extra.remove(&key).unwrap_or_default();
         if !rest.contains(&side){
           self.compare(first,side);
           for old in &rest{self.compare(*old,side)}
           rest.push(side);
         }
         self.extra.insert(key,rest);
       }else{
         if self.edges.try_reserve(1).is_err(){return false}
         self.edges.insert(key,side);
       }
     }
     if self.decals.is_empty(){continue}
     let [x,y,z]=sub(xyz[1],xyz[0]);let [a,b,c]=sub(xyz[2],xyz[0]);
     let normal=[y*c-z*b,z*a-x*c,x*b-y*a];
     let center=std::array::from_fn(|j|(xyz[0][j]+xyz[1][j]+xyz[2][j])/3.);
     if self.decals.iter().any(|&[x,y,z,a,b,c,size,depth]|{
        let n=[a,b,c];let diff=sub(center,[x,y,z]);let d=dot(diff,n);
        let offset=sub(diff,n.map(|t|t*d));
        dot(normal,n)<0.&&d.abs()<=depth&&dot(offset,offset)<=size*size*0.25
     }){self.add(3,std::array::from_fn(|j|(uv[0][j]+uv[1][j]+uv[2][j])/3.))}
   }
   true
 }
 pub fn report(&self)->Value{
    let rows:Vec<_>=self.issues.iter().map(|&(kind,u,v)|(f64::from_bits(u),f64::from_bits(v),LABELS[kind as usize])).collect();
    json!({"count":self.count,"truncated":false,"issues":rows})
 }
}
#[cfg(not(target_arch="wasm32"))]
pub fn read(mut input:impl std::io::Read)->std::io::Result<Value>{
 use std::io::{Error,ErrorKind,Read};
 let invalid=||Error::new(ErrorKind::InvalidData,"无效或不完整的接缝检查数据");
 let mut scan=None;
 loop {
   let mut word=[0;4];input.read_exact(&mut word)?;
   let n=u32::from_le_bytes(word) as usize;
   if n==0{break}
   let mut bytes=Vec::new();
   input.by_ref().take(n as u64).read_to_end(&mut bytes)?;
   if bytes.len()!=n{return Err(invalid())}
   if let Some(ref mut state)=scan {
     if !Scan::push(state,&bytes){return Err(invalid())}
   }else{scan=Some(Scan::new(&bytes).ok_or_else(invalid)?)}
 }
 if input.read(&mut [0])?!=0{return Err(invalid())}
 Ok(scan.ok_or_else(invalid)?.report())
}
