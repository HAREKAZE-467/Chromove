// SPDX-License-Identifier: GPL-3.0-only
export const names={tone:'色板试色',reference:'参考图回填',extract:'提取选区',repair:'邻域修复',remove:'去背景',extend:'延展画布',scale:'放大两倍',edit:'模型改图',generate:'文字生图',identify:'按名称选取',split:'按颜色分层',check:'合成检查'};
export const defaults={tone:36,tolerance:24,color:'#cf9065',border:32,count:4,fit:'contain',fill:true,stop:true,service:'',model:''};
export const examples={
  layout:['tone','reference'],subject:['remove','extract'],fix:['repair','edit'],layers:['split','check']
};
const invalid=()=>{throw Error('流程仅接受已支持的参数，不允许路径、凭据或脚本');};
export function settings(v){
  if(!v||typeof v!=='object'||Object.keys(v).length!==Object.keys(defaults).length)invalid();
  for(const [key,min,max] of [['tone',1,100],['tolerance',0,255],['border',1,1024],['count',2,12]])
    if(!Number.isInteger(v[key])||v[key]<min||v[key]>max)invalid();
  if(!['contain','cover','stretch'].includes(v.fit)||typeof v.stop!=='boolean'||typeof v.fill!=='boolean'||
    !['','local','openai','compat'].includes(v.service)||typeof v.model!=='string'||
    !/^(?:[a-zA-Z0-9][a-zA-Z0-9_.-]{0,94})?$/.test(v.model)||/^(sk-|gh[pousr]_|AKIA|bearer)/i.test(v.model)||
    typeof v.color!=='string'||!/^#[a-f0-9]{6}$/i.test(v.color))invalid();
  return {...v};
}
export function recipe(list){
  if(!Array.isArray(list)||!list.length||list.length>24)invalid();
  return list.map(step=>{
    if(!step||typeof step.op!=='string'||!Object.hasOwn(names,step.op)||Object.keys(step).length!==2)invalid();
    return {op:step.op,params:settings(step.params)};
  });
}
export const storeKey=(project,kind)=>'chromove.design.v1.'+kind+'.'+(project?'project.'+project:'global');
