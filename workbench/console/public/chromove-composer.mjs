// SPDX-License-Identifier: GPL-3.0-only
// Legacy compatibility helpers. The assistant no longer uses these to dispatch messages.
export function classifyRequest(raw,attached=false){
  const text=raw.trim().replace(/^(?:请|帮我|给我|麻烦|请帮我)+/,'');
  if(/^(?:检查选区|检查贴花|检查图层|替换图片|保存素材|存入素材库|(?:左移|右移|上移|下移|缩放)(?:到|至)?\s*[\d.])/.test(text))return 'local';
  if(/^(?:如何|怎么|什么|为什么|能否|解释|讨论|写一|列出|帮我写)|(?:提示词|方案|建议|教程|思路|步骤)[？?。]?$/.test(text))return attached?'vision':'text';
  if(/拆成.{0,12}层|拆图层|分层重绘|拆层|拆分图层|分解图层/.test(text))return 'layers';
  if(/(?:制作|做一|做个|设计|拍摄|拍一|生成|创作|出一|渲染).{0,32}海报|^海报创作/u.test(text)&&!attached)
    return /(?:涂装|贴花|贴图|纹样).{0,28}(?:再|然后|接着|并)/u.test(text)?'art-poster':'poster';
  if(/(?:设计|绘制|制作|创作|试做).{0,24}(?:涂装|贴花|贴图|纹样)|设计候选|设计两稿/u.test(text)&&!/提示词|如何|怎么/u.test(text))return 'art';
  if(/去(?:除)?纯色背景/.test(text))return 'cutout';
  if(/放大(?:两|2)倍/.test(text))return 'upscale';
  if(/(?:修改|优化|重绘|补全|编辑|改成|改为|去掉|抠出|换成|换为|换掉|换色|修图|调色|改图|修复|移除|添加|替换|改一下)/.test(text))return 'edit';
  if(/(?:生成|绘制|画一|生图|创作|设计|制作|画个|做一).*(?:图|插画|海报|贴花|纹样|涂装|背景|封面|壁纸)|^生图/.test(text))return attached?'edit':'generate';
  if(attached||/(?:分析|识别|看看|描述|评价|检查).*(?:这张|图片|素材|贴图|图像|画面)/.test(text))return 'vision';
  return 'text';
}

export function wantsAnalysisFirst(text){
  return /(?:分析|检查|评估|观察|识别|看看).{0,120}(?:然后|接着|再|之后|并|随后|根据分析)/s.test(text);
}

export function attachmentInput(tree,notify){
  const $=id=>tree.getElementById(id),panel=$('dialog-input');
  let file,href,seq=0;
  function clear(){
    seq++;file=null;
    if(href)URL.revokeObjectURL(href);
    href=null;$('attached').hidden=true;$('thumb').removeAttribute('src');$('choose-image').value='';
  }
  async function select(files){
    const images=Array.from(files).filter(f=>/^image\/(?:png|jpeg|webp)$/.test(f.type));
    if(images.length!==1)return notify('一次请添加一张 PNG、JPEG 或 WebP。');
    const source=images[0],token=++seq;
    if(source.size>24*1024*1024)return notify('图片超过 24 MiB');
    try{
      const bitmap=await createImageBitmap(source);
      try{
        if(Math.max(bitmap.width,bitmap.height)>4096)throw Error('请使用长边不超过 4096 像素的图片');
        const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
        canvas.getContext('2d').drawImage(bitmap,0,0);
        const png=source.type==='image/png'?source:await new Promise(resolve=>canvas.toBlob(resolve));
        if(token!==seq)return;
        if(!png||png.size>24*1024*1024)throw Error('转换后的 PNG 过大');
        clear();file=png;href=URL.createObjectURL(file);
        $('thumb').src=href;$('attached').hidden=false;
        $('attached-size').textContent=bitmap.width+' × '+bitmap.height+' · 核对后发送';
        notify('');$('question').focus();
      }finally{bitmap.close();}
    }catch(e){if(token===seq)notify(e.message);}
  }
  $('choose-image').onchange=e=>void select(e.target.files);
  $('forget-image').onclick=clear;
  panel.onpaste=e=>{if(e.clipboardData?.files.length){e.preventDefault();void select(e.clipboardData.files);}};
  panel.ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();};
  panel.ondrop=e=>{if(e.dataTransfer.files.length){e.stopPropagation();e.preventDefault();void select(e.dataTransfer.files);}};
  return {clear,get file(){return file;}};
}
