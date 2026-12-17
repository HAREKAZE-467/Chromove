// SPDX-License-Identifier: GPL-3.0-only
import {SVGLoader} from 'three/addons/loaders/SVGLoader.js';

const supported=new Set(['svg','g','path','rect','circle','ellipse','line','polygon','polyline','title','desc']);
const subtract=(p,q,k=1)=>p.map((x,i)=>(x-q[i])*k);
const same=(p,q)=>Math.hypot(...subtract(p,q))<1e-9;

// Split elliptical arcs into at most 45-degree spans. The converted cubic
// has the same endpoints and endpoint tangents, including after SVG transforms.
function* segments(curves){
  const tau=2*Math.PI;
  for(const curve of curves){
    if(!curve.isEllipseCurve){yield curve;continue;}
    const {aStartAngle:start,aEndAngle:end,aClockwise:reverse,aRotation:rotation,
      xRadius:rx,yRadius:ry}=curve;
    if(![start,end,rotation,rx,ry].every(Number.isFinite))throw Error('圆弧参数无效');
    let sweep=(end-start)%tau;
    if(sweep<0)sweep+=tau;
    if(sweep<Number.EPSILON&&Math.abs(end-start)>=Number.EPSILON)sweep=tau;
    if(reverse&&sweep)sweep=sweep===tau?-tau:sweep-tau;
    if(!sweep)continue;
    const n=Math.ceil(Math.abs(sweep)/(Math.PI/4)),step=sweep/n;
    const k=4/3*Math.tan(step/4),cos=Math.cos(rotation),sin=Math.sin(rotation);
    function handle(p,angle,factor){
      const x=-rx*Math.sin(angle),y=ry*Math.cos(angle);
      return {x:p.x+factor*(x*cos-y*sin),y:p.y+factor*(x*sin+y*cos)};
    }
    for(let i=0;i<n;i++){
      const v0=curve.getPoint(i/n),v3=curve.getPoint((i+1)/n);
      yield {isCubicBezierCurve:true,v0,v1:handle(v0,start+i*step,k),
        v2:handle(v3,start+(i+1)*step,-k),v3};
    }
  }
}

// Import geometry only. Preserve the viewBox and use the active pen style.
export function readSurfaceSVG(text){
  if(text.length>512*1024||/<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(text))
    throw Error('请使用不含外部引用的静态 SVG 轮廓');
  const xml=new DOMParser().parseFromString(text,'image/svg+xml'),root=xml.documentElement;
  if(root.localName!=='svg'||xml.querySelector('parsererror'))throw Error('SVG 文件无效');
  const nodes=xml.querySelectorAll('*');
  if(nodes.length>256)throw Error('请先简化 SVG 轮廓');
  for(const node of nodes){
    if(!supported.has(node.localName)||node!==root&&node.localName==='svg'||
        [...node.attributes].some(a=>/^(on|href$|src$)/i.test(a.localName)||/url\s*\(/i.test(a.value)))
      throw Error('仅支持单条静态轮廓，请先展开文字、引用和特殊效果');
  }
  const box=root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
  if(!box||box.length!==4||!box.every(Number.isFinite)||box[2]<=0||box[3]<=0)
    throw Error('SVG 需要有效的 viewBox');
  const [left,top,width,height]=box,scale=Math.max(width,height);
  const map=v=>[(v.x-left-width/2)/scale+.5,(v.y-top-height/2)/scale+.5];
  const paths=new SVGLoader().parse(text).paths.flatMap(p=>p.subPaths);
  if(paths.length!==1||!paths[0].curves.length)throw Error('请一次导入一条 SVG 轮廓');
  const path=paths[0],anchors=[];
  for(const segment of segments(path.curves)){
    const line=segment.isLineCurve;
    if(!line&&!segment.isQuadraticBezierCurve&&!segment.isCubicBezierCurve)
      throw Error('请先将圆弧转成三次贝塞尔曲线');
    const start=map(line?segment.v1:segment.v0);
    const end=map(segment.isCubicBezierCurve?segment.v3:segment.v2);
    if(!anchors.length)anchors.push({point:start});
    const a=anchors.at(-1),b={point:end};
    if(!same(start,a.point))throw Error('SVG 轮廓不连续');
    if(!line){
      const factor=segment.isQuadraticBezierCurve?2/3:1;
      a.outgoing=subtract(map(segment.v1),start,factor);
      b.incoming=subtract(map(segment.isCubicBezierCurve?segment.v2:segment.v1),end,factor);
    }
    anchors.push(b);
    if(anchors.length>257)throw Error('路径超过 256 个节点');
  }
  if(!anchors.length)throw Error('SVG 缺少有效线段');
  const joined=same(anchors[0].point,anchors.at(-1).point);
  const closed=!!path.autoClose||joined;
  if(joined){
    const last=anchors.pop();
    if(last.incoming)anchors[0].incoming=last.incoming;
  }
  if(anchors.length<(closed?3:2)||anchors.length>256)throw Error('SVG 路径节点数量不适用');
  for(const anchor of anchors){
    anchor.point=anchor.point.map(x=>Math.abs(x)<1e-12?0:Math.abs(x-1)<1e-12?1:x);
    if(!Object.values(anchor).every(v=>v.every(Number.isFinite))||
        anchor.point.some(x=>x<0||x>1))throw Error('节点超出 UV 画布，请检查 SVG 的 viewBox');
  }
  return {anchors,closed};
}
