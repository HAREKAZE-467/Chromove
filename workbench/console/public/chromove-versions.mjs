// SPDX-License-Identifier: GPL-3.0-only
export function versionDialog({doc,field,element,dialog,apply}){
  const d=dialog('方案与快照'),p=doc.paint;
  const {active,items}=p.designSystem?.versions??{active:'original',items:[{id:'original',name:'初始方案',kind:'plan'}]};
  element('strong','正在编辑 · '+items.find(i=>i.id===active).name,d.body);
  element('p','新方案沿用当前原稿。快照只读，可从快照新建方案。撤销仍作用于最近一次工程操作。',d.body);
  const name=field(d.body,'新名称','text','方案 '+(items.length+1),{maxLength:80});
  const cmd=(action,options={})=>[{op:'version',action,...options}];
  d.button(d.footer,'新建方案',apply(d,doc,()=>cmd('branch',{name:name.value})),true);
  d.button(d.footer,'保存快照',apply(d,doc,()=>cmd('snapshot',{name:name.value})));
  const others=items.filter(i=>i.id!==active);
  if(others.length){
    const compare=field(d.body,'比较对象',others.map(i=>[i.id,(i.kind==='snapshot'?'快照 · ':'方案 · ')+i.name]),others[0].id);
    const details=element('div',null,d.body);
    function show(){
      const {id,kind,state,name:title}=others.find(i=>i.id===compare.value);
      details.replaceChildren();
      const source=new Map(state.layers.map(l=>[l.id,l])),live=new Map(p.layers.map(l=>[l.id,l]));
      const changes=[];
      for(const [key,l] of source){
        if(!live.has(key))changes.push('仅对方 · '+l.name);
        else if(JSON.stringify(l)!==JSON.stringify(live.get(key)))changes.push('已修改 · '+l.name);
      }
      for(const [key,l] of live)if(!source.has(key))changes.push('仅当前 · '+l.name);
      if(JSON.stringify(state.imageDocuments??{})!==JSON.stringify(p.imageDocuments??{}))changes.push('画布内容有差异');
      element('p',changes.length?changes.join(' / '):'主贴图组图层属性与画布内容相同',details);
      const bar=element('div',null,details);bar.className='instance-row';
      if(kind==='plan')d.button(bar,'切换方案',apply(d,doc,()=>cmd('open',{id})));
      d.button(bar,'基于此项新建',apply(d,doc,()=>cmd('fork',{id,name:name.value})));
      d.button(bar,'删除此项',async()=>{
        if(window.confirm('删除「'+title+'」？当前方案不变。'))await apply(d,doc,()=>cmd('delete',{id}))();
      });
      if(source.size){
        const layer=field(details,'复制到当前方案',state.layers.map(l=>[l.id,l.name]),state.layers[0].id);
        d.button(details,'复制图层或组',apply(d,doc,()=>cmd('copy',{id,layerId:layer.value})));
      }
    }
    compare.onchange=show;show();
  }
  d.box.showModal();
}
