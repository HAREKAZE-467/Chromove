// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import {createTestRun} from './test-run-directory.mjs';
import {setTimeout as delay} from 'node:timers/promises';

await using runDirectory=await createTestRun('chromove-4s-');
const data=runDirectory.path;
const socket=net.createServer().listen(0,'127.0.0.1');await once(socket,'listening');
const port=socket.address().port,base='http://127.0.0.1:'+port;
await new Promise(resolve=>socket.close(resolve));
const server=spawn(process.execPath,['server.mjs','--port',String(port)],{cwd:new URL('..',import.meta.url),stdio:'inherit',
  env:{...process.env,ARACHNE_DATA_DIR:data,ARACHNE_ALLOW_EXTERNAL_DATA:'1',PYTHONDONTWRITEBYTECODE:'1'}});
const headers={Origin:base,'Content-Type':'application/json'};
const request=(route,body)=>fetch(base+route,body===undefined?{}:{method:'POST',headers,body:JSON.stringify(body)});
async function api(route,body,status=200){
  const response=await request(route,body),value=await response.json();
  assert.equal(response.status,status,JSON.stringify(value).slice(0,400));return value;
}
async function until(read,label){
  for(let i=0;i<500;i++){const result=await read();if(result)return result;await delay(100);}
  throw Error('等待超时 '+label);
}
import {chromium} from 'playwright-core';
try{
  await until(()=>fetch(base+'/api/health').then(r=>r.ok,()=>false),'临时服务');
  let doc=await api('/api/projects',{workflowType:'pbr_paint',name:'TIDE 17',modelTemplate:'plane'},201);
  const route='/api/projects/'+doc.id,paint=route+'/paint';
  const commands=async(...operations)=>{doc=await api(paint+'/commands',{revision:doc.revision,operations});};

  const {mockup}=await import('./chromove-4s-mockups.mjs');
  const {surfacePathOps}=await import('../public/chromove-surface-pen.mjs');
  const {readPath,pathPatch}=await import('../public/chromove-vector.mjs');
  const {textPathOperation}=await import('../public/chromove-design-ops.mjs');
  const {paletteDefaults}=await import('../public/chromove-global-styles.mjs');
  const {createHash}=await import('node:crypto');
  const {unzipSync}=await import('three/addons/libs/fflate.module.js');
  const {default:sharp}=await import('sharp');
  const fs=await import('node:fs/promises');
  const path=await import('node:path');
  const root=process.env.CHROMOVE_ART_PROOFS;
  const folder=root?await fs.mkdtemp(path.join(root,'s17-')):data;
  console.log('4S proofs',folder);
  const save=(name,bytes)=>fs.writeFile(path.join(folder,name),bytes,{flag:'wx'});
  const colors=['#0d1829','#f8f5ec','#50e1ca','#ff5638'];
  const palette={...paletteDefaults,primary:colors[0],accent:colors[2]};
  const logo=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1152" height="646" viewBox="0 0 576 323"><path fill="#0d1829" d="M13 297 152 26H570L428 297Z"/><path fill="#ff5638" d="M26 283 148 45H200L78 283Z"/><path fill="#f8f5ec" d="M104 283 196 106H164L192 51H300L181 283ZM313 51H532L503 109 317 283H218L407 111H282Z"/><path fill="#50e1ca" d="M363 283 468 178 415 283Z"/></svg>');
  const dataURL=await sharp(logo).png().toBuffer();
  const asset=await api(paint+'/assets',{revision:doc.revision,name:'17.png',data:dataURL.toString('base64')},201);
  doc=asset.document;
  const curve={closed:false,anchors:[{point:[.045,.582],outgoing:[.29,.07]},{point:[.955,.388],incoming:[-.36,-.018]}]};
  const ops=surfacePathOps(curve,{stroke:colors[2],strokeWidth:244,outlineWidth:18,outlineColor:colors[0],bands:[[22,colors[1]]]},'弧线');
  const {documentId,layerId}=ops[1];
  const shape=(name,coords,fill)=>({op:'image',action:'addLayer',documentId,layerId:crypto.randomUUID(),kind:'shape',patch:{name,
    ...pathPatch({closed:true,anchors:coords.map(point=>({point}))},{fill,stroke:null,strokeWidth:1})}});
  const forms=colors.map((c,i)=>{
    const x=.06+i*.06;
    return shape('配件 '+i,[[x-.024,.013],[x+.024,.013],[x+.024,.055],[x-.024,.055]],c);
  });
  await commands({op:'add',kind:'fill',patch:{name:'深海蓝',values:{color:colors[0],metallic:.21,roughness:.32}}},
    ...ops);
  await commands(...forms,shape('跳色',[[.048,.643],[.29,.636],[.55,.549],[.283,.685],[.049,.688]],colors[3]),
    ...[0,1,2].map(i=>{const x=.72+.045*i;return shape('速度标 '+i,[[x,.5],[x+.026,.5],[x-.015,.58],[x-.041,.58]],colors[3]);}));
  const title=await api(paint+'/text',{documentId,revision:doc.revision,placement:{x:.5,y:.3},
    text:{content:'T I D E   /   C L U B',font:'plexMono',fontSize:123,weight:700,tracking:6,color:colors[0],align:'left'}},201);
  doc=title.document;
  const layer=id=>doc.paint.imageDocuments[documentId].layers.find(l=>l.id===id);
  const text=layer(title.layerId);
  await commands(textPathOperation(documentId,text,doc.paint.assets[text.asset],readPath(layer(layerId)),{start:12,end:38}),
    {op:'add',kind:'decal',patch:{name:'17',image:asset.asset.id,space:'uv',x:.52,y:.5,scale:.224,rotation:0}});
  await commands({op:'group',ids:doc.paint.layers.map(l=>l.id),patch:{name:'TIDE 17'}});
  const id=doc.paint.layers.find(l=>l.kind==='group').id;
  await commands({op:'component',action:'create',id});
  await commands({op:'globalStyle',palette,bindings:[]});
  const theme=await api(paint+'/theme',{revision:doc.revision,action:'export',ids:[id],palette:true,fonts:true,layout:true});
  await save('tide17.theme.json',JSON.stringify(theme));
  const browser=await chromium.launch({executablePath:process.env.ARACHNE_BROWSER,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const report=[];
  try{
    for(const [kind,x,y,scale] of [['racer',.52,.51,.217],['helmet',.349,.5,.192],['glider',.704,.489,.197],['radio',.535,.492,.286]]){
      if(process.env.CHROMOVE_ART_ONLY&&kind!==process.env.CHROMOVE_ART_ONLY)continue;
      const resp=await fetch(base+'/api/projects/gltf-import?name=TIDE17-'+kind,{method:'POST',headers:{Origin:base},body:mockup(kind)});
      const model=await resp.json();assert.ok(resp.ok,model.error);
      const url='/api/projects/'+model.id,project=url+'/paint';
      const placed=await api(project+'/theme',{revision:model.revision,action:'apply',theme,layout:{anchor:[x,y],scale:scale/.224}});
      const logo=placed.paint.layers.find(l=>l.image===asset.asset.id);
      assert.ok(logo);
      const live=async d=>{
        const res=await request(project+'/live',{revision:d.revision,resolution:256,format:'pbr8'});
        assert.ok(res.ok);return Buffer.from(await res.arrayBuffer());
      };
      const before=await live(placed);
      const moved=await api(project+'/commands',{revision:placed.revision,operations:[{op:'update',id:logo.id,patch:{x:x-.04}}]});
      assert.ok(!(await live(moved)).equals(before),kind+' UV logo must affect pixels');
      const undone=await api(project+'/undo',{revision:moved.revision});
      assert.deepEqual(undone.paint.layers,placed.paint.layers);
      const current=await api(url);
      const task=await api(project+'/backup',{revision:current.revision,requestId:crypto.randomUUID()},202);
      const final=await until(async()=>{
        const j=await api(url+'/jobs/'+task.id);
        if(j.status==='failed')throw Error(j.error);
        return j.status==='completed'&&j;
      },kind+' archive');
      const archive=Buffer.from(await (await request(final.archiveUrl)).arrayBuffer());
      const reopen=await fetch(base+'/api/projects/paint-import',{method:'POST',headers:{Origin:base,'Content-Type':'application/zip'},body:archive});
      const copy=await reopen.json();assert.ok(reopen.ok,copy.error);
      assert.deepEqual(copy.paint.layers,current.paint.layers);
      assert.deepEqual(copy.paint.designSystem,current.paint.designSystem);
      assert.deepEqual(copy.paint.imageDocuments,current.paint.imageDocuments);
      await save(kind+'.arcd',archive);
      console.log('PASS 4S editable',kind,archive.length);
      const page=await browser.newPage({viewport:{width:1420,height:900}});
      page.setDefaultTimeout(45000);
      await page.goto(base+'/paint.html?project='+copy.id);
      if(await page.locator('#welcome-dialog[open]').isVisible())await page.keyboard.press('Escape');
      const surface=page.locator('.editor-viewport[data-state=ready] > canvas').first();
      await surface.waitFor();await delay(1700);
      await surface.screenshot({path:path.join(folder,kind+'.png'),timeout:30000});
      for(const flow of ['viewport.shading.material','viewport.overlays']){
        await page.locator('[data-editor=viewport] [data-flow="'+flow+'"]').first().evaluate(b=>b.click());
      }
      await delay(1200);
      await surface.screenshot({path:path.join(folder,kind+'-material.png'),timeout:30000});
      await page.locator('#open-delivery').evaluate(b=>b.click());
      await page.locator('[data-export=game]').click();
      const wt=k=>page.locator('[data-wt="'+k+'"]');
      const name='tide17_'+kind;
      await wt('name').fill(name);
      const download=page.waitForEvent('download',{timeout:150000});
      await wt('save').click();
      const item=await download;
      const zip=await fs.readFile(await item.path());
      const files=unzipSync(zip);
      const c=files[name+'_c.dds'],blk=Buffer.from(files[name+'.blk']).toString();
      assert.ok(blk.includes(name+'_c.dds'));
      assert.equal(Buffer.from(c.buffer,c.byteOffset,128).readUInt32LE(12),4096);
      assert.equal(Buffer.from(c.buffer,c.byteOffset,128).readUInt32LE(28),13);
      // Check unmixed artwork inside both numerals at full size and mip 1.
      for(const n of [4096,2048]){
        const start=n===4096?128:128+4*4096*4096;
        for(const [step,hex] of [[-6,'3856ff'],[-3,'ecf5f8'],[0,'29180d'],[4,'ecf5f8']]){
          const at=start+4*(Math.floor(y*n)*n+Math.floor((x+step*scale/20)*n));
          assert.equal(Buffer.from(c.subarray(at,at+3)).toString('hex'),hex,kind+' logo '+n);
        }
      }
      const digest=createHash('sha256').update(c).digest('hex');
      assert.ok(!report.some(r=>r.dds===digest),'expected a distinct layout for '+kind);
      report.push({kind,revision:current.revision,archive:archive.length,dds:digest,blk});
      await save(kind+'.zip',zip);await page.close();
      console.log('PASS 4S 4096 DDS and BLK',kind,digest);
    }
  }finally{await browser.close();}
  await save('results.json',JSON.stringify(report,null,2));
  assert.equal((await api(route)).revision,doc.revision);
  console.log('PASS original theme unchanged');
}finally{
  if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
}
