// SPDX-License-Identifier: GPL-3.0-only
import {maxUVFeather} from './uv-selection-region.mjs';

export function retouchControls(elements,ink){
  const get=id=>elements['uv-'+id];
  const action=(name,title=name)=>{
    const b=document.createElement('button');
    b.type='button';b.textContent=name;b.title=title;return b;
  };
  const add=(id,...args)=>elements['uv-'+id]=action(...args);
  const options=get('selection-options'),form=get('transform-options');
  options.classList.add('uv-retouch');form.classList.add('uv-retouch','uv-adjust');
  const row=()=>{const line=document.createElement('div');options.append(line);return line;};
  get('transform-tool').remove();
  const rect=get('select-tool');rect.textContent='矩形';rect.title='矩形选区 · M';
  get('lasso-tool').title='自由套索 · L';
  elements.selectionModes=[['replace','新建'],['add','加选'],['subtract','减选'],['intersect','相交']].map(([mode,name])=>{
    const b=action(name);b.dataset.selectionMode=mode;return b;
  });
  const feather=elements['uv-selection-feather']=document.createElement('input');
  Object.assign(feather,{type:'number',step:1,min:0,max:maxUVFeather});
  feather.setAttribute('aria-label','羽化像素');
  const label=document.createElement('label');label.append('羽化',feather);
  const color=ink.cloneNode();color.oninput=()=>{ink.value=color.value;ink.oninput();};
  color.setAttribute('aria-label','选区填充颜色');
  get('selection-fill-material').textContent='填色';
  get('selection-erase').textContent='清除内容';
  get('transform-start').textContent='变换内容';
  get('selection-clear').textContent='取消';
  get('selection-clear').title='取消选区 · Ctrl+D';
  const mask=get('selection-fill-mask'),value=get('selection-mask-value');
  value.style.appearance='auto';
  mask.textContent='填蒙版';mask.title='按左侧选择，在选区内遮盖或恢复当前图层';
  row().append(rect,add('ellipse-tool','椭圆'),get('lasso-tool'),add('polygon-tool','多边形','逐点勾选，双击或 Enter 闭合'),
    ...elements.selectionModes,add('selection-inverse','反选','反选 · Ctrl+Shift+I'),label);
  row().append(get('selection-size'),color,get('selection-fill-material'),get('selection-erase'),
    get('transform-start'),add('patch-copy','复制修补','保留原处，将所选的绘制内容复制到另一处 · 可配合羽化使用'),add('transform-boundary','调选框','仅移动、旋转或缩放选区边界'),value,mask,get('selection-clear'));
  return color;
}

export function retouchKey(e,selection){
  const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
  const arrows={arrowup:[0,-1],arrowdown:[0,1],arrowleft:[-1,0],arrowright:[1,0]};
  if(e.altKey)return false;
  if(key==='escape'){
    if(!selection.cancel())return false;
  }else if(key==='enter'&&selection.isTracing())selection.finishTrace();
  else if(key==='backspace'&&selection.isTracing())selection.removeTracePoint();
  else if(key==='enter'&&selection.isTransforming())void selection.apply();
  else if(!mod&&Object.hasOwn(arrows,key)&&(selection.hasSelection()||selection.isTransforming()))
    selection.nudge(...arrows[key],e.shiftKey?10:1);
  else if(selection.isTransforming()||selection.isDragging()){
    if(!['b','h','l','m','v','delete'].includes(key)&&!mod)return false;
  }else if(mod&&key==='a')selection.selectAll();
  else if(mod&&key==='d')e.shiftKey?selection.reselect():selection.clear();
  else if(mod&&key==='i'&&e.shiftKey)selection.invert();
  else if(!mod&&key==='m')selection.choose('rect');
  else if(!mod&&key==='l')selection.choose(e.shiftKey?'polygon':'lasso');
  else if((mod&&key==='t'||!mod&&key==='v')&&selection.hasSelection()){
    if(selection.choose())selection.start();
  }
  else if(!mod&&key==='delete'&&selection.hasSelection())selection.erase();
  else return false;
  e.preventDefault();e.stopPropagation();return true;
}
