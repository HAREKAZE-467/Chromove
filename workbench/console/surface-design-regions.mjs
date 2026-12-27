// SPDX-License-Identifier: GPL-3.0-only
import {computeSurfaceDesign} from './native-compute.mjs';
const hex=/^[a-f0-9]{64}$/;
const bad=message=>Object.assign(new Error(message),{status:400});
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const keys=(v,valid)=>object(v)&&Object.keys(v).every(k=>valid.includes(k));
const index=i=>Number.isSafeInteger(i)&&i>=0&&i<=0xffffffff;
const finite=x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<1e12;
const vector=(v,n,validate)=>Array.isArray(v)&&v.length===n&&v.every(validate);
const square=v=>vector(v,4,q=>vector(q,4,finite));
export function regionRequest(raw){
  if(!keys(raw,['revision','options','offset','selectIds','seedFace','related'])||!index(raw.revision))
    throw bad('区域分析仅接受工程修订、观察参数、分页和区域编号');
  const {revision,offset=0,options={},selectIds=[],seedFace,related}=raw;
  if(!index(offset)||offset>192||!Array.isArray(selectIds)||selectIds.length>32||!selectIds.every(v=>vector(v,3,index))||
    (seedFace!==undefined&&(!vector(seedFace,3,index)||!['similar','sameLine'].includes(related)||selectIds.length))||
    (seedFace===undefined&&related!==undefined)||
    !keys(options,['front','up','camera','parts'])||
    ['front','up'].some(k=>k in options&&!vector(options[k],3,finite))||
    'camera' in options&&!square(options.camera)||
    'parts' in options&&(!Array.isArray(options.parts)||options.parts.length>8192||
      options.parts.some(p=>!keys(p,['id','matrix'])||!vector(p.id,2,index)||!square(p.matrix))))
    throw bad('区域分析选项无效或超出限制');
  return {revision,options,offset,selectIds,...(seedFace?{seedFace,related}:{})};
}
let inFlight=false;
export async function analyzeRegions(input,registered,signal){
  if(!hex.test(registered.sha256)||!hex.test(registered.uvSha256))
    throw Object.assign(new Error('原模型或游戏 UV 尚未有效登记'),{status:409});
  if(inFlight)throw Object.assign(new Error('正在分析另一份区域请求，请等本次结果或先取消'),{status:409});
  inFlight=true;
  try{
    const result=await computeSurfaceDesign({...input,modelPath:registered.file,modelSha256:registered.sha256,
      uvSha256:registered.uvSha256},'surface-design-regions',{signal});
    if(result.revision!==input.revision||result.modelSha256!==registered.sha256||result.uvSha256!==registered.uvSha256||
      !Array.isArray(input.selectIds.length||input.seedFace?result.faceIds:result.candidates))throw Error('区域计算回执未通过登记核对');
    return result;
  } finally{inFlight=false;}
}
