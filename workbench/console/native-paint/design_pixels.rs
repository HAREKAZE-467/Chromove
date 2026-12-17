// SPDX-License-Identifier: GPL-3.0-only
//! Straight RGBA. Shared by native tests and the workbench WASM kernel.
use std::collections::VecDeque;

fn adjacent(i:usize,w:usize,n:usize,mut visit:impl FnMut(usize)) {
    if i%w!=0 {visit(i-1);}
    if i%w+1<w {visit(i+1);}
    if i>=w {visit(i-w);}
    if i+w<n {visit(i+w);}
}

pub fn select(rgba:&[u8],mask:&mut [u8],w:usize,seed:usize,tolerance:f64,connected:bool) {
    let n=mask.len();
    let key=&rgba[seed*4..seed*4+4];
    for (pixel,m) in rgba.chunks_exact(4).zip(mask.iter_mut()) {
        let hit=if key[3]==0 { pixel[3]==0 } else {
            pixel[3]!=0 && (0..3).all(|c| f64::from(key[c].abs_diff(pixel[c]))<=tolerance)
        };
        *m=u8::from(hit);
    }
    if !connected {return;}
    // Mark an entire horizontal run at a time. Each accepted pixel is visited once.
    let mut starts=vec![seed];
    while let Some(i)=starts.pop(){
        if mask[i]!=1 {continue;}
        let row=i/w*w;
        let mut left=i;
        while left>row && mask[left-1]==1 {left-=1;}
        let mut end=i+1;
        while end<row+w && mask[end]==1 {end+=1;}
        mask[left..end].fill(2);
        for start in [left.checked_sub(w), (row+w<n).then_some(left+w)].into_iter().flatten(){
            let mut found=false;
            for (k,&v) in mask[start..start+end-left].iter().enumerate(){
                if v==1 && !found {starts.push(start+k);}
                found=v==1;
            }
        }
    }
    for m in mask {*m>>=1;}
}

pub fn repair(rgba:&mut [u8],holes:&mut [u8],w:usize)->bool {
    let n=holes.len();
    let mut queue=VecDeque::new();
    let spread=|i:usize,rgba:&mut [u8],holes:&mut [u8],q:&mut VecDeque<usize>|{
        adjacent(i,w,n,|j| if holes[j]==1 {
            holes[j]=2;
            q.push_back(j);
            rgba.copy_within(i*4..i*4+4,j*4);
        });
    };
    for i in 0..n {
        if holes[i]==0 && rgba[4*i+3]!=0 { spread(i,rgba,holes,&mut queue); }
    }
    if queue.is_empty() && holes.contains(&1) {return false;}
    while let Some(i)=queue.pop_front(){spread(i,rgba,holes,&mut queue);}
    true
}

// Bits 0..3 indicate roughness, metal, normals, height, in that order.
// Missing channels retain their original bytes, including the alpha data plane.
pub fn material(dst:&mut [u8],mut src:&[u8],w:usize,flags:u32,strength:f64,flip:bool){
    let n=dst.len()/4;
    let mut take=|bit:u32,stride:usize|{
        let (layer,tail)=src.split_at(if flags&bit!=0 {n*stride}else{0});
        src=tail;
        layer
    };
    let (rough,metal,normal,height)=(take(1,1),take(2,1),take(4,4),take(8,1));
    let byte=|v:f64| (128.5+v).floor().clamp(0.,255.) as u8;
    for (i,p) in dst.chunks_exact_mut(4).enumerate(){
        if !rough.is_empty(){p[0]=255-rough[i];}
        if !metal.is_empty(){p[2]=metal[i];}
        if !normal.is_empty(){
            p[1]=normal[i*4];
            let y=normal[i*4+1];p[3]=if flip {255-y}else{y};
        }
        if strength==0. {continue;}
        let x=i%w;
        let dx=height[i+usize::from(x+1<w)] as f64-height[i-usize::from(x>0)] as f64;
        let dy=height[if i+w<n {i+w}else{i}] as f64-height[if i>=w {i-w}else{i}] as f64;
        if dx==0. && dy==0. {continue;}
        let nx=(p[1] as f64-128.)/127.;
        let ny=(p[3] as f64-128.)/127.;
        let nz=(1.-nx*nx-ny*ny).max(0.).sqrt();
        let a=nx-strength*dx/510.;
        let b=ny+(if flip {-strength}else{strength})*dy/510.;
        let len=(a*a+b*b+nz*nz).sqrt();
        let scale=if len==0. {127.}else{127./len};
        p[1]=byte(a*scale);p[3]=byte(b*scale);
    }
}

// Process pixels only. Header and corrective diagnostics remain in the host.
// Verification recomputes each byte from the stored parent level.
pub fn dds(rgba:&[u8],data:&mut [u8],mut w:usize,mut h:usize,check:bool)->bool {
    if data.len()<rgba.len(){return false;}
    for (p,q) in rgba.chunks_exact(4).zip(data.chunks_exact_mut(4)){
        let bgra=[p[2],p[1],p[0],p[3]];
        if check {if q!=bgra {return false;}} else {q.copy_from_slice(&bgra);}
    }
    let mut off=0;
    while w>1 || h>1 {
        let (tw,th)=((w/2).max(1),(h/2).max(1));
        let next=off+4*w*h;
        if data.len()<next+tw*th*4 {return false;}
        let dx=if w>1 {4}else{0};
        let dy=if h>1 {4*w}else{0};
        for y in 0..th {
            for x in 0..tw {
                let p=off+(y*w+x)*8;
                for c in 0..4 {
                    let i=p+c;
                    let j=next+(y*tw+x)*4+c;
                    let v=((data[i] as u16+data[i+dx] as u16+data[i+dy] as u16+data[i+dx+dy] as u16+2)>>2) as u8;
                    if check {if data[j]!=v {return false;}}else{data[j]=v;}
                }
            }
        }
        off=next;w=tw;h=th;
    }
    off+4==data.len()
}

#[test]
fn selection_repair_and_material(){
    let mut rgba=[1,2,3,255, 7,1,0,255, 1,2,3,255];
    let mut mask=[0;3];
    select(&rgba,&mut mask,3,0,0.,true);
    assert_eq!(mask,[1,0,0]);
    assert!(repair(&mut rgba,&mut [0,1,0],3));
    assert_eq!(rgba[4..8],rgba[..4]);
    material(&mut rgba,&[1,2,3],3,1,0.,false);
    assert_eq!(rgba[8],252);
}

#[test]
fn one_dimensional_mips(){
    let mut out=[0;12];
    assert!(dds(&[1;8],&mut out,1,2,false));
    out[11]=3;
    assert!(!dds(&[1;8],&mut out,1,2,true));
}
