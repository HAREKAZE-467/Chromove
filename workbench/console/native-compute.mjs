// SPDX-License-Identifier: GPL-3.0-only
import {createNativeChannel} from './project-storage-worker.mjs';
import {spawnSync} from 'node:child_process';
import {paintToolsExecutable} from './paint-tools.mjs';

const channel=createNativeChannel('compute-worker');
const allowed=new Set(['design-index','design-group','design-check','mesh-weld','mesh-assembly','mesh-delete','mesh-intersect']);
const plans=createNativeChannel('compute-worker');
const surfaceDesign=createNativeChannel('compute-worker');
const surfaceInteractive=createNativeChannel('compute-worker');
const surfaceBake=createNativeChannel('compute-worker');
const surfaceChart=createNativeChannel('compute-worker');
const surfaceRegions=createNativeChannel('compute-worker');
import {constants as bufferConstants} from 'node:buffer';
const SURFACE_RESULT_MAX=bufferConstants.MAX_STRING_LENGTH;
const surfaceLabel={
  'surface-design-geometry':'表面选区计算',
  'surface-design-project':'表面设计数据校验',
  'surface-design-bake':'表面设计回贴计算',
  'surface-design-periodic-domain':'表面稿跨瓦片保护计算',
  'surface-design-region-plan':'表面稿局部底图范围计算',
  'surface-design-binding':'原模型 UV 校验',
  'surface-design-regions':'设计区域分析',
  'surface-design-visibility':'设计稿可见性与构图范围',
  'surface-design-thumbnail':'设计稿轮廓缩略图',
  'surface-design-quality':'登记表面精度和形变计算',
  'surface-design-material-height':'装甲分割线高度预览',
  'surface-design-material-sampler':'打包材质采样验证',
  'surface-design-project-selection':'标准视角选区计算',
  'surface-design-expand':'校验现有正交画布与扩充范围',
  'surface-design-create-chart':'从已登记选区计算新稿展开',
};

// Stateless preview computation: a missing native command is an explicit failure,
// not a lossy JavaScript fallback. Project writes use a separate transaction.
export async function computeSurfaceDesign(input,command='surface-design-geometry',{resolution,signal,pointJob}={}){
  const label=Object.hasOwn(surfaceLabel,command)?surfaceLabel[command]:null;
  if(!label)throw Error('未知表面设计计算操作');
  const isBake=command==='surface-design-bake'||command==='surface-design-region-plan'||
    command==='surface-design-periodic-domain';
  // Full 4K RGBA PNG encode is heavy. Keep this stateless computation out
  // of the selection/metadata queue without allowing two large bakes at once.
  const isInteractive=command==='surface-design-geometry'&&!!signal;
  const isRegions=command==='surface-design-regions'||command==='surface-design-visibility';
  const isChart=command==='surface-design-create-chart'||command==='surface-design-thumbnail';
  const deadline=isInteractive?30000:120000;
  const noWrite=isBake?'；本次回贴未写入工程':'';
  const reply=await (isRegions?surfaceRegions:isChart?surfaceChart:isBake?surfaceBake:isInteractive?surfaceInteractive:surfaceDesign)
    .request(command,isInteractive&&pointJob?pointJob:JSON.stringify(input),deadline,{detailed:true,signal,cancelActive:isRegions||isChart||
      isInteractive&&(!pointJob||pointJob.parts!==undefined||pointJob.options.mode==='part')});
  if(!reply.ok&&reply.reason==='timeout')
    throw Object.assign(Error(label+'超时（'+deadline/1000+' 秒）'+noWrite),{status:504,code:'surface-compute-timeout'});
  if((!reply.ok&&reply.reason==='result-too-large')||(reply.ok&&reply.data.length>SURFACE_RESULT_MAX))
    throw Object.assign(Error(label+'结果超过当前可用内存或文本容量'+noWrite),{status:413,code:'surface-compute-result-size'});
  if(!reply.ok||!reply.data.length)
    throw Object.assign(Error(label+'未收到 Rust 内核响应'+noWrite),{status:503,code:'surface-compute-worker'});
  const data=reply.data;
  if(data[0]!==0){
    const error=data.toString('utf8',1);
    if(pointJob&&error==='D321_EXPIRED')throw Object.assign(Error('点选缓存已释放'),{code:'point-expired',status:410});
    if(pointJob&&error.startsWith('D321_INVALID '))throw Object.assign(Error(error.slice(13)),{status:400});
    throw Error(error||label+'失败');
  }
  try{return JSON.parse(data.toString('utf8',1));}
  catch{throw Object.assign(Error(label+'收到无效结果'+noWrite),{status:503,code:'surface-compute-protocol'});}
}
export function stopCompute(){channel.stop();plans.stop();surfaceDesign.stop();surfaceInteractive.stop();surfaceBake.stop();surfaceChart.stop();surfaceRegions.stop();}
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
