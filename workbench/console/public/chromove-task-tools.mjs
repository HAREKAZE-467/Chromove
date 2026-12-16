// SPDX-License-Identifier: GPL-3.0-only
export const modes={manual:'手动',collaborative:'协同',autonomous:'自主'};
export const states={paused:'已暂停',running:'执行中',awaiting_approval:'等待确认',awaiting_asset:'等待图片',
  failed:'执行受阻',uncertain:'需核对写入',done:'已完成',stopped:'已停止',
  pending:'未执行',cancelled:'已取消',prepared:'已准备',skipped:'已跳过'};
export const types={inspect:'检查贴花',transform:'调整贴花',capture:'存入素材库',source:'读取素材',combine:'组合参考',handoff:'等待外部结果'};
export const current=t=>t?.nodes.find(n=>!['done','skipped','cancelled'].includes(n.state));
export const active=t=>t&&!['done','stopped'].includes(t.state);
export const imageLayer=l=>l?.kind==='decal'&&!l.text&&!!l.image&&(l.space==='uv'||!!l.projector);
export function fit(x,y,w,h,vw,vh){
  const right=Math.max(4,vw-w-8),bottom=Math.max(4,vh-h-8);
  const bound=(v,max)=>v<18?8:v>max-10?max:v;
  return [bound(x,right),bound(y,bottom)];
}
export function localOrder(text,layer,asset){
  const input=text.trim().replaceAll('％','%').replace(/[，,]/g,' ').replace(/\s+/g,' ');
  if(['保存素材','存入素材库'].includes(input)){
    if(!asset)throw Error('请先从素材库选择图片');
    return {id:'save',type:'capture',asset};
  }
  if(!imageLayer(layer))throw Error('请在当前贴图组中选择一张图片贴花');
  if(['检查贴花','检查图层'].includes(input))return {id:'inspect',type:'inspect'};
  const move={id:layer.id,space:layer.projector?'projector':'uv'};
  if(input==='替换图片'){
    if(!asset||asset===layer.image)throw Error('请选择另一张工程图片');
    move.image=asset;
  }else{
    const parts=input.match(/^(?:(左移|右移|上移|下移)\s*(\d+(?:\.\d+)?)\s*(%)?)?\s*(?:缩放(?:到|至)?\s*(\d+(?:\.\d+)?)%)?$/);
    if(!parts||!parts[1]&&!parts[4])throw Error('暂时只支持下方列出的本地指令');
    const [,dir,distance,percent,scale]=parts;
    if(dir){
      const dx=Number(distance)/(percent?100:1);
      if(!!layer.projector===!!percent||layer.projector&&['上移','下移'].includes(dir))
        throw Error(layer.projector?'3D 投射使用模型 X 轴单位，例如右移 0.1':'2D 贴花使用贴图百分比，例如右移 5%');
      if(!(dx>0&&dx<=(percent?1:100)))throw Error('请核对移动距离');
      move.delta=[dir==='右移'?dx:dir==='左移'?-dx:0,dir==='下移'?dx:dir==='上移'?-dx:0,0];
    }
    if(scale){
      move.scaleBy=Number(scale)/100;
      if(!(move.scaleBy>0&&move.scaleBy<=10))throw Error('缩放比例应大于 0%，最多为 1000%');
    }
  }
  return {id:'adjust',type:'transform',moves:[move]};
}
const number=v=>Array.isArray(v)?v.map(number).join(' / '):typeof v==='number'?String(+v.toFixed(4)):String(v).slice(0,12);
function displacement(move){
  const [x,y,z]=move.delta;
  if(move.space==='uv'&&!z){
    return [x&&(x>0?'右移 ':'左移 ')+number(Math.abs(x)*100)+'%',
      y&&(y>0?'下移 ':'上移 ')+number(Math.abs(y)*100)+'%'].filter(Boolean).join(' · ');
  }
  if(move.space==='projector')return '模型 '+[x,y,z].map((v,i)=>v?'XYZ'[i]+' '+(v>0?'+':'')+number(v):'').filter(Boolean).join(' / ');
  return '偏移 '+number(move.delta);
}
export function report(n){
  const labels={x:'X',y:'Y',center:'中心',size:'尺寸',scale:'比例',image:'图片'};
  if(n.receipt?.changes)return n.receipt.changes.map(c=>(labels[c.field]||c.field)+' '+number(c.before)+' → '+number(c.after)).join('　');
  if(n.output?.selection){
    const [x,y,r,b]=n.output.selection;
    return '选区外框　宽 '+number((r-x)*100)+'%　高 '+number((b-y)*100)+'%';
  }
  if(n.output?.layers)return n.output.layers.map(l=>(l.space==='uv'?'2D　中心 '+number([l.x,l.y])+'　比例 '+number(l.scale):'3D　中心 '+number(l.center)+'　尺寸 '+number(l.size))+
    (l.blocked?' · 不可编辑':'')).join('，')||'没有匹配的图片贴花';
  if(n.receipt?.ids)return n.receipt.added?'已添加到个人素材库':'素材已在库中';
  if(n.spec.type==='transform')return n.spec.moves.map(m=>[
    m.image||n.spec.useAsset?'替换图片':'',m.delta?displacement(m):'',m.scaleBy?'缩放至当前的 '+number(m.scaleBy*100)+'%':''
  ].filter(Boolean).join(' · ')).join('，');
  return '';
}
