// SPDX-License-Identifier: GPL-3.0-only
// Compute a conservative box over final compositor bytes. Includes the
// previous placement, masks, blend interactions, strokes and feathering.
export function differences(before,after,w,h){
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||after.length!==w*h*4)throw Error('无效的预览像素');
  if(!before||after.length!==before.length||before.byteOffset%4||after.byteOffset%4)return null;
  const a=new Uint32Array(before.buffer,before.byteOffset,w*h);
  const b=new Uint32Array(after.buffer,after.byteOffset,w*h);
  let left=w,top=h,right=0,bottom=0;
  for(let y=0;y<h;y++){
    const start=y*w;
    let i=start,end=i+w;
    while(i<end&&a[i]===b[i])i++;
    if(i===end)continue;
    while(end>i&&a[end-1]===b[end-1])end--;
    left=Math.min(left,i-start);right=Math.max(right,end-start);
    top=Math.min(top,y);bottom=y+1;
  }
  if(bottom===0)return [];
  if((right-left)*(bottom-top)>w*h*.55)return null;
  return [left,top,right,bottom];
}

// The 2D decoder already validated and reconstructed each rectangle.
function fromReceipt(tex,image,width,height){
  const d=image?.deltaSource;
  if(!d?.from||tex.userData.frameTag!==d.from||image.displaySpace!==tex.userData.displaySpace||
     !Array.isArray(d.areas)||d.areas.length>16)return;
  let l=width,t=height,r=0,b=0;
  for(const p of d.areas){
    if(!Array.isArray(p)||p.length!==4||!p.every(Number.isSafeInteger))return;
    const [x,y,w,h]=p;
    if(x<0||y<0||w<1||h<1||w>width-x||h>height-y)return;
    l=Math.min(x,l);t=Math.min(y,t);r=Math.max(x+w,r);b=Math.max(y+h,b);
  }
  if(!b)return [];
  if((r-l)*(b-t)<=width*height*.55)return [l,t,r,b];
}
export function replaceData(tex,pixels,upload,image){
  const {width,height,data}=tex.image;
  const area=tex.userData.uploaded?fromReceipt(tex,image,width,height):undefined;
  let rect=tex.userData.uploaded?(area??differences(data,pixels,width,height)):null;
  tex.userData.fromReceipt=!!area;
  tex.userData.frameTag=image?.frameTag;
  tex.userData.displaySpace=image?.displaySpace;
  if(rect?.length){
    try{upload(rect);}catch{rect=null;}
  }
  tex.image.data=pixels;
  if(!rect){
    tex.userData.uploaded=false;
    tex.needsUpdate=true;
  }
  tex.userData.uploadBytes=rect?(rect.length?(rect[2]-rect[0])*(rect[3]-rect[1])*4:0):pixels.length;
}