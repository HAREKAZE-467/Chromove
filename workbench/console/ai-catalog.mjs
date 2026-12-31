// SPDX-License-Identifier: GPL-3.0-only
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {actions,describeAction,intents,relatedActions,searchHint} from './public/cli-actions.mjs';

// Immutable for the lifetime of this server. The client additionally binds
// this fingerprint to the running protocol, build and instance.
export const catalogDigest=createHash('sha256').update(JSON.stringify([
  actions.map(a=>describeAction(a.id)),intents
])).digest('hex');

export function requiredFields(name,input){
  return (describeAction(name)?.required??[]).filter(k=>input?.[k]==null);
}

// Examples contain action input only. Project, revision/session and explicit
// file permissions belong to the connection, never to the search index.
const examples={
  'canvas.add':{documentId:'<documentId>',kind:'shape',patch:{x:.5,y:.5,scale:.75,
    shape:{kind:'path',width:3072,height:1536,cornerRadius:0,fill:null,stroke:'#11b6af',strokeWidth:20,
      geometry:{closed:false,anchors:[{point:[.05,.85],outgoing:[.22,-.8]},{point:[.95,.85],incoming:[-.22,-.8]}]}}}},
  'layer.opacity':{opacity:.6},
  'layer.fill':{name:'Band',color:'#336699'},
  'layer.update':{patch:{opacity:.6}},
  'material.set':{roughness:.5},
  'text.add':{text:'36',x:.4,y:.5,scale:.2},
  'text.set':{text:{content:'36'}},
  'uv.second':{node:0},
  'uv.original':{node:0},
  'surface.preview':{selectionId:'<selectionId>',mode:'hull'},
  'surface.unwrap':{selectionId:'<selectionId>',mode:'hull'},
  'design.repeat':{documentId:'<documentId>',layerId:'<pathLayerId>',image:'<image>'},
  'design.tile':{maps:{color:'<image>'},repeat:4},
  'design.styles':{palette:{primary:'#003366'}},
  'assistant.index':{kind:'components',slot:0,offset:0},
  'observe.canvas':{documentId:'<documentId>'},
  'observe.layer':{layerId:'<layerId>'},
  'export.game':{kind:'game'},
  'surface.select':{view:{direction:'front',aspect:1},polygon:[[.2,.35],[.42,.35],[.42,.64],[.2,.64]]},
  'surface.project':{image:'<image>',projector:{center:[0,0,0],normal:[0,-1,0],up:[0,0,1],size:1,depth:1,rotation:0}},
  'edit.batch':{steps:[{action:'layer.fill',as:'band',args:{name:'Band'}},{action:'layer.opacity',args:{id:'$band',opacity:.6}}]},
  'edit.sequence':{steps:[{action:'layer.list',args:{}},{action:'material.list',args:{}}]},
  'studio.select':{rect:[.1,.1,.5,.5]},
  'studio.transform':{scale:[-1,1]},
  'studio.viewport':{operation:'state'},
  'observe.model':{views:['front-left']},
  'asset.import':{name:'label.png',data:'<PNG base64>'}
};
examples['surface.pick']=examples['surface.select'];
const names=new Map(actions.map(a=>[a.id.toLowerCase(),a]));
function title(a,language){
  const words=intents[a.id]??[];
  if(language?.startsWith('ja'))return words.find(t=>/[\u3040-\u30ff]/u.test(t))??a.title;
  if(language?.startsWith('en'))return words.find(t=>/^[a-z ]+$/i.test(t))??a.id.replace(/[._]|(?=[A-Z])/g,' ');
  return a.title;
}
export function lookup({op,query,readOnly=false,allowed,language}={}){
  if(typeof query!=='string'||!query.trim())return {error:'missing_query'};
  if(query.length>160)return {error:'query_too_long',max:160};
  const text=query.trim(),exact=names.get(text.toLowerCase());
  if(typeof language!=='string')language=/[\u3040-\u30ff]/u.test(text)?'ja':/^[\x20-\x7eéÉ]+$/.test(text)?'en':'zh';
  const eligible=a=>a.mode!=='handoff'&&(!readOnly||a.mode==='read')&&(!allowed||allowed(a));
  if(exact&&!eligible(exact)){
    if(exact.mode==='handoff')return {error:'human_required',id:exact.id,gui:exact.gui};
    return {error:readOnly&&exact.mode!=='read'?'read_only':'permission_denied',id:exact.id};
  }
  if(op==='find'){
    const related=exact?[exact]:relatedActions(text,actions.filter(eligible));
    const manual=manualHelp(text,language);
    return {...(!related.length&&manual?{manual}:{}),matches:related.map(a=>({id:a.id,title:title(a,language),mode:a.mode,permission:a.permission,
      ...(a.required?.length?{required:a.required}:{}),...searchHint(a.id,text)}))};
  }
  if(op!=='describe')return {error:'unknown_operation'};
  if(!exact)return {error:'unknown_action',help:'ai find KEYWORD'};
  const def=describeAction(exact.id);
  const {id,mode,required,params,defaults,batch,permission,requiresRevision,undo,gui}=def;
  const example=examples[id]??Object.fromEntries(required.map(k=>[k,'<'+k+'>']));
  return {id,title:title(def,language),mode,required,params,defaults,batch,permission,gui,
    requiresRevision,undo,example};
}

