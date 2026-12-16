// SPDX-License-Identifier: GPL-3.0-only
import {modelTemplates} from './model-templates.mjs';

const number={type:'number'},index={type:'integer',minimum:0,maximum:1000000};
const flag={type:'boolean'},color={type:'string',pattern:'^#[A-Fa-f0-9]{6}$'};
const choice=values=>({type:'string',enum:values});
const list=(items,maxItems,minItems=1)=>({type:'array',items,minItems,maxItems});
const tuple=(minimum,maximum)=>list({...number,minimum,maximum},3,3);
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const part=object({name:{type:'string',minLength:1,maxLength:48,pattern:'^[^/\\\\\\u0000-\\u001f]+$'},
  shape:choice(Object.keys(modelTemplates)),position:tuple(-1000,1000),size:tuple(.001,1000),rotation:tuple(-360,360),color});
const unit={...number,minimum:0,maximum:1};
const swatch=object({slot:index,color,metallic:unit,roughness:unit});
const spec=(name,description,properties)=>({name,description,type:'function',inputSchema:object(properties)});
export const workbenchTools=[
  spec('chromove_scene','Read current scene as anonymous node numbers with slot indices, current slot, per-slot layer counts, asset count and starter cube status. Call before changes. Objects are [node,[slot,...]]; lists may truncate at 128 objects or layers entries and 32 slots per object. Never guess missing targets. writesLeft is shared by all edits. No names, paths or pixels.',{}),
  spec('chromove_build','Build actual editable 3D parts in ONE undoable operation with native UVs and separate colors. Right handed Z-up, X right, front faces -Y. Position is center, size is full dimensions XYZ before rotation, rotation XYZ degrees. Use replaceStarter only for an untouched starter cube. Use descriptive short part names. Keep design around origin, about 2 units tall.',{replaceStarter:flag,parts:list(part,64)}),
  spec('chromove_paint','Add editable PBR fill layers to one or more distinct zero-based scene slots. For a specific object choose its slot from chromove_scene.',{fills:list(swatch,64)}),
  spec('chromove_layer','Set visibility and opacity on a visible or hidden layer by zero-based slot and layer indices (bottom first). Locked layers are protected.',{slot:index,layer:index,visible:flag,opacity:unit}),
  spec('chromove_decal','Place an existing project image by zero-based non-selection asset index on one or more slot UVs. Normalized center and scale.',{asset:index,slots:list(index,64),x:unit,y:unit,scale:{...number,minimum:.001,maximum:1}}),
  spec('chromove_transform','Move, rotate and scale an editable object in world space. Z up, XYZ degrees, scale factors, explicit XYZ pivot. Offset is applied last.',{node:index,offset:tuple(-1000,1000),pivot:tuple(-1000,1000),rotation:tuple(-360,360),scale:tuple(.001,1000)}),
  spec('chromove_mesh','Edit a visible mesh object by node index. Duplicate uses offset XYZ in Z-up coordinates. For mirror/array choose X,Y,Z; array uses count and distance in mm. Supply [0,0,0], X, 2 and 1 for unused fields.',{operation:choice(['duplicateObjects','mirror','array']),node:index,offset:tuple(-1000,1000),axis:choice(['X','Y','Z']),count:{type:'integer',minimum:2,maximum:16},mm:{...number,minimum:.01,maximum:10000}})
];
const schemas=new Map(workbenchTools.map(t=>[t.name,t.inputSchema]));
function matches(s,v){
  if(s.type==='object')return v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===s.required.length&&
    s.required.every(k=>Object.hasOwn(v,k)&&matches(s.properties[k],v[k]));
  if(s.type==='array')return Array.isArray(v)&&v.length>=s.minItems&&v.length<=s.maxItems&&v.every(x=>matches(s.items,x));
  if(s.type==='boolean')return typeof v==='boolean';
  if(s.type==='string')return typeof v==='string'&&v.trim().length>0&&v.length<=(s.maxLength??64)&&
    (!s.pattern||new RegExp(s.pattern).test(v))&&(!s.enum||s.enum.includes(v));
  return Number.isFinite(v)&&(s.type!=='integer'||Number.isSafeInteger(v))&&v>=s.minimum&&v<=s.maximum;
}
export const workbenchTool=name=>schemas.has(name);
export function validAction(name,args){
  if(!schemas.has(name)||!matches(schemas.get(name),args))return false;
  const slots=args.slots??args.fills?.map(f=>f.slot);
  return !slots||new Set(slots).size===slots.length;
}
export const isStarter=d=>d.revision===0&&d.untitled===true&&!d.modeling?.steps?.length&&
  !d.paint.layers.length&&!d.paint.gameTemplate&&/(?:^|[\\/])builtin-cube-[0-9a-f]{64}[\\/]model\.glb$/i.test(d.source.reviewSource);
