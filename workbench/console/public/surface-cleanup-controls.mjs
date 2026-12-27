// SPDX-License-Identifier: GPL-3.0-only
import {currentLanguage} from './workbench-language.mjs';

const words={
 auto:['自动清理','Auto clean','自動整理'],
 hide:['隐藏选中','Hide selected','選択を隠す'],
 pick:['点选隐藏','Click to hide','クリックで隠す'],
 restore:['点选恢复','Click to restore','クリックで戻す'],
 all:['恢复全部','Restore all','すべて戻す'],
 done:['完成','Done','完了'],
 cancel:['取消计算','Cancel','キャンセル'],
 pending:['正在识别小件…','Finding small parts…','小物を検出中…'],
 none:['未发现其他可清理的小件','No more fittings found','ほかに小物はありません'],
 error:['无法分析当前模型，请在原始模型重试','Try again on the original model','元のモデルで再試行してください'],
 tip:['仅临时隐藏小件，退出选面时恢复','Temporarily hide fittings until you exit selection','面選択を終了すると元に戻ります'],
 selected:['隐藏选区涉及的整张三角面','Hide entire triangles touched by the selection','選択に含まれる三角形全体を隠します'],
 hiding:['点击隐藏整件 · Esc 完成','Click to hide a part · Esc to finish','クリックで部品を隠す · Esc で終了'],
 restoring:['只看隐藏件 · 点击恢复 · Esc 完成','Hidden parts only · Click to restore · Esc to finish','非表示部品のみ · クリックで戻す · Esc で終了'],
 count:['已隐藏 # 件 · 退出选面时恢复','# parts hidden until you exit selection','# 個を非表示 · 面選択終了で戻ります']
};
const tr=k=>words[k][({'en':1,ja:2})[currentLanguage()]||0];

export function cleanupControls({viewport,active,selected,change,redraw,focus}){
  const root=document.createElement('div'),bar=document.createElement('div'),note=document.createElement('div');
  root.className='cm-cleanup';root.translate=false;
  bar.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px';
  note.style.cssText='font-size:12px;color:var(--studio-muted,#bbb);line-height:1.45;margin:4px 0';
  note.setAttribute('role','status');
  bar.className='cm-setting';bar.style.setProperty('display','grid','important');root.append(bar,note);
  const buttons={};
  for(const k of ['auto','hide','restore','all']){
    const b=document.createElement('button');b.type='button';b.dataset.clean=k;
    b.onclick=()=>run(k);buttons[k]=b;bar.append(b);
  }
  let tool='',task=null,model=null,notice='',last='';
  const api=()=>viewport()?.cleanup;
  function sync(block){
    const count=api()?.count||0;
    const labels={auto:task?'cancel':'auto',hide:tool==='hide'?'done':selected().length?'hide':'pick',restore:tool==='restore'?'done':'restore',all:'all'};
    for(const [k,b] of Object.entries(buttons)){
      if(b.textContent!==tr(labels[k]))b.textContent=tr(labels[k]);
      b.title=k==='auto'&&!task?tr('tip'):k==='hide'&&labels.hide==='hide'?tr('selected'):b.textContent;
      b.disabled=!!block||!!task&&k!=='auto';
      b.hidden=(k==='restore'||k==='all')&&!count||!!tool&&k!==tool&&k!=='all';
      b.style.background=tool===k?'#366663':'';
      b.setAttribute('aria-pressed',String(tool===k));
    }
    note.textContent=task?tr('pending'):tool?tr(tool==='hide'?'hiding':'restoring'):notice|| (count?tr('count').replace('#',api().pieces):'');
    note.hidden=!note.textContent;
    root.dataset.hiddenFaces=String(count);root.dataset.tool=tool;
  }
  function clear(){
    task?.abort();task=null;tool='';notice='';last='';
    model?.reset();model=null;
  }
  function finish(){
    if(!task&&!tool)return false;
    task?.abort();task=null;tool='';last='';
    if(model?.inspecting)model.apply(false);
    redraw();focus();return true;
  }
  async function run(k){
    if(!active())return;
    if(k==='all'){clear();change();focus();return;}
    if(finish())return;
    const c=api();if(!c)return;
    model=c;notice='';
    const controller=task=new AbortController();
    redraw();focus();
    try{
      await c.prepare(controller.signal);
      if(task!==controller||!active()||api()!==c)return;
      if(k==='auto'){
        const before=c.count;c.auto();
        if(c.count===before)notice=tr('none');
      }else if(k==='hide'&&selected().length)c.change(selected().map(r=>r.id),true);
      else{tool=k;if(k==='restore')c.apply(true);}
    }catch(e){
      if(!controller.signal.aborted){notice=tr('error');console.warn('Surface cleanup',e.message);}
    }finally{
      if(task===controller){task=null;change();focus();}
    }
  }
  function pick(e,commit){
    if(!tool)return;
    const v=viewport(),id=v.hit(e.clientX,e.clientY),key=id?.join(':')||'';
    if(!commit&&last===key)return;
    last=key;
    const ids=model.group(id);
    if(commit&&ids.length){
      model.change(ids,tool==='hide');
      if(!model.count)tool='';
      last='';change();
    }else v.show([],ids.map(id=>({id,triangles:[[[1,0,0],[0,1,0],[0,0,1]]]})));
  }
  return {root,sync,clear,finish,pick,get engaged(){return !!task||!!tool},get tool(){return tool}};
}
