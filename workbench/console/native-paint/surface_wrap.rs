//! Local texture chart on the receiver mesh. Weld by model position, never by
//! texture coordinates. Each shared edge has one pair of endpoints even if its
//! two sides live on unrelated UV islands. No view ray or depth buffer is used.
use super::{cross, direction, dot, Point, Triangle};
use std::collections::HashMap;

type XY = [f32; 2];
fn sub(a: Point, b: Point) -> Point { std::array::from_fn(|i| a[i]-b[i]) }
fn add(a: Point, b: Point, k: f32) -> Point { std::array::from_fn(|i| a[i]+k*b[i]) }
fn length2(a: Point) -> f32 { dot(a,a) }

fn nearest(p: Point, [a,b,c]: Triangle, n: Point) -> Point {
    let q=add(p,n,dot(sub(a,p),n));
    let edges=[(a,b),(b,c),(c,a)];
    if edges.iter().all(|&(x,y)| dot(cross(sub(y,x),sub(q,x)),n)>=0.) {return q;}
    edges.map(|(x,y)| {
        let d=sub(y,x);
        add(x,d,(dot(sub(p,x),d)/length2(d)).clamp(0.,1.))
    }).into_iter().min_by(|x,y| length2(sub(*x,p)).total_cmp(&length2(sub(*y,p)))).unwrap()
}

// Shortest rotation between two tangent frames, restricted to tangent vectors.
// This preserves the length of an edge even on a vertical side wall.
fn transport(edge: Point, from: Point, to: Point) -> Point {
    let k=dot(edge,to)/(1.+dot(from,to)).max(1e-6);
    add(add(edge,from,-k),to,-k)
}


#[derive(Default)]
struct Node {
    p: Point,
    flat: XY,
    uv: XY,
    anchor: f32,
    sum: XY,
    weight: f32,
}

