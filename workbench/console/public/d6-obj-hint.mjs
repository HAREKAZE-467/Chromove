// SPDX-License-Identifier: GPL-3.0-only
const shift=document.querySelector('#new-paint-shift-v'),file=document.querySelector('#new-paint-model'),drop=document.querySelector('#new-paint-model-drop');
if(shift&&file&&drop){
 const out=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('div');
 out.append(summary,list);out.hidden=true;drop.after(out);
 list.style.cssText='max-height:9em;overflow:auto;overflow-wrap:anywhere;font-size:12px';
 let rows=[],worker;
 const tr=(zh,en,ja)=>{const lang=document.documentElement.lang;return lang.startsWith('en')?en:lang.startsWith('ja')?ja:zh};
 function show(){
  out.hidden=!rows.length;if(!rows.length)return;
  const off=Number(shift.value),sum=[0,1,2].map(i=>rows.reduce((s,r)=>s+r.out[i],0));
  const best=sum[1]===Math.min(...sum)?0:sum[0]<sum[2]?-1:1;
  const note=best!==off&&sum[best+1]<sum[off+1]?' · '+tr('建议','Suggested','推奨')+' V '+(best>0?'+':'')+best:'';
  const label=tr('移位后越界面','Faces outside after shift','移動後の範囲外の面');
  summary.textContent='OBJ · '+label+' '+sum[off+1]+note;
  list.replaceChildren(...rows.map(r=>{
   const el=document.createElement('div'),range=k=>[r.min,r.max].map(v=>(v+k).toFixed(5)).join(' … ');
   el.textContent=r.slot+' · V '+range(0)+' → '+range(off)+' · '+r.out[off+1]+' / '+r.faces;return el;
  }));
 }
 function scan(files){
  worker?.terminate();rows=[];show();
  const models=[...files].filter(f=>/\.obj$/i.test(f.name));if(models.length!==1)return;
  const current=worker=new Worker(new URL('./d6-obj-worker.mjs',import.meta.url),{type:'module'});
  current.onmessage=e=>{current.terminate();if(worker===current){rows=e.data;show()}};
  current.onerror=()=>current.terminate();current.postMessage(models[0]);
 }
 for(const el of [file,document.querySelector('#model-folder-input')])el?.addEventListener('change',()=>scan(el.files),true);
 drop.addEventListener('drop',e=>scan(e.dataTransfer.files),true);
 document.querySelector('#clear-new-paint-model')?.addEventListener('click',()=>scan([]));
 file.closest('dialog')?.addEventListener('close',()=>scan([]));
 shift.addEventListener('change',show);
}
