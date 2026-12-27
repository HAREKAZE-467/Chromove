// SPDX-License-Identifier: GPL-3.0-only
// Bounded request schema for optional read-only workbench material experiments.
const error=(status,message)=>Object.assign(Error(message),{status});
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const unit=x=>typeof x==='number'&&x>=0&&x<=1;
const keys=(o,allowed)=>object(o)&&Object.keys(o).every(k=>allowed.includes(k));
const mainSides=new Set([256,512,1024,4096]);
const id=x=>typeof x==='string'&&/^[\w-]{1,100}$/.test(x);
const digest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);

export function materialGroove(input){
  if(!keys(input,['points','width','bevel','depth','strength','direction'])||
     !Array.isArray(input.points)||input.points.length<2||input.points.length>128||
     input.points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(unit))||
     ![input.width,input.bevel,input.depth,input.strength].every(Number.isFinite)||
     input.width<.5||input.width>512||input.bevel<.25||input.bevel>input.width*.5||
     !unit(input.depth)||input.strength<0||input.strength>4||!['raised','recessed'].includes(input.direction))
    throw error(400,'分割线参数无效：需要 2–128 个有效节点、有限宽度与倒角');
  return {points:input.points,width:input.width,bevel:input.bevel,depth:input.depth,strength:input.strength,direction:input.direction};
}

export function surfaceMaterialIdentity(doc,input){
  if(!id(input?.designId)||!Number.isSafeInteger(input.revision)||input.revision!==doc.revision||
     !Number.isSafeInteger(input.draftVersion)||input.draftVersion<1)
    throw error(409,'工程或稿件修订已变化，请重新打开');
  const draft=doc.paint?.surfaceDesigns?.find(row=>row.id===input.designId);
  if(!draft||draft.version!==input.draftVersion||
    !digest(draft.modelSha256)||!digest(draft.uvSha256)||
    ![draft.width,draft.height].every(v=>Number.isInteger(v)&&v>=4&&v<=8192))
    throw error(409,'请使用当前已保存且绑定有效的设计稿');
  return draft;
}
export function normalSettings(input){
  const p=input.normalProfile;
  if(input.normal!==undefined&&typeof input.normal!=='boolean'||input.normal&&!input.alphaKey&&!input.groove||
     p!==undefined&&(!input.normal||input.groove||!keys(p,['direction','strength'])||
       !['raised','recessed'].includes(p.direction)||!Number.isFinite(p.strength)||p.strength<0||p.strength>4))
    throw error(400,'写入凹凸需要有效的钢笔路径或关联透明度及有效的强度和方向');
  return input.normal?{normal:true,normalProfile:p}:{};
}
export function surfaceMaterialRequest(doc,input){
  if(!keys(input,['designId','draftVersion','revision','target','layout','sourceConfirmed','sourceHash','roughness','metalness','opacity','pathOnly','groove','alphaKey','normal','normalProfile','transport'])||
      input.transport!==undefined&&input.transport!=='rows-v1'||
      typeof input.target!=='string'||!input.target.trim()||input.target.length>120||
      input.sourceConfirmed!==true||!digest(input.sourceHash)||!unit(input.opacity)||
      typeof input.pathOnly!=='boolean'||
      (input.roughness===undefined&&input.metalness===undefined&&!input.normal)||
      [input.roughness,input.metalness].some(value=>value!==undefined&&!unit(value)))
    throw error(400,'请选择已知原材质、确认原文件并解锁至少一项材质通道。');
  const draft=surfaceMaterialIdentity(doc,input),target=input.target;
  if(doc.source?.format!=='glb'||doc.modeling?.steps?.length||doc.paint.uvTransfers?.length)
    throw error(409,'此模型或工程已有 UV／拓扑变换，暂不写入材质试验结果');
  const binding=doc.paint.wtBinding?.slots??[],pair=binding.find(slot=>slot[0]===target);
  if(typeof pair?.[1]==='string'){
    const normalize=name=>name.toLowerCase().replace(/\*$/,'');
    const aliases=binding.filter(slot=>typeof slot[1]==='string'&&normalize(slot[1])===normalize(pair[1]));
    if(aliases.length>1)throw error(409,'多个贴图组指向同一原材质文件（'+aliases.map(row=>row[0]).join('、')+'），请与正式模板核对；没有输出');
  }
  // Packing identities describe documented Chromove layouts, not inferred
  // from filenames, FourCC, or the appearance of the source DDS.
  if(!(input.layout==='wtImported'&&typeof pair?.[1]==='string'&&pair[1]||
    input.layout==='chromoveLegacy'&&!doc.paint.wtBinding))
    throw error(409,'原材质通道格式不明或与登记不符，纹理保持只读');
  const side=doc.paint.textureLayout?.[target]?.size??4096;
  if(!mainSides.has(side))throw error(409,'当前原 UV 保护支持 256、512、1024 和 4096 方图；不自动缩放');
  const groove=input.groove===undefined?undefined:materialGroove(input.groove);
  if(input.pathOnly&&!groove)throw error(400,'使用分割线路径蒙版前，请先绘制并检查路径');
  const picked=draft.faces.filter(face=>face.target===target);
  if(!picked.length)throw error(409,'设计稿没有作用到此原贴图');
  const recipe={layout:input.layout,roughness:input.roughness,metalness:input.metalness,opacity:input.opacity,pathOnly:input.pathOnly,groove};
  if(input.alphaKey!==undefined&&(typeof input.alphaKey!=='string'||!input.alphaKey||input.alphaKey.length>192))throw error(400,'图层来源无效');
  return {draft,side,picked,target,recipe,sourceHash:input.sourceHash,alphaKey:input.alphaKey,transport:input.transport,...normalSettings(input)};
}
