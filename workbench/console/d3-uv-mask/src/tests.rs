// SPDX-License-Identifier: GPL-3.0-only
use super::*;

const T: Triangle=[[0.,0.],[1.,0.],[0.,1.]];
fn scene()->Input{
    Input{
        width:4, height:4, side:4, padding:Some(0), tile_mode:None, art_png:None,omit_fully_shared:false,
        faces:vec![
            Face{group:0,id:1,game_uv:T,design_uv:Some(T),coverage:None},
            Face{group:0,id:2,game_uv:T,design_uv:None,coverage:None},
        ],
    }
}
#[test]
fn shared_boundary_and_unselected_owner(){
    let mut r=scene();
    let (s,m)=calculate(&r).unwrap();
    assert_eq!(s.pixels,10);
    assert_eq!(m,[0xf0,0xe0,0xc0,0x80]);
    r.faces.pop();
    let (s,m)=calculate(&r).unwrap();
    assert_eq!(s.pixels,0);
    assert_eq!(m,[0;4]);
}
#[test]
fn unique_count_projects_into_each_selected_island(){
    let mut r=scene();
    r.faces[1].design_uv=Some([[1.,1.],[0.,1.],[1.,0.]]);
    let (s,m)=calculate(&r).unwrap();
    assert_eq!(s.pixels,10);
    assert_eq!(m,[0xf0;4]);
    r.faces.reverse();
    assert_eq!(calculate(&r).unwrap().1,m);
}
#[test]
fn coverage_clips_projections_not_original_owners(){
    let mut r=scene();
    r.faces[0].coverage=Some(vec![[[1.,0.,0.],[0.5,0.5,0.],[0.5,0.,0.5]]]);
    let (s,m)=calculate(&r).unwrap();
    assert_eq!(s.pixels,3);
    assert_eq!(m,[0xc0,0x80,0,0]);
    r.padding=Some(1);
    assert_eq!(calculate(&r).unwrap().1,[0xe0,0xe0,0xc0,0]);
}
#[test]
fn horizontal_and_vertical_padding_do_not_wrap(){
    let mut r=scene();
    r.width=17;
    r.height=7;
    r.padding=Some(32);
    let (_,m)=calculate(&r).unwrap();
    assert_eq!(m,[0xff,0xff,0x80].repeat(7));
}
#[test]
fn distant_uv_tiles_are_pruned(){
    let mut r=scene();
    r.side=4096;
    r.faces[0].game_uv=[[0.,0.],[0.001,0.],[0.,0.001]];
    r.faces[1].game_uv=[[1.,1.],[0.95,1.],[1.,0.95]];
    let (s,m)=calculate(&r).unwrap();
    assert_eq!(s.skipped,1);
    assert_eq!(s.pixels,0);
    assert_eq!(m,[0;4]);
}
#[test]
fn degenerate_faces_have_explicit_handling(){
    let mut r=scene();
    r.faces[1].game_uv=[[0.;2];3];
    assert_eq!(calculate(&r).unwrap().0.degenerate,1);
    r.faces[0].game_uv=[[0.;2];3];
    assert!(calculate(&r).is_err());
}
#[test]
fn invalid_and_excessive_inputs_fail_closed(){
    let mut r=scene();
    r.faces[1].id=1;
    assert!(calculate(&r).is_err());
    r.faces[1].id=2;
    r.faces[1].game_uv[0][1]=1.01;
    assert!(calculate(&r).is_err());
    r.faces[1].game_uv=T;
    r.faces[0].coverage=Some(vec![[[0.;3];3]]);
    assert!(calculate(&r).is_err());
    r.faces[0].coverage=None;
    r.tile_mode=Some("repeat".into());
    assert!(calculate(&r).is_err());
    r.tile_mode=None;
    r.width=4097;
    assert!(calculate(&r).is_err());
    r.width=1;
    r.padding=Some(33);
    assert!(calculate(&r).is_err());
    assert!(charge(&mut 2,3).is_err());
}
fn sample_png(kind:png::ColorType,pixels:&[u8])->Vec<u8>{
    let mut data=vec![];
    {
        let mut encoder=png::Encoder::new(&mut data,2,1);
        encoder.set_color(kind);
        let mut writer=encoder.write_header().unwrap();
        writer.write_image_data(pixels).unwrap();
    }
    data
}
#[test]
fn artwork_guard_preserves_unmasked_rgb_or_rgba(){
    for (kind,pix,expected_alpha) in [
        (png::ColorType::Rgb,vec![12,23,34,45,56,67],255),
        (png::ColorType::Rgba,vec![12,23,34,45,56,67,78,89],45),
    ]{
        let src=STANDARD.encode(sample_png(kind,&pix));
        let data=guarded_art(&src,2,1,&[0x40]).unwrap();
        let mut reader=png::Decoder::new(io::Cursor::new(data)).read_info().unwrap();
        let mut output=[0;8];
        reader.next_frame(&mut output).unwrap();
        assert_eq!(output,[12,23,34,expected_alpha,0,0,0,0]);
    }
}
#[test]
fn artwork_guard_rejects_invalid_headers(){
    let mut bytes=sample_png(png::ColorType::Rgb,&[1;6]);
    assert!(guarded_art(&STANDARD.encode(&bytes),1,1,&[0]).is_err());
    bytes[16..20].fill(255);
    assert!(guarded_art(&STANDARD.encode(&bytes),2,1,&[0]).is_err());
    assert!(guarded_art("invalid",2,1,&[0]).is_err());
    let mono=sample_png(png::ColorType::Grayscale,&[1,2]);
    assert!(guarded_art(&STANDARD.encode(mono),2,1,&[0]).is_err());
}

