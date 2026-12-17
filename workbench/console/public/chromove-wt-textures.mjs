// SPDX-License-Identifier: GPL-3.0-only
import {sourceMessage} from './chromove-wt-status.mjs';

const status={missing:'未找到',conflict:'同名冲突',decoded:'已解码',fallback:'已降级',unavailable:'仅原始记录',local:'玩家文件'};
export function installTextureReview(panel,picker,build,call,active,choices,files){
  const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
  const button=(label,id,fn)=>{
    const b=node('button',label);b.type='button';b.dataset.textures=id;b.onclick=fn;return b;
  };
  const inspect=button('核对原始贴图','inspect',()=>void run('inspect'));
  const acquire=button('另存原始贴图与 PNG…','acquire',()=>void run('acquire'));
  const restore=button('恢复自动匹配','reset',()=>{if(!running&&!build.disabled){reset();void run('inspect');}});
  const cancel=button('取消读取','cancel',stop);
  const summary=node('small',''),note=node('small',''),list=node('div',''),tools=node('div','');
  const missing=button('只补缺项…','missing',()=>void run('texture-files',{mode:'missing'}));
  const matching=button('按原名批量补图…','matching',()=>void run('texture-files',{mode:'matching'}));
  const exportList=button('保存核对清单…','report',()=>{
    if(!review)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(review.report,null,2)],{type:'application/json'}));
    const link=document.createElement('a');link.download='chromove-wt-materials.json';link.href=url;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  });
  tools.append(missing,matching,exportList);
  summary.setAttribute('role','status');note.setAttribute('aria-live','polite');
  list.style.maxHeight='220px';list.style.overflow='auto';
  panel.append(inspect,restore,cancel,summary,tools,note,list,acquire);
  let running,review,owner;
  function invalidate(){
    review=null;acquire.hidden=tools.hidden=true;
  }
  function release(){
    if(owner)void call('release-textures',owner);
    owner=null;
  }
  function reset(){
    release();files.clear();choices.clear();invalidate();cancel.hidden=true;inspect.disabled=!picker.value;
    list.replaceChildren();summary.textContent=note.textContent='';
  }
  picker.addEventListener('change',reset);reset();
  function render(report){
    const {textures,scan}=report;
    const n=textures.filter(t=>t.source?.width).length;
    const local=textures.filter(t=>t.status==='local').length;
    const shared=textures.filter(t=>t.bindings.length>1).length;
    summary.textContent='模型引用 '+textures.length+' 项 · 二维可用 '+n+' 项 · 本地补图 '+local+' 项 · 共用 '+shared+' 项\n'+
      '新读 '+scan.refreshed+' 包 · 复用 '+scan.reused+' 包 · 跳过 '+scan.skipped+' 项。仅核对当前模型材质。';
    const opened=new Set([...list.querySelectorAll('details[open]')].map(el=>el.dataset.key));
    list.replaceChildren();
    const rows=[...textures].sort((a,b)=>Number(!!a.source)-Number(!!b.source));
    for(const row of rows){
      const item=node('details',''),src=row.source;
      item.dataset.key=row.key;item.open=opened.has(row.key);
      item.append(node('summary',row.key+' · '+status[row.status]+(src?' · '+src.width+'×'+src.height+(src.hq?' 高清':''):'') ));
      item.append(node('small',row.bindings.map(ref=>ref.list+' #'+ref.material+' '+ref.slot).join('、')));
      if(row.status==='local'){
        item.append(node('small','选用 '+src.file+' · '+src.format+' · '+src.mips+' 级 · 游戏来源 '+status[row.gameStatus]));
        if(row.gameSource)item.append(node('small','原来源 '+row.gameSource.pack+' · '+row.gameSource.width+'×'+row.gameSource.height));
        if(!src.alpha&&row.bindings.some(b=>b.slot==='t2'))item.append(node('small','文件无独立 Alpha，法线 X 会使用默认值。'));
      }else if(src)item.append(node('small','选用 '+src.pack+' · '+src.format+' · '+src.compression+' · '+src.mips+' 级'));
      if(src?.sha256)item.append(node('small','SHA-256 '+src.sha256));
      for(const s of row.variants??[])if(!src||src.pack!==s.pack){
        item.append(node('small',s.pack+' · '+(s.reason||s.width+'×'+s.height+' · '+s.kind+' · '+s.mips+' 级')));
      }
      const options=(row.variants??[]).filter(s=>s.kind==='2d'&&s.sha256);
      if(options.length>1){
        const select=node('select','');
        select.setAttribute('aria-label',row.key+' 贴图来源');
        if(files.has(row.key))select.add(new Option('玩家文件 · '+src.file,'local'));
        select.add(new Option('自动匹配（同级冲突时跳过）',''));
        for(const s of options)select.add(new Option(s.width+'×'+s.height+' · '+s.pack,s.sha256));
        select.value=files.has(row.key)?'local':choices.get(row.key)??'';
        select.onchange=()=>{
          if(select.value==='local')return;
          files.delete(row.key);
          select.querySelector('option[value=local]')?.remove();
          if(select.value)choices.set(row.key,select.value);else choices.delete(row.key);
          invalidate();
          summary.textContent='已修改来源。重新核对后可另存，建工程时会按所选内容校验。';
        };
        item.append(select);
      }
      if(row.bindings.some(b=>b.slot==='t0'||b.slot==='t2')){
        const text=row.bindings.length>1?'选文件并共用到 '+row.bindings.length+' 处…':'选择本地贴图…';
        item.append(button(text,'file',()=>void run('texture-files',{mode:'one',key:row.key})));
        if(files.has(row.key))item.append(button('撤回补图','remove',()=>{
          if(build.disabled||running)return;
          files.delete(row.key);void run('inspect');
        }));
      }
      for(const s of row.failures??[])item.append(node('small',s.reason));
      list.append(item);
    }
    tools.hidden=false;
    missing.disabled=!rows.some(row=>!row.source&&row.bindings.some(b=>b.slot==='t0'||b.slot==='t2'));
    acquire.hidden=!rows.some(t=>t.status==='local'||t.variants?.some(s=>s.sha256));
  }
  async function run(op,extra={}){
    if(!active()||!picker.value||running||build.disabled)return;
    if(op==='texture-files'&&!review){summary.textContent='请先重新核对贴图，再选择文件。';return;}
    const token=running=owner=picker.value;
    list.inert=tools.inert=true;
    inspect.disabled=acquire.disabled=build.disabled=picker.disabled=restore.disabled=true;
    note.textContent='';
    try{
      if(op==='texture-files'){
        const result=await call(op,token,review.digest,extra);
        if(!active())return;
        if(result?.status==='cancelled')return;
        if(result?.status!=='ok')throw Error(sourceMessage(result?.status));
        note.textContent=result.issues.join('\n');
        if(!result.added.length)return;
        for(const {key,ticket} of result.added){choices.delete(key);files.set(key,ticket);}
        op='inspect';
      }
      if(op==='inspect')invalidate();
      cancel.hidden=false;
      summary.textContent=op==='inspect'?'正在核对本机包、尺寸与通道…':'正在保存原始贴图和独立 RGBA 图…';
      const reply=await call(op,token,review?.digest);
      if(!active())return;
      if(reply?.status==='cancelled'){summary.textContent='本次读取已取消。';return;}
      if(reply?.status==='game-path')throw Error('请在游戏安装目录以外保存。');
      if(reply?.status!=='ok')throw Error(sourceMessage(reply?.status));
      if(op==='inspect'){
        review=reply;render(reply.report);
      }else summary.textContent='已保存 '+reply.report.fileCount+' 份原始或解码文件及清单 · '+reply.dir;
    }catch(e){
      if(active()){summary.textContent=e.message;if(op==='inspect')invalidate();}
    }finally{
      running=null;cancel.hidden=true;list.inert=tools.inert=false;
      if(active())inspect.disabled=acquire.disabled=build.disabled=picker.disabled=restore.disabled=false;
    }
  }
  function stop(){if(running)void call('cancel-textures',running);}
  return ()=>{stop();release();picker.removeEventListener('change',reset);};
}
