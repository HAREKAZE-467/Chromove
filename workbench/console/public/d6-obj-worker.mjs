// SPDX-License-Identifier: GPL-3.0-only
// Read only vertex texture indices. Handle negative OBJ indices in place.
export async function inspectOBJ(file){
 const values=[],byMaterial=new Map();
 let slot='—',pending='';
 function parse(line){
  line=line.trimStart();
  if(/^vt\s/.test(line))values.push(Number(line.split(/\s+/,3)[2]));
  else if(/^usemtl\s/.test(line))slot=line.slice(6).trim()||'—';
  else if(/^f\s/.test(line)){
   const data=byMaterial.get(slot)??{slot,min:Infinity,max:-Infinity,out:[0,0,0],faces:0};
   let lo=Infinity,hi=-Infinity;
   for(const part of line.split(/\s+/).slice(1)){
    if(part.startsWith('#'))break;
    const index=Number(part.split('/')[1]),v=values[index<0?values.length+index:index-1];
    if(Number.isFinite(v)){lo=Math.min(lo,v);hi=Math.max(hi,v)}
   }
   if(!Number.isFinite(lo))return;
   data.min=Math.min(data.min,lo);data.max=Math.max(data.max,hi);data.faces++;
   for(let k=-1;k<=1;k++)if(lo+k<0||hi+k>1)data.out[k+1]++;
   byMaterial.set(slot,data);
  }
 }
 const reader=file.stream().pipeThrough(new TextDecoderStream()).getReader();
 for(;;){
  const {done,value}=await reader.read();if(done)break;
  const lines=(pending+value).split(/\r?\n/);pending=lines.pop();
  for(const line of lines)parse(line);
 }
 if(pending)parse(pending);
 return [...byMaterial.values()];
}
if(typeof self!=='undefined'&&typeof document==='undefined')self.onmessage=async e=>{
 try{self.postMessage(await inspectOBJ(e.data))}catch{self.postMessage([])}
};