#[test]
fn omit_shared_owners_keeps_counts_but_does_not_mask_art(){
    let mut r=scene();
    assert!(calculate(&r).unwrap().0.omitted_owners.is_empty());
    r.omit_fully_shared=true;
    let (s,bits)=calculate(&r).unwrap();
    assert_eq!(s.omitted_owners,[1]);
    assert_eq!(s.pixels,10);
    assert_eq!(bits,[0;4]);
    r.faces[1].design_uv=Some(T);
    let (s,bits)=calculate(&r).unwrap();
    assert_eq!(s.omitted_owners,[1,2]);
    assert_eq!(s.pixels,10);
    assert_eq!(bits,[0;4]);
}
#[test]
fn only_omit_when_every_covered_texel_is_shared(){
    let mut r=scene();
    r.omit_fully_shared=true;
    r.faces[1].game_uv=[[0.,0.],[0.5,0.],[0.,0.5]];
    r.faces[1].design_uv=Some(T);
    let (s,bits)=calculate(&r).unwrap();
    assert_eq!(s.omitted_owners,[2]);
    assert_eq!(s.pixels,3);
    // The smaller selected face is omitted, but its ownership remains.
    assert_eq!(bits,[0xc0,0x80,0,0]);
    r.faces[0].coverage=Some(vec![[[1.,0.,0.],[0.5,0.5,0.],[0.5,0.,0.5]]]);
    let (s,bits)=calculate(&r).unwrap();
    assert_eq!(s.omitted_owners,[1,2]);
    assert_eq!(s.pixels,3);
    assert_eq!(bits,[0;4]);
}
#[test]
fn zero_pixel_coverage_is_not_vacuously_omitted(){
    let mut r=scene();
    r.omit_fully_shared=true;
    r.faces[0].coverage=Some(vec![[[1.,0.,0.],[0.95,0.05,0.],[0.95,0.,0.05]]]);
    let (s,bits)=calculate(&r).unwrap();
    assert!(s.omitted_owners.is_empty());
    assert_eq!(s.pixels,0);
    assert_eq!(bits,[0;4]);
}

#[test]
fn risky_owners_include_omitted_and_mixed_faces_but_only_inside_coverage(){
    let mut r=scene();
    r.faces[1].game_uv=[[0.,0.],[0.5,0.],[0.,0.5]];
    r.faces[1].design_uv=Some(T);
    r.faces.push(Face{group:0,id:3,game_uv:[[1.,1.],[0.8,1.],[1.,0.8]],design_uv:Some(T),coverage:None});
    for omit in [false,true] {
        r.omit_fully_shared=omit;
        r.faces[0].coverage=None;
        let (s,_)=calculate(&r).unwrap();
        assert_eq!(s.risky_owners,[1,2]);
        assert_eq!(s.omitted_owners.len(),usize::from(omit));
        r.faces[0].coverage=Some(vec![[[0.,1.,0.],[0.25,0.75,0.],[0.,0.75,0.25]]]);
        let (s,_)=calculate(&r).unwrap();
        assert_eq!(s.risky_owners,[2]);
        assert_eq!(s.pixels,3);
    }
}

#[test]
fn selected_groups_isolate_different_overlaps(){
    // Both selected faces hit the same pixels on the game UV. Only the
    // shared part of each face should be projected into its own artwork.
    let mut r=scene();
    r.faces[1].group=1;
    r.faces[1].design_uv=Some([[1.,1.],[0.,1.],[1.,0.]]);
    r.faces[0].coverage=Some(vec![[[1.,0.,0.],[0.5,0.5,0.],[0.5,0.,0.5]]]);
    r.faces[1].coverage=r.faces[0].coverage.clone();
    let (s,m)=calculate(&r).unwrap();
    assert_eq!(s.group_masks,[vec![0xc0,0x80,0,0],vec![0,0,0x10,0x30]]);
    assert_eq!(m,[0xc0,0x80,0x10,0x30]);
    assert_eq!(s.risky_owners,[1,2]);
    assert_eq!(s.pixels,3);
    r.omit_fully_shared=true;
    let (s,m)=calculate(&r).unwrap();
    assert_eq!(s.omitted_owners,[1,2]);
    assert_eq!(s.pixels,3);
    assert_eq!(m,[0;4]);
    assert_eq!(s.group_masks,[vec![0;4],vec![0;4]]);
}
#[test]
fn group_index_bounds_and_empty_layers(){
    let mut r=scene();
    assert!(calculate(&r).unwrap().0.group_masks.is_empty());
    r.faces[0].group=3;
    let (s,m)=calculate(&r).unwrap();
    assert_eq!(s.group_masks.len(),4);
    assert_eq!(s.group_masks[3],m);
    assert!(s.group_masks[..3].iter().flatten().all(|v|*v==0));
    r.faces[1].group=4;
    assert!(calculate(&r).is_err());
}
#[test]
fn grouped_art_returns_separate_png_layers(){
    let source=STANDARD.encode(sample_png(png::ColorType::Rgba,&[1,2,3,4,5,6,7,8]));
    let mut out=serde_json::json!({});
    guard_layers(&mut out,&source,2,1,&[0xc0],&[vec![0x80],vec![0x40]]).unwrap();
    assert!(out.get("maskedPng").is_none());
    for (i,expected) in [[0,0,0,0,5,6,7,8],[1,2,3,4,0,0,0,0]].iter().enumerate(){
        let bytes=STANDARD.decode(out["groupedPng"][i].as_str().unwrap()).unwrap();
        let mut rdr=png::Decoder::new(io::Cursor::new(bytes)).read_info().unwrap();
        let mut got=[0;8];
        rdr.next_frame(&mut got).unwrap();
        assert_eq!(&got,expected);
    }
}

