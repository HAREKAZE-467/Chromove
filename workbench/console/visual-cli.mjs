// SPDX-License-Identifier: GPL-3.0-only
import path from 'node:path';
import fs from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {parseArgs} from 'node:util';
const entered=performance.now();

const argsIn=process.argv.slice(2);
if(argsIn[0]==='visual')argsIn.shift();
const {positionals:[command,first,project],values:args}=parseArgs({args:argsIn,allowPositionals:true,options:{
  brief:{type:'boolean'},limit:{type:'string'},'read-only':{type:'boolean'},
  model:{type:'string'},save:{type:'string'},material:{type:'string'},detail:{type:'boolean'},stdin:{type:'boolean'},json:{type:'string'},png:{type:'string'},session:{type:'string'},revision:{type:'string'},port:{type:'string'},input:{type:'string'},out:{type:'string'},live:{type:'boolean'},temporary:{type:'boolean'},help:{type:'boolean'}
}});
const help='visual run ACTION PROJECT --port PORT [--json JSON | --stdin] [--session TOKEN] [--detail]\n'+
  'visual pipe PROJECT --port PORT (one JSON {name,input} per line, optional session.open)\n'+
  'visual import-folder DIR [--model relative/path.obj] [--material INDEX] --port PORT\n'+
  'visual check-glb FILE [--save COPY.glb] | attach-glb FILE PROJECT --revision N --port PORT\n'+
  'visual open ARCHIVE | import-glb FILE --port PORT | run export.backup PROJECT --save FILE.arcd --revision N\n'+
  'visual actions | find KEYWORD | describe ACTION | run ACTION PROJECT --port PORT [--input file.json | --json JSON] [--session TOKEN | --revision N] [--out folder]\n'+
  'visual <work|observe|release|round|history|cancel|catalog> PROJECT --port PORT [--input request.json] [--out folder] [--live]\n'+
  'observe reuses one local renderer. --temporary opens a private one-shot renderer. --live uses a connected UI tab. See VISUAL.md.';
