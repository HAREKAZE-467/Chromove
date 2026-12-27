// SPDX-License-Identifier: GPL-3.0-only
export function installExtensionControls(desktop){
  const section=document.getElementById('settings-interface');
  if(!section||!desktop.wtPlugin)return;
  const call=args=>desktop.wtPlugin('extensions',args);
  const panel=document.createElement('details');
  panel.dataset.wtExtensions='';
  const title=document.createElement('summary');
  title.textContent='扩展管理 · 战争雷霆';
  const hint=document.createElement('p');
  hint.className='settings-hint';
  hint.textContent='启停立即生效，仅保存在本机。停用后仍可编辑已导入的工程。UV2 转换可单独停用。';
  panel.append(title,hint);
  const lines=[];
  for(const [id,label] of [['wt','本机模型及涂装包'],['camo','UV2 复用转换']]){
    const line=document.createElement('div'),name=document.createElement('strong');
    line.dataset.extension=id;name.textContent=label+' ';
    const toggle=document.createElement('button'),check=document.createElement('button');
    toggle.type=check.type='button';check.textContent='检查版本';
    const result=document.createElement('p');result.setAttribute('role','status');result.className='settings-hint';
    let active=false;
    const show=enabled=>{
      active=!!enabled;
      toggle.textContent=enabled?'停用':'启用';
      check.disabled=!enabled;toggle.disabled=false;
      result.textContent=enabled?'已启用':'已停用';
      toggle.onclick=()=>void change({op:'enable',value:!enabled,id});
    };
    async function change(request){
      toggle.disabled=check.disabled=true;
      try{
        const reply=await call(request);
        if(reply?.status==='ok'){
          if(request.op==='check'){
            result.textContent='v'+reply.version+(reply.verified?' · 签名与协议已核对':' · 开发版协议已核对');
          }else show(reply[id]);
        }else result.textContent=({busy:'请等待当前任务完成。',missing:'未安装此组件。',incompatible:'签名、文件或协议不匹配。'})[reply?.status]||'操作失败，请返回工作台重试。';
      }catch{result.textContent='无法连接本机扩展。';}
      finally{toggle.disabled=false;check.disabled=!active;}
    }
    toggle.disabled=check.disabled=true;check.onclick=()=>void change({op:'check',id});
    lines.push({id,show});line.append(name,toggle,check,result);panel.append(line);
  }
  panel.ontoggle=async()=>{
    if(!panel.open)return;
    const data=await call({op:'status'}).catch(()=>null);
    if(data?.status==='ok')for(const {id,show} of lines)show(data[id]);
  };
  section.append(panel);
}
