// SPDX-License-Identifier: GPL-3.0-only
import {axes,basis,arrow,direction,turn,pose,viewSettings,eye,dot,neg,validFrame} from './d4-axes.mjs';
import {exchange} from './d5-view-pack.mjs';
import {proof} from './d4-proof.mjs';
const el=(name,text='')=>Object.assign(document.createElement(name),{textContent:text});
function button(text,title,run){
  const b=el('button',text);b.type='button';b.title=title;b.onclick=run;return b;
}
function select(label,values){
  const s=el('select');s.setAttribute('aria-label',label);s.setAttribute('data-no-custom-select','');
  for(const [value,title] of values)s.append(new Option(title,value));
  return s;
}
const opts=[['current','打开时视角'],['main','已记主视'],['aux','已记辅视'],['left','左侧'],['right','右侧'],
  ['top','正俯视'],['sl','左前斜视'],['sr','右前斜视'],['front','正前'],['rear','正后'],
  ['gunLeft','炮塔左侧'],['gunRight','炮塔右侧'],['gun','沿炮口俯视']];
function row(){
  const r=el('div');r.style.cssText='display:flex;gap:5px;align-items:center;flex-wrap:wrap';return r;
}
function tile(label){
  const box=el('div'),c=el('canvas'),note=el('div',label);
  c.width=602;c.height=224;c.setAttribute('aria-label',label);
  c.style.cssText='width:100%;display:block;background:#101923;border-radius:4px';
  note.style.cssText='font-size:12px;margin:4px 0;color:#a7d9db';
  box.style.cssText='flex:1;min-width:140px';box.append(note,c);
  return {box,c,note};
}
export function mountReading({project,redraw,observe}){
  const root=el('section'),top=row(),toolbar=row(),extra=el('details'),line=row(),checks=row();
  root.className='d4-reading';root.hidden=true;
  root.style.cssText='padding:8px;background:#19232c;border-radius:7px;margin:4px 0;color:#e6edf3;font-size:12px';
  const axis=axes.map(a=>[a,a.toUpperCase()]);
  const front=select('主图车头轴',axis),up=select('主图车顶轴',axis);
  const yaw=Object.assign(el('input'),{type:'text',inputMode:'decimal',maxLength:8,value:0,title:'相对车头，向右转为正角度'});
  yaw.setAttribute('aria-label','炮塔偏角');yaw.style.cssText='width:64px;min-width:64px;display:inline-block;text-align:center;color:#eaf1f4;background:#263b49;border:1px solid #49616d;border-radius:5px;padding:4px';
  const main=select('主观察角',opts),aux=select('辅助观察角',[['offset','随主视偏转'],...opts]);
  const first=tile('主视试读'),second=tile('辅视试读'),note=el('span'),feedback=el('span'),summary=el('summary','车体方向与炮塔');
  const flip=button('水平翻转','翻转新稿映射',()=>adjust('flip'));
  const ccw=button('左转 90°','逆时针旋转新稿',()=>adjust('ccw'));
  const cw=button('右转 90°','顺时针旋转新稿',()=>adjust('cw'));
  const reset=button('复位','恢复当前主视的正读方向',()=>adjust('reset'));
  const remember=button('记住视角','按工程和模型记录车体方向、炮塔角和两组观察方向',save);
  const actions=[ccw,cw,flip,reset];
  const label=el('strong','主视');
  top.append(label,main,el('strong','辅视'),aux,...actions,remember);
  checks.append(first.box,second.box);
  summary.style.cursor='pointer';extra.append(summary,line);
  line.append(el('span','车头'),front,el('span','车顶'),up,el('span','炮塔偏角'),yaw,el('span','° · 右转为正'));
  const transfer=row(),picker=el('input');
  picker.type='file';picker.accept='.json';picker.hidden=true;
  const exp=button('导出观察预设','导出当前主辅视角、轴向、炮塔角和已命名区域',()=>pack());
  const imp=button('导入观察预设','仅添加未命名区域。视角可试用，点记住视角后长期保留。',()=>picker.click());
  transfer.append(exp,imp,picker);extra.append(transfer);
  picker.onchange=()=>{const f=picker.files[0];picker.value='';if(f)void pack(f);};
  async function pack(file){
    if(!state||busy||saving)return;
    const local=state;
    try{
      request?.abort();request=new AbortController();saving=true;sync();
      const result=await exchange(local,request.signal,file?null:{...profile(),main:shot(),aux:secondary()},file);
      if(state!==local)return;
      if(!result){feedback.textContent='已导出当前观察预设';return;}
      const p=result.profile;
      local.touched=true;local.stored=p;
      front.value=p.front;up.value=p.up;yaw.value=p.yaw;
      main.value='main';aux.value='aux';saving=false;sync();
      window.dispatchEvent(new CustomEvent('d5-label-import',{detail:{id:local.id,sha:local.sha}}));
      adjust('reset');
      if(!feedback.textContent)feedback.textContent='已补入 '+result.added+' 个名称，原名称保留。可点记住视角保存方向。';
    }catch(e){if(state===local)feedback.textContent=e.message;}
    finally{if(local===state){saving=false;sync();}}
  }
  toolbar.append(extra,feedback);
  feedback.style.color='#ffc887';toolbar.style.justifyContent='space-between';
  note.style.cssText='color:#95afc1';root.append(top,checks,toolbar,note);
  let state=null,request=null,ticket=0,busy=false,saving=false,visible=false;
  const profile=()=>({...state.stored,front:front.value,up:up.value,yaw:yaw.value.trim()?Number(yaw.value):NaN});
  const shot=()=>main.value==='tilt'?state.tilt:main.value==='source'?state.original:direction(main.value,profile(),state.camera);
  const secondary=()=>direction(aux.value,profile(),aux.value==='offset'?shot():state.camera);
  const mapping=()=>state.ops.reduce(turn,shot());
  const sync=()=>{
    const disabled=busy||saving;
    for(const c of [main,aux,front,up,yaw,remember,exp,imp])c.disabled=disabled;
    for(const c of actions){c.hidden=!!state?.saved;c.disabled=disabled||!state?.last;}
    for(const s of [main,aux])for(const opt of s.options)if(['main','aux'].includes(opt.value))opt.disabled=!state?.stored;
    label.textContent=state?.saved?'检查视角':'主视';
  };
  function clear(){
    ticket++;delete root.dataset.proof;request?.abort();saving=false;state=null;root.hidden=true;
  }
  function begin(input,sha,config={},saved=null){
    clear();
    const camera=pose(input.frame),id=project.document.id;
    const record=config.reading;
    state={id,sha,camera,ops:[],stored:record,saved:!!saved,last:null};
    front.value=config.frontAxis||record?.front||'+z';up.value=config.upAxis||record?.up||'+y';
    if(!front.value||!up.value||front.value[1]===up.value[1]){front.value='+z';up.value='+y';}
    yaw.value=record?.yaw??0;main.value=record?'main':'current';aux.value=record?'aux':'offset';
    feedback.textContent='';extra.open=false;
    summary.textContent='车头 '+front.value.toUpperCase()+'　车顶 '+up.value.toUpperCase()+'　炮塔 '+yaw.value+'°';
    main.querySelector('option[value="tilt"]')?.remove();main.querySelector('option[value="source"]')?.remove();
    if(saved){
      if(validFrame(saved.frame)){
        state.original=pose(saved.frame);
        main.append(new Option('稿件坐标','source'));
        main.value='source';
      }
      if(!record){
        const local=state;
        request=new AbortController();
        viewSettings(id,sha,request.signal).then(p=>{
          if(!p||state!==local||local.touched)return;
          local.stored=p;front.value=p.front;up.value=p.up;yaw.value=p.yaw;
          main.value='main';aux.value='aux';accept();sync();observe(shot());draw();
        }).catch(e=>{if(state===local&&e.name!=='AbortError')feedback.textContent=e.message;});
      }
    }
    sync();
  }
  function draw(){
    if(!visible||!state?.last)return;
    const {chart,input}=state.last,a=shot(),b=secondary(),{f,t}=basis(profile());
    const key=JSON.stringify([a,b,f,t]);
    if(state.drawn===chart&&state.key===key)return;
    const tag=++ticket,local=state;
    state.drawn=chart;state.key=key;
    first.note.textContent='主视试读　车头 '+arrow(f,a)+'　炮口 '+arrow(t,a);
    second.note.textContent='辅视试读　车头 '+arrow(f,b)+'　炮口 '+arrow(t,b);
    summary.textContent='车头 '+front.value.toUpperCase()+'　车顶 '+up.value.toUpperCase()+'　炮塔 '+yaw.value+'°';
    const reflected=validFrame(chart.frame)&&dot(eye(chart.frame),eye(a))<-.01;
    note.textContent=(state.saved?'已存映射保持不变。':'转动或翻转会改变新稿的映射。')+
      '试读仅显示接收面，文字和箭头不写入素材。'+(reflected?' 当前观察方向呈反读。':'');
    requestAnimationFrame(()=>{
      if(tag!==ticket||state!==local||!visible)return;
      proof(first.c,chart,input,a);proof(second.c,chart,input,b);
      root.dataset.proof=String(tag);
    });
  }
  function adjust(op){
    if(!state||busy||saving)return;
    const old=state.ops;
    state.touched=true;
    try{
      basis(profile());shot();secondary();
      if(op==='reset')state.ops=[];
      else if(op)state.ops=[...old,op];
      const was=state.accepted;
      const projectionChanged=!!op||main.value!==was?.main||JSON.stringify(shot())!==was?.shot;
      if(projectionChanged&&!state.saved)redraw(op);
      if(projectionChanged&&state.saved)observe(shot());
      feedback.textContent='';accept();draw();
    }catch(e){
      state.ops=old;
      if(state.accepted){
        const v=state.accepted;
        front.value=v.front;up.value=v.up;yaw.value=v.yaw;main.value=v.main;aux.value=v.aux;
      }
      feedback.textContent=e.message;draw();
    }
  }
  function accept(){
    state.accepted={front:front.value,up:up.value,yaw:yaw.value,main:main.value,aux:aux.value,shot:JSON.stringify(shot())};
  }
  for(const control of [front,up,yaw,main,aux])control.onchange=()=>adjust(control===main?'reset':null);
  async function save(){
    if(!state||busy||saving)return;
    const local=state;
    try{
      const p={...profile(),main:shot(),aux:secondary()};
      local.touched=true;saving=true;sync();
      request?.abort();request=new AbortController();
      const result=await viewSettings(local.id,local.sha,request.signal,p);
      if(local!==state)return;
      local.stored=result;
      if(['main','aux'].includes(main.value))main.value='main';
      if(['main','aux'].includes(aux.value))aux.value='aux';
      accept();draw();feedback.textContent='已记住本工程的两个视角';
      window.dispatchEvent(new CustomEvent('d4-reading',{detail:{id:local.id,sha:local.sha,profile:result}}));
    }catch(e){if(state===local)feedback.textContent=e.message;}
    finally{if(state===local){saving=false;sync();}}
  }
  return {root,clear,begin,
    setTilt(frame,label){
      state.touched=true;state.tilt=pose(frame);state.ops=[];
      if(!main.querySelector('option[value="tilt"]'))main.append(new Option(label,'tilt'));
      main.value='tilt';accept();
    },
    frame(origin){return {...mapping(),origin};},
    viewer(origin){return {...shot(),origin};},
    sync(show,locked,active){
      visible=show&&!!state;busy=locked;root.hidden=!visible;
      if(!state)return;
      if(active)state.saved=true;
      if(!visible){ticket++;state.drawn=null;}else draw();
      sync();
    },
    update(chart,input){
      if(!state)return;
      state.last={chart,input};sync();
      if(!state.accepted)accept();draw();
    }
  };
}
