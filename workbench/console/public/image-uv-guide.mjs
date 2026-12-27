import {surfaceGuideSvg} from './surface-design-guide.mjs';
export function createImageUVGuide({image,toggle,notice,read,onChange,enabled=false}){
  let key=null,request=null,objectUrl=null,error=null,design=false,designEnabled=false;
  const pref='chromove.surface.guide.v1';
  let structure=false;
  try{
    const mode=localStorage.getItem(pref);
    designEnabled=mode==='on'||mode==='outline';structure=mode==='on';
  }catch{}
  const shown=()=>design?designEnabled:enabled;
  function clear(){
    request?.abort();request=null;
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    objectUrl=null;error=null;
    image.removeAttribute('src');
  }
  function render(){
    toggle.setAttribute('aria-pressed',String(shown()&&!toggle.disabled));
    toggle.title=design?'设计稿轮廓参考 · Shift 单击切换结构':toggle.disabled?'打开素材文档后可查看原 UV 参考':error?'UV 参考加载失败 · 单击重试':'显示原 UV 参考';
    toggle.setAttribute('aria-label',design?'设计稿轮廓参考':'原 UV 参考');
    image.hidden=!shown()||toggle.disabled||!objectUrl;
    notice.hidden=!shown()||toggle.disabled||(!request&&!objectUrl&&!error);
    notice.dataset.error=String(!!error);
    notice.textContent=design?(structure?'蓝色选区 · 橙色折边 · 虚线切边 · 不写入贴图':'设计稿轮廓参考'):error?'UV 参考加载失败 · 点击 UV 重试':request?'正在读取原 UV…':'UV 岛边界 · 橙色保护区 · 红色共享 UV';
    notice.title=error||notice.textContent;
  }
  function sync(){
    const state=read();
    toggle.disabled=!state?.visible;design=!!state?.draft;
    if(state?.key!==key){
      clear();key=state?.key;
    }
    if(!state?.visible&&request){request.abort();request=null;}
    if(!state?.visible||!shown()||request||objectUrl||error){render();return;}
    if(design){
      objectUrl=URL.createObjectURL(new Blob([surfaceGuideSvg(state.draft,!structure)],{type:'image/svg+xml'}));
      image.src=objectUrl;render();return;
    }
    const controller=request=new AbortController();
    render();
    void fetch('/api/projects/'+state.id+'/paint/uv-layout',{signal:controller.signal})
      .then(async response=>{
        if(!response.ok)throw Error((await response.json()).error||'无法读取原 UV');
        return response.blob();
      }).then(blob=>{
        if(request!==controller)return;
        objectUrl=URL.createObjectURL(blob);
        image.src=objectUrl;
      }).catch(failure=>{
        if(request===controller)error=failure.message;
      }).finally(()=>{
        if(request===controller){request=null;render();}
      });
  }
  toggle.onclick=event=>{
    if(error){error=null;sync();return;}
    if(design){
      if(event.shiftKey){structure=!structure;designEnabled=true;clear();}
      else designEnabled=!designEnabled;
      if(!designEnabled)clear();
      try{localStorage.setItem(pref,designEnabled?(structure?'on':'outline'):'off');}catch{}
    }else enabled=!enabled;
    if(!shown()&&request){request.abort();request=null;}
    sync();onChange();
  };
  return {sync,get enabled(){return enabled;},dispose:clear};
}
