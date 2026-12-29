// SPDX-License-Identifier: GPL-3.0-only
import {postImpact,tr} from './surface-impact.mjs';
import {protectionDialog,protectionMessage} from './layer-protection.mjs';
import {boardPoint} from './board-space.mjs';

export const boardTitle=()=>tr('连续画布','Joined canvas','連続キャンバス');
const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
function row(...children){
  const box=el('div');box.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap';
  box.append(...children);return box;
}
const button=(title,onclick)=>Object.assign(el('button',title),{onclick});
function field(name,value,set,type='text',size=14){
  const input=Object.assign(el('input'),{type,size,title:name});
  input.setAttribute('aria-label',name);
  if(type==='checkbox')input.checked=value;
  else input.value=value;
  input.onchange=()=>set(type==='checkbox'?input.checked:input.value);
  const label=el('label',name+' ');label.append(input);
  return label;
}
const nums=s=>s.trim().split(/[,，\s]+/).map(Number);
export async function openBoard(doc,{selection,board,layerId}){
  const {dialog,body,footer,message}=protectionDialog(boardTitle());
  dialog.id='design-board';dialog.style.width='min(780px,90vw)';
  const {id,revision}=doc,controller=new AbortController(),{signal}=controller;
  dialog.addEventListener('close',()=>controller.abort());
  const fail=e=>{message.textContent=protectionMessage(e.message)};
  let panels=structuredClone(board?.panels),items=structuredClone(board?.items??[]);
  const masters=structuredClone(board?.masters??[]),prints=structuredClone(board?.prints??[]);
  const resolve=i=>masters.find(m=>m.id===i.masterId)??i;
  const freeze=new Set();
  const request=()=>({action:'canvas-preview',revision,selection,boardId:board?.id,panels,items,masters,prints,freeze:[...freeze]});
  if(!panels){
    try{
      const plan=await postImpact(id,{action:'preview',revision,selection,onlySelection:true},signal);
      let left=0;
      panels=plan.targets.map(({slot,box})=>{
        const origin=[left,0],span=box.slice(2);left+=span[0];
        return {slot,box,origin,span};
      });
    }catch(e){fail(e);return}
  }
  const canvas=el('canvas'),ctx=canvas.getContext('2d'),layout=el('details'),tools=el('div'),controls=el('div');
  canvas.width=1440;canvas.height=550;canvas.style.cssText='width:100%;background:#15181c;touch-action:none;cursor:move';
  layout.append(el('summary',tr('拼接 · 锚点与实际尺寸使用相同单位','Join · use one unit for anchors and dimensions','接合 · 基点と寸法は同一単位')));
  let active=items.find(i=>i.id===board?.outputs.find(o=>o.id===layerId)?.itemId)??items[0],plan,drag;
  const left=()=>Math.min(...panels.map(p=>p.origin[0])),top=()=>Math.min(...panels.map(p=>p.origin[1]));
  const width=()=>Math.max(...panels.map(p=>p.origin[0]+p.span[0]))-left();
  const height=()=>Math.max(...panels.map(p=>p.origin[1]+p.span[1]))-top();
  const factor=()=>Math.min(1380/width(),490/height());
  const apply=button(tr('回贴','Apply','反映'),async()=>{
    if(!plan)return;
    apply.disabled=true;
    try{
      await postImpact(id,plan,signal);
      dialog.close();window.dispatchEvent(new Event('chromove-impact-saved'));
    }catch(e){fail(e);apply.disabled=false}
  });
  const preview=button(tr('核对实际覆盖','Check coverage','範囲の確認'),async()=>{
    const q=structuredClone(request());
    try{
      preview.disabled=true;
      const result=await postImpact(id,q,signal);
      if(JSON.stringify(q)!==JSON.stringify(request()))return;
      plan={...q,action:'canvas',token:result.token,requestId:crypto.randomUUID()};
      draw(result.outputs);apply.disabled=false;
      message.textContent=tr('已排除 / 未知','Excluded / unknown','除外 / 不明')+' · '+panels.map((p,i)=>p.slot+' '+result.excluded[i]+' / '+result.unknown[i]).join('   ');
    }catch(e){fail(e)}finally{preview.disabled=false}
  });
  function draw(outputs){
    ctx.globalAlpha=1;ctx.resetTransform();ctx.clearRect(0,0,1440,550);
    const k=factor();ctx.translate(30-k*left(),30-k*top());ctx.scale(k,k);
    for(const {origin:[x,y],span:[w,h],slot,flipX} of panels){
      ctx.lineWidth=2/k;ctx.strokeStyle='#617383';ctx.strokeRect(x,y,w,h);
      ctx.fillStyle='#adbecf';ctx.font=22/k+'px system-ui';ctx.fillText(slot+(flipX?' ←':' →'),x,y-6/k);
    }
    if(outputs){
      // The overlay shows authorized geometry, including normal-only effects.
      for(const o of outputs){
        if(!o.visible||!o.colorEnabled&&!o.relief&&!o.material)continue;
        ctx.globalAlpha=o.opacity;ctx.fillStyle=o.color;
        for(const [x,y,w,h] of o.rects){
          const a=boardPoint(panels[o.panel],x,y),b=boardPoint(panels[o.panel],x+w,y+h);
          ctx.fillRect(...a,b[0]-a[0],b[1]-a[1]);
        }
      }
    }else for(const source of items){
      const i={...source,...resolve(source)};
      if(i.visible===false)continue;
      ctx.globalAlpha=i.opacity??1;ctx.strokeStyle=ctx.fillStyle=i.color;
      if(i.text!==undefined){
        const [x,y,w,h]=i.box;
        ctx.save();ctx.translate(x,y);ctx.font='bold 100px monospace';
        ctx.scale(w/(ctx.measureText(i.text).width||1),h/100);ctx.fillText(i.text,0,83);ctx.restore();
      }else{
        ctx.lineWidth=i.width;ctx.lineJoin=ctx.lineCap='round';ctx.beginPath();
        for(const pt of i.points)ctx.lineTo(...pt);
        ctx.stroke();
      }
    }
  }
  function dirty(){
    plan=null;apply.disabled=true;message.textContent='';draw();
  }
  function change(target,key,value){target[key]=value;dirty()}
  function vector(target,key,label,n=2){
    return field(label,target[key],s=>{
      const v=nums(s);
      if(v.length===n&&v.every(Number.isFinite)&&(key!=='span'||v.every(x=>x>0)))change(target,key,v);
      else render();
    },'text',n*5);
  }
  function render(){
    layout.querySelectorAll('div').forEach(d=>d.remove());
    panels.forEach((p,k)=>{
      layout.append(row(p.slot,board?'UV '+p.box:vector(p,'box','UV',4),
        vector(p,'origin',tr('锚点','Anchor','基点')),vector(p,'span',tr('宽高','Size','幅と高さ')),
        ...['X','Y'].map(axis=>field(tr('反向','Flip','反転')+axis,p['flip'+axis],v=>change(p,'flip'+axis,v),'checkbox')),
        ...(!board?[button('＋',()=>{panels.splice(k+1,0,structuredClone(p));render()}),
          button('−',()=>{if(panels.length>1){panels.splice(k,1);render()}})]:[])));
    });
    const list=el('select');
    items.forEach(i=>list.add(new Option(i.id,i.id,false,i===active)));
    list.onchange=()=>{active=items[list.selectedIndex];render()};
    tools.replaceChildren(row(list,button(tr('＋ 路径','＋ Path','＋ パス'),()=>add(false)),
      button(tr('＋ 文字','＋ Text','＋ 文字'),()=>add(true)),button(tr('移除','Remove','削除'),()=>{
        if(items.length>1){items.splice(items.indexOf(active),1);active=items[0];render()}
      }),tr('拖动画布上的当前元素','Drag the selected item','選択項目をドラッグ')));
    const i=active;
    if(!i)return;
    const src=resolve(i);
    controls.replaceChildren(row(field(tr('颜色','Colour','色'),src.color,v=>change(src,'color',v),'color'),
      ...(src.text!==undefined?[field(tr('文字','Text','文字'),src.text,v=>change(src,'text',v)),vector(i,'box','X Y W H',4)]:
        [field(tr('节点','Points','頂点'),i.points.flat(),s=>{
          const v=nums(s);
          if(v.every(Number.isFinite)&&!(v.length%2)&&v.length>=4)change(i,'points',v.flatMap((x,j)=>j%2?[]:[[x,v[j+1]]]));
          else render();
        },'text',26),field(tr('线宽','Width','線幅'),i.width,s=>{if(+s>0)change(i,'width',+s);else render()},'text',6)])));
    if(src.text!==undefined)instances(i,src);
    const effects=el('details');
    effects.append(el('summary',materialTitle()+(i.material?' · PBR':'')),row(
      field(tr('可见','Visible','表示'),i.visible!==false,v=>change(i,'visible',v),'checkbox'),
      field(tr('不透明度','Opacity','不透明度'),i.opacity??1,v=>change(i,'opacity',+v),'text',5),
      ...materialFields(i.material??{},value=>{
        freeze.delete(i.id);change(i,'material',value);
      })));
    if(board?.items.some(x=>x.id===i.id&&x.material))effects.append(button(detachTitle(),()=>{
      i.material=null;freeze.add(i.id);render();
    }));
    if(!i.text&&!i.masterId){
      const kind=el('select');
      for(const [id,label] of [['',tr('关闭','Off','オフ')],['seam',tr('分缝','Seam','溝')],
        ['inset',tr('凹陷','Inset','凹')],['raised',tr('凸起','Raised','凸')],['bevel',tr('倒角','Bevel','面取り')]])
        kind.add(new Option(label,id,false,id===(i.relief?.kind??'')));
      kind.onchange=()=>{
        i.relief=kind.value?{depth:i.width*.12,bevel:i.width*.25,...i.relief,kind:kind.value}:null;
        render();
      };
      const surface=el('details');surface.open=!!i.relief;
      surface.append(el('summary',tr('路径与表面','Path relief','パスと表面')),row(
        field(tr('写入颜色','Write colour','色を書き込む'),i.colorEnabled!==false,v=>change(i,'colorEnabled',v),'checkbox'),
        kind,...(i.relief?[
          field(tr('深度','Depth','深さ'),i.relief.depth,s=>change(i.relief,'depth',+s),'text',6),
          field(tr('倒角宽度','Bevel','面取り幅'),i.relief.bevel,s=>change(i.relief,'bevel',+s),'text',6)]:[])));
      controls.append(surface);
      if(i.scope)effects.append(vector(i,'scope',tr('蒙版','Mask','マスク'),4),button('×',()=>{delete i.scope;render()}));
      else effects.append(button(tr('添加蒙版','Add mask','マスクを追加'),()=>{i.scope=[left(),top(),width(),height()];render()}));
    }
    controls.append(effects);
    if(board){
      const versions=doc.paint.designSystem?.versions?.items??[];
      const old=versions.filter(v=>v.state?.boards?.some(b=>b.id===board.id));
      if(old.length){
        const select=el('select');old.forEach(v=>select.add(new Option(v.name,v.id)));
        const from=()=>old.find(v=>v.id===select.value).state.boards.find(b=>b.id===board.id);
        const bring=which=>{
          const saved=from().items.find(a=>a.id===i.id);
          if(!saved)return;
          if(which==='material'){freeze.delete(i.id);i.material=structuredClone(saved.material??null);i.relief=structuredClone(saved.relief??null)}
          if(which==='item'){
            const item=structuredClone(saved);item.material=i.material;item.relief=i.relief;
            items[items.indexOf(i)]=item;active=item;
          }
          if(which==='master'){
            const original=from().masters?.find(m=>m.id===i.masterId);
            if(original)Object.assign(src,original);
          }
          render();
        };
        controls.append(row(select,button(tr('恢复元素','Restore item','項目を復元'),()=>bring('item')),
          button(tr('恢复材质','Restore material','質感を復元'),()=>bring('material')),
          ...(i.masterId?[button(tr('恢复母版','Restore master','マスターを復元'),()=>bring('master'))]:[])));
      }
    }
    dirty();
  }
  function instances(i,src){
    const makeId=()=>crypto.randomUUID().slice(0,8);
    const flat=tr('展开稿','Flat','展開図'),poster=tr('海报','Poster','ポスター');
    const detach=tr('解绑','Detach','解除');
    const placement=p=>{
      p.crop??=[0,0,1,1];p.scope??=[left(),top(),width(),height()];
      return row(field('°',p.rotation??0,s=>change(p,'rotation',+s),'text',4),
        vector(p,'crop',tr('裁切 0–1','Crop 0–1','切抜 0–1'),4),
        vector(p,'scope',tr('范围','Scope','範囲'),4));
    };
    controls.append(placement(i));
    if(!i.masterId){
      controls.append(button(tr('建立母版','Create master','マスターを作成'),()=>{
        i.masterId=makeId();masters.push({id:i.masterId,text:i.text,color:i.color});
        delete i.text;delete i.color;render();
      }));
    }else{
      const makePrint=role=>{
        prints.push({id:makeId(),role,masterId:i.masterId,box:[120,120,784,270],scope:[0,0,1024,512]});render();
      };
      controls.append(row(tr('母版','Master','マスター')+' '+src.id+' → '+items.filter(a=>a.masterId===src.id).map(a=>a.id).join(', '),
        button('＋ '+flat,()=>makePrint('flat')),button('＋ '+poster,()=>makePrint('poster')),
        button(tr('复制实例','Duplicate','複製'),()=>{
          active={...structuredClone(i),id:makeId()};items.push(active);render();
        }),button(detach,()=>{i.text=src.text;i.color=src.color;delete i.masterId;render()})));
    }
    for(const p of prints){
      const label=(p.role==='poster'?poster:flat)+' · '+p.id;
      if(!p.masterId){controls.append(el('small',label+' · '+tr('静态图片','Static image','静止画')));continue}
      if(p.masterId!==i.masterId)continue;
      const detail=el('details');
      detail.append(el('summary',label+' · 1024 × 512'),row(vector(p,'box','X Y W H',4),
        button(detach,()=>{
          if(p.documentId)delete p.masterId;else prints.splice(prints.indexOf(p),1);
          render();
        })),placement(p));
      controls.append(detail);
    }
  }
  function add(text){
    const x=left(),y=top(),w=width(),h=height();
    active={id:(text?'T':'P')+crypto.randomUUID().slice(0,6),color:text?'#ffcb58':'#42a7ce',
      ...(text?{text:'R17',box:[x+w*.3,y+h*.16,w*.4,h*.23]}:{points:[[x,y+h*.4],[x+w,y+h*.7]],width:h*.08})};
    items.push(active);render();
  }
  canvas.onpointerdown=e=>{drag=[e.clientX,e.clientY];canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{
    if(!drag)return;
    const k=1440/canvas.clientWidth/factor(),dx=(e.clientX-drag[0])*k,dy=(e.clientY-drag[1])*k;
    drag=[e.clientX,e.clientY];
    for(const pt of active.points??[active.box]){pt[0]+=dx;pt[1]+=dy}
    dirty();
  };
  canvas.onlostpointercapture=()=>{drag=null;render()};
  body.append(layout,canvas,el('small',tr('画布仅显示设计范围。回贴后在模型上检查材质。','Coverage only. Inspect materials on the model after applying.','範囲のみ表示。適用後にモデルで質感を確認してください。')),tools,controls);footer.append(preview,apply);
  if(!items.length)add(false);else render();
}

export const materialTitle=()=>tr('联动材质','Linked material','連動マテリアル');
const detachTitle=()=>tr('解绑并保留快照','Detach and keep snapshot','解除して複製を保持');
function materialFields(initial,save){
  const draft={...initial};
  return ['metallic','roughness'].map((key,j)=>{
    const label=j?tr('粗糙度','Roughness','粗さ'):tr('金属度','Metallic','金属度');
    return field(label,initial[key]??'',s=>{
      if(s.trim())draft[key]=Number(s);else delete draft[key];
      save(Object.keys(draft).length?{...draft}:null);
    },'text',5);
  }).concat(el('small',tr('0–1，留空保留底材','0–1, blank keeps base','0–1、空欄で下地を保持')));
}
export function materialDialog(doc,slot,layer){
  const {dialog,body,message,footer}=protectionDialog(materialTitle());
  const {id,revision}=doc;
  const stack=slot===doc.source.material?doc.paint:doc.paint.textureSets[slot];
  const pick=el('select');pick.add(new Option(tr('手动指定数值','Manual values','数値指定'),''));
  for(const l of stack.layers)if(['fill','decal'].includes(l.kind)&&!l.channels.color&&(l.channels.roughness||l.channels.metallic))
    pick.add(new Option(l.name,l.id));
  const controller=new AbortController();dialog.addEventListener('close',()=>controller.abort());
  let material=Object.fromEntries(['roughness','metallic'].filter(k=>layer.channels[k]).map(k=>[k,layer.values[k]]));
  let detach=false,cmd;
  const apply=button(tr('应用','Apply','適用'),async()=>{
    if(!cmd)return;
    apply.disabled=true;
    try{
      await postImpact(id,cmd,controller.signal);dialog.close();window.dispatchEvent(new Event('chromove-impact-saved'));
    }catch(e){message.textContent=protectionMessage(e.message)}
  });
  const dirty=()=>{cmd=null;apply.disabled=true;message.textContent=''};
  dirty();pick.onchange=dirty;
  body.oninput=dirty;
  body.append(row(...materialFields(material,v=>{material=v;dirty()})),
    el('div',tr('将指定快照的标量转到此层，使用此层覆盖范围并移除原快照。','Transfer scalar values to this coverage and remove the chosen snapshot.','選択したスナップの数値をこの範囲に移し元の複製を削除。')),
    pick,field(detachTitle(),false,v=>{detach=v;dirty()},'checkbox'));
  const preview=button(tr('预览','Preview','確認'),async()=>{
    const q={action:'material-preview',revision,slot,layerId:layer.id,material,snapshotId:pick.value||undefined,detach};
    try{
      dirty();const r=await postImpact(id,q,controller.signal);
      if(q.material!==material||q.detach!==detach||q.snapshotId!==(pick.value||undefined))return;
      cmd={...q,action:'material',token:r.token};apply.disabled=false;
      message.textContent=pick.selectedOptions[0].text+' → '+layer.name+' · '+
        ['metallic','roughness'].map(k=>k+' '+(r.patch.channels[k]?r.patch.values[k]:'–')).join(' · ');
    }catch(e){message.textContent=protectionMessage(e.message)}
  });
  footer.append(preview,apply);
}
