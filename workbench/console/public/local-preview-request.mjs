// SPDX-License-Identifier: GPL-3.0-only
// Only retriable reads and deduplicated preview jobs use this transport.
const transient=new Set([408,502,503,504]);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export async function localRequest(url,init,context,consume){
  const target=new URL(url,globalThis.location.href);
  const method=init.method??'GET';
  if(target.origin!==location.origin||target.username||target.password||
    (method!=='GET'&&!(method==='POST'&&target.pathname.endsWith('/preview')&&JSON.parse(init.body)?.requestId)))
    throw Error('本机预览请求无效');
  for(let attempt=0;;attempt++){
    init.signal?.throwIfAborted();
    try{
      const response=await fetch(target,{...init,redirect:'error',cache:'no-store'});
      if(attempt<2&&transient.has(response.status))await response.body?.cancel();
      else return await consume(response);
    }catch(error){
      init.signal?.throwIfAborted();
      if(!(error instanceof TypeError)||error.name==='AbortError'||error.status)throw error;
      if(attempt>=2)throw Error(context+' · 本机工作台连接中断，已重试两次。请检查后台任务与工作台运行状态，再重试。',{cause:error});
    }
    await delay(200*(attempt+1));
  }
}
export async function previewBytes(url,hash,label){
  if(!url)throw Error(label+' · 缺少预览地址，请重新生成 4K 预览');
  const data=await localRequest(url,{},label,async r=>{
    if(!r.ok)throw Error(label+' · 预览文件读取失败（HTTP '+r.status+'），请重新生成 4K 预览');
    const bytes=new Uint8Array(await r.arrayBuffer());
    const length=r.headers.get('content-length');
    if(!bytes.length||length&&!r.headers.has('content-encoding')&&Number(length)!==bytes.length)
      throw new TypeError('预览数据未传完');
    return bytes;
  });
  if(hash){
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data));
    if(Array.from(digest,v=>v.toString(16).padStart(2,'0')).join('')!==hash)
      throw Error(label+' · 预览文件校验失败，请重新生成');
  }
  return data;
}
