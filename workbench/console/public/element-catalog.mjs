import {faces} from './element-fonts.mjs';
import {presets,renderPreset} from './element-presets.mjs';
import {patterns,generatePattern} from './element-patterns.mjs';
// SPDX-License-Identifier: GPL-3.0-only
// Trusted, bundled definitions only. Never evaluate expressions from the catalog.
const color=value=>({type:'color',default:value});
const number=(value,min,max)=>({type:'integer',default:value,min,max});
const base={format:'chromove-element/1',version:1};
const font={type:'choice',default:'plexMono',choices:['plexMono','sourceHan',...Object.keys(faces)]};
const plate={
 "format": "chromove-element/1",
 "id": "builtin.industrial.plate-01",
 "version": 1,
 "category": "component",
 "name": {
  "zh-CN": "切角编号牌",
  "en": "Clipped number plate",
  "ja": "角切り番号プレート"
 },
 "tags": [
  "编号",
  "工业",
  "number",
  "serial",
  "番号"
 ],
 "viewBox": [
  1000,
  250
 ],
 "params": {
  "base": {
   "type": "color",
   "default": "#182633"
  },
  "accent": {
   "type": "color",
   "default": "#F5A538"
  },
  "ink": {
   "type": "color",
   "default": "#F0EEE7"
  },
  "serial": {
   "type": "text",
   "default": "A-016",
   "maxLength": 8
  }
 },
 "nodes": [
  {
   "key": "plate",
   "kind": "polygon",
   "points": [
    [
     0,
     0
    ],
    [
     940,
     0
    ],
    [
     1000,
     60
    ],
    [
     1000,
     250
    ],
    [
     0,
     250
    ]
   ],
   "fill": "base"
  },
  {
   "key": "stripe",
   "kind": "rect",
   "box": [
    30,
    30,
    24,
    190
   ],
   "fill": "accent"
  },
  {
   "key": "label",
   "kind": "text",
   "box": [
    90,
    38,
    790,
    168
   ],
   "content": "serial",
   "font": "plexMono",
   "weight": 700,
   "fill": "ink"
  },
  {
   "key": "pin",
   "kind": "ellipse",
   "box": [
    914,
    150,
    40,
    40
   ],
   "fill": "accent"
  }
 ]
};
plate.params={serial:plate.params.serial,font,...plate.params};
const bands={...base,id:'builtin.lines.parallel-01',category:'line',
 name:{'zh-CN':'平行色带',en:'Parallel bands',ja:'平行ストライプ'},
 tags:['速度','斜线','racing','stripe','lines','斜線'],viewBox:[1000,200],
 params:{base:color('#D94939'),accent:color('#F5DFC1'),gap:number(16,4,46),slant:number(120,-200,200)}};
const title={...base,id:'builtin.type.wordmark-01',category:'type',
 name:{'zh-CN':'背景大字',en:'Display type',ja:'背景文字'},
 tags:['英文','背景','文字','字标','wordmark','letter','headline','英字'],viewBox:[1000,220],
 params:{text:{type:'text',default:'NORTHSTAR',maxLength:28},font,ink:color('#D3DEE5'),tracking:number(6,0,20),opacity:number(65,5,100)}};
