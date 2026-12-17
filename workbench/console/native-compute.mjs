// SPDX-License-Identifier: GPL-3.0-only
import {createNativeChannel} from './project-storage-worker.mjs';
import {spawnSync} from 'node:child_process';
import {paintToolsExecutable} from './paint-tools.mjs';

const channel=createNativeChannel('compute-worker');
const allowed=new Set(['design-index','design-group','design-check','mesh-weld','mesh-assembly','mesh-delete','mesh-intersect']);
const plans=createNativeChannel('compute-worker');
export function stopCompute(){channel.stop();plans.stop();}
export async function computeAgentPlan(input){
  if(process.env.CHROMOVE_DISABLE_COMPUTE_WORKER==='1')return null;
  const data=await plans.request('agent-plan',JSON.stringify(input),15000);
  if(!data)return null;
  if(!data.length||data[0]||data.length>16*1024*1024+1)throw Error('Rust 未生成操作，请核对版本、参数和笔触长度');
  return JSON.parse(data.toString('utf8',1));
}
export function compute(command,input){
  if(!allowed.has(command))throw Error('未知计算操作');
  const raw=Buffer.isBuffer(input)?input:JSON.stringify(input);
  const max=command.startsWith('mesh-')?64*1024*1024:32*1024*1024;
  const timeout=30000;
  const data=process.env.CHROMOVE_DISABLE_COMPUTE_WORKER==='1'||Buffer.byteLength(raw)>512*1024*1024
    ?null:channel.call(command,raw,timeout);
  let reply;
  if(data){
    if(!data.length||data.length>max+1)throw Error('原生计算返回长度无效');
    if(data[0]!==0)throw Error(data.toString('utf8',1)||'原生计算失败');
    reply=data.toString('utf8',1);
  }else{
    // Only pure operations may use the one-shot fallback. Never repeat a write.
    const r=spawnSync(paintToolsExecutable(),[command],{input:raw,encoding:'utf8',windowsHide:true,maxBuffer:max,timeout});
    if(r.error)throw r.error;
    if(r.status!==0)throw Error(r.stderr.trim()||'原生计算失败');
    reply=r.stdout;
  }
  return command==='mesh-intersect'?reply.trim():JSON.parse(reply);
}
