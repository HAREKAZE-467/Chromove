// SPDX-License-Identifier: GPL-3.0-only
// Screen-only overlay. This SVG is never inserted as a paint layer or exported.
const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
export function surfaceGuideSvg(draft,outline=false){
  const segments=outline?new Map():null;
  const paths=[],edges=[];
  const coord=([u,v])=>(u*1000).toFixed(4)+','+(v*1000).toFixed(4);
  for(const face of draft.faces){
    if(!face.designUv?.every(valid))continue;
    for(const tri of face.coverage){
      if(!tri.every(w=>w.length===3&&w.every(Number.isFinite)))continue;
      const p=tri.map(w=>[0,1].map(axis=>w.reduce((sum,a,i)=>sum+a*face.designUv[i][axis],0)));
      if(!p.every(valid))continue;
      const xy=p.map(coord);
      if(!outline){paths.push('M'+xy.join('L')+'Z');continue;}
      for(let i=0;i<3;i++){
        const a=xy[i],b=xy[(i+1)%3];
        if(a===b)continue;
        const k=a<b?a+'L'+b:b+'L'+a;
        segments.set(k,segments.has(k)?null:'M'+k);
      }
    }
  }
  if(outline){
    for(const s of segments.values())if(s)paths.push(s);
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" preserveAspectRatio="none"><path d="'+paths.join('')+'" fill="none" stroke="#99d7e6" stroke-width="1.1" vector-effect="non-scaling-stroke"/></svg>';
  }
  for(const edge of draft.edges??[]){
    if(!valid(edge.from)||!valid(edge.to))continue;
    edges.push('<path d="M'+coord(edge.from)+'L'+coord(edge.to)+'" fill="none" stroke="'+
      (edge.kind==='fold'?'#ffc76a':edge.kind==='virtual'?'#82e1a1':'#d7adff')+'" '+(edge.kind==='fold'?'':'stroke-dasharray="6 5" ')+
      'stroke-width="1.5" vector-effect="non-scaling-stroke"/>');
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000" preserveAspectRatio="none">'+
    '<path d="'+paths.join('')+'" fill="#3dafd9" fill-opacity=".10" stroke="#56d5ff" stroke-width="1.4" vector-effect="non-scaling-stroke"/>'+edges.join('')+'</svg>';
}
