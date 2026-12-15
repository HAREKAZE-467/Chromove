// SPDX-License-Identifier: GPL-3.0-only
import {dialog,element} from './chromove-instances.mjs';

async function upload(file,url,binary=false){
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'model/gltf-binary'},body:file});
  if(!response.ok)throw Error((await response.json()).error||'检查模型失败');
  return binary?response.blob():response.json();
}
const endpoint='/api/projects/model-check';
export const inspect=file=>upload(file,endpoint);
export function setupImportCheck(byId,replace){
  const panel=byId('model-check'),lock=byId('game-template'),info=byId('model-check-info'),copy=byId('model-check-copy');
  const error=byId('new-paint-error');
  let current;
  return model=>{
    current=model;
    panel.hidden=model?.format!=='glb';
    if(panel.hidden)return;
    lock.checked=false;
    const report=model.report;
    copy.hidden=!report?.repairable;
    lock.onchange=()=>{model.gameTemplate=lock.checked;copy.hidden=lock.checked||!report?.repairable;};
    info.textContent=report?report.issues.length?'检查 · '+[...new Set(report.issues.map(i=>i.type))].join('、'):'检查通过 · '+report.faces+' 面':'查看检查限制';
    info.onclick=()=>{
      const {box,body}=dialog('导入检查');
      element('strong',model.file.name,body);
      if(report){
        element('p',report.faces+' 个三角面 · 最大部件跨度 '+Number(report.largest.toPrecision(5))+' m',body);
        for(const issue of report.issues){
          const {name,node,primitive,material,triangle,type,count,detail}=issue;
          const row=element('div',null,body);row.className='instance-row';
          element('strong',type+(count>1?' × '+count:''),row);
          element('span',[name,node==null?'':'节点 '+(node+1),material,primitive==null?'':'网格 '+(primitive+1),
            triangle==null?'':'首个面 '+(triangle+1)].filter(Boolean).join(' · '),row);
          element('small',detail,row);
        }
        element('p',report.repairable?'关闭检查后可在副本展开，原文件保持不变。':
          '按同一材质检查 UV 相交。镜像复用、平铺与尺度提示请结合用途判断。',body);
      }else element('p',model.warning,body);
      box.showModal();
    };
    copy.disabled=false;
    copy.onclick=async()=>{
      if(lock.checked||model!==current)return;
      copy.disabled=true;error.textContent='正在展开副本…';
      try{
        const blob=await upload(model.file,endpoint+'?copy=unwrap',true);
        if(current===model&&!lock.checked)await replace(new File([blob],model.file.name.replace(/\.glb$/i,'-展开副本.glb'),{type:blob.type}));
      }catch(e){if(current===model)error.textContent=e.message;}
      finally{copy.disabled=false;if(error.textContent==='正在展开副本…')error.textContent='';}
    };
  };
}

const labels={keep:'可保留',move:'需重投',manual:'需人工修正'};
export async function reviewModel(file,origin){
  const url='/api/projects/'+origin.id+'/paint/review-glb?revision='+origin.revision;
  const {token,mode,counts,regions,reasons,canApply,geometry,omitted}=await upload(file,url);
  const {box,body,button,footer}=dialog('更新模型预览');
  element('strong',file.name,body);
  element('p',mode==='uv'?'只提取新 UV。沿用原模型、材质与操作栈，按三角面重投已有涂装和蒙版。':
    geometry?'形状已变化。按原 UV 保留贴图，请检查变形区域的拉伸。':'保留现有 UV 与涂装，更新模型。',body);
  const keys=Object.keys(labels),summary=element('p',keys.map(k=>labels[k]+' '+counts[k]+' 面').join('　'),body);
  summary.className='review-counts';
  for(const reason of reasons)element('p',reason,body).className='review-warning';
  const list=element('section',null,body);
  for(const {name,material,key,start,count,state,triangle} of regions){
    const row=element('div',null,list);row.className='instance-row';row.dataset.state=state;
    if(triangle){
      const canvas=element('canvas',null,row);canvas.width=canvas.height=56;canvas.title='区域首面的 UV 位置';
      const g=canvas.getContext('2d');g.fillStyle='#181818';g.fillRect(0,0,56,56);
      g.fillStyle=g.strokeStyle={keep:'#9cc5ad',move:'#eab078',manual:'#fc8979'}[state];
      g.beginPath();for(const [u,v] of triangle)g.lineTo(u*54+1,v*54+1);g.closePath();g.fill();g.stroke();
    }
    element('strong',labels[state],row);
    element('span',name+' · '+material+' · 网格 '+(Number(key.split('/')[1])+1)+' · 面 '+start+(count>1?'–'+(start+count-1):''),row);
  }
  if(omitted)element('p','另有 '+omitted+' 段，面数已计入总计',body);
  if(!canApply)element('p','无法安全更新，原模型和图层保持不变。',body);
  button(footer,'取消',()=>box.close());
  if(canApply)button(footer,mode==='uv'?'确认重投':'确认更新',()=>box.close('apply'),true);
  return new Promise(resolve=>{
    box.addEventListener('close',()=>resolve(box.returnValue==='apply'?()=>upload(file,url+'&apply='+token):null),{once:true});
    box.showModal();
  });
}