pub(super) fn chart(
    triangles:&[Triangle], target:Option<&[u8]>, center:Point, axes:Triangle,
) -> Vec<(usize,[XY;3])> {
    let [right,down,view]=axes;
    // Placements store the contact normal, which tilts across a curved skin
    // even in a top view. Use the model's vertical (Z) for top/bottom
    // membership, keeping the exact tangent frame for artwork coordinates.
    let side=if view[2].abs()>view[0].hypot(view[1]) {
        [0.,0.,view[2].signum()]
    } else {view};
    let radius2=0.25*(length2(right).recip()+length2(down).recip());

    // All islands use the same transported reference. Solve the deviations
    // due to curvature instead of restarting the chart at each panel edge.
    let axes=[right,down].map(|x|transport(x,view,side));
    let measure=|d:Point|axes.map(|x|dot(x,d));
    // Bound the extra return around a fin by the receiver's supporting
    // surface. Moving the contact onto a low panel must not open the belly.
    let mut height=0f64;
    let mut area=0f64;
    for (index,&[a,b,c]) in triangles.iter().enumerate(){
        if target.is_some_and(|mask| mask[index]==0){continue;}
        let w=dot(cross(sub(b,a),sub(c,a)),side).max(0.) as f64;
        let h=[a,b,c].map(|p|dot(sub(p,center),side) as f64).iter().sum::<f64>()/3.;
        height+=w*h;
        area+=w;
    }
    let support=if area>0.{(height/area).max(0.) as f32}else{0.};
    let mut faces=Vec::new();
    let mut nodes=HashMap::new();
    let mut vertices=Vec::new();
    let mut constraints=Vec::new();
    let mut best=f32::INFINITY;
    let mut seed=0;
    for (index,&tri) in triangles.iter().enumerate(){
        if target.is_some_and(|mask| mask[index]==0){continue;}
        let [a,b,c]=tri;
        let Some(n)=direction(cross(sub(b,a),sub(c,a))) else{continue};
        let slope=dot(n,side);
        // A tapered fin can lean past the tangent. Only continue over
        // that shallow return above the placement plane, never below it.
        if slope < -1e-6 {
            // Near-tangent strips straddle the support plane on curved skins.
            // Gradually relax the height test up to half the distance to
            // contact. More pronounced turns must stay above the support.
            let min_height = support * (0.5 - 5.0 * slope).min(1.0);
            if slope <= -0.25 || tri.iter().any(|&p| dot(sub(p,center),side) <= min_height) {
                continue;
            }
        }
        let dist=length2(sub(nearest(center,tri,n),center));
        if dist>radius2{continue;}
        let facing=dot(n,view);
        let score=dist+radius2*1e-12*(1.-facing);
        if facing>0. && score<best {seed=faces.len();best=score;}
        let ids=tri.map(|p| {
            let id=*nodes.entry(p.map(|x|(x*1e5).round() as i64)).or_insert_with(||{
                let d=sub(p,center);
                // Preserve relief in the saved placement direction without
                // shortening edges on the reference plane.
                let flat=measure(add(d,view,-dot(d,side)));
                vertices.push(Node{p,flat,uv:flat,..Default::default()});
                vertices.len()-1
            });
            let v=&mut vertices[id];
            v.anchor=v.anchor.max(slope.clamp(0.,1.).powi(8));
            id
        });
        for i in 0..3 {
            let j=(i+1)%3;
            if ids[i]==ids[j]{continue;}
            let delta=measure(transport(sub(tri[j],tri[i]),n,side));
            constraints.push((ids[i],ids[j],delta));
            vertices[ids[i]].weight+=1.;
            vertices[ids[j]].weight+=1.;
        }
        faces.push((index,ids));
    }
    if !best.is_finite(){return Vec::new();}
    faces.swap(0,seed);
    for _ in 0..36 {
        for &(a,b,d) in &constraints {
            let x=vertices[a].uv;
            let y=vertices[b].uv;
            for k in 0..2{
                vertices[a].sum[k]+=y[k]-d[k];
                vertices[b].sum[k]+=x[k]+d[k];
            }
        }
        for v in &mut vertices{
            if v.weight==0.{continue;}
            for k in 0..2 {
                v.uv[k]=v.flat[k]*v.anchor+(1.-v.anchor)*v.sum[k]/v.weight;
            }
            v.sum=[0.;2];
        }
    }
    // Reconcile nearby edges even when their triangulations differ. Interpolate
    // the displacement, never the absolute position, to keep flat panels exact.
    let pitch=0.022/length2(right).max(length2(down)).sqrt();
    let stencil=|p:Point|{
        let grid=sub(p,center).map(|x|x/pitch);
        let lo=grid.map(|x|x.floor() as i32);
        (0..8).map(move |bits|{
            let cell: [i32;3]=std::array::from_fn(|k|lo[k]+((bits>>k)&1));
            let weight=(0..3).map(|k|1.-(grid[k]-cell[k] as f32).abs()).product::<f32>();
            (cell,weight)
        })
    };
    let mut field=HashMap::new();
    for v in &vertices{
        for (cell,w) in stencil(v.p){
            let s=field.entry(cell).or_insert([0.;3]);
            for k in 0..2{s[k]+=w*(v.uv[k]-v.flat[k]);}
            s[2]+=w;
        }
    }
    for v in &mut vertices{
        let mut shift=[0.;2];
        for (cell,w) in stencil(v.p){
            let s=field[&cell];
            if s[2]>0.{for k in 0..2{shift[k]+=w*s[k]/s[2];}}
        }
        for k in 0..2{v.uv[k]=v.flat[k]+shift[k];}
    }
    faces.into_iter().map(|(idx,ids)|(idx,ids.map(|id|vertices[id].uv))).collect()
}


fn view_chart(triangles:&[Triangle],target:Option<&[u8]>,center:Point,axes:Triangle,depth:f32)
    ->Vec<(usize,[XY;3])>{
    let [right,down,normal]=axes;
    triangles.iter().enumerate().filter_map(|(index,&tri)|{
        if target.is_some_and(|mask|mask[index]==0){return None;}
        let [a,b,c]=tri;
        let n=direction(cross(sub(b,a),sub(c,a)))?;
        if dot(n,normal)<=1e-6{return None;}
        let offsets=tri.map(|p|sub(p,center));
        let z=offsets.map(|p|dot(p,normal));
        if z.iter().all(|&v|v>depth)||z.iter().all(|&v|v< -depth){return None;}
        let xy=offsets.map(|p|[dot(p,right),dot(p,down)]);
        Some((index,xy))
    }).collect()
}