export const catalog=[plate,bands,title,...patterns,...presets];
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
export function search(query=''){
 check(typeof query==='string'&&query.length<=120,'搜索词无效');
 const words=query.toLowerCase().trim().split(/\s+/);
 return catalog.filter(d=>words.every(w=>[d.id,d.category,...d.tags,...Object.values(d.name)].join(' ').toLowerCase().includes(w)));
}
export function resolveElement(ref){
 const d=catalog.find(x=>x.id===ref?.id&&x.version===ref.version);
 check(d,'未找到该版本的元素');return d;
}
export function parameters(def,patch={}){
 check(patch&&typeof patch==='object'&&!Array.isArray(patch),'元素参数无效');
 for(const k of Object.keys(patch))check(Object.hasOwn(def.params,k),'未知参数 '+k);
 const values={};
 for(const [k,s] of Object.entries(def.params)){
  const v=Object.hasOwn(patch,k)?patch[k]:s.default;
  check(s.type==='integer'?Number.isInteger(v)&&v>=s.min&&v<=s.max:
   typeof v==='string'&&(s.type==='color'?/^#[0-9A-Fa-f]{6}$/.test(v):
   s.type==='choice'?s.choices.includes(v):v.trim()&&v.length<=s.maxLength&&!/[\x00-\x1F\x7F]/.test(v)),'请检查参数 '+k);
  values[k]=v;
 }
 return values;
}
export function layout(def,patch){
 const v=parameters(def,patch);
 if(def.recipe&&def.category!=='pattern')return renderPreset(def,v);
 if(def.category==='pattern')return generatePattern(def,v);
 if(def.builtin)return layout(catalog.find(d=>d.id===def.builtin),v);
 if(def.category==='personal')return def.nodes.map(n=>({...n,fill:v[n.colorKey],content:v[n.textKey]}));
 if(def===bands){
  const a=Math.max(v.slant,0),b=Math.min(v.slant,0),h=(200-v.gap*2)/4;
  let y=0;
  return [h,h*2,h].map((dy,i)=>{
   const top=y; y+=dy+v.gap;
   return {key:'band'+(i+1),kind:'polygon',fill:i===1?v.base:v.accent,
    points:[[a,top],[1000+b,top],[1000-a,top+dy],[-b,top+dy]]};
  });
 }
 if(def===title)return [{key:'wordmark',kind:'text',box:[0,0,1000,220],font:v.font,weight:700,fill:v.ink,content:v.text,opacity:v.opacity/100,tracking:v.tracking}];
 return def.nodes.map(n=>({...n,fill:v[n.fill],...(n.kind==='text'?{content:v[n.content],font:v.font}:{})}));
}
export function plan(doc,request,custom){
 const {element,values,mode='copy',rotationDeg=0,centerPx=[doc.width/2,doc.height/2],widthPx=doc.width*.48}=request;
 const def=custom??resolveElement(element),nodes=layout(def,values);
 check(['copy','linked'].includes(mode),'未知放置模式');
 check(Array.isArray(centerPx)&&centerPx.length===2&&centerPx.every(Number.isFinite)&&Number.isFinite(rotationDeg)&&Math.abs(rotationDeg)<=360,'位置或角度无效');
 const [cx,cy]=centerPx,[w,h]=def.viewBox,scale=widthPx/w;
 check(Number.isFinite(widthPx)&&widthPx>=16&&widthPx<=Math.max(doc.width,doc.height)*2&&cx>=0&&cx<=doc.width&&cy>=0&&cy<=doc.height,'尺寸或位置超出范围');
 const angle=rotationDeg*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
 const map=([x,y])=>[cx+((x-w/2)*c-(y-h/2)*s)*scale,cy+((x-w/2)*s+(y-h/2)*c)*scale];
 const outline=[[0,0],[w,0],[w,h],[0,h]].map(map);
 const warnings=outline.some(([x,y])=>x<-.001||y<-.001||x>doc.width+.001||y>doc.height+.001)?['clipped']:[];
 return {def,nodes,outline,warnings,map,scale,rotation:rotationDeg};
}
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export function thumbnail(def,values,rotation=0,rasters=null){
 const [w,h]=def.viewBox,rad=rotation*Math.PI/180,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad)),W=w*c+h*s,H=h*c+w*s;
 const body=layout(def,values).map(n=>{
  const raster=rasters?.get(n.key);
  if(n.handles){
   let d='M'+n.points[0];
   for(let i=0;i<n.points.length;i++){
    const j=(i+1)%n.points.length;
    const move=(idx,f)=>n.points[idx].map((v,k)=>v+(n.handles[idx]?.[f]?.[k]||0));
    d+=' C'+move(i,'outgoing')+' '+move(j,'incoming')+' '+n.points[j];
   }
   return '<path opacity="'+(n.opacity??1)+'" fill="'+n.fill+'" d="'+d+' Z"/>';
  }
  if(n.points)return '<polygon opacity="'+(n.opacity??1)+'" fill="'+n.fill+'" points="'+n.points.map(p=>p.join(',')).join(' ')+'"/>';
  const [x,y,a,b]=n.box,attr=' opacity="'+(n.opacity??1)+'" transform="rotate('+(n.angle||0)+' '+(x+a/2)+' '+(y+b/2)+')" fill="'+n.fill+'"';
  if(n.kind==='picture')return def.assets?.[n.asset]?'<image x="'+x+'" y="'+y+'" width="'+a+'" height="'+b+'" transform="rotate('+(n.angle||0)+' '+(x+a/2)+' '+(y+b/2)+')" opacity="'+n.opacity+'" href="data:image/png;base64,'+def.assets[n.asset]+'"/>':'<rect x="'+x+'" y="'+y+'" width="'+a+'" height="'+b+'" fill="#637588"/>';
  if(n.kind==='ellipse')return '<ellipse cx="'+(x+a/2)+'" cy="'+(y+b/2)+'" rx="'+a/2+'" ry="'+b/2+'"'+attr+'/>';
  if(n.kind==='rect')return '<rect x="'+x+'" y="'+y+'" width="'+a+'" height="'+b+'"'+attr+'/>';
  if(raster){
   const ratio=Math.min(a/raster.width,b/raster.height),ww=raster.width*ratio,hh=raster.height*ratio;
   return '<image transform="rotate('+(n.angle||0)+' '+(x+a/2)+' '+(y+b/2)+')" x="'+(x+(a-ww)/2)+'" y="'+(y+(b-hh)/2)+'" width="'+ww+'" height="'+hh+'" opacity="'+(n.opacity??1)+'" href="data:image/png;base64,'+raster.png+'"/>';
  }
  const tracking=(n.tracking||0)/100;
  const size=Math.min(b,a/([...n.content].reduce((sum,t)=>sum+(t.codePointAt(0)>255?1:.64)+tracking,0)));
  return '<text text-anchor="middle" font-weight="700" font-family="'+(n.font==='plexMono'?'monospace':'sans-serif')+'" font-size="'+size+'" letter-spacing="'+tracking*size+'" x="'+(x+a/2)+'" y="'+(y+b/2+size*.34)+'"'+attr+'>'+escape(n.content)+'</text>';
 }).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+W+' '+H+'"><g transform="translate('+W/2+' '+H/2+') rotate('+rotation+') translate('+(-w/2)+' '+(-h/2)+')">'+body+'</g></svg>';
}
