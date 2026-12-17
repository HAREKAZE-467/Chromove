// SPDX-License-Identifier: GPL-3.0-only
//! Centripetal Catmull-Rom loft with parallel-transport frames, in glTF axes.
type V = [f64;3];
fn add(a:V,b:V)->V { std::array::from_fn(|i|a[i]+b[i]) }
fn sub(a:V,b:V)->V { std::array::from_fn(|i|a[i]-b[i]) }
fn scale(a:V,k:f64)->V { a.map(|v|v*k) }
fn dot(a:V,b:V)->f64 { a[0]*b[0]+a[1]*b[1]+a[2]*b[2] }
fn cross([a,b,c]:V,[x,y,z]:V)->V { [b*z-c*y,c*x-a*z,a*y-b*x] }
fn unit(a:V)->V {
    let n=dot(a,a).sqrt();
    if n>0. { scale(a,1./n) } else { a }
}
fn rotate(a:V,axis:V,angle:f64)->V {
    let (s,c)=angle.sin_cos();
    add(add(scale(a,c),scale(cross(axis,a),s)),scale(axis,(1.-c)*dot(a,axis)))
}

fn sample(p:&[V],t:f64)->V {
    let f=t*(p.len()-1) as f64;
    let i=(f as usize).min(p.len()-2);
    let u=f-i as f64;
    let (b,c)=(p[i],p[i+1]);
    let d=p.get(i+2).copied().unwrap_or_else(||add(c,sub(c,b)));
    // The legacy two-section evaluator shares its extrapolation scratch vector.
    let a=if p.len()==2 {d} else if i==0 {add(b,sub(b,c))} else {p[i-1]};
    let delta=|a:V,b:V| {let v=sub(a,b);dot(v,v).sqrt().sqrt()};
    let mut h=delta(b,c);
    if h<1e-4 {h=1.;}
    let knot=|v:f64| if v<1e-4 {h} else {v};
    let (l,r)=(knot(delta(a,b)),knot(delta(c,d)));
    std::array::from_fn(|k|{
        let (a,b,c,d)=(a[k],b[k],c[k],d[k]);
        let m=((b-a)/l-(c-a)/(l+h)+(c-b)/h)*h;
        let n=((c-b)/h-(d-b)/(h+r)+(d-c)/r)*h;
        let u2=u*u;
        b+m*u+(-3.*b+3.*c-2.*m-n)*u2+(2.*b-2.*c+m+n)*(u2*u)
    })
}

pub fn generate(rows:&[[f64;5]],segments:usize,count:usize,position:V,twist:f64,
                out:&mut [[f64;6]]) -> Result<(), &'static str> {
    let invalid="曲线放样参数无效";
    if rows.len()<2 || count==0 || segments<3 || !twist.is_finite() || twist.abs()>3600.
        || !position.iter().all(|x| x.is_finite()) { return Err(invalid); }
    let rings=(rows.len()-1).checked_mul(count).and_then(|v|v.checked_add(1)).ok_or(invalid)?;
    if rings.checked_mul(segments)!=Some(out.len()) {return Err(invalid);}
    let steps=rings-1;
    let mut points=Vec::with_capacity(rows.len());
    for row in rows {
        if !row.iter().all(|v|v.abs()<=1e7) || row[3]<=0. || row[4]<=0. {return Err(invalid);}
        points.push([position[0]+row[0]/1000.,position[2]+row[2]/1000.,-position[1]-row[1]/1000.]);
    }
    let circle:Vec<_>=(0..segments).map(|k|(std::f64::consts::TAU*k as f64/segments as f64).sin_cos()).collect();
    let mut normal=[0.;3];
    let mut last=[0.;3];
    let mut prev=[0.;3];
    for i in 0..rings {
        let t=i as f64/steps as f64;
        let center=sample(&points,t);
        let tangent=unit(sub(sample(&points,(t+0.0001).min(1.)),sample(&points,(t-0.0001).max(0.))));
        let delta=sub(center,prev);
        if dot(tangent,tangent)<0.99 || i>0 && dot(delta,delta)<1e-16 {return Err("请分开重叠的控制点");}
        if i==0 {
            let axis=if tangent[0].abs()<0.9 {[1.,0.,0.]}else{[0.,0.,1.]};
            normal=unit(sub(axis,scale(tangent,dot(axis,tangent)/dot(tangent,tangent))));
        } else {
            let axis=cross(last,tangent);
            let cos=dot(last,tangent);
            if cos < -0.99999 {return Err("曲线急转，请增加控制点");}
            if dot(axis,axis)>1e-16 {normal=rotate(normal,unit(axis),cos.clamp(-1.,1.).acos());}
        }
        let j=(i/count).min(rows.len()-2);
        let f=i as f64/count as f64-j as f64;
        let radius=|k:usize|((1.-f)*rows[j][k]+f*rows[j+1][k])/1000.;
        let u=rotate(normal,tangent,(twist*t).to_radians());
        let v=cross(tangent,u);
        for (k,&(s,c)) in circle.iter().enumerate(){
            let p=add(add(center,scale(u,c*radius(3))),scale(v,s*radius(4)));
            out[i*segments+k]=[p[0],p[1],p[2],0.,0.,0.];
        }
        last=tangent; prev=center;
    }
    for i in 0..steps {
        for j in 0..segments {
            let a=i*segments+j;
            let b=i*segments+(j+1)%segments;
            let ids=[a,b,b+segments,a+segments];
            let [p,q,r,s]=ids.map(|id|[out[id][0],out[id][1],out[id][2]]);
            let n=add(cross(sub(q,p),sub(r,p)),cross(sub(r,p),sub(s,p)));
            if dot(n,n)<1e-26 {return Err("选区包含退化面");}
            let n=unit(n);
            for id in ids {for k in 0..3 {out[id][3+k]+=n[k];}}
        }
    }
    for row in out {
        let n=unit([row[3],row[4],row[5]]);
        row[3..].copy_from_slice(&n);
        if !row.iter().all(|x|x.is_finite()) {return Err(invalid);}
    }
    Ok(())
}

#[test]
fn straight_rings_and_degenerate_input(){
    let start=[0.,0.,0.,10.,20.];
    let mut out=[[0.;6];12];
    generate(&[start,[0.,0.,100.,10.,20.]],4,2,[0.;3],0.,&mut out).unwrap();
    assert!((out[8][1]-0.1).abs()<1e-10);
    assert!((out[0][0]-0.01).abs()<1e-10);
    assert!(generate(&[start,start],4,2,[0.;3],0.,&mut out).is_err());
    assert!(generate(&[start,start],usize::MAX,2,[0.;3],0.,&mut out).is_err());
}
