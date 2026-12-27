import {wideParts,wideCommands,wideCanvas} from './wide-design.mjs'
export function widePanel({doc,html,run,saveDraft,current,upload,get,change,open,commands}){
 const panel=html('details'),summary=html('summary','长幅设计'),form=html('div'),hint=html('small')
 panel.append(summary,form,hint)
 form.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 0'
 function field(label){let i=html('input');i.type='number';i.min=16;i.max=32768;i.style.width='86px';i.setAttribute('aria-label',label);return i}
 const width=field('长幅宽度'),height=field('长幅高度'),sep=html('span','×')
 const file=html('input'),part=html('select'),start=html('button','建立分区'),choose=html('button','导入整幅图'),edit=html('button','编辑分区'),view=html('button','预览全幅')
 file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;part.setAttribute('aria-label','选择可编辑分区')
 const canvas=html('canvas')
 canvas.hidden=true;canvas.style.cssText='width:100%;max-height:240px;object-fit:contain;background:#15191c'
 for(const b of [start,choose,edit,view])b.type='button'
 form.append(width,sep,height,start,choose,file,part,edit,view)
 panel.append(canvas)
 const guard=html('button','原 UV 保护图'),maskFile=html('input')
 guard.type='button';maskFile.type='file';maskFile.accept='image/png';maskFile.hidden=true
 guard.title='白色区域不接收回贴。黑色或透明区域可贴图。仅用于单贴图组。'
 form.append(guard,maskFile)
 guard.onclick=()=>{
  const key=get().imageDocumentId+'_guard'
  if(doc().paint.imageDocuments?.[key])open(key)
  else maskFile.click()
 }
 maskFile.onchange=()=>{
  const image=maskFile.files[0];maskFile.value=''
  if(!image)return
  run(async signal=>{
    const a=get(),documentId=a.imageDocumentId+'_guard',target=new Set(a.faces.map(f=>f.target))
    if(target.size!==1)throw Error('保护图仅适用于单个贴图组')
    const side=doc().paint.textureLayout?.[[...target][0]]?.size??4096
    const bitmap=await createImageBitmap(image)
    const valid=bitmap.width===side&&bitmap.height===side
    bitmap.close()
    if(!valid)throw Error('请导入 '+side+' × '+side+' 的黑白原 UV 保护图')
    signal.throwIfAborted()
    const r=await upload(image,'guard.png',current())
    change(r.document,a.id)
    const name=a.name.slice(0,40)+' · 原 UV 保护'
    const out=await commands([
     {op:'image',action:'create',documentId,patch:{name,width:side,height:side,colorSpace:'srgb'}},
     {op:'image',action:'addLayer',kind:'image',layerId:crypto.randomUUID(),documentId,patch:{name,asset:r.asset.id,x:.5,y:.5,scale:side/4096}}
    ],current())
    change(out,a.id)
    return '已保护白区。可编辑保护图，隐藏保护图内全部图层即可解除。'
  })
 }
 let last
 function sync(draft,busy,auxiliary){
  const id=draft?.imageDocumentId,tiles=wideParts(id)
  panel.hidden=!!auxiliary||!draft||!!id&&!tiles
  for(const e of form.children)e.disabled=busy
  for(const e of [width,height,sep,start])e.hidden=!!tiles
  for(const e of [part,edit,view,guard])e.hidden=!tiles
  guard.textContent=tiles&&doc().paint.imageDocuments?.[id+'_guard']?'编辑保护图':'导入保护图'
  if(last!==draft){
   last=draft;canvas.hidden=true
   const w=draft?.width||4096,h=draft?.height||160
   width.value=w>=h?17600:Math.max(16,Math.round(17600*w/h));height.value=h>w?17600:Math.max(16,Math.round(17600*h/w))
   part.replaceChildren()
   if(tiles)tiles.forEach((t,i)=>part.add(new Option((i+1)+' / '+tiles.length+'　'+t.start+'–'+(t.end-1)+' px',t.id)))
  }
  summary.textContent=tiles?'长幅设计　'+id.split('_').slice(1,3).join(' × ')+'　·　'+tiles.length+' 区':'长幅设计'
  hint.textContent=tiles?'各分区可独立编辑，整幅图会按区新增图层。保护图按原 UV 读取，白色保留、黑色可贴。':'可直接导入横向或纵向长图，或输入宽高后建立分区。图像按当前展开范围铺满。'
  return !!tiles
 }
 async function build(bitmap,signal){
  const w=bitmap?.width??+width.value,h=bitmap?.height??+height.value
  const id=get()?.imageDocumentId||('w21_'+w+'_'+h+'_'+crypto.randomUUID())
  const tiles=wideParts(id)
  if(!tiles||id.split('_')[1]!=w||id.split('_')[2]!=h)throw Error('请使用与长幅尺寸一致的图片')
  const name=get()?.name??'长幅设计'
  const assets=[]
  await saveDraft()
  const a=get()
  if(bitmap){
   for(const t of tiles){
    signal.throwIfAborted()
    const c=document.createElement('canvas');c.width=t.width;c.height=t.height
    c.getContext('2d').drawImage(bitmap,t.x,t.y,t.width,t.height,0,0,t.width,t.height)
    const blob=await new Promise(r=>c.toBlob(r,'image/png'))
    if(!blob)throw Error('无法生成分区图像')
    const result=await upload(blob,name.slice(0,48)+'-'+(assets.length+1)+'.png',current())
    assets.push(result.asset.id);change(result.document,a.id)
   }
  }
  const ops=wideCommands(id,name,assets)
  if(!a.imageDocumentId){
   const documentId=id
   ops.unshift({op:'image',action:'create',documentId,patch:{width:a.width,height:a.height,name:name.slice(0,48)+' · 底层',colorSpace:'srgb'}},
    {op:'image',action:'addLayer',kind:'pixel',layerId:crypto.randomUUID(),documentId,patch:{name:'长幅底层'}})
   ops.push({op:'saveSurfaceDesign',baseVersion:a.version,draft:{...a,version:a.version+1,imageDocumentId:id}})
  }
  signal.throwIfAborted()
  const link=a.imageDocumentId?null:ops.pop()
  let saved=await commands(a.imageDocumentId?ops.filter(o=>o.action==='addLayer'):ops,current())
  change(saved,a.id)
  if(link){
   saved=await commands([link],current())
   change(saved,a.id)
  }
  panel.open=true
  return '已保存长幅图层，可编辑各分区或贴为新图层'
 }
 start.onclick=()=>run(s=>build(null,s))
 choose.onclick=()=>file.click()
 file.onchange=()=>{const image=file.files[0];file.value='';if(image)run(async s=>{
  if(image.size>96*1024*1024)throw Error('图片超过 96 MiB')
  const bitmap=await createImageBitmap(image)
  try{return await build(bitmap,s)}finally{bitmap.close()}
 })}
 edit.onclick=()=>{if(part.value)open(part.value)}
 view.onclick=()=>run(async signal=>{
  const full=await wideCanvas(get().imageDocumentId,current(),2400,signal,true)
  canvas.width=full.width;canvas.height=full.height
  canvas.getContext('2d').drawImage(full,0,0)
  canvas.hidden=false
 })
 return {panel,sync}
}
