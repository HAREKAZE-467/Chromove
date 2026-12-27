// SPDX-License-Identifier: GPL-3.0-only
import {indexCurve} from './spatial51-layout.mjs'
import {spatialHandles} from './spatial51-handles.mjs'
import {currentLanguage} from './workbench-language.mjs'
const tr=(z,e,j)=>({en:e,ja:j}[currentLanguage()]||z)
export function spatialTool({view,viewport,project,repaint,accept,preview,operation,commit,signal,report}){
 const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text})
 const root=node('section');root.className='cm-space51';root.hidden=true
 const style=node('style',`
.cm-space51{display:grid;gap:7px;min-width:0;padding:3px 0 6px}
.cm-space51[hidden],.cm-space51 [hidden]{display:none!important}
.cm-space51 .sp-grid{display:grid;align-items:center;gap:4px;grid-template-columns:58px repeat(3,minmax(0,1fr))}
.cm-space51 .sp-grid input,.cm-space51 select{width:100%;min-width:0;box-sizing:border-box;border:0;border-radius:5px;padding:4px 3px;background:#393939;color:#eee;font-size:12px;height:26px}
.cm-space51 .sp-grid .workspace-range-field>.workspace-range-value{padding:0 2px!important;font-size:11px!important;text-align:center;letter-spacing:-.15px}
.cm-space51 .sp-grid input{text-align:center;appearance:textfield}
.cm-space51 input::-webkit-inner-spin-button{appearance:none}
.cm-space51 .sp-grid>span{font-size:12px;color:#c9c9c9}
.cm-space51 b{font-size:11px;text-align:center;color:#aaa;font-weight:500}
.cm-space51 .sp-buttons{display:flex;gap:4px}
.cm-space51 button{flex:1;min-width:0;font-size:12px}
.cm-space51 .sp-buttons:has(.sp-unfold:not([hidden])) button{padding:0 3px!important}
.cm-space51 .sp-buttons .sp-unfold{flex:1.85;white-space:nowrap}
.surface-design-selection-controls .cm-space51 .sp-buttons button.sp-unfold:enabled{background-color:#296763!important;color:white!important;box-shadow:inset 0 0 0 1px #559c92!important;border-radius:6px!important}
.cm-space51 .sp-buttons .sp-unfold:hover:enabled{background:#387775!important}
.cm-space51 .sp-accept:enabled{background:#27605f;color:white}
.cm-space51 details>summary{font-size:12px;cursor:pointer;color:#bbb;margin:2px 0 6px}
.cm-space51 label{display:flex;align-items:center;gap:5px;font-size:12px}
.cm-space51 .sp-hint{white-space:normal;color:#a6dacd;font-size:12px;line-height:1.5}
`)
 const launch=node('button',tr('展开预览 · 4K','Preview · 4K','展開プレビュー · 4K'))
 launch.className='sp-unfold';launch.type='button';launch.title=tr('展开当前框内的曲面，返回后仍可调整','Preview this box and return to adjust it','プレビュー後も範囲を調整できます')
 const controls=node('div'),grid=node('div'),detail=node('details'),more=node('div'),editFields=node('div')
 const note=node('div'),buttons=node('div'),ok=node('button','确认选区'),cancel=node('button','取消框'),reset=node('button','复位')
 const policy=node('select'),check=node('input'),single=node('input'),linked=node('input'),space=node('select')
 const selects=(s,rows)=>{s.dataset.noCustomSelect='';for(const [id,label] of rows)s.add(new Option(label,id))}
 selects(policy,[['clip','精确裁切'],['curve',tr('沿曲面延伸','Follow surface','曲面に沿って選択')],['center','面中心在框内'],['whole','完整面在框内'],['edit','局部建模 · 移动顶点']])
 selects(space,[['world','世界坐标'],['local','物体坐标']])
 policy.setAttribute('aria-label','空间框用途');space.setAttribute('aria-label','变换坐标')
 check.type=linked.type=single.type='checkbox'
 for(const [input,t] of [[check,'穿透背面'],[linked,'仅相连表面'],[single,'仅此图元']]){
  const label=node('label');label.append(input,node('span',t));controls.append(label)
 }
 buttons.className='sp-buttons';buttons.append(launch,ok,reset,cancel)
 for(const b of [ok,reset,cancel])b.type='button'
 ok.className='sp-accept';note.className='sp-hint'
 const fields={}
 for(const g of [grid,more,editFields])g.className='sp-grid'
 grid.append(node('span','毫米'),...['X','Y','Z'].map(x=>node('b',x)))
 function row(g,key,title,value=0,count=3){
  const list=fields[key]=[]
  g.append(node('span',title))
  for(let i=0;i<count;i++){
   const input=node('input')
   input.type='number';input.value=value;input.step=key==='scale'?'.05':'1'
   input.dataset.spatialField=key+i;input.setAttribute('aria-label',title+' '+('XYZ'[i]))
   list.push(input)
   if(count===1){
    const slot=node('div');slot.style.cssText='grid-column:2/-1;min-width:0'
    slot.append(input);g.append(slot)
   }else g.append(input)
  }
 }
 row(grid,'size','尺寸');row(more,'offset','偏移');row(more,'tilt','倾斜 °')
 row(editFields,'lift','法线位移',0,1);row(editFields,'shift','移动');row(editFields,'turn','旋转 °');row(editFields,'scale','倍率',1)
 const bend=node('select')
 bend.setAttribute('aria-label',tr('相邻面转角','Adjacent face angle','隣接面の角度'))
 bend.dataset.curveBend=''
 selects(bend,[['20',tr('平缓曲面 · 20°','Gentle bends · 20°','緩い曲面 · 20°')],['38',tr('常规曲面 · 38°','Regular bends · 38°','標準の曲面 · 38°')],['60',tr('较大转角 · 60°','Sharp bends · 60°','急な曲面 · 60°')]])
 bend.value='38'
 bend.style.marginTop='6px'
 detail.append(node('summary','调整框的位置和角度'),more,bend)
 const tip=node('div',tr('拖方块调面，拖圆点调边，拖中心移动','Drag squares for faces, dots for edges, center to move','四角で面、丸で辺、中央で位置を調整'))
 const normalTip=tip.textContent
 tip.style.cssText='line-height:1.45;color:#acb2b7;font-size:11px;white-space:normal'
 tip.title=tr('拖动 XYZ 旋转 · Ctrl 吸附 15° · Shift 微调','Drag XYZ to rotate · Ctrl snaps 15° · Shift for fine control','XYZ で回転 · Ctrl で 15° 刻み · Shift で微調整')
 const options=node('div');options.style.cssText='display:grid;gap:6px'
 controls.style.cssText='display:flex;gap:8px;flex-wrap:wrap'
 options.append(policy,grid,tip,detail,controls,space,editFields)
 root.append(style,options,note,buttons)
 let quick=false,layout=null
 let session=null,worker=null,seq=0,timer,rows=null,plan=null,working=false,locked=false
 const handles=spatialHandles({view,viewport,signal,tr,enabled:()=>!!session&&!locked,change:(state,dragging)=>{
  if(!session)return
  for(const key of ['size','offset','tilt'])for(let i=0;i<3;i++){
   const input=fields[key][i],v=state[key][i]
   if(input.valueAsNumber!==v)input.value=v
  }
  update(dragging)
 }})
 const idle=()=>quick?tr('点击放框，或从中心向外拖出范围。','Click to place, or drag out from the center.','クリックで配置、中心からドラッグで範囲指定。'):tr('点击模型表面放置空间框','Click a surface to place the box','面をクリックしてボックスを配置')
 function sync(){
  options.hidden=buttons.hidden=!session
  const edit=!quick&&policy.value==='edit'
  const curve=quick||policy.value==='curve'
  policy.hidden=quick
  bend.hidden=!curve
  linked.parentElement.hidden=check.parentElement.hidden=curve
  tip.textContent=quick?tr('拖动手柄调整范围，橙线为实际边界。','Drag handles to adjust. Orange marks the boundary.','ハンドルで範囲を調整。橙色は選択の境界です。'):curve?tr('从点击处沿相连表面延伸，橙线为实际边界。','Follows connected faces from the pick. Orange shows the boundary.','クリック位置から曲面に沿って選択。橙色は選択の境界です。'):normalTip
  editFields.hidden=space.hidden=!edit;controls.hidden=edit
  ok.textContent=edit?'应用形变…':'确认选区'
  root.dataset.editing=String(!!session&&edit)
  ok.disabled=locked||working||!(edit?plan?.moves.length:rows?.length)
  actions()
  if(!session)note.textContent=idle()
 }
 function actions(){
  const direct=!!session&&(quick||policy.value==='curve')&&operation.value==='replace'&&!!preview
  launch.hidden=!direct;launch.disabled=!direct||ok.disabled||!layout
  if(!launch.disabled){
   launch.style.setProperty('background','#285f5b','important')
   launch.style.setProperty('color','#fff','important')
   launch.style.setProperty('border-radius','6px','important')
  }else for(const key of ['background','color','border-radius'])launch.style.removeProperty(key)
  if(direct)ok.textContent=tr('仅选面','Select','選択のみ')
  else if(quick||policy.value==='curve')ok.textContent=tr('确认选区','Select','選択確定')
 }
 operation.addEventListener('change',actions,{signal})
 function shortcut(on){
  if(on===quick)return
  quick=on
  detail.open=false
  if(on){
   detail.insertBefore(grid,more)
   detail.append(controls)
  }else{
   options.insertBefore(grid,tip)
   options.insertBefore(controls,space)
  }
  detail.querySelector('summary').textContent=on?tr('尺寸与曲面设置','Size and surface options','サイズと曲面の設定'):tr('调整框的位置和角度','Box offset and rotation','位置と角度を調整')
  if(session)update()
  else sync()
 }
 function clear(){
  handles.reset();clearTimeout(timer);seq++
  worker?.terminate();worker=null
  if(session)viewport()?.spatial.clear()
  layout=rows=plan=session=null;working=false
  sync()
 }
 function resetFields(){
  for(const [key,list] of Object.entries(fields))list.forEach((e,i)=>{
   e.value=key==='scale'?1:key==='size'?Math.max(.001,+([.32,.22,.045][i]*session.scale*1000).toPrecision(4)):0
  })
 }
 function valid(){return session&&session.origin.id===project.document?.id&&session.origin.revision===project.document?.revision&&session.valid()}
 function stale(){clear();repaint();note.textContent=tr('模型已变化，请重新点选','Model changed. Pick again.','モデルが変更されました。再選択してください。')}
 function fail(key){
  layout=rows=plan=null;working=false
  const moreTips={
   noSeed:['Adjust the box to include the picked face','クリックした面を枠に含めてください'],
   pinned:['Enlarge the box to include free vertices','移動できる頂点がありません。枠を広げてください'],
   outside:['Reduce the transform to stay in the box','範囲を超えました。移動量を減らしてください'],
   degenerate:['Degenerate face detected','縮退面が検出されました'],
   unused:['Unused vertices in this primitive','未使用の頂点があります'],
   partial:['Restore hidden parts first','非表示のパーツを戻してください'],
   editLimit:['Editing supports up to 60k vertices and 80k faces per primitive','編集は 6 万頂点、8 万面までです'],
   writeLimit:['Reduce the number of moved vertices','移動する頂点数を減らしてください'],
   parameters:['Check the size and transform values','サイズと変換値を確認してください'],
   blocked:['Selection only for this model','このモデルは選択のみ可能です']
  }
  const tips={noSeed:'起始面不在范围内，请调整空间框',pinned:'没有可移动的内部顶点，请扩大空间框',outside:'移动超出空间框，请减小变换',degenerate:'网格存在或将产生退化面',unused:'当前图元含未使用的顶点',partial:'请先恢复已隐藏的附件',editLimit:'局部建模仅支持 6 万顶点、8 万面以内的图元',writeLimit:'移动量过大，请缩小范围',parameters:'请填写有效尺寸和变换值',blocked:'当前模型仅支持空间选面'}
  note.textContent=tr(tips[key]||'计算失败，请重新点选',...(moreTips[key]||['Check the box or mesh','範囲とメッシュを確認']))+(tips[key]?'':' · '+key)
  viewport()?.spatial.showWire([]);sync();repaint()
 }
 function update(dragging=false){
  if(!session)return
  clearTimeout(timer)
  const current=++seq,first=!working;layout=rows=plan=null;working=true
  if(!dragging||first){sync();repaint()}
  const values=k=>fields[k].map(e=>e.valueAsNumber)
  const opts={size:values('size'),offset:values('offset'),tilt:values('tilt'),policy:quick?'curve':policy.value,bend:Number(bend.value),single:single.checked,through:check.checked,connected:linked.checked}
  if(![...opts.size,...opts.offset,...opts.tilt].every(Number.isFinite)||opts.size.some(x=>x<=0)){handles.reset();viewport().spatial.clear();return fail('parameters')}
  viewport().spatial.show(session.anchor,opts)
  handles.show(session.anchor,opts)
  if(dragging){
   if(first)note.textContent=tr('松开更新预览 · Esc 恢复','Release for preview · Esc to revert','離して更新 · Esc で戻す')
   return
  }
  if(opts.policy==='edit'){
   if(!session.canEdit||project.document.paint?.gameTemplate||project.document.source?.preservedSurface)return fail('blocked')
   opts.edit={space:space.value,shift:values('shift'),turn:values('turn'),scale:values('scale'),lift:values('lift')[0]}
  }
  note.textContent=tr('计算中…','Computing…','計算中…')
  timer=setTimeout(()=>{
   if(current!==seq||!session)return
   const parts=session.parts
   worker.postMessage({seq:current,parts,anchor:session.anchor,options:opts},parts?.flatMap(p=>[p.positions.buffer,...(p.index?[p.index.buffer]:[])] )||[])
   session.parts=null
  },45)
 }
 function spread(x,y,finish){
  if(!session||!quick)return
  const ext=session.extent(x,y)
  if(ext)ext.forEach((n,i)=>fields.size[i].value=n)
  update(!finish)
 }
 function place(x,y,pulling=false){
  if(locked)return
  try{
   const next=viewport().spatial.capture(x,y)
   if(!next){clear();repaint();note.textContent=tr('请点击有 UV 的模型表面','Pick a surface with UVs','UV のある面を選択');return}
   clear();session=next;session.origin=project.origin()
   resetFields()
   worker=new Worker('/spatial51-worker.mjs',{type:'module'})
   const live=worker;worker.onerror=()=>{if(session&&worker===live)fail('worker')}
   worker.onmessage=({data:r})=>{
    if(!session||r.seq!==seq)return
    if(!valid())return stale()
    if(r.error)return fail(r.error)
    working=false;rows=r.rows;plan=r.edit
    layout=r.layout?indexCurve(rows,r.layout):null
    if(plan){
     viewport().spatial.showWire(plan.wire)
     note.textContent=tr('移动 '+plan.moves.length+' 顶点 · 固定 '+plan.pinned+' · '+plan.faces+' 面',plan.moves.length+' moved · '+plan.pinned+' pinned · '+plan.faces+' faces',plan.moves.length+' 頂点移動 · '+plan.pinned+' 固定 · '+plan.faces+' 面')
    }else{
     if(r.outline)viewport().spatial.showWire(r.outline,0xff8f39)
     note.textContent=tr(rows.length+' 面 · '+r.groups+' 个图元',rows.length+' faces · '+r.groups+' primitives',rows.length+' 面 · '+r.groups+' プリミティブ')+(session.skipped?' · '+tr('跳过','Skipped','除外')+' '+session.skipped:'')+(r.extended?tr(' · 超出框厚 '+r.extended+' 面',' · '+r.extended+' beyond depth',' · 厚さの外 '+r.extended+' 面'):'')
    }
    sync();repaint()
   }
   if(!pulling)update()
  }catch(e){clear();report(e);repaint()}
 }
 function openPreview(){
  if(launch.hidden||launch.disabled||!layout||!session||handles.active)return
  if(!valid())return stale()
  try{preview(rows,layout)}catch(e){report(e)}
 }
 launch.onclick=openPreview
 function confirm(){if(quick&&!launch.hidden)openPreview();else apply()}
 function apply(){
  if(!session||handles.active||ok.disabled)return
  if(!valid())return stale()
  if(plan){
   const {moves,faces}=plan
   if(!window.confirm(tr('将移动 '+moves.length+' 个顶点，影响 '+faces+' 个面。包括框内背面。确认后切换到建模，可撤销。','Move '+moves.length+' vertices across '+faces+' faces including enclosed back faces? This can be undone.','頂点 '+moves.length+' 個を移動しますか？ 枠内の裏面を含みます。 元に戻せます。')))return
   if(!valid())return stale()
   const {original,origin}=session;clear();repaint()
   Promise.resolve().then(()=>commit(original,origin,moves)).catch(report)
  }else{
   const result=rows,map=layout,stamp=session.valid;clear();accept(result,map,stamp)
  }
 }
 options.addEventListener('input',()=>update())
 ok.onclick=apply;cancel.onclick=()=>{clear();repaint()};reset.onclick=()=>{resetFields();update()}
 root.addEventListener('keydown',e=>{
  if(!session||e.key!=='Escape'&&e.target.closest('button,summary,select'))return
  if(e.key==='Escape'||e.key==='Enter'){e.preventDefault();e.stopPropagation();if(e.key==='Escape')cancel.click();else confirm()}
 })
 signal.addEventListener('abort',clear,{once:true})
 sync()
 return {root,clear,apply:confirm,place,spread,shortcut,launch,get rows(){return rows},get pending(){return !!session},
  display(show,busy){if(!show&&session)clear();locked=busy;root.hidden=!show;if(show){if(session&&!valid()){clear()}ok.disabled=locked||working||!(plan?.moves.length||rows?.length);actions()}}
 }
}