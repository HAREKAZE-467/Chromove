// SPDX-License-Identifier: GPL-3.0-only
// This is a temporary solver constraint. Save persists the resulting UVs,
// never edits the registered mesh or the user's source selection.
function solve(payload,signal){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./d5-uv-worker.mjs',import.meta.url),{type:'module'});
    function finish(fn,value){
      signal.removeEventListener('abort',cancel);
      worker.terminate();fn(value);
    }
    function cancel(){finish(reject,signal.reason);}
    signal.addEventListener('abort',cancel,{once:true});
    worker.onerror=()=>finish(reject,Error('构图展开线程不可用，仍可选择连续主图。'));
    worker.onmessage=({data})=>data.error?finish(reject,Error(data.error)):finish(resolve,data);
    try{worker.postMessage(payload);}catch(e){finish(reject,e);}
  });
}
const id=f=>f.id.join(':');
function hit(face,p){
  return face.coverage.some(tri=>{
    const pts=tri.map(b=>[0,1].map(k=>b.reduce((s,w,i)=>s+w*face.designUv[i][k],0)));
    const signs=pts.map(([x,y],i)=>{
      const [a,b]=pts[(i+1)%3];
      return (a-x)*(p[1]-y)-(b-y)*(p[0]-x);
    });
    return signs.every(v=>v>=0)||signs.every(v=>v<=0);
  });
}
export function compositionTools({html,choice,button,refresh,controls}){
  const panel=html('section'),summary=html('span');
  panel.setAttribute('aria-label','构图自适应设置');
  const strength=choice('展开强度',[['','自动平衡'],['0','保持主视角'],['.3','轻度展开 30%'],['.65','混合展开 65%'],['1','尽量保长 100%']]);
  const protectedIds=new Set();
  let picking=false,text='';
  const pin=button('保护重点面',()=>{picking=!picking;controls();});
  const clear=button('清除保护',()=>{picking=false;protectedIds.clear();refresh();});
  panel.append(strength,pin,clear,summary);
  panel.style.cssText='font-size:12px;color:#afc6d7;margin-block:6px';
  for(const c of [strength,pin,clear])c.style.marginRight='6px';
  strength.onchange=()=>{picking=false;refresh();};
  return {
    panel,
    reset(){strength.value='';picking=false;protectedIds.clear();text='';},
    sync(show,busy,ready){
      panel.hidden=!show;
      if(!show)picking=false;
      strength.disabled=busy;
      pin.disabled=busy||!ready;
      clear.disabled=busy||!protectedIds.size;
      pin.setAttribute('aria-pressed',String(picking));
      pin.textContent=picking?'结束点选':'保护重点面';
      summary.textContent=(picking?'点击预览锁定或解除该面主视角比例。':ready?text:'')+
        (protectedIds.size?' · 已保护 '+protectedIds.size+' 面':'');
    },
    picking:()=>picking,
    locked:face=>protectedIds.has(id(face)),
    click(chart,p){
      const face=chart.faces.findLast(f=>hit(f,p));
      if(!face)return controls('点在可画范围内，点击同一面可取消保护。');
      const k=id(face);
      if(protectedIds.has(k))protectedIds.delete(k);else protectedIds.add(k);
      refresh();
    },
    async project(faces,frame,signal){
      const result=await solve({faces,frame,protectedIds:[...protectedIds],
        strength:strength.value===''?null:Number(strength.value)},signal);
      const {unfolded,seams,limited}=result.stats;
      text='展开 '+unfolded+' 面 · 跨 UV 接合 '+seams+' 边'+(limited?' · '+limited+' 区已降低强度':'');
      return result;
    }
  };
}
