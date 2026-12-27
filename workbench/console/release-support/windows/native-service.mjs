import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {open,readFile,writeFile,lstat,rm,mkdtemp} from 'node:fs/promises';
const execNative=promisify(execFile);
import {createInterface} from 'node:readline';

// Concurrent supervisors can probe the same free port before either server
// binds it. A product version match alone cannot identify a newly owned host.
export async function startNativeService(options={}){
  try{return await launchService(options);}
  catch(error){
    if(options.signal?.aborted||(!error.launchRace&&error.message!=='本机服务启动失败，请查看日志'))throw error;
    await delay(160,undefined,{signal:options.signal});
    return launchService(options);
  }
}
async function launchService({signal,workspace=path.resolve(import.meta.dirname,'../workspace')}={}){
  signal?.throwIfAborted();
  const executable=path.join(workspace,'workbench/console/arachne-paint-tools.exe');
  const instance=randomUUID();
  const child=spawn(executable,['release-workbench'],{windowsHide:true,env:{...process.env,CHROMOVE_STARTUP_ID:instance,CHROMOVE_HOST_RESOURCES:path.resolve(import.meta.dirname,'..')},stdio:['pipe','pipe','pipe']});
  const exit=new Promise(resolve=>child.once('close',resolve));
  const stop=()=>{
    if(!child.stdin.writableEnded)child.stdin.end();
    return exit;
  };
  child.stdin.on('error',()=>{});
  let failure='';
  child.stderr.setEncoding('utf8').on('data',chunk=>{failure=(failure+chunk).slice(-4000);});
  const lines=createInterface({input:child.stdout});
  const abort=()=>{void stop();};
  signal?.addEventListener('abort',abort,{once:true});
  try{
    const ready=await new Promise((resolve,reject)=>{
      child.once('error',reject);
      exit.then(()=>reject(signal?.reason??Error(failure.trim()||'本机服务启动失败，请查看日志')));
      lines.on('line',line=>{
        if(!line.startsWith('ARACHNE_READY '))return;
        try{resolve(JSON.parse(line.slice(14)));}catch(error){reject(error);}
      });
    });
    signal?.throwIfAborted();
    if(ready.owned){
      const timeout=AbortSignal.timeout(5000);
      const check=await fetch(new URL('/api/health',ready.url),{
        signal:signal?AbortSignal.any([signal,timeout]):timeout,redirect:'error'
      }).catch(cause=>{throw Object.assign(Error('本机服务启动连接中断',{cause}),{launchRace:true});});
      await check.body?.cancel();
      if(!check.ok||check.headers.get('X-Chromove-Instance')!==instance)
        throw Object.assign(Error('启动端口已由另一工作台占用'),{launchRace:true});
    }
    signal?.throwIfAborted();
    return {...ready,stop,exit};
  }catch(error){
    await stop();
    throw error;
  }finally{
    signal?.removeEventListener('abort',abort);
    lines.close();
  }
}

