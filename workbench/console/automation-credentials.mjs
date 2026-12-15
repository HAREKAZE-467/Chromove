// SPDX-License-Identifier: GPL-3.0-only
import {execFile} from 'node:child_process';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {check,loadLocal,saveLocal} from './task-record.mjs';

const scope=(id,base)=>createHash('sha256').update('Chromove|'+id+'|'+base).digest('hex');
const valid=value=>typeof value==='string'&&/^[\x21-\x7e]{1,4096}$/.test(value);
// Only a fixed script is passed as an argument. Input and output use private
// pipes, and no subprocess diagnostic or plaintext is forwarded to the UI.
const script=String.raw`$ErrorActionPreference='Stop'
try {
  Add-Type -AssemblyName System.Security
  $mode=[Console]::ReadLine()
  $entropy=[Text.Encoding]::UTF8.GetBytes([Console]::ReadLine())
  $bytes=[Convert]::FromBase64String([Console]::ReadLine())
  $user=[System.Security.Cryptography.DataProtectionScope]::CurrentUser
  if ($mode -eq 'seal') {
    $out=[System.Security.Cryptography.ProtectedData]::Protect($bytes,$entropy,$user)
  } else {
    $out=[System.Security.Cryptography.ProtectedData]::Unprotect($bytes,$entropy,$user)
  }
  [Console]::Write([Convert]::ToBase64String($out))
} catch { exit 1 }`;
export function protect(mode,value,binding){
  check(process.platform==='win32','vault_unavailable');
  const file=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const input=mode==='seal'?Buffer.from(value).toString('base64'):value;
  return new Promise((resolve,reject)=>{
    const child=execFile(file,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],
      {windowsHide:true,timeout:12000,encoding:'utf8',maxBuffer:32768},(err,result)=>{
        if(err||!/^[a-z0-9+/]+=*$/i.test(result.trim()))return reject(Error('vault_failed'));
        resolve(mode==='seal'?result.trim():Buffer.from(result.trim(),'base64').toString());
      });
    child.stdin.on('error',()=>{});
    child.stdin.end(mode+'\n'+binding+'\n'+input+'\n');
  });
}
export function createCredentials(folder,{crypt=protect,supported=process.platform==='win32'}={}){
  const session=new Map(),busy=new Set();
  const file=p=>path.join(folder,'credential-'+p.id+'.json');
  const binding=p=>scope(p.id,p.base);
  function status(p){
    if(p.key)return 'environment';
    if(session.has(p.id))return 'session';
    try{
      const record=loadLocal(file(p));
      if(!record||record.cleared===true)return 'none';
      return record.scope===binding(p)&&supported?'saved':'unavailable';
    }catch{return 'unavailable';}
  }
  async function update(p,{action,secret,storage}){
    check(!busy.has(p.id),'request_busy',409);
    busy.add(p.id);
    try{
      if(action==='forget'){
        saveLocal(file(p),{cleared:true});
        session.delete(p.id);
        return;
      }
      check(action==='save'&&p.base&&!p.key&&valid(secret)&&['session','windows'].includes(storage),'invalid_credential');
      if(storage==='session'){
        if(status(p)!=='none')saveLocal(file(p),{cleared:true});
        session.set(p.id,secret);return;
      }
      check(supported,'vault_unavailable');
      const id=binding(p);
      const sealed=await crypt('seal',secret,id);
      check(await crypt('open',sealed,id)===secret,'vault_failed');
      saveLocal(file(p),{scope:id,sealed});
      session.delete(p.id);
    }catch(e){check(false,e.taskCode||'vault_failed');}
    finally{busy.delete(p.id);}
  }
  async function key(p){
    check(!busy.has(p.id),'request_busy',409);
    const source=status(p);
    if(source==='environment')return p.key;
    if(source==='session')return session.get(p.id);
    if(source==='none')return '';
    if(source==='saved'){
      try{
        const record=loadLocal(file(p));
        if(record.scope===binding(p)){
          const clear=await crypt('open',record.sealed,record.scope);
          if(valid(clear))return clear;
        }
      }catch{/* never leak local filenames or tool errors */}
    }
    check(false,'vault_failed');
  }
  return {key,status,update,supported,clearSession(){session.clear();}};
}
