// SPDX-License-Identifier: GPL-3.0-only
import {dialog,element} from './chromove-instances.mjs';
import {review,decode,png,reduced,surface} from './chromove-review.mjs';
import {previewBar,previewFrame} from './chromove-candidate.mjs';
import {tilePng} from './texture-output.mjs';

export const modes={
  analyze:['AI 分析选区','分析当前贴图的主体、构图、配色、纹理连续性和可改进之处。仅提出建议。'],
  complete:['AI 补全设计','延续当前主体、配色和线条，补全缺失的设计，使边缘自然衔接。'],
  optimize:['AI 优化主体','保持主体身份、位置和构图，优化细节、明暗层次、轮廓和配色。']
};
export function regionItems(selection,run){
  return Object.entries(modes).map(([id,[label]])=>({label,run:()=>run(selection,id)}));
}
export function cropRegion(bitmap,selection){
  const [l,t,r,b]=selection.rect,n=bitmap.width;
  if(n!==bitmap.height||![l,t,r,b].every(v=>Number.isFinite(v)&&v>=0&&v<=1)||r<=l||b<=t)
    throw Error('请在同一张 UV 贴图中选择有效区域');
  if(selection.coverage||selection.feather)throw Error('请选择未羽化的矩形、套索或钢笔区域');
  const x=Math.floor(l*n),y=Math.floor(t*n),w=Math.ceil(r*n)-x,h=Math.ceil(b*n)-y;
  const mask=surface(w,h),g=mask.getContext('2d');
  const regions=selection.regions||[selection.polygon?[selection.polygon]:[[[l,t],[r,t],[r,b],[l,b]]]];
  for(const rings of regions){
    g.beginPath();
    for(const ring of rings){
      for(const [u,v] of ring)g.lineTo(u*n-x,v*n-y);
      g.closePath();
    }
    g.fill('evenodd');
  }
  const original=surface(w,h),ctx=original.getContext('2d');
  ctx.drawImage(bitmap,-x,-y);
  const clipped=im=>{
    const out=surface(w,h),c=out.getContext('2d');
    c.drawImage(im,0,0,w,h);c.globalCompositeOperation='destination-in';c.drawImage(mask,0,0);
    return out;
  };
  const side=Math.max(w,h),left=Math.min(x,n-side),top=Math.min(y,n-side);
  return {bounds:[x/n,y/n,(x+w)/n,(y+h)/n],original:clipped(original),clipped,placement:{x:(left+side/2)/n,y:(top+side/2)/n,scale:side/n},
    patch(candidate){
      const out=surface(side);out.getContext('2d').drawImage(candidate,x-left,y-top);
      return png(out);
    }};
}
export async function regionStudio({doc,name,selection,mode,preview,commit}){
  const d=dialog('模型选区 · 当前颜色贴图'),abort=new AbortController();
  d.box.classList.add('region-studio');d.box.addEventListener('close',()=>abort.abort());
  const pair=element('div',null,d.body);pair.className='region-images';
  const original=element('div','原选区',pair),after=element('div','候选图',pair);
  const action=element('select',null,d.body);action.setAttribute('aria-label','选区 AI 命令');
  for(const [id,[label]] of Object.entries(modes))action.add(new Option(label,id));
  const input=element('textarea',null,d.body);input.setAttribute('aria-label','选区要求');
  action.value=mode;action.onchange=()=>input.value=modes[action.value][1];action.onchange();
  const analysis=element('div',null,d.body);analysis.className='region-analysis';
  const more=element('details',null,d.body);
  element('summary','参考旧作与继续修改',more);
  const ref=element('input',null,more);ref.type='file';ref.accept='image/png,image/jpeg,image/webp';
  ref.setAttribute('aria-label','可选参考图');
  const remove=element('button','移除参考图',more);remove.type='button';
  const thumb=element('div',null,more);
  const prior=element('input');prior.type='checkbox';prior.disabled=true;
  const label=element('label',null,more);label.append(prior,' 以刚才的候选为底稿继续修改');
  let crop,candidate,guide;
  remove.onclick=()=>{ref.value='';guide=null;thumb.replaceChildren();};
  ref.onchange=async()=>{
    const file=ref.files[0];guide=null;thumb.replaceChildren();
    if(!file)return;
    if(file.size>16*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)){
      ref.value='';d.status.textContent='请选择 16 MiB 以内的 PNG、JPEG 或 WebP。';return;
    }
    try{
      const bitmap=await createImageBitmap(file);
      try{
        if(file!==ref.files[0])return;
        guide=reduced(bitmap,1024);
        thumb.append(reduced(guide,144),' 核对后将与选区一起发送');
      }finally{bitmap.close();}
    }catch{if(file===ref.files[0]){ref.value='';d.status.textContent='参考图读取失败。';}}
  };
  const ask=d.button(d.footer,'预览发送内容',async()=>{
    const id=action.value;
    if(ref.files[0]&&!guide)throw Error('请等待参考图加载或移除参考图。');
    const current=prior.checked&&candidate?candidate:crop.original;
    let canvas=current;
    if(guide){
      const base=reduced(current,1024),w=base.width,h=base.height;
      canvas=surface(w*2,h);
      const c=canvas.getContext('2d'),scale=Math.min(w/guide.width,h/guide.height);
      const gw=guide.width*scale,gh=guide.height*scale;
      c.drawImage(base,0,0);c.drawImage(guide,w+(w-gw)/2,(h-gh)/2,gw,gh);
    }
    const result=await review({doc,kind:id==='analyze'?'vision':'edit',source:'region',canvas,
      title:modes[id][0],prompt:input.value+(guide?' 左半幅为当前选区，右半幅仅供风格参考。仅处理左半幅。':'')+
      (id==='analyze'?'':guide?' 仅输出左半幅对应的单张修改图，禁止拼图和外框。':' 维持画幅和原图坐标，不添加外框。')});
    if(!result)return;
    if(result.text){analysis.textContent=result.text;d.status.textContent='分析完成，可继续补全或优化';return;}
    const im=await decode(result.data);
    if(guide&&Math.abs(Math.log((im.width/im.height)/(current.width/current.height)))>0.18)
      throw Error('结果与选区比例不符，未回贴。请检查模型是否返回了拼图。');
    candidate=crop.clipped(im);prior.disabled=false;
    after.replaceChildren('候选图',reduced(candidate,500));apply.disabled=false;
    d.status.textContent='已裁回选区 · 尚未保存';
    if(preview)previewBar(d,preview,previewFrame(candidate,crop.bounds),apply);
  });
  const apply=d.button(d.footer,'原位新增图层',async()=>{
    if(!candidate)return;
    d.body.inert=true;
    try{await commit(crop.patch(candidate),crop.placement);d.box.close();}
    finally{d.body.inert=false;}
  },true);
  apply.disabled=ask.disabled=true;
  d.box.showModal();d.status.textContent='合成当前颜色贴图…';
  try{
    const blob=await tilePng(doc,name,1001,'color',abort.signal);
    const image=await createImageBitmap(blob);
    try{crop=cropRegion(image,selection);}finally{image.close();}
    original.append(reduced(crop.original,500));ask.disabled=false;
    d.status.textContent=crop.original.width+' × '+crop.original.height+' · 仅发送选区像素';
  }catch(e){d.status.textContent=e.message;}
}