async function main(){
  if(args.brief||args.limit!==undefined)throw Error('visual uses compact results by default. --brief is for legacy offline commands. --limit is for layout --islands. Use action JSON for UV pagination.');
  if(args['read-only']&&!['actions','find','help','describe'].includes(command))
    throw Error('Use ai --read-only for live queries. visual open creates a working copy.');
  if(args.help||!command)return {help};
  if(['actions','find','help','describe'].includes(command)){
    const {directory,searchActions,describeAction}=await import('./public/cli-actions.mjs');
    if(command==='actions')return directory();
    if(command==='find')return searchActions(first??'').filter(a=>!args['read-only']||a.mode==='read');
    const def=describeAction(first);
    if(!def)throw Error('Unknown action. Use visual find KEYWORD');
    if(args['read-only']&&def.mode!=='read')throw Error('read_only');
    return def;
  }
  const id=command==='run'?project:first;
  if([args.json,args.input,args.stdin].filter(x=>x!==undefined).length>1)throw Error('Choose one input source');
  const q=args.stdin||args.input==='-'?await (await import('./cli-stream.mjs')).stdinJSON():args.json?JSON.parse(args.json):args.input?JSON.parse((await fs.readFile(args.input,'utf8')).replace(/^\uFEFF/,'')):{};
  if(command==='catalog'){
    const {search}=await import('./public/element-catalog.mjs');
    return search(q.query||'').map(({id,version,name,category})=>({id,version,name,category}));
  }
  const port=Number(args.port||process.env.CHROMOVE_PORT||8766);
  if(command==='import-folder'&&Number.isInteger(port)&&port>=1024&&port<=65535)
    return (await import('./cli-stream.mjs')).importFolder('http://127.0.0.1:'+port,first,args.model,args.material);
  if(['open','import-glb','check-glb','attach-glb'].includes(command)&&Number.isInteger(port)&&port>=1024&&port<=65535)return (await import('./cli-stream.mjs')).openLocal('http://127.0.0.1:'+port,first,command,args.material,project,args.revision,args.save);
  if(!Number.isInteger(port)||port<1024||port>65535||!/^[\w-]{1,100}$/.test(id||''))throw Error(help);
  const origin='http://127.0.0.1:'+port,base='/api/projects/'+id+'/';
  async function call(route,body,png=false){
    const r=await fetch(origin+route,{method:body?'POST':'GET',redirect:'error',
      headers:{'X-Arachne-Client':'arachne-cli','X-Chromove-Paths':args.out?'export':'managed','Content-Type':'application/json'},
      body:body?JSON.stringify(body):null});
    if(!r.ok){
      const raw=await r.text();
      let details;
      try{details=JSON.parse(raw)}catch{}
      throw Object.assign(Error(raw.slice(0,600)),{details});
    }
    return png?Buffer.from(await r.arrayBuffer()):r.json();
  }
  if(command==='pipe'){
    if(args.out||args.save||args.input||args.stdin||args.json)throw Error('pipe reads JSON lines from stdin');
    return (await import('./cli-stream.mjs')).pipe(q=>call(base+'action',q),args);
  }
  if(args.save&&(command!=='run'||!['export.backup','job.status'].includes(first)||!(/\.(arcd|zip)$/i.test(args.save))))throw Error('Use --save FILE.arcd with export.backup or job.status');
  if(command==='release')return call(base+'visual/release',{});
  if(command==='round')return call(base+'visual/round',q.action?q:{action:'status'});
  if(command==='cancel')return call(base+'ui/run',{action:'cancel'});
  if(command==='history')return call(base+'visual');
  if(!['observe','work','run'].includes(command))throw Error(help);
  let result;
  if(command==='run'){
    if(!q||Array.isArray(q)||typeof q!=='object')throw Error('Expected JSON object');
    if(args.png){
      if(first!=='asset.import')throw Error('--png requires asset.import');
      q.data=(await fs.readFile(args.png)).toString('base64');
      q.name??=path.basename(args.png);
    }
    if(args.session)q.session=args.session;
    if(args.revision!=null)q.revision=Number(args.revision);
    q.requestId??=randomUUID();
    try{result=await call(base+'action',{name:first,input:q})}
    catch(e){
      e.details={requestId:q.requestId,...(e.details??{error:e.message,state:'unknown',check:'project.receipt'})};
      throw e;
    }
  }else if(command==='work')result=await call(base+'work',q);
  else if(args.live){
    result=await call(base+'ui/run',{action:'observe',options:q});
    if(!result.passed)throw Error(result.error);
  }else if(!args.temporary){
    result=await call(base+'visual/observe',q);
  }else{
    const {chromium}=await import('playwright-core');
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
  if(args.save){
    try{return await (await import('./cli-stream.mjs')).saveProject(origin,base,result.job,args.save,call)}
    catch(e){throw Object.assign(e,{details:{error:e.message,jobId:result.job?.id,retry:'job.status --save NEW_PATH'}})}
  }
  const shot=command!=='observe'?result.observation:result;
  if(args.out&&shot?.frames){
    try{
    await fs.mkdir(args.out,{recursive:true});
    for(const frame of [...shot.frames,shot.contact].filter(Boolean)){
      if(!/^[a-f0-9-]{36}$/.test(frame.id))throw Error('Bad receipt');
      const data=await call(base+'visual/'+frame.id+'?png',null,true);
      if(createHash('sha256').update(data).digest('hex')!==frame.sha256)throw Error('Frame checksum mismatch');
      frame.file=path.resolve(args.out,frame.id+'.png');
      try{await fs.writeFile(frame.file,data,{flag:'wx'})}
      catch(e){
        if(e.code!=='EEXIST'||createHash('sha256').update(await fs.readFile(frame.file)).digest('hex')!==frame.sha256)throw Error('Output file conflict');
      }
    }
    }catch(e){
      if(command==='observe')throw e;
      result.outputError='visual_file_failed';
    }
  }
  if(shot?.timing)shot.timing.cli=Math.round(performance.now()-entered);
  return command==='run'&&!args.detail?(await import('./cli-stream.mjs')).compact(result):result;
}
try{const result=await main();if(result!==undefined)console.log(JSON.stringify(result))}
catch(e){console.error(JSON.stringify(command==='run'&&e.details||{error:e.message}));process.exitCode=1}
