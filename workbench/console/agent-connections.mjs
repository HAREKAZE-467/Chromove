// SPDX-License-Identifier: GPL-3.0-only
import fs from 'node:fs';
import {execFile} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {visualTurn} from './agent-visual.mjs';
import {createDialog,selectModel} from './agent-dialog.mjs';
import {openACP} from './agent-acp.mjs';
import {openCodex} from './agent-codex.mjs';
import {check,loadLocal,saveLocal} from './task-record.mjs';

const commands={codex:['codex'],antigravity:['agy'],dsh:['dsh']};
const config=folder=>path.join(folder,'agent-binaries.json');
const variable=agent=>'CHROMOVE_'+agent.toUpperCase()+'_BIN';
const caps=()=>({chat:'unverified',edit:'unverified',vision:'unverified',generate:'unverified',retouch:'unverified'});
function executable(file){
  if(typeof file!=='string'||!path.isAbsolute(file)||/^[\\/]{2}/.test(file))return null;
  if(process.platform==='win32'&&!/^[a-z]:[\\/].*\.exe$/i.test(file))return null;
  try{
    if(!fs.statSync(file).isFile())return null;
    fs.accessSync(file,fs.constants.X_OK);
    return fs.realpathSync.native(file);
  }catch{return null;}
}

// Resolve the installed npm entry itself. Never run a .cmd/.ps1 shim, npm
// command or a user-supplied argument list through a shell.
function dshPackage(root){
  if(process.versions.electron||!path.isAbsolute(root)||/^[\\/]{2}/.test(root))return null;
  try{
    const folder=fs.realpathSync.native(root);
    const pkg=loadLocal(path.join(folder,'package.json'));
    if(pkg?.name!=='@deepseek-ai/dsh')return null;
    const bin=typeof pkg.bin==='string'?pkg.bin:pkg.bin?.dsh;
    if(typeof bin!=='string'||!/\.[cm]?js$/i.test(bin)||path.isAbsolute(bin))return null;
    const file=fs.realpathSync.native(path.resolve(folder,bin));
    const rel=path.relative(folder,file);
    if(path.isAbsolute(rel)||rel.startsWith('..')||!/\.[cm]?js$/i.test(file)||!fs.statSync(file).isFile())return null;
    return file;
  }catch{return null;}
}
function resolvedPath(agent,file){
  if(agent==='dsh'&&typeof file==='string'&&path.isAbsolute(file)&&!/^[\\/]{2}/.test(file)){
    try{
      if(fs.statSync(file).isDirectory())return dshPackage(file);
    }catch{return null;}
  }
  return executable(file);
}

// Executable overrides are written by a local user, never by HTTP clients.
export function configureAgent(folder,agent,file){
  check(Object.hasOwn(commands,agent),'invalid_agent');
  const paths=loadLocal(config(folder))??{};
  if(file===null)delete paths[agent];
  else{
    const resolved=resolvedPath(agent,file);
    check(resolved,'invalid_executable');
    paths[agent]=fs.statSync(file).isDirectory()?fs.realpathSync.native(file):resolved;
  }
  saveLocal(config(folder),paths);
}

