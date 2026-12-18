import fs from 'node:fs/promises';
import {createWriteStream,constants} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {promisify} from 'node:util';
import {gunzip} from 'node:zlib';
import {asset,compare,verified,decode,maxIndex,ensure,verifyFiles,checkTree,sha,atomic,renameUpdate,state,readJson} from './update-format.mjs';

const unzip=promisify(gunzip);
const github='https://github.com/HAREKAZE-467/Chromove/releases';
export function mirror(value){
  if(value==='')return '';
  const u=new URL(value);
  ensure(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash,'镜像须为 HTTPS 目录');
  return u.href.replace(/\/+$/,'');
}
function networkMessage(error,url){
  const host=new URL(url).hostname;
  const reason=error.cause?.errors?.[0]??error.cause??error;
  const code=reason.code||reason.message?.match(/ERR_[A-Z_]+/)?.[0]||reason.name;
  const hint=/ENOTFOUND|EAI_AGAIN|NAME_NOT_RESOLVED/.test(code)?'域名解析失败':
    /CERT|SSL|TLS/.test(code)?'证书验证失败，请检查系统时间和网络证书':
    /TIMEOUT|TIMEDOUT|TimeoutError/.test(code)?'连接超时':
    /PROXY|TUNNEL/.test(code)?'代理连接失败':'连接失败，请检查网络、系统代理或防火墙';
  return host+' '+hint+' ('+code+')';
}
export async function connectUpdate(url,options,system){
  // Chromium follows the Windows proxy configuration. Its temporary session
  // shares no renderer cookies. Node is an independent fallback for direct access.
  const errors=[];
  if(system){
    try{
      const res=await system(url,{...options,credentials:'omit',redirect:'follow',
        signal:AbortSignal.any([options.signal,AbortSignal.timeout(options.headers.Range?900000:8000)])});
      if(!res.url||new URL(res.url).protocol==='https:')return res;
      await res.body?.cancel();
      throw Error('更新地址不安全');
    }catch(e){options.signal.throwIfAborted();errors.push(networkMessage(e,url));}
  }
  try{return await fetch(url,options);}
  catch(e){
    options.signal.throwIfAborted();
    errors.push(networkMessage(e,url));
    throw Error([...new Set(errors)].join(' / '));
  }
}
async function systemFetch(url,options){
  const {session}=await import('electron');
  return session.fromPartition('chromove-updates',{cache:false}).fetch(url,options);
}
async function request(url,signal,headers={}){
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(headers.Range?900000:90000)]);
  for(let i=0;i<6;i++){
    ensure(new URL(url).protocol==='https:','更新只接受 HTTPS');
    const res=await connectUpdate(url,{signal:timeout,redirect:'manual',headers:{...headers,'Accept-Encoding':'identity'}},
      process.type==='browser'?systemFetch:null);
    if(res.status===200||res.status===206)return res;
    await res.body?.cancel();
    ensure([301,302,303,307,308].includes(res.status)&&res.headers.get('location'),'更新源返回 '+res.status+([403,429].includes(res.status)?'，可能受到访问限制':''));
    url=new URL(res.headers.get('location'),url).href;
  }
  throw Error('更新源重定向次数过多');
}
async function limited(res){
  const parts=[];let n=0;
  for await(const chunk of res.body){
    n+=chunk.length;ensure(n<=maxIndex,'更新索引过大');parts.push(chunk);
  }
  return Buffer.concat(parts);
}
// Never trust list order, mirror freshness, or the Atom feed as proof of a release.
// Only an Ed25519-signed index matching the platform, channel and tag is eligible.
export async function discover(host,settings,signal){
  const {channel}=settings,name=asset(channel,host.platform);
  const mirrors=[...new Set([settings.mirror,settings.backup].filter(Boolean).map(mirror))];
  const current=settings.currentVersion??host.version;
  const deadline=AbortSignal.any([signal,AbortSignal.timeout(60000)]);
  const get=url=>limitedFrom(url,AbortSignal.any([deadline,AbortSignal.timeout(12000)]));
  async function limitedFrom(url,s){
    return limited(await request(url,s,{'Cache-Control':'no-cache'}));
  }
  const errors=[],found=[];
  let incompatible,unverified;
  function failed(e){
    signal.throwIfAborted();
    errors.push(e.name==='TimeoutError'?'查询超时':e.message);
  }
  const higher=(a,b)=>compare(b.m.version,a.m.version)||a.m.protocol-b.m.protocol;
  const versionTag=tag=>/^v\d{1,6}\.\d{1,6}\.\d{1,6}(?:-(?:alpha|beta|rc)\.\d{1,6})?$/.test(tag);
  async function inspect(base,patch,tag){
    const m=decode(await get(base+'/'+name+(patch?'.patch.json':'.json')),host,channel);
    ensure((m.protocol===2)===patch&&(!tag||'v'+m.version===tag),'发布标签与签名清单不一致');
    if(patch&&(m.baseBuildId!==host.buildId||m.baseVersion!==host.version)){
      if(!incompatible||compare(m.version,incompatible.version)>0)incompatible=m;
      return;
    }
    const assetName=name+(patch?'.arcpatch':'.arcupdate');
    const sources=new Set([base,...mirrors,github+'/download/v'+m.version]);
    found.push({m,urls:[...sources].map(root=>root+'/'+assetName)});
    return true;
  }
  async function probe(base,kinds,tag){
    // A release may contain both a bridge package and a patch.
    for(const patch of kinds){
      try{if(await inspect(base,patch,tag)&&tag)return true;}catch(e){failed(e);}
    }
    return false;
  }
  async function official(){
    const list=JSON.parse(await get('https://api.github.com/repos/HAREKAZE-467/Chromove/releases?per_page=100'));
    ensure(Array.isArray(list),'发布列表不可用');
    const entries=list.filter(r=>!r.draft&&versionTag(r.tag_name)&&Array.isArray(r.assets)&&
      (channel==='preview'||!r.prerelease)).sort((a,b)=>compare(b.tag_name.slice(1),a.tag_name.slice(1)));
    for(const r of entries){
      const has=ext=>r.assets.some(a=>a.name===name+ext&&a.state==='uploaded');
      const kinds=[true,false].filter(p=>p?has('.patch.json')&&has('.arcpatch'):has('.json')&&has('.arcupdate'));
      if(!kinds.length)continue;
      if(await probe(github+'/download/'+r.tag_name,kinds,r.tag_name))return;
      if(!incompatible||'v'+incompatible.version!==r.tag_name){unverified=r.tag_name.slice(1);break;}
    }
    throw Error('未取得匹配的发布清单');
  }
  async function feed(){
    const xml=(await get(github+'.atom')).toString('utf8');
    const tags=new Set();
    for(const [,tag] of xml.matchAll(/href=["']https:\/\/github\.com\/HAREKAZE-467\/Chromove\/releases\/tag\/(v[\w.-]+)["']/gi))
      if(versionTag(tag))tags.add(tag);
    for(const tag of [...tags].sort((a,b)=>compare(b.slice(1),a.slice(1)))){
      if(found.some(x=>x.urls[0].startsWith(github+'/')&&compare(x.m.version,tag.slice(1))>=0))return;
      if(await probe(github+'/download/'+tag,[true,false],tag))return;
      if(deadline.aborted)break;
    }
  }
  async function upstream(){
    try{await official();}catch(e){failed(e);}
    if(found.some(x=>compare(x.m.version,current)>0&&x.urls[0].startsWith(github+'/')))return;
    try{await feed();}catch(e){failed(e);}
    if(!found.length&&channel==='stable')await probe(github+'/latest/download',[false]);
  }
  await Promise.all([upstream(),...mirrors.map(base=>probe(base,[false,true]))]);
  signal.throwIfAborted();
  const best=found.sort(higher)[0];
  if(incompatible&&compare(incompatible.version,current)>0&&(!best||compare(best.m.version,current)<=0))
    throw Error('新版补丁需要先安装 '+incompatible.baseVersion+' 对应的桌面版');
  if(unverified&&compare(unverified,current)>0&&(!best||compare(best.m.version,unverified)<0))
    throw Error('发现 '+unverified+'，但未取得有效签名清单，请重试或离线导入更新包 · '+errors.slice(0,3).join(' / '));
  if(best){
    if(compare(best.m.version,current)<=0&&!found.some(x=>x.urls[0].startsWith(github+'/')))
      throw Error('仅取得旧镜像，无法确认最新版本。请稍后重试或离线导入更新包');
    return best;
  }
  throw Error('无法取得可信更新，请重试或离线导入签名包 · '+[...new Set(errors)].slice(0,3).join(' / '));
}
async function readAt(handle,offset,size){
  const b=Buffer.allocUnsafe(size);
  for(let n=0;n<size;){
    const {bytesRead}=await handle.read(b,n,size-n,offset+n);
    ensure(bytesRead,'更新包不完整');n+=bytesRead;
  }
  return b;
}
export async function offlineIndex(file,host,channel){
  const h=await fs.open(file);
  try{
    const n=(await readAt(h,0,4)).readUInt32BE();
    ensure(n>0&&n<=maxIndex);
    const m=decode(await readAt(h,4,n),host,channel);
    ensure((await h.stat()).size===m.length,'离线包大小不符');return m;
  }finally{await h.close();}
}
export async function plan(root,m,signal,baseRoot=root){
  const groups=[],fromBase=new Set();let bytes=0,last;
  const results=await verifyFiles(root,m.files,signal);
  for(const [i,f] of m.files.entries()){
    signal.throwIfAborted();
    if(results[i])continue;
    if(!f.packed){
      ensure(baseRoot!==root&&await verified(baseRoot,f),'补丁依赖的原文件缺失或变化，请恢复原安装包 · '+f.name);
      fromBase.add(f.name);continue;
    }
    if(last?.end!==f.offset){
      last={start:f.offset,end:f.offset,files:[]};groups.push(last);
    }
    last.files.push(f);last.end+=f.packed;bytes+=f.packed;
  }
  return {groups,bytes,fromBase};
}
async function range(urls,dir,start,end,length,signal,progress,full,fetcher){
  const target=path.join(dir,start+'-'+end+'.part');
  let error;
  for(const url of urls){
    try{
      signal.throwIfAborted();
      const info=await fs.lstat(target).catch(()=>null);
      ensure(!info||info.isFile(),'缓存异常');
      let received=info?.size??0;
      if(received===end-start)return target;
      if(received>end-start){await fs.unlink(target);received=0;}
      const begin=start+received;
      const res=await fetcher(url,signal,{Range:'bytes='+begin+'-'+(end-1)});
      if(res.status===200&&full){received=0;}
      else if(res.status!==206||res.headers.get('content-range')!=='bytes '+begin+'-'+(end-1)+'/'+length){
        await res.body?.cancel();throw Error('下载源不支持所需分段');
      }
      await pipeline(res.body,async function*(input){
        for await(const block of input){
          received+=block.length;ensure(received<=end-start,'下载超出清单大小');
          progress(received);yield block;
        }
      },createWriteStream(target,{flags:received?'a':'w',mode:0o600}),{signal});
      ensure(received===end-start,'下载中断');return target;
    }catch(e){signal.throwIfAborted();error=e;}
  }
  throw error??Error('未配置下载地址');
}
async function unpack(file,start,entries,root,signal){
  const input=await fs.open(file);
  try{
    for(const f of entries){
      signal.throwIfAborted();
      const data=await unzip(await readAt(input,f.offset-start,f.packed),{maxOutputLength:Math.max(1,f.size)});
      ensure(data.length===f.size&&sha(data)===f.hash,'更新内容指纹不符 · '+f.name);
      const dst=path.join(root,f.name);
      await fs.mkdir(path.dirname(dst),{recursive:true});
      await fs.writeFile(dst,data,{mode:f.exec?0o755:0o644,flag:'wx'});
    }
  }finally{await input.close();}
}

// Only the destination of the final rename is ever eligible for activation.
export async function stage({dir,root,m,urls,offline,signal,progress,fetcher=request,full=false,delta,baseRoot=root}){
  const slots=path.join(dir,'slots'),slot=path.join(slots,m.buildId);
  const cache=path.join(dir,'cache',sha(m.bytes));
  await fs.mkdir(cache,{recursive:true});await fs.mkdir(slots,{recursive:true});
  const existing=await fs.lstat(slot).catch(e=>{if(e.code!=='ENOENT')throw e;});
  if(existing){
    ensure(existing.isDirectory(),'版本目录无效');
    try{
      const info=await readJson(path.join(slot,'build-info.json'));
      ensure(info.buildId===m.buildId&&info.platform===m.platform&&info.version===m.version&&
        info.patchBaseVersion===(m.protocol===2?m.baseVersion:undefined));
      ensure((await fs.readFile(path.join(slot,'index.json'))).equals(m.bytes));
      await checkTree(path.join(slot,'workspace'),m);
      return;
    }catch{
      ensure(full||offline,'已下载版本损坏，请选择完整工作台或导入离线包');
    }
  }
  const temp=await fs.mkdtemp(path.join(slots,'.stage-')),target=path.join(temp,'workspace');
  try{
    const space=await fs.statfs(dir);
    const patch=m.protocol===2;
    const whole=Boolean(full||offline);
    const {groups,bytes,fromBase}=whole&&!patch?{groups:[],bytes:m.length}:delta??await plan(root,m,signal,baseRoot);
    ensure(space.bavail*space.bsize>m.total+(whole?m.length:bytes),'可用磁盘空间不足');
    const missing=whole?m.files.filter(f=>f.packed):groups.flatMap(g=>g.files);
    const missingNames=new Set(missing.map(f=>f.name));
    if(!whole||patch){
      const reuse=m.files.filter(f=>!missingNames.has(f.name));
      progress(0,reuse.length,'reuse');
      let cursor=0,copied=0,failed;
      async function copyNext(){
        try{
          while(!failed&&cursor<reuse.length){
            signal.throwIfAborted();
            const f=reuse[cursor++],dst=path.join(target,f.name);
            await fs.mkdir(path.dirname(dst),{recursive:true});
            await fs.copyFile(path.join(fromBase?.has(f.name)?baseRoot:root,f.name),dst,constants.COPYFILE_FICLONE|constants.COPYFILE_EXCL);
            progress(++copied,reuse.length,'reuse');
          }
        }catch(e){failed??=e;}
      }
      // Drain all file handles before removing a cancelled staging directory.
      await Promise.all(Array.from({length:4},copyNext));
      if(failed)throw failed;
    }
    progress(0,whole?m.length:bytes,'download');
    if(whole){
      const src=offline??await range(urls,cache,0,m.length,m.length,signal,n=>progress(n,m.length),true,fetcher);
      try{await unpack(src,0,missing,target,signal);}
      catch(e){if(!offline&&!signal.aborted)await fs.rm(src,{force:true});throw e;}
    }else{
      let done=0;
      for(const g of groups){
        const src=await range(urls,cache,g.start,g.end,m.length,signal,n=>progress(done+n,bytes),false,fetcher);
        try{await unpack(src,g.start,g.files,target,signal);}
        catch(e){if(!signal.aborted)await fs.rm(src,{force:true});throw e;}
        done+=g.end-g.start;progress(done,bytes);
      }
    }
    progress(whole?m.length:bytes,whole?m.length:bytes,'verify');
    await checkTree(target,m,signal);signal.throwIfAborted();
    await fs.writeFile(path.join(temp,'index.json'),m.bytes,{flush:true});
    await atomic(path.join(temp,'build-info.json'),{version:m.version,buildId:m.buildId,platform:m.platform,patchBaseVersion:m.protocol===2?m.baseVersion:undefined});
    if(existing){
      // Only explicit full/offline installs may replace a broken inactive copy.
      // A failed repair must leave the running, previous and pending builds alone.
      const s=await state(dir);
      ensure(![s.active,s.previous,s.pending,s.trial,process.env.ARACHNE_BUILD_ID].includes(m.buildId),'不能覆盖受保护的版本');
      const quarantine=path.join(slots,'.stage-'+randomUUID());
      await renameUpdate(slot,quarantine);
      try{await renameUpdate(temp,slot);}
      catch(error){await renameUpdate(quarantine,slot);throw error;}
      await fs.rm(quarantine,{recursive:true,force:true}).catch(()=>{});
    }else await renameUpdate(temp,slot);
    await fs.rm(cache,{recursive:true,force:true}).catch(()=>{});
  }finally{await fs.rm(temp,{recursive:true,force:true});}
}
