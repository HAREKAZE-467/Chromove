// SPDX-License-Identifier: GPL-3.0-only
import {registeredTextureSlots,registerTextureSlots,projectDocument} from './material-focus.mjs';

// This hint selects a LOCAL destination, never a service, tool or permission.
// Ambiguous requests, exclusions and questions require an explicit choice.
export function textureIntent(input){
  const s=input.normalize('NFKC').replace(/\s+/g,'').toLowerCase();
  if(/不要|不用|不需要|别|禁止|暂不|先不|仅供|只存|只要素材|仅存|不动|不改|不铺|不贴|除外|除了|保留原|只生成|只做素材|[?？]|吗$|如何|怎么|能否|建议|分析|解释|示例|参考图|海报/.test(s))return null;
  if(!/制作|设计|生成|画|做|铺|贴上|涂|覆盖|应用|换成|改成|填充|包裹|贴到/.test(s))return null;
  const here=/(当前|这张|选中的?)(贴图|纹理集|材质|uv)/.test(s);
  const all=/全(?:部的?)?(贴图|纹理集|材质|模型)|所有(的)?(贴图|材质|纹理集|面)|整个模型|整机|整车|六个?面|每个面|全部表面/.test(s);
  if(/选区|贴花|局部|图层|正面|背面|顶面|底面|左侧|右侧|单面|一面|单独|其中|只给|仅给|侧面|部件|某个|部分|只在|仅在|顶部|底部/.test(s)||here&&all)return null;
  if(here)return 'uv';
  if(all||/(给|为|把|在)(这个|当前的?|整个|我的|该)?(3d)?(立方体|正方体|模型|盒子).*(贴图|涂装|包装|纹理|图案|外观)/.test(s))return 'model';
  return null;
}

export async function loadSurfaceTargets(read){
  const doc=read();
  if(registeredTextureSlots(doc))return;
  const response=await fetch('/api/projects/'+doc.id+'/paint/render-objects',{signal:AbortSignal.timeout(30000)});
  const slots=(await response.json()).textureSlots;
  if(!response.ok||!slots)throw Error('无法读取可绘贴图，请检查模型。');
  if(read()?.id!==doc.id||read().revision!==doc.revision||read().textureSetName!==doc.textureSetName)
    throw Error('请重新核对工程与贴图。');
  registerTextureSlots(doc,slots);
}

export function surfaceTarget(doc,scope){
  const root=projectDocument(doc);
  const slot=doc.source.material;
  if(scope==='uv')return {scope,slots:[slot]};
  const available=registeredTextureSlots(root);
  if(!available)return null;
  const slots=Object.keys(available).sort();
  if(!slots.length||!slots.includes(slot))return null;
  return {scope:'model',slots};
}

export function sameSurface(doc,surface){
  const live=surfaceTarget(doc,surface.scope);
  return !!live&&JSON.stringify(live.slots)===JSON.stringify(surface.slots);
}
export function surfaceName(surface){
  return surface.scope==='uv'?'当前贴图 · '+surface.slots[0]:'整个模型 · '+surface.slots.length+' 张贴图';
}