// The renderer supplies actions only. An installation path can come from the
// native picker or the desktop profile, never from HTTP, a document or an agent.
export function bindWtLocal({userRoot,ipcMain,win,trust,dialog,tools,state,saveState,resources}){
  let pending=false;
  const catalog=createWtSearch(tools);
  const plugin=bindWtPlugin({ipcMain,win,trust,dialog,tools,userRoot,state,saveState,resources,installed:root=>installed(root),select:catalog.select});
  win.once('closed',()=>plugin.close());
  win.webContents.on('did-start-navigation',(_event,_url,inPlace,top)=>{
    if(top&&!inPlace)plugin.close();
  });
  ipcMain.handle('chromove:wt-search',async(event,id,query,offset)=>{
    if(!trust(event))return null;
    const data=await catalog.search(id,query,offset);
    plugin.register(id,data);
    return trust(event)?data:null;
  });
  const run=async(...args)=>{
    const {stdout}=await execNative(tools,args,{windowsHide:true,encoding:'utf8',timeout:20000,maxBuffer:1024*1024});
    const data=JSON.parse(stdout);
    if(data.version!==1)throw Error('WT_PROTOCOL');
    return data;
  };
  const installed=async root=>(await run('wt-local',...root?[root]:[])).installations;
  async function select(event,action){
    if(action==='choose'){
      const choice=await dialog.showOpenDialog(win,{title:'选择 War Thunder 安装目录或 Steam 库',properties:['openDirectory']});
      if(choice.canceled||!trust(event))return null;
      const choices=await installed(choice.filePaths[0]);
      const complete=choices.filter(item=>item.status==='installed');
      if(complete.length>1)return {status:'multiple',count:complete.length};
      const hit=complete[0]??choices[0];
      if(hit?.status!=='installed')return {status:hit?.status??'invalid'};
      state.wtRoot=path.normalize(hit.root);saveState();
      return hit;
    }
    if(action!=='detect'&&typeof state.wtRoot==='string'){
      const [saved]=await installed(state.wtRoot);
      if(saved?.status!=='installed'||path.normalize(saved.root)!==state.wtRoot)return {status:'stale'};
      return saved;
    }
    const found=await installed();
    const clients=found.filter(item=>item.status==='installed');
    if(clients.length>1)return {status:'multiple',count:clients.length};
    if(!clients.length)return {status:found[0]?.status??'missing'};
    if(action==='detect'&&state.wtRoot){delete state.wtRoot;saveState();}
    return clients[0];
  }
  ipcMain.handle('chromove:wt-local',async(event,action)=>{
    if(!trust(event)||!win.isFocused()||pending||!['check','detect','choose','template'].includes(action))return null;
    pending=true;
    try{
      const hit=await select(event,action);
      if(!trust(event)||!hit)return null;
      if(hit.status!=='installed'){
        if(action!=='template')plugin.reset(null);
        return hit;
      }
      if(action==='template'){
        if(!hit.skins)return {status:'no-skins'};
        const picked=await dialog.showOpenDialog(win,{title:'从本机 UserSkins 选择 BLK 模板',
          defaultPath:path.join(hit.root,'UserSkins'),properties:['openFile'],filters:[{name:'涂装配置',extensions:['blk']}]});
        if(picked.canceled||!trust(event))return null;
        const file=picked.filePaths[0];
        if(!/\.blk$/i.test(file))return {status:'invalid-template'};
        const handle=await open(file,'r');
        try{
          const info=await handle.stat();
          if(!info.isFile()||!info.size||info.size>1048576)return {status:'invalid-template'};
          const buf=Buffer.alloc(info.size);
          const {bytesRead}=await handle.read(buf,0,buf.length,0);
          if(bytesRead!==buf.length||!trust(event))return null;
          return {status:'template',name:path.basename(file),text:new TextDecoder('utf-8',{fatal:true}).decode(buf)};
        }finally{await handle.close();}
      }
      const packages=await run('wt-local-packages',hit.root);
      if(!trust(event))return null;
      return {...hit,root:path.normalize(hit.root),packages,searchId:plugin.reset(hit.root)};
    }catch{return {status:'unavailable'};}
    finally{pending=false;}
  });
}

// Local display names never enter HTTP or the assistant tool catalog.
// Allow one lookup at a time, plus the newest query while the Rust index loads.
export function createWtSearch(tools){
  let worker=null,active=null,latest=null,source=null,serial=0,timer;
  const stop=(status='stale')=>{
    clearTimeout(timer);
    const child=worker;
    worker=null;
    child?.kill();
    active?.resolve({status});latest?.resolve({status});
    active=latest=null;
  };
  function select(root){
    stop();
    source=root;
    return ++serial;
  }
  function send(){
    if(!latest||active)return;
    active=latest;latest=null;
    if(!worker){
      const child=worker=spawn(tools,['wt-search',source],{windowsHide:true,stdio:['pipe','pipe','ignore']});
      const failed=()=>{if(worker===child)stop('unavailable');};
      child.once('error',failed);child.once('exit',failed);
      child.stdin.on('error',failed);child.stdout.on('error',failed);
      const lines=createInterface({input:child.stdout});
      lines.on('line',line=>{
        if(worker!==child||!active)return;
        let data;
        try{data=JSON.parse(line);}catch{failed();return;}
        clearTimeout(timer);
        active.resolve(data);active=null;
        if(latest)send();
        else timer=setTimeout(()=>stop(),120000);
      });
    }
    clearTimeout(timer);
    timer=setTimeout(()=>stop('unavailable'),30000);
    worker.stdin.write(JSON.stringify(active.request)+'\n');
  }
  function search(id,query,offset){
    if(!source||id!==serial)return Promise.resolve({status:'stale'});
    if(typeof query!=='string'||query.length>96||!Number.isSafeInteger(offset)||offset<0||offset>20000)
      return Promise.resolve({status:'invalid-query'});
    return new Promise(resolve=>{
      latest?.resolve({status:'superseded'});
      latest={request:{query,offset},resolve};
      send();
    });
  }
  return {select,search};
}
// WT sidecar. A request can refer only to a row from the selected installation.
// Keep the directory, GRP and executable paths out of renderer control.
export function wtCandidates(items,id){
  const norm=s=>s.toLowerCase().replace(/[-. ]/g,'_');
  const key=norm(id),short=key.replace(/^(?:germ|ussr|uk|us|usa|jp|fr|it|cn|sw|il|france|japan|italy|china|sweden|israel)_/,'');
  const ranked=[];
  for(const item of items){
    const model=norm(item.model),pack=norm(item.pack);
    const score=item.units?.includes(id)?-1:model===key?0:pack===key?1:model===short?2:pack===short?3:
      short.length>=5&&(model.startsWith(short+'_')||pack.startsWith(short+'_'))?4:5;
    if(score<5)ranked.push({...item,score});
  }
  ranked.sort((a,b)=>a.score-b.score||a.model.localeCompare(b.model));
  return ranked.filter(item=>item.score<=(ranked[0].score===-1?-1:Math.max(1,ranked[0].score)));
}

