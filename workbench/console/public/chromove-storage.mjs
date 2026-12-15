// SPDX-License-Identifier: GPL-3.0-only
import {setSelectValue} from './paint-select.mjs';
export function installStorage(onChange){
  const $=id=>document.getElementById('storage-'+id);
  const api=window.arachneDesktop?.storage;
  let data,initial,token=0;
  const form=()=>({cache:data.cache,drives:data.drives,limit:Number($('limit').value),reserve:Number($('reserve').value)});
  const dirty=()=>!!data&&(JSON.stringify(form())!==initial||!$('reserve').value);
  $('limit').addEventListener('change',onChange);
  $('reserve').addEventListener('input',onChange);
  const say=s=>$('status').textContent=s;
  function draw(notify=true){
    const space=dir=>{
      const row=data.volumes.find(v=>v.folder===dir);
      return dir+'　'+(row?.free==null?'离线或不可写':row.free+' GiB 可用');
    };
    $('cache').textContent=data.cache?space(data.cache):'工作目录 · 默认';
    $('list').replaceChildren();
    data.drives.forEach((dir,i)=>{
      const row=document.createElement('div');
      row.textContent=(i+1)+'　'+space(dir)+'　';
      const button=(name,fn)=>{
        const b=document.createElement('button');b.type='button';b.textContent=name;
        b.onclick=()=>{fn();draw();};row.append(b);
      };
      if(i)button('上移',()=>data.drives.splice(i-1,0,...data.drives.splice(i,1)));
      if(i<data.drives.length-1)button('下移',()=>data.drives.splice(i+1,0,...data.drives.splice(i,1)));
      button('移除',()=>data.drives.splice(i,1));
      $('list').append(row);
    });
    $('fallback').textContent='备用系统目录　'+space(data.system);
    $('add').disabled=data.drives.length>=6;
    if(notify)onChange();
  }
  async function stats(clear=false){
    try{
      const r=await fetch('/api/texture-cache',{method:clear?'POST':'GET',cache:'no-store'});
      if(!r.ok)throw Error();
      const v=await r.json();
      $('usage').textContent='当前磁盘缓存 '+(v.disk/1048576).toFixed(1)+' MiB　内存 '+(v.ram/1048576).toFixed(1)+' MiB';
    }catch{say('无法读取或清理预览缓存');}
  }
  $('clear').onclick=()=>{if(confirm('清理当前工作目录对应的可重建贴图预览？'))void stats(true);};
  async function choose(cache){
    const generation=token;
    const result=await api({action:'choose'});
    if(token!==generation)return;
    if(!result)return;
    if(result.error)return say('无法写入该目录，请重新选择本机文件夹。');
    data.volumes=data.volumes.filter(v=>v.folder!==result.folder).concat(result);
    if(cache)data.cache=result.folder;
    else if(!data.drives.includes(result.folder))data.drives.push(result.folder);
    draw();
  }
  $('pick').onclick=()=>choose(true);
  $('reset').onclick=()=>{data.cache='';draw();};
  $('add').onclick=()=>choose(false);
  function populate(value){
    data=value;
    setSelectValue($('limit'),String(data.limit));$('reserve').value=data.reserve;
    initial=JSON.stringify(form());draw(false);
  }
  async function load(){
    const generation=++token;
    data=null;
    void stats();
    $('fields').hidden=true;
    say('请在 Windows 桌面版设置缓存与暂存盘。');
    if(!api)return;
    const next=await api({action:'read'}).catch(()=>null);
    if(generation!==token)return;
    if(!next||next.error)return say('无法读取本机存储设置');
    $('fields').hidden=false;populate(next);
    say('暂存盘从下一次任务起生效。更改缓存目录或容量后请重启工作台。');
  }
  function reset(){
    if(!data)return;
    data.cache='';data.drives=[];setSelectValue($('limit'),'1');$('reserve').value=2;draw();
  }
  async function commit(){
    if(!dirty())return;
    const {reserve}=form();
    if(!/^\d{1,3}$/.test($('reserve').value)||reserve>512)throw Error('最低保留空间应为 0 到 512 GiB 的整数。');
    const result=await api({action:'save',...form()}).catch(()=>null);
    if(!result||result.error)throw Error('存储设置未保存，请检查磁盘和目录。');
    populate(result);
  }
  return {load,commit,dirty,reset};
}
