// SPDX-License-Identifier: GPL-3.0-only
import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {unpack} from './mesh-glb.mjs';
import {inspectModel,surfaces} from './chromove-import-check.mjs';
import {evaluateMesh} from './hard-surface.mjs';
import {uvCorrespondence} from './mesh-uv.mjs';

const pathKey=p=>p.node+'/'+p.primitive;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const corners=(p,at)=>p.indices.slice(at,at+3).map(i=>p.uv?.[i]);
const safe=t=>t.every(v=>v&&v.every(n=>n>=0&&n<=1));

// Analyze typed accessors, never accept correspondence coordinates from the client.
// UV-only updates bring the new coordinates onto the old model, preserving its recipe.
export async function reviewReplacement(original,incoming,{revision,locked,modeling,apply}){
  const before=unpack(original),after=unpack(incoming);
  const left=surfaces(before),right=surfaces(after),remaining=new Map(right.map(p=>[pathKey(p),p]));
  const reasons=new Set(),regions=[],changed=new Set(),edits=[],counts={keep:0,move:0,manual:0};
  let geometry=false;
  const token=digest(Buffer.from([revision,digest(original),digest(incoming)].join(':')));
  if(apply&&apply!==token)throw Error('预览已过期，请重新核对模型');
  function add(p,i,state,t){
    counts[state]++;
    const last=regions.at(-1);
    if(last&&last.key===pathKey(p)&&last.state===state&&last.start+last.count===i/3+1){last.count++;return;}
    regions.push({key:pathKey(p),name:p.name,material:p.material,start:i/3+1,count:1,state,
      triangle:safe(t)?t:null});
  }
  for(const p of left){
    const key=pathKey(p),q=remaining.get(key);
    remaining.delete(key);
    const match=q&&p.name===q.name&&p.mesh===q.mesh&&p.material===q.material&&
      p.world.length===q.world.length&&equal(p.indices,q.indices)&&!!p.uv===!!q.uv;
    if(!match)reasons.add(p.name+' · 节点、材质、索引或 UV 无法逐面对应');
    const offsets=[];
    for(let i=0;i<p.indices.length;i+=3){
      const a=corners(p,i),b=match?corners(q,i):a;
      const moved=match&&p.indices.slice(i,i+3).some(id=>!equal(p.world[id],q.world[id]));
      geometry||=moved;
      let state=match?'keep':'manual';
      if(match&&!equal(a,b)){
        changed.add(p.material);
        if(!safe(a)||!safe(b)){state='manual';reasons.add(p.name+' · UV 超出单张贴图');}
        else state='move';
      }
      if(match&&p.uv)for(let j=0;j<3;j++)offsets.push([i+j,...a[j],...b[j]]);
      add(p,i,state,b);
    }
    if(offsets.length)edits.push({node:p.node,primitive:p.primitive,material:p.material,offsets,values:q.uv.flat()});
  }
  for(const q of remaining.values()){
    reasons.add(q.name+' · 新增网格缺少对应关系');
    for(let i=0;i<q.indices.length;i+=3)add(q,i,'manual',corners(q,i));
  }
  if(changed.size){
    if(locked)reasons.add('游戏模板已锁定原 UV');
    if(modeling||geometry)reasons.add('请分开处理形状变化与 UV 迁移，并先应用待定变形');
    for(const issue of inspectModel(after,right).issues){
      if(issue.type==='未查完'||changed.has(issue.material)&&['重叠','退化','越界','无 UV'].includes(issue.type))
        reasons.add(issue.name+' · '+issue.type+'，请先修正后重试');
    }
  }else if(before.doc.asset.extras?.arachneHardSurface&&!original.equals(incoming)){
    reasons.add('外部替换可能丢失建模操作栈，请在原工程调整参数');
  }
  const mode=changed.size?'uv':'model';
  const report={counts,regions:regions.slice(0,400),omitted:Math.max(0,regions.length-400),
    reasons:[...reasons],mode,geometry,token,canApply:!reasons.size&&!!left.length};
  if(!apply)return {report};
  if(!report.canApply)throw Error(report.reasons[0]||'模型无法对应，已保留旧稿');
  if(mode==='model')return {report};
  const selected=edits.filter(e=>changed.has(e.material));
  const result=await evaluateMesh(original,{operation:{type:'uvEdit'}},null,selected);
  const transfers=Array.from(changed,material=>({material,...uvCorrespondence(selected.filter(e=>e.material===material))}));
  return {report,bytes:result.bytes,transfers};
}
