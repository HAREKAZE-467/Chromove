// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseArgs} from 'node:util';
import {chromium} from 'playwright-core';

const argsIn=process.argv.slice(2);
if(argsIn[0]==='visual')argsIn.shift();
const {positionals:[command,id],values:args}=parseArgs({args:argsIn,allowPositionals:true,options:{
  port:{type:'string'},input:{type:'string'},out:{type:'string'},live:{type:'boolean'},help:{type:'boolean'}
}});
const help='visual <observe|round|history|cancel|catalog> PROJECT --port PORT [--input request.json] [--out folder] [--live]\n'+
  'observe opens a temporary local renderer. --live uses a connected UI tab. See VISUAL.md.';
async function main(){
  if(args.help||!command)return {help};
  const q=args.input?JSON.parse((await fs.readFile(args.input,'utf8')).replace(/^\uFEFF/,'')):{};
  if(command==='catalog'){
    const {search}=await import('./public/element-catalog.mjs');
    return search(q.query||'').map(({id,version,name,category})=>({id,version,name,category}));
  }
  const port=Number(args.port||process.env.CHROMOVE_PORT||8766);
  if(!Number.isInteger(port)||port<1024||port>65535||!/^[\w-]{1,100}$/.test(id||''))throw Error(help);
  const origin='http://127.0.0.1:'+port,base='/api/projects/'+id+'/';
  async function call(route,body,png=false){
    const r=await fetch(origin+route,{method:body?'POST':'GET',redirect:'error',
      headers:{'X-Arachne-Client':'arachne-cli','Content-Type':'application/json'},
      body:body?JSON.stringify(body):null});
    if(!r.ok)throw Error((await r.text()).slice(0,600));
    return png?Buffer.from(await r.arrayBuffer()):r.json();
  }
  if(command==='round')return call(base+'visual/round',q.action?q:{action:'status'});
  if(command==='cancel')return call(base+'ui/run',{action:'cancel'});
  if(command==='history')return call(base+'visual');
  if(command!=='observe')throw Error(help);
  let result;
  if(args.live){
    result=await call(base+'ui/run',{action:'observe',options:q});
    if(!result.passed)throw Error(result.error);
  }else{
    if(['studio','viewport'].includes(q.kind)||q.views?.includes('current'))throw Error('Use --live for current view');
    const browser=await chromium.launch({headless:true,...(process.env.CHROMOVE_BROWSER?
      {executablePath:process.env.CHROMOVE_BROWSER}:{channel:process.platform==='win32'?'msedge':'chrome'})});
    try{
      const page=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'});
      await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
      await page.goto(origin+'/paint.html?project='+id+'&visual=1');
      await page.waitForFunction(()=>!!window.chromoveVisual,null,{timeout:60000});
      result=await page.evaluate(q=>window.chromoveVisual(q),q);
    }finally{await browser.close()}
  }
  if(args.out){
    await fs.mkdir(args.out,{recursive:true});
    for(const frame of [...result.frames,result.contact].filter(Boolean)){
      if(!/^[a-f0-9-]{36}$/.test(frame.id))throw Error('Bad receipt');
      const data=await call(base+'visual/'+frame.id+'?png',null,true);
      if(createHash('sha256').update(data).digest('hex')!==frame.sha256)throw Error('Frame checksum mismatch');
      frame.file=path.resolve(args.out,frame.id+'.png');
      await fs.writeFile(frame.file,data,{flag:'wx'});
    }
  }
  return result;
}
try{console.log(JSON.stringify(await main()))}
catch(e){console.error(JSON.stringify({error:e.message}));process.exitCode=1}
