// SPDX-License-Identifier: GPL-3.0-only
import {validate} from './d4-axes.mjs';
export function readViewPack(record,sha){
  if(record?.format!=='Chromove.Views.1'||!sha||record.modelSha256!==sha)throw Error('请使用同一模型导出的观察预设');
  const profile=validate(record.profile),labels=record.labels;
  if(!labels||typeof labels!=='object'||Array.isArray(labels)||Object.keys(labels).length>4096||
     Object.entries(labels).some(([k,v])=>!/^[a-f0-9]{64}$/.test(k)||typeof v!=='string'||!v.trim()||v.length>48||/[\x00-\x1f\x7f]/.test(v)))
    throw Error('预设内的区域名称无效');
  return {profile,labels};
}
export async function exchange(scope,signal,profile,file){
  const url='/api/projects/'+encodeURIComponent(scope.id)+'/surface-design/region-labels';
  let imported;
  if(file){
    if(file.size>2*1024*1024)throw Error('观察预设超过 2 MB');
    imported=readViewPack(JSON.parse(await file.text()),scope.sha);
  }
  const response=await fetch(url,{method:'POST',signal,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({modelSha256:scope.sha,...(imported?{mergeLabels:imported.labels}:{})})});
  const reply=await response.json();
  if(!response.ok)throw Error(reply.error||'无法读取区域名称');
  signal.throwIfAborted();
  if(imported)return {profile:imported.profile,added:reply.added};
  const record={format:'Chromove.Views.1',modelSha256:scope.sha,profile:validate(profile),labels:reply.labels};
  const a=document.createElement('a');
  const blob=new Blob([JSON.stringify(record,null,2)],{type:'application/json'});
  if(blob.size>2*1024*1024)throw Error('观察预设超过 2 MB');
  a.href=URL.createObjectURL(blob);a.download='Chromove-views-'+scope.sha.slice(0,10)+'.json';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),15000);
}