pub(crate) fn samples(
    triangles:&[Triangle], uv:&[[XY;3]], target:Option<&[u8]>, excluded:&[u8],
    center:Point, axes:Triangle, side:usize, view_depth:Option<f32>, guards:&[[f32;4]], mut emit:impl FnMut(usize,XY)
) {
    use crate::registration_atlas::triangle_samples;
    let step=crate::glb_surface_cache::ATLAS/side;
    // Both mappings rasterize the original receiver UVs. A raised object
    // cannot cut holes in another material's decal.
    let mapped=match view_depth{
        Some(depth)=>view_chart(triangles,target,center,axes,depth),
        None=>chart(triangles,target,center,axes),
    };
    for (index,coords) in mapped {
        if excluded[index]!=0 || (0..2).any(|k|coords.iter().all(|v|v[k]>0.5)||coords.iter().all(|v|v[k]< -0.5)){continue;}
        let src=uv[index].map(|p|p.map(f64::from));
        let mut visit=|at:usize,weights:[f64;3]|{
            let weights=weights.map(|w|w as f32);
            let point:XY=std::array::from_fn(|k|dot(weights,coords.map(|p|p[k])));
            if point.iter().any(|x|!x.is_finite()||x.abs()>0.5){return;}
            if view_depth.is_some() || !guards.is_empty(){
                let pos=std::array::from_fn(|k|dot(weights,triangles[index].map(|p|p[k])));
                if view_depth.is_some_and(|depth|dot(sub(pos,center),axes[2]).abs()>depth){return;}
                if guards.iter().any(|&[x,y,z,r]|length2(sub(pos,[x,y,z]))<=r*r){return;}
            }
            emit(at,point);
        };
        let weights=[[1.,0.,0.],[0.,1.,0.],[0.,0.,1.]];
        match step{
            16=>triangle_samples::<16>(side,0..side,weights,src,&mut visit),
            8=>triangle_samples::<8>(side,0..side,weights,src,&mut visit),
            4=>triangle_samples::<4>(side,0..side,weights,src,&mut visit),
            _=>triangle_samples::<1>(side,0..side,weights,src,&mut visit),
        };
    }
}

#[cfg(test)]
mod tests{
    use super::*;
    const AXES:Triangle=[[1.,0.,0.],[0.,1.,0.],[0.,0.,1.]];
    const FOLD:[Triangle;4]=[
        [[-0.2,-0.2,0.],[0.,-0.2,0.],[0.,0.2,0.]],
        [[0.,0.2,0.],[0.,-0.2,0.],[0.,-0.2,-0.2]],
        [[0.,0.2,0.],[0.,-0.2,-0.2],[0.,0.2,-0.2]],
        [[-0.2,-0.2,0.1],[0.,-0.2,0.1],[0.,0.2,0.1]]
    ];

    #[test]
    fn view_keeps_the_screen_plane_and_clips_depth_per_texel(){
        let ramp=[[0.,0.,0.],[0.4,0.,0.4],[0.,0.4,0.]];
        let faces=[ramp,[ramp[1],ramp[0],ramp[2]],FOLD[3]];
        let v=view_chart(&faces,Some(&[1,1,0]),[0.;3],AXES,0.1);
        assert_eq!(v,[(0,[[0.,0.],[0.4,0.],[0.,0.4]])]);
        let uv=[[[0.,0.],[1.,0.],[0.,1.]];3];
        let mut count=0;
        samples(&faces,&uv,Some(&[1,1,0]),&[0;3],[0.;3],AXES,256,Some(0.1),&[],|_,[u,_]|{
            assert!(u<=0.10001);count+=1;
        });
        assert!(count>10000);
    }

    #[test]
    fn moving_below_the_main_skin_does_not_paint_lower_return_faces(){
        let skin=FOLD[0].map(|p|add(p,[0.,0.,1.],0.1));
        let lower=[[0.,0.,0.01],[0.,0.2,0.01],[0.005,0.,0.06]];
        let upper=lower.map(|p|add(p,[0.,0.,1.],0.15));
        let strip=[[0.,0.,0.07],[0.,0.2,0.07],[0.0003,0.,0.12]];
        let ids:Vec<_>=chart(&[skin,lower,upper,strip],None,[0.;3],AXES)
            .into_iter().map(|(id,_)|id).collect();
        assert_eq!(ids,[0,2,3]);
    }