// GUI navigation is informational only and never creates a runnable match.
function manualHelp(text,language){
  const key=text.normalize('NFKC').toLowerCase();
  const row=[
    [['文字变形','文字の変形','typographic warp'],'沿路径变形可用 design.repeat，需画布路径和文字层。','For text on a path use design.repeat with a canvas path and a text layer.','パスに沿った文字変形には、キャンバスのパスと文字レイヤーを指定して design.repeat を使用します。'],
    [['抠图','切り抜き','cutout'],'有灰度蒙版可用 mask.save。自动分割请在外部完成。','Use mask.save with a grayscale mask. Prepare automatic segmentation externally.','グレースケールマスクには mask.save を使用します。自動切り抜きは外部で行います。'],
    [['浮雕','エンボス','emboss'],'跨板路径支持凸起和凹陷。当前目录没有独立浮雕动作。','Board paths support raised and inset relief. No standalone emboss action is available.','ボードのパスは凸と凹に対応します。単独のエンボス操作はありません。'],
    [['曲面框','surface box','曲面ボックス'],'表面选择 → 曲面框','Surface selection → Surface box','面選択 → 曲面ボックス'],
    [['个人库','personal library','個人ライブラリ'],'个人素材库 → 授权','Personal library → Permissions','個人ライブラリ → 権限'],
    [['换图','替换图片','replace image','画像を置換'],'创作助手 → 替换图片','Creative assistant → Replace image','制作アシスタント → 画像を置換'],
    [['海面','航迹','sea','wake','海面設定','航跡'],'摄影棚 → 附加布景 → 海面','Photo studio → Set → Sea','撮影スタジオ → 追加セット → 海面'],
    [['回读','成品回读','inspect skin','成品を確認'],'成品回读 → 回读并对照','Inspect skin → Inspect and compare','成品を確認 → 読み込み・比較']
  ].find(([keys])=>keys.includes(key));
  return row?.[language.startsWith('ja')?3:language.startsWith('en')?2:1];
}

// The native CLI invokes this file directly when no service is available.
// No document access, project selection or action dispatch takes place here.
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  let result;
  try{
    const chunks=[];
    let size=0;
    for await(const chunk of process.stdin){
      if((size+=chunk.length)>8192)throw Error('invalid_query');
      chunks.push(chunk);
    }
    const {op,query,language,readOnly}=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    result=lookup({op,query,language,readOnly:!!readOnly});
  }catch{result={error:'invalid_query'}}
  console.log(JSON.stringify({...result,offline:true,authorized:false,catalog:catalogDigest}));
}
