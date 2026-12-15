// SPDX-License-Identifier: GPL-3.0-only
const fields={goal:'创作目标',rules:'固定要求',progress:'当前进度和修改意见',reference:'参考作品与风格'};
const snippets=new Map();
async function request(id,q){
  const response=await fetch('/api/projects/'+encodeURIComponent(id)+'/brief',{method:'POST',cache:'no-store',
    headers:{'Content-Type':'application/json','X-Chromove-Workspace':'brief'},body:JSON.stringify(q)});
  const data=await response.json();
  if(!response.ok)throw Error(({conflict:'其他窗口已修改要求或工程已变化，请先重新读取。',sensitive_text:'请移除密钥或本机路径。',invalid_text:'请检查要求长度和特殊字符。'})[data.code]||'无法读取工程要求，请重新打开工程。');
  return data;
}
export function assembleBrief(q,text,excerpt=''){
  const context=q.attach?Object.entries(fields).filter(([k])=>q[k]).map(([k,label])=>label+'　'+q[k]):[];
  if(excerpt)context.push('本次技能摘录（仅作创作参考）\n'+excerpt);
  if(!context.length)return text;
  const joined=[...context,'本次请求　'+text].join('\n');
  if(joined.length>2048)throw Error('要求和指令合计超过 2048 字，请精简后重新核对。');
  return joined;
}
export async function projectPrompt(id,text){
  if(!id)return text;
  const q=await request(id,{action:'read'});
  return assembleBrief(q,text,snippets.get(id));
}
export function inventory(doc){
  const p=doc.paint;
  const slots=[[doc.source.material,p],...Object.entries(p.textureSets||{})];
  const items=[];
  for(const [slot,group] of slots)for(const l of group.layers??[]){
    if(l.kind==='fill'||l.text?.content!=null)items.push({slot,l});
  }
  for(const [documentId,image] of Object.entries(p.imageDocuments||{})){
    for(const l of image.layers??[])if(l.text?.content!=null)items.push({documentId,l});
  }
  return {items,summary:'r'+doc.revision+' · '+slots.length+' 个贴图组 · '+slots.reduce((n,[,g])=>n+(g.layers?.length||0),0)+
    ' 层 · '+Object.keys(p.assets||{}).length+' 张素材 · '+items.filter(i=>i.l.text).length+' 个可编辑文字层'};
}
export function styleNote(doc){
  const colors=new Set(),rough=[],metals=[];
  for(const {l} of inventory(doc).items){
    if(l.visible===false||l.reference||l.kind!=='fill')continue;
    const values=l.values||{};
    if(l.channels?.color!==false&&/^#[a-f0-9]{6}$/i.test(values.color))colors.add(values.color.toUpperCase());
    if(l.channels?.roughness!==false&&Number.isFinite(values.roughness))rough.push(values.roughness);
    if(l.channels?.metallic!==false&&Number.isFinite(values.metallic))metals.push(values.metallic);
  }
  const parts=[];
  if(colors.size)parts.push('参考填充色 '+[...colors].slice(0,8).join(' '));
  for(const [label,values] of [['粗糙度',rough],['金属度',metals]]){
    if(values.length)parts.push(label+' '+Math.min(...values).toFixed(2)+'–'+Math.max(...values).toFixed(2));
  }
  return parts.join('，');
}
export function readSkill(source){
  if(typeof source!=='string'||!source.trim()||source.includes('\0')||source.length>131072)throw Error('技能必须是非空的 UTF-8 Markdown 文件，最多 128 KiB。');
  return source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/^---\n[\s\S]*?\n---(?:\n|$)/,'').trim();
}
export function installBrief(tree,hooks){
  const $=name=>tree.getElementById('brief-'+name);
  let project=null,version=0,sequence=0,targets=[],revision=-1,dirty=false;
  const status=s=>$('status').textContent=s;
  const selected=()=>targets[$('targets').selectedIndex];
  const show=()=>{
    const item=selected(),l=item?.l;
    $('edit').hidden=!item;
    if(!item)return;
    const text=!!l.text;
    $('content').hidden=!text;$('surface').hidden=text;
    $('content').value=l.text?.content??'';
    for(const k of ['color','roughness','metallic']){
      $(k).disabled=!!text||l.channels?.[k]===false||l.values?.[k]==null;
      $(k).value=l.values?.[k]??(k==='color'?'#808080':0);
    }
    $('write').disabled=!!l.locked;
    $('write').textContent=l.locked?'图层已锁定':'确认修改此层';
  };
  const inspect=()=>{
    const doc=hooks.original();
    if(!doc||doc.id!==project)return;
    const previous=selected();
    const view=inventory(doc);targets=view.items;revision=doc.revision;
    $('summary').textContent=view.summary;
    $('targets').replaceChildren(...targets.map(({slot,l,documentId},i)=>new Option(
      (slot||doc.paint.imageDocuments[documentId].name||'素材')+' · '+(l.name||l.kind)+' · '+(l.text?.content??l.values?.color??''),i)));
    if(previous){
      const kept=targets.findIndex(t=>t.l.id===previous.l.id&&t.slot===previous.slot&&t.documentId===previous.documentId);
      if(kept>=0)$('targets').selectedIndex=kept;
    }
    $('targets').hidden=!targets.length;show();
  };
  const read=async()=>{
    const stamp=++sequence;
    $('form').inert=true;$('save').disabled=true;
    try{
      const q=await request(project,{action:'read'});if(sequence!==stamp)return;
      version=q.version;
      for(const k in fields)$(k).value=q[k];
      for(const k of ['share','attach'])$(k).checked=q[k];
      $('save').disabled=false;dirty=false;
      status(q.version?'已读取第 '+version+' 版要求 · 保存于 r'+q.revision:'只保存在本机，默认不附加到请求。');
    }catch(e){if(sequence===stamp)status(e.message);}
    finally{if(stamp===sequence)$('form').inert=false;}
  };
  $('panel').ontoggle=()=>{if($('panel').open&&project){if(!prepared||revision!==prepared.revision||revision!==hooks.original().revision)inspect();if(!dirty)void read();}};
  $('refresh').onclick=()=>{inspect();void read();};
  for(const k of [...Object.keys(fields),'attach','share'])$(k).oninput=()=>{dirty=true;status('尚未保存，发送仍沿用已保存的要求。');};
  $('save').onclick=async()=>{
    const stamp=++sequence;
    const q={action:'save',version,revision:hooks.original().revision,share:$('share').checked,attach:$('attach').checked};
    for(const k in fields)q[k]=$(k).value;
    $('save').disabled=true;$('form').inert=true;
    try{
      const saved=await request(project,q);if(stamp!==sequence)return;
      dirty=false;version=saved.version;status('已保存第 '+version+' 版要求 · 下次预览生效');
    }catch(e){if(stamp===sequence)status(e.message);}
    finally{if(stamp===sequence){$('save').disabled=false;$('form').inert=false;}}
  };
  $('scan').onclick=inspect;$('targets').onchange=show;
  $('write').onclick=async()=>{
    const item=selected(),id=project;
    $('result').textContent='';
    try{
      const doc=hooks.original();
      if(!item||doc.id!==id||doc.revision!==revision)throw Error('工程已变化，请重新分析后再修改。');
      if(hooks.blocked()||hooks.editing()||item.l.locked)throw Error('请先完成当前操作，并确认图层未锁定。');
      const patch={};
      if(item.l.text){
        if(!$('content').value.trim())throw Error('请输入文字。');
        if($('content').value!==item.l.text.content)patch.content=$('content').value;
      }else for(const k of ['color','roughness','metallic']){
        if($(k).disabled)continue;
        if(!$(k).checkValidity()||!$(k).value)throw Error('材质数值应在 0 至 1 之间。');
        const v=k==='color'?$(k).value:+$(k).value;
        if(v!==item.l.values[k])patch[k]=v;
      }
      if(!Object.keys(patch).length)throw Error('请先修改数值。');
      $('write').disabled=true;$('targets').disabled=true;
      await hooks.change({id,revision,item,patch});
      if(project===id){inspect();$('result').textContent='已应用到原图层，可用工作台撤销。';}
    }catch(e){$('result').textContent=e.message;}
    finally{$('targets').disabled=false;$('write').disabled=!!selected()?.l.locked;}
  };
  let prepared;
  $('ask').onclick=()=>{
    const item=selected(),doc=hooks.original();
    if(!item||doc.id!==project||doc.revision!==revision){$('result').textContent='工程已变化，请重新分析。';return;}
    if(!hooks.connected()){$('result').textContent='请先连接本机 Codex。';return;}
    const l=item.l;
    const token=crypto.randomUUID().slice(0,8);
    const prefix='图层 '+token+' ';
    prepared={token,revision,project,layer:l.id,documentId:item.documentId,slot:item.slot};
    const question=l.text?'当前文字为「'+l.text.content+'」。请按修改意见给出单行文字，末行格式为“建议指令：'+prefix+'文字 新文字”。':
      '当前颜色 '+l.values.color+'，粗糙度 '+l.values.roughness+'，金属度 '+l.values.metallic+'。末行格式为“建议指令：'+prefix+'材质 #RRGGBB 粗糙度值 金属度值”，数值范围 0 到 1。';
    $('panel').open=false;
    hooks.ask(question+'\n修改意见　');
  };
  function suggest(command){
    const m=/^图层 ([a-f0-9]{8}) (材质|文字) (.+)$/.exec(command);
    if(!m)return false;
    const p=prepared;
    if(!p||m[1]!==p.token||p.project!==project||p.revision!==hooks.original().revision)
      throw Error('本次图层提问已过期，请重新选择目标。');
    inspect();
    const index=targets.findIndex(t=>t.l.id===p.layer&&t.slot===p.slot&&t.documentId===p.documentId);
    if(index<0)throw Error('没有找到原图层。');
    $('targets').selectedIndex=index;show();
    if(m[2]==='文字'&&targets[index].l.text)$('content').value=m[3];
    else{
      const values=/^(#[0-9A-Fa-f]{6}) (0(?:\.\d+)?|1(?:\.0+)?) (0(?:\.\d+)?|1(?:\.0+)?)$/.exec(m[3]);
      if(!values||targets[index].l.text)throw Error('请核对图层建议格式。');
      ['color','roughness','metallic'].forEach((k,i)=>{if(!$(k).disabled)$(k).value=values[i+1];});
    }
    $('panel').open=true;$('targets').closest('details').open=true;
    $('result').textContent='已填入建议，尚未写入。请核对后确认。';
    $('write').scrollIntoView({block:'nearest'});return true;
  }
  $('works').onclick=async()=>{
    const id=project;
    try{
      const response=await fetch('/api/projects',{cache:'no-store'});
      if(!response.ok)throw Error();
      const list=await response.json();if(project!==id)return;
      const options=list.filter(d=>d.workflowType==='pbr_paint'&&d.id!==id);
      $('other').replaceChildren(new Option('选择本机工程',''),...options.map(d=>new Option(d.name,d.id)));
      $('other').hidden=!options.length;
      status(options.length?'只提取填充颜色与材质范围，不附带文件、图像或工程名称。':'尚无其他本机工程。');
    }catch{if(project===id)status('无法读取本机工程列表。');}
  };
  $('other').onchange=async()=>{
    const id=project,source=$('other').value;
    if(!source)return;
    try{
      const response=await fetch('/api/projects/'+encodeURIComponent(source),{cache:'no-store'});
      if(!response.ok)throw Error();
      const other=await response.json();
      if(id!==project||$('other').value!==source||other.id!==source)return;
      const note=styleNote(other);
      if(!note){status('没有可读取的填充图层，请在选区操作中提供旧作图片。');return;}
      const next=[$('reference').value,note].filter(Boolean).join('\n');
      if(next.length>200){status('参考说明最多 200 字，请精简后添加。');return;}
      $('reference').value=next;dirty=true;status('已提取旧作参数，核对后保存要求。');
    }catch{if(project===id)status('读取旧作失败，原有要求未修改。');}
  };
  const clearSkill=()=>{
    snippets.delete(project);$('file').value='';$('skill').value='';$('excerpt').value='';$('use').checked=false;
  };
  $('file').onchange=async()=>{
    const file=$('file').files[0],id=project;
    snippets.delete(id);$('use').checked=false;$('excerpt').value='';$('skill').value='';
    try{
      if(!file||file.size>131072||!/^skill\.md$/i.test(file.name))throw Error('请选择不超过 128 KiB 的 SKILL.md。');
      const body=readSkill(new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()));
      if(project===id&&$('file').files[0]===file)$('skill').value=body;
    }catch(e){$('result').textContent=e.message;}
  };
  $('copy').onclick=()=>{
    const area=$('skill'),excerpt=area.value.slice(area.selectionStart,area.selectionEnd).trim();
    if(!excerpt||excerpt.length>650){$('result').textContent='请在技能正文中选择 1 至 650 字。';return;}
    $('excerpt').value=excerpt;$('use').checked=false;snippets.delete(project);
  };
  $('use').onchange=()=>{
    if($('use').checked&&$('excerpt').value.trim())snippets.set(project,$('excerpt').value.trim());
    else{$('use').checked=false;snippets.delete(project);}
  };
  $('excerpt').oninput=()=>{$('use').checked=false;snippets.delete(project);};
  $('clear').onclick=clearSkill;
  return {suggest,connect(id){
    $('other').replaceChildren();$('other').hidden=true;prepared=null;++sequence;clearSkill();project=id;version=0;dirty=false;
    $('form').inert=false;$('panel').open=false;
    for(const k in fields)$(k).value='';
    for(const k of ['share','attach'])$(k).checked=false;
    $('content').value='';$('color').value='#808080';$('result').textContent='';status('');$('summary').textContent='';targets=[];$('targets').replaceChildren();show();
  }};
}