// Desktop installs are versioned MSIX packages and often absent from Explorer's PATH.
// Query the current user's package registration only. Do not run shell shims.
function desktopCodex(){
  return new Promise(resolve=>{
    const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    execFile(shell,['-NoProfile','-NonInteractive','-Command',
      '[Console]::OutputEncoding=[Text.Encoding]::UTF8; (Get-AppxPackage -Name OpenAI.Codex).InstallLocation'],
      {timeout:6000,windowsHide:true,encoding:'utf8'},(error,stdout)=>{
        if(error)return resolve(null);
        for(const root of stdout.trim().split(/\r?\n/)){
          if(!/^OpenAI\.Codex_[\d.]+_(x64|arm64)__2p2nqsd0c76g0$/i.test(path.basename(root)))continue;
          const file=executable(path.join(root,'app','resources','codex.exe'));
          if(file)return resolve(file);
        }
        resolve(null);
      });
  });
}
function locate(agent,env,paths,desktop){
  const name=variable(agent);
  if(env[name]!=null)return {file:resolvedPath(agent,env[name]),source:'environment'};
  if(paths[agent]!=null)return {file:resolvedPath(agent,paths[agent]),source:'configured'};
  for(const directory of (env.PATH??env.Path??'').split(path.delimiter)){
    if(!path.isAbsolute(directory))continue;
    for(const cmd of commands[agent]){
      const file=executable(path.join(directory,cmd+(process.platform==='win32'?'.exe':'')));
      if(file)return {file,source:'path'};
    }
    if(agent==='dsh'&&process.platform==='win32'){
      const file=dshPackage(path.join(directory,'node_modules','@deepseek-ai','dsh'));
      if(file)return {file,source:'npm'};
    }
  }
  if(agent==='codex'&&desktop)return {file:desktop,source:'desktop'};
  return {file:null,source:'path'};
}

