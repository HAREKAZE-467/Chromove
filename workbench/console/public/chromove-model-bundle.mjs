// SPDX-License-Identifier: GPL-3.0-only
// Virtual paths only. References never grant access to a path outside the selected tree.
const key=s=>s.normalize('NFC').toLowerCase();
const slash=s=>s.replaceAll('\\','/').replace(/^\.\//,'');
const basename=s=>s.split('/').at(-1);
const folder=s=>s.slice(0,s.lastIndexOf('/')+1);
const model=/\.(obj|glb|gltf)$/i;
const supported=/\.(obj|glb|gltf|mtl|bin|png|jpe?g|webp)$/i;
const limit=0xffffffff; // GLB length and single transfer boundary
export function fileEntries(files){
  return Array.from(files,file=>({name:slash(file.webkitRelativePath||file.name),size:file.size,get:()=>file}));
}
export async function folderEntries(dir,root='',entries=[]){
  const children=dir.handle?dir.handle.values():dir.entries.values();
  for await(const child of children){
    const name=root+child.name;
    if(child.kind==='directory')await folderEntries(child.values?{handle:child}:child,name+'/',entries);
    else if(supported.test(name))entries.push({name,get:()=>child.getFile()});
  }
  return entries;
}
export async function archiveEntries(file,indexOnly=false){
  const {unzipSync}=await import('three/addons/libs/fflate.module.js');
  if(file.size>limit)throw Error('ZIP 读取 '+file.size+' 字节，传输上限 '+limit+' 字节');
  const data=new Uint8Array(await file.arrayBuffer()),seen=new Set();
  const entries=[];
  unzipSync(data,{filter:entry=>{
    const name=slash(entry.name);
    if(/(^|\/)(manifest\.json|project\.json|[^/]+\.arcd)$/i.test(name))entries.project=true;
    if(!supported.test(name)||name.startsWith('__MACOSX/'))return false;
    if(/^\/|^[A-Za-z]:/.test(name)||name.split('/').some(p=>!p||p==='..'||p==='.')||name.includes('\0'))throw Error('压缩包内含无效路径');
    if(seen.has(key(name)))throw Error('压缩包内有重复文件 '+name);
    seen.add(key(name));
    if(seen.size>4096)throw Error('ZIP 索引 '+seen.size+' 个文件，上限 4096');
    // Index first. Do not inflate unrelated models or images in the archive.
    entries.push({name,size:entry.originalSize,get:()=>{
      if(indexOnly)throw Error('请重新打开压缩包读取文件');
      const available=globalThis.performance?.memory;
      const budget=available?Math.min(limit,Math.floor((available.jsHeapSizeLimit-available.usedJSHeapSize)/2)):limit;
      if(entry.originalSize>budget)throw Error('ZIP 解压 '+name+' 需要 '+entry.originalSize+' 字节，可用预算 '+budget+' 字节');
      const unpacked=unzipSync(data,{filter:item=>item.name===entry.name})[entry.name];
      if(unpacked?.length!==entry.originalSize)throw Error('ZIP 长度不一致 '+name);
      return new File([unpacked],basename(name));
    }});
    return false;
  }});
  return entries;
}
export function modelNames(entries,format){
  return entries.filter(e=>model.test(e.name)&&(!format||key(e.name).endsWith('.'+format))).map(e=>e.name).sort();
}
function resolve(base,ref){
  const parts=folder(base).split('/').filter(Boolean);
  for(const part of slash(ref).split('/')){
    if(part==='..'){if(!parts.length)return '';parts.pop();}
    else if(part&&part!=='.')parts.push(part);
  }
  return parts.join('/');
}
export async function collectModel(entries,name,choose){
  const main=entries.find(e=>e.name===name);
  if(!main)throw Error('未找到模型文件');
  const chosen=new Map(),root=folder(name);
  let total=0;
  async function add(e){
    const id=key(basename(e.name));
    if(chosen.has(id)){
      if(chosen.get(id).entry!==e)throw Error('引用了两个同名文件，请改名后重试 '+basename(e.name));
      return null;
    }
    if(chosen.size>=25)throw Error('请将模型配套文件限制在 24 个附件内');
    if(total+(e.size||0)>limit)throw Error('模型读取合计 '+(total+e.size)+' 字节，传输上限 '+limit+' 字节');
    const file=await e.get();
    if((total+=file.size)>limit)throw Error('模型读取合计 '+total+' 字节，传输上限 '+limit+' 字节');
    chosen.set(id,{entry:e,file});
    return file;
  }
  async function find(from,path,kind){
    const ref=slash(path.trim().replace(/^"|"$/g,''));
    if(!kind.test(ref))return;
    const exact=key(resolve(from,ref));
    const matches=entries.filter(e=>key(basename(e.name))===key(basename(ref)));
    const local=matches.filter(e=>e.name.startsWith(root));
    const pool=local.length?local:matches;
    let entry=matches.find(e=>key(e.name)===exact);
    if(!entry&&pool.length>1){
      if(!choose)throw Error('找到多个同名文件，请选择 '+basename(ref));
      const result=await choose(pool.map(e=>e.name),basename(ref));
      entry=pool.find(e=>e.name===result);
      if(!entry)throw Error('已取消选择');
    }
    return entry||pool[0];
  }
  const source=await add(main);
  if(/\.obj$/i.test(name)){
    const refs=[];
    for(const m of (await source.text()).matchAll(/^[ \t]*mtllib[ \t]+([^\r\n]+)/gmi)){
      const line=m[1].replace(/\s+#.*$/,'').trim();
      const whole=/\.mtl"?\s+.+\.mtl"?$/i.test(line)?null:await find(name,line,/\.mtl$/i);
      if(whole)refs.push(whole);
      else for(const ref of line.match(/"[^"]+"|\S+/g)||[])refs.push(await find(name,ref,/\.mtl$/i));
    }
    for(const lib of new Set(refs.filter(Boolean))){
      const file=await add(lib);
      if(!file)continue;
      for(const map of (await file.text()).matchAll(/^[ \t]*(?:map_Kd|map_d|norm|map_Pm|map_Pr|map_Ke)[ \t]+([^\r\n]+)/gmi)){
        const parts=map[1].replace(/\s+#.*$/,'').trim().split(/\s+/);
        for(let i=0;i<parts.length;i++){
          const entry=await find(lib.name,parts.slice(i).join(' '),/\.(png|jpe?g|webp)$/i);
          if(entry){await add(entry);break;}
        }
      }
    }
  }else if(/\.gltf$/i.test(name)){
    const doc=JSON.parse(await source.text());
    for(const {uri} of [...doc.buffers??[],...doc.images??[]]){
      if(!uri||uri.startsWith('data:'))continue;
      const entry=await find(name,decodeURIComponent(uri),/\.(bin|png|jpe?g|webp)$/i);
      if(entry)await add(entry);
    }
  }
  return [...chosen.values()].map(x=>x.file);
}

// Separate modal so the import form cannot be submitted while a choice is pending.
export function chooseEntry(paths,label){
  return new Promise(resolve=>{
    const popup=document.createElement('dialog'),title=document.createElement('h3');
    title.textContent='请选择'+label;
    popup.className='model-file-choice';popup.setAttribute('aria-label',title.textContent);
    popup.append(title);
    let answer;
    for(const item of paths){
      const b=document.createElement('button');
      b.type='button';b.textContent=item;b.onclick=()=>{answer=item;popup.close();};popup.append(b);
    }
    const cancel=document.createElement('button');
    cancel.type='button';cancel.textContent='取消';cancel.onclick=()=>popup.close();popup.append(cancel);
    popup.onclose=()=>{popup.remove();resolve(answer);};
    document.body.append(popup);popup.showModal();
  });
}
export async function unpackModel(entries,format){
  const names=modelNames(entries,format);
  if(!names.length)throw Error('请检查文件夹或 ZIP 中是否包含 '+(format?.toUpperCase()||'OBJ、GLB 或 glTF')+' 模型');
  const name=names.length===1?names[0]:await chooseEntry(names,'要导入的模型');
  if(!name)throw Error('已取消选择');
  return collectModel(entries,name,chooseEntry);
}
