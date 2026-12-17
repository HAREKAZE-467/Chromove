// SPDX-License-Identifier: GPL-3.0-only
// Optional real-install smoke test. No names or raw data are logged.
import {createWtSearch} from '../release-support/windows/native-service.mjs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const api=createWtSearch(resolve(import.meta.dirname,'../arachne-paint-tools.exe'));
const root=process.argv[2];
assert.ok(root,'请传入本机 War Thunder 安装根目录');
try{
 const id=api.select(root),start=performance.now();
 const first=await api.search(id,'',0);assert.equal(first.status,'ok');
 const boot=performance.now()-start,seen=new Set(),rows=[];
 for(let offset=0;offset<first.total;offset+=first.rows.length){
   const page=offset?await api.search(id,'',offset):first;
   for(const r of page.rows){assert.ok(!seen.has(r.id));seen.add(r.id);rows.push(r);}
 }
 assert.equal(rows.length,first.total);
 const tested=rows.filter(r=>r.zh&&/[\u4e00-\u9fff]/u.test(r.zh)&&r.en).slice(0,24);
 assert.ok(tested.length>=20);
 const samples=[];for(const r of tested){
   for(const query of [r.id,r.zh,r.en]){
     const t=performance.now(),result=await api.search(id,query,0);
     samples.push(performance.now()-t);
     assert.ok(result.status==='ok'&&result.total>0);
     if(query===r.id)assert.ok(result.rows.some(v=>v.id===r.id));
   }
 }
 const batch=await Promise.all(['any','other','last',tested[0].id].map(q=>api.search(id,q,0)));
 assert.equal(batch.at(-1).status,'ok');
 assert.ok(batch.at(-1).rows.some(r=>r.id===tested[0].id));
 api.select(root);
 assert.equal((await api.search(id,'',0)).status,'stale');
 const stats=samples.sort((a,b)=>a-b);
 console.log({total:rows.length,distinct:seen.size,shop:rows.filter(r=>r.listed).length,supplement:rows.filter(r=>!r.listed).length,checkCount:stats.length,coldMS:Math.round(boot),medianMS:+stats[stats.length>>1].toFixed(2),p95MS:+stats[Math.floor(stats.length*.95)].toFixed(2)});
}finally{api.select(null);}