function bindWtPlugin({ipcMain,win,trust,dialog,tools,userRoot,state,saveState,resources,installed,select}){
  let current,installing=false,skin,skinBusy=false;
  function dropSkin(){skin?.abort.abort();skin=null;}
  const enabled=id=>state[id==='wt'?'wtEnabled':'camoEnabled']!==false;
  async function check(id){
    if(!enabled(id))throw Error('DISABLED');
    const {runtime}=await import('./native-plugins.mjs');
    const info=await runtime(tools,id,resources);
    if(!enabled(id))throw Error('DISABLED');
    return info;
  }
  function reset(root){
    current?.abort.abort();
    const source=select(root);
    current=root?{source,root,ids:new Set(),abort:new AbortController()}:null;
    return source;
  }
  async function run(ctx,...args){
    const {file:exe}=await check('wt');
    const {stdout}=await execNative(exe,[args[0],ctx.root,...args.slice(1)],{
      signal:ctx.abort.signal,windowsHide:true,timeout:args[0]==='acquire'?480000:180000,encoding:'utf8',maxBuffer:12<<20
    });
    const result=JSON.parse(stdout);
    if(result.version!==1)throw Error('WT_PROTOCOL');
    return result;
  }
  const temp=async fn=>{
    const dir=await mkdtemp(path.join(userRoot,'wt-'));
    try{return await fn(dir);}
    finally{await rm(dir,{recursive:true,force:true,maxRetries:3});}
  };
  ipcMain.handle('chromove:wt-plugin',async(event,action,request)=>{
    if(!trust(event))return {status:'stale'};
    if(action==='extensions'){
      const {op,id,value}=request??{};
      if(op==='status')return {status:'ok',wt:enabled('wt'),camo:enabled('camo')};
      if(!win.isFocused()||!['wt','camo'].includes(id))return {status:'invalid'};
      if(op==='enable'&&typeof value==='boolean'){
        if(installing||current?.busy||skinBusy)return {status:'busy'};
        state[id==='wt'?'wtEnabled':'camoEnabled']=value;
        if(id==='wt'&&!value){dropSkin();if(current){current.catalog=current.inspection=null;current.localTextures?.clear();}}
        if(id==='camo'&&current&&!value){current.camo=current.parts=current.delivery=null;}
        saveState();
        return {status:'ok',wt:enabled('wt'),camo:enabled('camo')};
      }
      if(op==='check'){
        if(!enabled(id))return {status:'disabled'};
        try{
          const {version,verified}=await check(id);
          return {status:'ok',version,verified};
        }catch(e){return {status:e.code==='ENOENT'?'missing':'incompatible'};}
      }
      return {status:'invalid'};
    }
    if(action==='camo'||action==='camo-install'){
      if(!enabled('camo'))return {status:'disabled'};
      if(action==='camo-install'&&!enabled('wt'))return {status:'disabled'};
    }else if(!enabled('wt')&&action!=='skin-cancel'&&action!=='cancel-textures')return {status:'disabled'};
    if(action==='skin-list'||action==='skin-build'||action==='skin-cancel'){
      if(!trust(event))return {status:'stale'};
      if(action==='skin-cancel'){dropSkin();return {status:'cancelled'};}
      if(!win.isFocused())return {status:'unfocused'};
      if(skinBusy)return {status:'busy'};
      if(action==='skin-list'){
        dropSkin();
        skin={ticket:globalThis.crypto.randomUUID(),abort:new AbortController()};
      }
      const ctx=skin;
      if(!ctx)return {status:'stale'};
      const active=()=>ctx===skin&&trust(event);
      skinBusy=true;
      try{
        const {skinAction}=await import('./native-skin.mjs');
        if(!active())return {status:'stale'};
        const reply=await skinAction({ctx,action,request,win,dialog,tools,run,temp,active});
        return active()?reply:{status:'stale'};
      }catch(e){return {status:e.code==='ENOENT'?'no-plugin':e.killed?'timeout':'skin-error'};}
      finally{skinBusy=false;}
    }
    const ctx=current;
    if(!trust(event)||!ctx||request?.source!==ctx.source)return {status:'stale'};
    const ok=()=>ctx===current&&trust(event);
    const fresh=async()=>{
      const [hit]=await installed(ctx.root);
      return ok()&&hit?.status==='installed'&&path.normalize(hit.root)===path.normalize(ctx.root);
    };
    try{
      const {id,token}=request;
      const camoInstall=action==='camo-install',direct=action==='install-direct';
      if(action==='install-plan'){
        if(installing||!win.isFocused())return {status:'busy'};
        if(!await fresh())return {status:'stale'};
        const base=request.name;
        if(typeof base!=='string'||!/^[a-z0-9_][a-z0-9_.-]{0,125}$/i.test(base)||base.includes('..'))return {status:'invalid'};
        // Choose both the folder and BLK stem before the archive is written.
        // The Rust installer checks again just before its atomic rename.
        let name=base.slice(0,122).replace(/\.+$/,'');
        for(let n=2;await lstat(path.join(ctx.root,'UserSkins',name)).then(()=>true,e=>{
          if(e.code!=='ENOENT')throw e;
          return false;
        });n++){
          const suffix='_'+n;
          name=base.slice(0,122-suffix.length)+suffix;
        }
        if(!ok())return {status:'stale'};
        ctx.installName=name;
        return {status:'ok',name};
      }
      if(action==='install'||camoInstall||direct){
        if(installing||!direct&&!win.isFocused())return {status:'busy'};
        if(direct){
          if(!ctx.installName||ctx.installName!==request.name)return {status:'stale'};
          ctx.installName=null;
        }
        const delivery=camoInstall?ctx.delivery:null;
        if(camoInstall&&(!delivery||delivery.id!==request.id))return {status:'stale'};
        const {name,bytes}=camoInstall?{name:delivery.id}:request;
        if(!/^[a-z0-9_][a-z0-9_.-]{0,125}$/i.test(name)||typeof name!=='string'||name.includes('..')||
          !camoInstall&&(!(bytes instanceof Uint8Array)||bytes.length<128||bytes.length>512*1024*1024))return {status:'invalid'};
        installing=true;
        try{
          if(!await fresh())return {status:'stale'};
          const dest=path.join(ctx.root,'UserSkins',name);
          if(await lstat(dest).then(()=>true,e=>e.code!=='ENOENT'))return {status:'exists'};
          if(!direct){
            const {response}=await dialog.showMessageBox(win,{type:'question',buttons:['取消','安装涂装'],defaultId:0,cancelId:0,
              message:'安装刚导出的 DDS 和 BLK？',detail:dest+'\n仅新建目录，已有涂装不会被覆盖。'});
            if(response!==1)return {status:'cancelled'};
          }
          if(!await fresh())return {status:'stale'};
          if(camoInstall){
            if(ctx.delivery!==delivery||!(await lstat(delivery.archive)).isFile())return {status:'stale'};
            const {count}=await run(ctx,'install',name,delivery.archive);
            ctx.delivery=null;
            return {status:'ok',dest,count};
          }
          return await temp(async dir=>{
            const file=path.join(dir,'skin.zip');
            await writeFile(file,bytes,{flag:'wx'});
            if(!ok())return {status:'stale'};
            const {count}=await run(ctx,'install',name,file);
            return {status:'ok',dest,count};
          });
        }finally{installing=false;}
      }
      if(!ctx.ids.has(id))return {status:'stale'};
      if(action==='camo'){
        if(ctx.busy||!win.isFocused())return {status:'busy'};
        ctx.busy=true;
        try{
          await check('camo');
          const {camoAction}=await import('./native-camo.mjs');
          if(!await fresh())return {status:'stale'};
          return await camoAction({ctx,request,dialog,win,ok,tools,temporary:temp});
        }catch{return {status:'no-camo'};}
        finally{ctx.busy=false;}
      }
      if(action==='resolve'){
        ctx.catalog??=run(ctx,'catalog').catch(e=>{ctx.catalog=null;throw e;});
        const items=wtCandidates((await ctx.catalog).items,id);
        return ok()?{status:'ok',items}:{status:'stale'};
      }
      if(action==='cancel-textures'&&ctx.textureJob?.token===token&&token){
        ctx.textureJob.stop();return {status:'cancelled'};
      }
      if(action==='release-textures'){
        if(ctx.inspection?.token===token)ctx.inspection=null;
        for(const [ticket,entry] of ctx.localTextures??[])if(entry.token===token)ctx.localTextures.delete(ticket);
        return {status:'ok'};
      }
      if(!['build','inspect','acquire','texture-files'].includes(action)||!ctx.catalog||!win.isFocused())return {status:'invalid'};
      if(ctx.busy)return {status:'busy'};
      ctx.busy=true;
      try{
        const hit=wtCandidates((await ctx.catalog).items,id).find(row=>row.token===token);
        if(!hit||!await fresh())return {status:'stale'};
        if(action==='texture-files'){
          const {pickTextureFiles}=await import('./native-textures.mjs');
          return await pickTextureFiles({ctx,hit,request,win,dialog,fresh,run,temp});
        }
        const selected=request.choices??[];
        if(!Array.isArray(selected)||!selected.every(pair=>Array.isArray(pair)&&pair.length===2&&
          typeof pair[0]==='string'&&pair[0].length<=512&&typeof pair[1]==='string'&&/^[0-9a-f]{64}$/.test(pair[1])))
          return {status:'invalid'};
        const files=request.files?.length?(await import('./native-textures.mjs')).boundFiles(ctx,token,request.files):{};
        if(!files||selected.some(([key])=>Object.hasOwn(files,key)))return {status:'stale'};
        const choices=JSON.stringify(Object.fromEntries(selected));
        const invoke=async pins=>{
          if(action!=='build'){
            const {textureSources}=await import('./native-textures.mjs');
            return await textureSources({ctx,hit,action,request,win,dialog,fresh,userRoot,run,pins});
          }
          const cache=await import('./native-textures.mjs').then(m=>m.cacheFile(userRoot,ctx.root),()=>null);
          return await temp(async dir=>{
            const out=path.join(dir,'model');
            const report=await run(ctx,'build',hit.group+'/'+hit.pack+'.grp',hit.model,hit.token,out,...(cache?[cache]:[]),...pins);
            for(const [name,digest] of selected){
              for(const slot of report.slots){
                for(const source of [slot.colorSource,slot.normalSource]){
                  if(source?.key===name&&source?.source?.sha256!==digest)return {status:'stale'};
                }
              }
            }
            const file=path.join(out,'surface.glb');
            if(!ok()||(await lstat(file)).size>256<<20)return {status:'stale'};
            const bytes=await readFile(file);
            return ok()?{status:'ok',report,bytes}:{status:'stale'};
          });
        };
        // Keep long selections out of the Windows command line.
        const hasFiles=Object.keys(files).length>0;
        if(!hasFiles&&Buffer.byteLength(choices)<16000)return await invoke(selected.length?['--choices',choices]:[]);
        return await temp(async dir=>{
          const file=path.join(dir,'choices.json');
          await writeFile(file,choices,{flag:'wx'});
          const pins=['--choices-file',file];
          if(hasFiles){
            const source=path.join(dir,'supplements.json');
            await writeFile(source,JSON.stringify(files),{flag:'wx'});
            pins.push('--supplements',source);
          }
          return invoke(pins);
        });
      }finally{ctx.busy=false;}
    }catch(e){
      if(ok()&&String(e.stderr??'').includes('WT_LOCAL_FILE'))return {status:'file-changed'};
      return {status:!ok()?'stale':e.code==='ENOENT'?'no-plugin':e.killed?'timeout':['install','camo-install','install-direct'].includes(action)?'rejected':'unsupported'};
    }
  });
  return {reset,close(){dropSkin();reset(null);},register(source,data){
    if(source===current?.source&&data?.status==='ok')for(const row of data.rows)current.ids.add(row.id);
  }};
}