    #[test]
    fn tilted_fin_and_split_leading_edge_share_a_stable_chart(){
        let main=[[-0.4,-0.2,0.],[0.,-0.2,0.],[0.,0.2,0.]];
        let slat=[[0.0001,-0.2,0.],[0.15,-0.2,-0.008],[0.0001,0.2,0.]];
        let fin=[[0.,0.,0.01],[0.,0.2,0.01],[0.01,0.,0.2]];
        let belly=fin.map(|p|add(p,[0.,0.,1.],-0.25));
        let axes=[[0.8,0.,-0.6],[0.,1.,0.],[0.6,0.,0.8]];
        let c=chart(&[main,slat,fin,belly],None,[-0.1,0.,0.],axes);
        assert_eq!(c.len(),3);
        assert_eq!(c[2].0,2);
        for (a,b) in [(1,0),(2,2)] {
            for k in 0..2 {assert!((c[0].1[a][k]-c[1].1[b][k]).abs()<0.00025);}
        }
    }
    #[test]
    fn overhead_and_oblique_unfold_the_same_side_across_seams(){
        let a=chart(&FOLD,Some(&[1,1,1,0]),[-0.05,0.,0.],AXES);
        let b=chart(&FOLD,Some(&[1,1,1,0]),[-0.05,0.,0.],[[0.8,0.,-0.6],[0.,1.,0.],[0.6,0.,0.8]]);
        assert_eq!(a.len(),3);assert_eq!(b.len(),3);
        assert_eq!(a[0].1[2],a[1].1[0]);
        assert_eq!(a[0].1[1],a[1].1[1]);
        assert!((a[1].1[2][0]-0.25).abs()<1e-5);
        for (i,xy) in a {for j in 0..3 {for k in 0..2 {assert!((xy[j][k]-b[i].1[j][k]).abs()<1e-5);}}}
    }
    #[test]
    fn shared_uv_is_independent_of_visibility_and_protection_is_kept(){
        let uvs=[[[0.,0.],[1.,0.],[1.,1.]];4];
        let mut count=0;
        samples(&FOLD,&uvs,Some(&[1,1,1,0]),&[1,0,1,0],[-0.05,0.,0.],AXES,256,None,&[],|_,p|{assert!(p[0]>=0.049);count+=1;});
        assert!(count>30000);
        samples(&FOLD,&uvs,None,&[0;4],[-0.05,0.,0.],AXES,256,None,&[[0.,0.,0.,1.]],|_,_|panic!("guard leaked"));
    }
    #[test]
    fn tilted_top_contact_keeps_both_shoulders_and_skips_inward_sloping_belly(){
        let shoulder=[[0.1,-0.2,0.],[0.2,-0.2,0.2],[0.1,0.2,0.]];
        let belly=[shoulder[2],shoulder[1],shoulder[0]].map(|p|add(p,[0.,0.,1.],-0.3));
        let axes=[[0.8,0.,-0.6],[0.,1.,0.],[0.6,0.,0.8]];
        let faces=[FOLD[0],shoulder,belly];
        let ids:Vec<_>=chart(&faces,None,[-0.05,0.,0.],axes).into_iter().map(|(id,_)|id).collect();
        assert_eq!(ids,[0,1]);
    }
    #[test]
    fn detached_flap_continues_graphic_but_bottom_faces_do_not_receive_it(){
        let wing=[[-0.4,-0.2,0.],[0.,-0.2,0.],[0.,0.2,0.]];
        let flap=[[0.01,-0.2,0.],[0.3,-0.2,0.],[0.01,0.2,0.]];
        let bottom=[flap[2],flap[1],flap[0]].map(|v|add(v,[0.,0.,1.],-0.01));
        let underside=[FOLD[1][2],[0.25,-0.2,-0.2],FOLD[2][2]];
        let faces=[wing,flap,bottom,FOLD[1],FOLD[2],[underside[2],underside[1],underside[0]]];
        let result=chart(&faces,None,[-0.05,0.,0.],AXES);
        let (_,xy)=result.iter().find(|(face,_)|*face==1).expect("flap");
        assert!((xy[0][0]-0.06).abs()<1e-5);
        assert!((xy[1][0]-0.35).abs()<1e-5);
        assert!(result.iter().all(|(i,_)| *i!=2&&*i!=5));
        let mut reverse=AXES;
        reverse[2]=[0.,0.,-1.];
        let result=chart(&faces,None,[0.1,0.,-0.01],reverse);
        assert!(result.iter().any(|(i,_)|*i==2));
        assert!(result.iter().all(|(i,_)| *i!=1&&*i!=0));
    }
}
