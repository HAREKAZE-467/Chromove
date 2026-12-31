// SPDX-License-Identifier: GPL-3.0-only
import {inspectSkin} from './skin-readback.mjs';
import {captureVisual} from './visual-capture.mjs';
import {tr} from './surface-impact.mjs';
import {protectionDialog} from './layer-protection.mjs';

const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
export function projectBinding(doc){
  const pairs=doc.paint.wtBinding?.slots;
  return {textureSets:[doc.source.material,...Object.keys(doc.paint.textureSets??{})].map(slot=>{
    const row=pairs?.find(r=>r[0]===slot);
    return {slot,optionalMaterial:true,sources:{color:row?.[2]|| (row?slot:slot+'_c'),material:row?.[1]||slot+'_n'}};
  })};
}
export async function compareViews(doc,skin,options,signal){
  skin.report.model='not_rendered';
  skin.validate([doc.source.material,...Object.keys(doc.paint.textureSets??{})]);
  const frames=[];
  for(const source of [undefined,skin]){
    signal.throwIfAborted();
    const [frame]=await captureVisual(doc,options,{signal,skin:source});
    if(!frame?.png||!frame.meta?.modelSha256)throw Error('missing_frame');
    frames.push(frame);
  }
  const [a,b]=frames.map(f=>f.meta);
  if(a.modelSha256!==b.modelSha256||a.revision!==b.revision||JSON.stringify(a.camera)!==JSON.stringify(b.camera))
    throw Error('view_changed');
  skin.report.model='rendered';
  return frames;
}
function status(report,reason){
  const files={parsed:tr('已解析','Parsed','解析済み'),single:tr('含单层，按顶层预览','Single mip present, top level preview','単一レベルあり、最上位を表示'),
    incomplete:tr('不完整','Incomplete','不完全')};
  const content={equal:tr('像素相同','Pixels match','画素一致'),different:tr('有差异','Differences','差分あり'),
    no_reference:tr('未提供对照包','No reference','比較用なし'),incomplete:tr('未完全核实','Incomplete','未確認あり')};
  const model=report.model==='rendered'?tr('已生成同机位对照','Same camera views ready','同一視点で表示'):
    tr('未渲染','Not rendered','未描画')+(reason?' · '+reason:'');
  return [tr('文件','Files','ファイル')+' · '+files[report.files],
    tr('内容','Content','内容')+' · '+content[report.content],
    tr('模型','Model','モデル')+' · '+model,
    tr('客户端 · 未实测','Game client · Untested','ゲーム内 · 未検証')].join('  |  ');
}
export function reviewSkin(doc){
  const {dialog,body,message,footer}=protectionDialog(tr('成品回读','Inspect skin','成品を確認'));
  dialog.id='skin-review';dialog.style.width='min(920px,90vw)';
  const controller=new AbortController(),{signal}=controller;
  dialog.addEventListener('close',()=>controller.abort());
  const input=(text,accept)=>{
    const row=el('label',text+'  '),file=Object.assign(el('input'),{type:'file',accept});
    row.append(file);body.append(row);return file;
  };
  const archive=input(tr('成品包','Skin package','スキンパック'),'.zip');
  const dir=input(tr('或选择目录','Or select folder','またはフォルダー'),'.dds,.blk');dir.webkitdirectory=true;
  archive.onchange=()=>dir.value='';dir.onchange=()=>archive.value='';
  const control=input(tr('对照包（可选）','Reference (optional)','比較用（任意）'),'.zip');
  const manifest=input(tr('绑定清单（可选）','Binding (optional)','対応表（任意）'),'.json');
  const view=el('select');
  for(const id of ['front-left','front','front-right','top','rear','left','right'])view.add(new Option(id,id));
  const run=el('button',tr('回读并对照','Inspect and compare','読み込み・比較'));
  footer.prepend(view,run);
  const images=el('div'),rows=el('div');images.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:10px';
  body.append(images,rows);
  run.onclick=async()=>{
    const controls=[archive,dir,control,manifest,view,run];
    controls.forEach(c=>c.disabled=true);images.replaceChildren();rows.replaceChildren();
    message.textContent=tr('正在解码…','Decoding…','解析中…');
    let report={files:'incomplete',content:'incomplete',model:'not_rendered'};
    try{
      const explicit=manifest.files[0];
      const binding=explicit?JSON.parse(await explicit.text()):projectBinding(doc);
      const skin=await inspectSkin([...(archive.files.length?archive.files:dir.files)],{reference:[...control.files],binding,signal});
      report=skin.report;
      for(const r of report.rows){
        const line=el('details'),d=r.diff?.[0];
        line.append(el('summary',[r.slot,r.source,'→',r.to,r.format,r.w&&r.w+'×'+r.h,'mip '+(r.levels??0),
          r.nodes?.length?'#'+r.nodes.join(','):'',d?'Δ RGBA '+d.channels.join('/'):'',...r.issues].filter(Boolean).join(' ')));
        const data=el('pre',JSON.stringify(r,null,2));data.style.maxHeight='230px';data.style.overflow='auto';
        line.append(data);rows.append(line);
      }
      message.textContent=status(report,tr('准备中','Preparing','準備中'));
      if(binding.model&&binding.model!==doc.source.files?.[doc.source.reviewSource])throw Error('model_changed');
      const frames=await compareViews(doc,skin,{size:1024,views:[view.value],lighting:'edge',forward:'+z'},signal);
      message.textContent=status(report);
      for(const [i,f] of frames.entries()){
        const panel=el('div',i?tr('成品','On disk','成品'):tr('工程','Project','プロジェクト'));
        const img=el('img');img.src='data:image/png;base64,'+f.png;img.style.width='100%';
        panel.append(img);images.append(panel);
      }
    }catch(e){message.textContent=status(report,e.message)}
    finally{controls.forEach(c=>c.disabled=false)}
  };
}
