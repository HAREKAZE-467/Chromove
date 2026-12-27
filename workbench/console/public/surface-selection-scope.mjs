// SPDX-License-Identifier: GPL-3.0-only
// Surface scope uses nearest, categorical atlas samples, never a decal-local
// transform or bilinear alpha (which could enable texels outside the region).
export const isSurfaceSelectionScope=effect=>/^selection-scope-[a-f0-9-]{36}$/.test(effect?.id??'');
export function surfaceSelectionScopeBlock(layer,limit){
  if(!layer||layer.locked||layer.reference)return '请选择未锁定的图层';
  if(layer.kind!=='fill'&&!(layer.kind==='decal'&&(layer.space==='uv'||layer.projector)))
    return '只支持填充、普通 UV 贴花或已有投射参数的贴花';
  if(layer.channels?.alpha)return '此图层会写入材质 Alpha，不能作为不改 Alpha 的选区限制对象';
  const effects=layer.maskEffects??[];
  if(effects.some(isSurfaceSelectionScope))return '已有表面选区限制。请在蒙版效果中关闭或移除原限制';
  if(effects.length>=limit)return '没有空余的蒙版效果槽位';
  if(layer.geometryMask||layer.maskGradient||layer.maskTransform||layer.maskWarpSteps?.length||
     layer.maskStrokeOrder==='after')
    return '该图层使用几何／变形蒙版，或在效果之后应用绘制，无法保证准确限制';
  if(layer.maskEnabled===false&&(layer.mask||layer.maskBase!==undefined||effects.length||layer.maskStrokes?.length))
    return '该图层的原蒙版已关闭；不会自动启用旧蒙版';
  return null;
}