const errors=new Set(['external_tools','auth_required','protocol_error','launch_failed','rpc_failed','closed','timeout','session_unverified','oversized_response','exited','pipe_failed']);
export function createAgentManager(folder,{env=process.env,connect=openCodex,acp=openACP,usage,lifetime=600000,enableACP=true}={}){
  let live=null;
  const reserved=()=>live&&['checking','connecting','connected'].includes(live.info.state);
  function dispose(){
    const record=live;
    if(!record)return;
    live=null;
    clearTimeout(record.timer);
    record.visual?.abort();record.dialog?.dispose();
    record.pipe?.close();
    try{fs.rmdirSync(record.cwd);}catch{/* Only empty scratch folders may be removed. */}
  }
  // Idle timeout only: a long render must not be killed because a socket
  // was opened several minutes before the user submitted it.
  function touch(record){
    if(record!==live)return;
    clearTimeout(record.timer);
    record.timer=setTimeout(()=>{
      if(record!==live)return;
      if(record.visual||record.dialog?.busy)touch(record);
      else dispose();
    },lifetime);
    record.timer.unref();
  }
  let desktop=null,discovering;
  const probing=new Map();
  async function discover(){
    if(process.platform!=='win32'||env!==process.env)return;
    const current=locate('codex',env,loadLocal(config(folder))??{});
    if(current.file||current.source!=='path'||desktop&&executable(desktop))return;
    discovering??=desktopCodex().finally(()=>{discovering=null;});
    desktop=await discovering;
  }
  function status(owner){
    const paths=loadLocal(config(folder))??{};
    return Object.keys(commands).map(id=>{
      const {file,source}=locate(id,env,paths,desktop);
      const item={id,source,found:!!file,variable:variable(id),login:'unknown',version:null,
        state:file?'found':source==='path'?'missing':'invalid_path',capabilities:caps()};
      if(id!=='codex'&&!enableACP)return {...item,state:'unverified'};
      if(id===live?.provider){
        if(live.owner===owner)Object.assign(item,live.info);
        else if(reserved())item.state='in_use';
      }
      return item;
    });
  }
  async function handle(q){
    check(q&&typeof q.owner==='string'&&/^[a-f0-9-]{36}$/.test(q.owner)&&
      ['status','check','connect','disconnect'].includes(q.action)&&
      Object.keys(q).every(k=>['action','owner','provider'].includes(k))&&
      (q.provider===undefined||typeof q.provider==='string'&&Object.hasOwn(commands,q.provider)),'invalid_request');
    const {owner,action,provider='codex'}=q;
    if(action==='disconnect')probing.delete(owner);
    if(action==='status')await discover();
    else if(provider==='codex'&&action!=='disconnect'&&env===process.env&&process.platform==='win32'){
      const token=Symbol();probing.set(owner,token);
      await discover();
      if(probing.get(owner)!==token)return status(owner);
      probing.delete(owner);
    }
    if(action==='status')return status(owner);
    check(provider==='codex'||enableACP||action==='disconnect','capability_unavailable',403);
    if(action==='disconnect'&&live?.owner!==owner)return status(owner);
    check(!reserved()||live.owner===owner,'in_use',409);
    check(!reserved()||action==='disconnect'||live.provider===provider,'disconnect_first',409);
    dispose();
    if(action==='disconnect')return status(owner);
    const {file}=locate(provider,env,loadLocal(config(folder))??{},desktop);
    if(!file)return status(owner);
    const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'chromove-probe-'));
    const record=live={owner,cwd,provider,file,info:{state:'checking'}};
    touch(record);
    try{
      const open=provider==='codex'?connect:acp;
      const pipe=record.pipe=open(file,cwd,{provider,
        ...(provider==='codex'?{onTool:request=>{
          if(record!==live||record.info.state!=='connected')throw Error('session_changed');
          return record.dialog.tool(request);
        }}:{}),onEvent:(method,data)=>record.dialog?.event(method,data),onClose:reason=>{
        record.closed=true;
        if(record===live&&record.info.state==='connected'){
          record.info.state='exited';
          record.visual?.abort();record.dialog?.dispose();
          delete record.info.session;
        }
      }});
      const info=await pipe.initialize();
      if(record!==live)return status(owner);
      record.info={...info,state:'checked'};
      if(action==='connect'&&(provider==='codex'?info.login==='chatgpt':info.login!=='signed_out')){
        record.info.state='connecting';
        let verified=await pipe.start();
        if(provider==='codex')verified=(await pipe.verifyIsolation?.())??verified;
        if(record!==live)return status(owner);
        const model=verified?.model??provider;
        const catalog=provider==='codex'&&pipe.catalog?await pipe.catalog().catch(()=>null):null;
        if(record!==live)return status(owner);
        if(record.closed)throw Error('exited');
        Object.assign(record.info,{model,toolsReady:verified?.toolsReady===true,models:catalog?.models?.length?catalog.models:[{model,name:model,levels:[],vision:false}],
          imageGeneration:!!catalog?.imageGeneration});
        record.dialog=createDialog(pipe,model,{provider,usage,models:record.info.models,
          onTiming:process.env.CHROMOVE_AGENT_TIMING==='1'?sample=>console.error(JSON.stringify(sample)):undefined});
        record.info.session=record.dialog.session;
        record.info.state='connected';touch(record);
      }
    }catch(e){
      if(record===live){
        record.info.state=errors.has(e.message)?e.message:'launch_failed';
        if(e.message==='auth_required')record.info.login='signed_out';
      }
    }finally{
      if(record.info.state!=='connected'){
        record.pipe?.close();
        try{fs.rmdirSync(cwd);}catch{}
      }
    }
    return status(owner);
  }
  function dialog(q){
    check(live?.dialog&&live.info.state==='connected'&&live.owner===q?.owner,'session_changed',409);
    const result=live.dialog.handle(q);
    if(q.action!=='read'||live.dialog.busy)touch(live);
    if(result.rounds.some(r=>r.status==='completed'))live.info.capabilities={...caps(),chat:'verified'};
    return result;
  }
  function visualProfile(q){
    check(live?.provider==='codex'&&live.info.state==='connected'&&live.owner===q.agentOwner&&
      live.info.session===q.session,'session_changed',409);
    const {models,imageGeneration}=live.info;
    selectModel(models,q);
    check((q.kind==='vision'||imageGeneration)&&(q.kind==='generate'||models.find(x=>x.model===q.model)?.vision),
      'capability_unavailable');
    return {id:'codex',base:'OpenAI · 本机 Codex',state:'ready',models:{}};
  }
  async function render(spec,signal){
    visualProfile(spec);
    const record=live;
    check(!record.visual,'request_busy');
    record.visual=new AbortController();touch(record);
    try{return await visualTurn(connect,record,spec,AbortSignal.any([signal,record.visual.signal]));}
    finally{record.visual=null;touch(record);}
  }
  const owns=(owner,session)=>live?.provider==='codex'&&live.info.state==='connected'&&live.owner===owner&&live.info.session===session;
  return {handle,dialog,dispose,visualProfile,render,owns};
}
