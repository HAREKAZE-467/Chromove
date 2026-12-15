// SPDX-License-Identifier: GPL-3.0-only
export const formats={wide:['横版',1920,1080],tall:['竖版',1080,1350],square:['方形',1080,1080]};
export const templates={poster:'作品海报',product:'产品展示',compare:'多视图说明',card:'材质卡'};
export function layout({template,transparent,background,alignment,fit,accent,artwork=false},format){
  const [,w,h]=formats[format],wide=w>h,card=template==='card',compare=template==='compare';
  const left=alignment==='left',out=[];
  const rgb=background.slice(1).match(/../g).map(v=>parseInt(v,16));
  const light=rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>148;
  const ink=light?'#212125':'#f2eee7',muted=light?'#58565a':'#b5b0ac';
  const rect=(name,x,y,width,height,fill)=>out.push({name,x,y,width,height,fill});
  const label=(name,key,y,height,maxWidth,color)=>out.push({name,key,x:left?.06:(key==='folio'?.5:heading??.5),y,height,maxWidth,color,left});
  const frame=(name,index,x,y,width,height,mode=fit)=>{
    const clip=mode!=='contain';
    if(clip)rect(name+' · 裁切框',x,y,width,height,background);
    out.push({name,index,x,y,width,height,mode,clip});
  };
  if(!transparent)rect('背景',.5,.5,1,1,background);
  if(artwork){
    out.push({name:'氛围背景',art:true,x:.5,y:.5,width:1,height:1});
    out.push({name:'背景调色',x:.5,y:.5,width:1,height:1,fill:background,opacity:.28});
    out.push({name:'文字衬底',x:wide?.2:.5,y:wide?.5:.14,width:wide?.4:1,height:wide?1:.28,fill:background,opacity:.76});
  }
  rect('标识线',left?.101:.5,.063,.082,.008,accent);
  const compact=wide&&!compare;
  const heading=compact&&!left?.222:null;
  label('标题','title',compact?.39:.147,compact?.097:.086,compact?.34:.87,ink);
  label('说明','subtitle',compact?.514:.23,.03,compact?.34:.87,muted);
  if(compare){
    const span=wide?.425:.429;
    frame('主视图',0,.276,.565,span,.53);
    frame('对照视图',1,.724,.565,span,.53);
    rect('分隔线',.5,.565,.002,.48,accent);
  }else if(card){
    frame('纹理全貌',0,wide?.675:.5,wide?.397:.505,wide?.53:.88,wide?.62:.44,'cover');
    for(let i=0;i<3;i++)frame('取样 '+(i+1),0,(wide?.495:.205)+i*(wide?.18:.295),wide?.794:.805,wide?.17:.284,.125,'sample'+i);
  }else if(template==='product'){
    frame('产品主图',0,wide?.64:.43,wide?.456:.55,wide?.54:.73,wide?.76:.55);
    frame('细节放大',1,.826,.73,wide?.18:.23,wide?.245:.19,'detail');
    rect('细节标识',.826,wide?.864:.838,wide?.18:.23,.006,accent);
  }else frame('作品主图',0,wide?.678:.5,wide?.46:.572,wide?.54:.9,wide?.775:.582);
  if(artwork){
    out.push({name:'前景色标',x:.918,y:.94,width:.044,height:.013,fill:accent});
    out.push({name:'页脚衬底',x:.44,y:.943,width:.83,height:.064,fill:background,opacity:.85});
  }
  rect('页脚线',.5,.9,.88,.0025,muted);
  label('版式编号','folio',.941,.019,.86,muted);
  return out;
}