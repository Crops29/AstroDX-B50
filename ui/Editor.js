// Open only from a selected song. Native Save As never overwrites the source.
function mountEditor({host,$,pack,songLibrary}) {
  const dialog=document.createElement('dialog');
  dialog.id='editDialog';
  dialog.setAttribute('aria-labelledby','editTitle');
  dialog.innerHTML=[
    '<div class="editHead"><h2 id="editTitle">编辑成绩</h2><span id="editFile"></span><button id="editClose" class="plain" aria-label="返回单曲查询"><svg><use href="#close"/></svg></button></div>',
    '<div id="editBody" hidden>',
    '<div id="editFilters" class="editLine">',
    '<label>曲名、别名或编号<input id="editSearch" type="search" placeholder="搜索全部谱面"></label>',
    '<label>难度<select id="editLevel"><option value="">全部难度</option><option>BASIC</option><option>ADVANCED</option><option>EXPERT</option><option>MASTER</option><option>Re:MASTER</option><option>宴</option><option>其他</option></select></label>',
    '<label>最低定数<input id="editMin" inputmode="decimal" placeholder="不限"></label><label>最高定数<input id="editMax" inputmode="decimal" placeholder="不限"></label>',
    '<label>范围<select id="editPlayed"><option value="">全部谱面</option><option value="yes">有成绩</option><option value="no">未游玩</option><option value="changed">已修改</option></select></label></div>',
    '<div class="editBar"><label id="editSelect"><input type="checkbox" id="editAll">全选筛选结果</label><b id="editCount"></b><span id="editPager"><button class="plain" id="editPrev">上一页</button><span id="editPage"></span><button class="plain" id="editNext">下一页</button></span></div>',
    '<div id="editScroll"><table><thead><tr><th>谱面</th><th>难度 / 定数</th><th>达成率</th><th>DX 分 / 上限</th><th>通关状态</th></tr></thead><tbody id="editRows"></tbody></table></div>',
    '<div id="editFields" class="editLine">',
    '<label>达成率 %<input id="editAc" inputmode="decimal" placeholder="保持原值"></label>',
    '<label>DX 输入方式<select id="editMode"><option value="points">指定分数</option><option value="percent">满分比例 %</option></select></label>',
    '<label><span id="editDxLabel">DX 分</span><input id="editDx" inputmode="decimal" placeholder="保持原值"></label>',
    '<label>最低通关状态<select id="editStatus"><option value="">自动 · 保留最高</option><option value="2">通关</option><option value="3">FC</option><option value="4">FC+</option><option value="5">AP</option><option value="6">AP+</option></select></label>',
    '<button id="editPreview" class="btn">预览修改</button></div>',
    '<div id="editReview" hidden><button class="plain" id="editBack">返回调整</button><button class="btn primary" id="editApply">确认修改</button></div>',
    '</div>',
    '<p id="editInfo" role="status"></p>',
    '<div class="editFoot" id="editFoot" hidden><span id="editDirty"></span><button class="plain" id="editUndo">撤销上次</button><button class="btn primary" id="editSave">另存新 cache</button></div>'
  ].join('');
  document.body.appendChild(dialog);
  const value=id=>$(id).value.trim();
  const pageSize=80,selected=new Set();
  let editor=null,scope=null,busy=false,filtered=[],page=0,plan=null,previewRows=[],dirty=false;
  let saved=null,onSave=null;
  function tell(msg,bad=false){
    $('editInfo').textContent=msg;$('editInfo').classList.toggle('bad',bad);
  }
  function hint(){
    tell('勾选一张或多张谱面，留空的字段保持原值。满 80% 通关，低于 80% 标为未通关。');
  }
  function resetFields(){
    for(const id of ['editAc','editDx','editStatus'])$(id).value='';
    $('editMode').value='points';$('editDxLabel').textContent='DX 分';
  }
  function resetFilters(){
    for(const id of ['editSearch','editLevel','editMin','editMax','editPlayed'])$(id).value='';
  }
  function buttons(){
    $('editAll').checked=filtered.length>0&&selected.size===filtered.length;
    $('editAll').indeterminate=selected.size>0&&selected.size<filtered.length;
    $('editAll').disabled=!filtered.length;
    $('editCount').textContent=plan?'将修改 '+plan.entries.length+' 张 · 跳过 '+plan.skipped.length+' 张':
      '已选 '+selected.size+' / '+filtered.length+' 张';
    $('editPreview').disabled=!selected.size;
    $('editUndo').disabled=!!plan||!editor?.canUndo;
    $('editSave').disabled=!!plan||!editor?.count;
    $('editDirty').textContent='已修改 '+(editor?.count||0)+' 张 · '+(dirty?'待另存':'原文件保持不变');
  }
  function render(){
    $('editSelect').hidden=$('editFilters').hidden=$('editFields').hidden=!!plan;
    $('editReview').hidden=!plan;
    const items=plan?previewRows:filtered;
    const pages=Math.max(1,Math.ceil(items.length/pageSize));
    page=Math.max(0,Math.min(page,pages-1));
    $('editPage').textContent=(page+1)+' / '+pages;
    $('editPrev').disabled=!page;$('editNext').disabled=page>=pages-1;
    const frag=document.createDocumentFragment();
    for(const item of items.slice(page*pageSize,(page+1)*pageSize)){
      const row=plan?item.row:item,st=editor.current(row),after=item.after;
      const tr=document.createElement('tr');
      const cell=text=>{const td=tr.insertCell();td.textContent=text;return td};
      const title=cell('');
      if(!plan){
        const cb=document.createElement('input');cb.type='checkbox';
        cb.checked=selected.has(row.key);cb.setAttribute('aria-label',row.name+' '+row.level);
        title.append(cb);
        tr.classList.toggle('selected',cb.checked);
        cb.onchange=()=>{
          if(cb.checked)selected.add(row.key);else selected.delete(row.key);
          tr.classList.toggle('selected',cb.checked);buttons();
        };
        tr.onclick=ev=>{if(ev.target!==cb)cb.click()};
      }
      title.append((row.code?row.code+' · ':'')+row.name);title.title=row.folder;
      cell(row.level+' '+row.value);
      if(item.reason){
        const msg=cell('跳过 · '+item.reason);msg.colSpan=3;msg.className='bad';
      }else{
        const show=(key,fmt)=>{
          const from=fmt(st[key]);
          if(!after||st[key]===after[key])return cell(from);
          const td=cell(from+' → '+fmt(after[key]));td.className='delta';return td;
        };
        show('achievementRate',v=>v?v.toFixed(4)+'%':'—');
        show('dxScore',String).append(' / '+(row.max||'未知'));
        show('clearType',v=>AstroMerge.labels[v]);
      }
      frag.append(tr);
    }
    if(!items.length){
      const tr=document.createElement('tr'),td=tr.insertCell();
      td.colSpan=5;td.className='emptyEdit';td.textContent='没有符合条件的谱面';frag.append(tr);
    }
    $('editRows').replaceChildren(frag);$('editScroll').scrollTop=0;
    buttons();
  }
  function filter(){
    plan=null;previewRows=[];selected.clear();page=0;hint();
    try{
      filtered=editor.filter({query:value('editSearch'),level:value('editLevel'),min:value('editMin'),
        max:value('editMax'),played:value('editPlayed')});
      if(scope)filtered=filtered.filter(row=>row.folder===scope.folder);
    }catch(e){filtered=[];tell(e.message,true)}
    render();
  }
  $('editFilters').oninput=filter;
  $('editPrev').onclick=()=>{page--;render()};
  $('editNext').onclick=()=>{page++;render()};
  $('editAll').onchange=()=>{
    selected.clear();if($('editAll').checked)for(const row of filtered)selected.add(row.key);
    render();
  };
  $('editMode').onchange=()=>{
    $('editDx').value='';
    $('editDxLabel').textContent=value('editMode')==='points'?'DX 分':'DX 比例 %';
  };
  $('editPreview').onclick=()=>{
    try{
      const next=editor.preview(selected,{achievement:value('editAc'),dx:value('editDx'),mode:value('editMode'),status:value('editStatus')});
      if(!next.entries.length&&!next.skipped.length){tell('所选谱面已是目标值，没有变化。');return}
      plan=next;previewRows=[...plan.skipped,...plan.entries];page=0;
      $('editApply').disabled=!plan.entries.length;
      $('editApply').textContent='确认修改 '+plan.entries.length+' 张';
      render();tell('预览仅列出变化和跳过的谱面。确认后可继续编辑，另存才会生成文件。');
    }catch(e){tell(e.message,true)}
  };
  $('editBack').onclick=()=>{plan=null;previewRows=[];page=0;render();hint()};
  $('editApply').onclick=()=>{
    editor.apply(plan);dirty=editor.count>0;resetFields();filter();
    tell('修改已暂存。可以继续编辑，或点「另存新 cache」保存全部修改。');
  };
  $('editUndo').onclick=()=>{
    editor.undo();dirty=editor.count>0;filter();tell('已撤销上次修改。');
  };
  function canLeave(){return !dirty||window.confirm('还有未另存的成绩，确定放弃这些修改吗？')}
  function request(){
    if(busy)return;
    try{
      saved=editor.toBytes();
      busy=true;dialog.inert=true;
      host.postMessage('editcopy::'+pack(saved));
    }catch(e){busy=false;dialog.inert=false;tell(e.message,true)}
  }
  host.addEventListener('message',event=>{
    if(!dialog.open||!busy||typeof event.data!=='string'||event.data.startsWith('binding:'))return;
    const msg=event.data;
    busy=false;dialog.inert=false;
    if(msg==='cancel'){tell('操作已取消。');return}
    if(msg.startsWith('error:')){tell(msg.slice(6),true);return}
    if(msg.startsWith('saved:')){
      dirty=false;
      onSave(saved);
      editor=AstroMerge.openEditor(saved,songLibrary);
      saved=null;
      resetFields();filter();tell(msg.slice(6));
    }
  });
  $('editClose').onclick=()=>{if(!busy&&canLeave())dialog.close()};
  $('editSave').onclick=request;
  dialog.oncancel=e=>{if(busy||!canLeave())e.preventDefault()};
  dialog.onclose=()=>{
    editor=plan=scope=saved=onSave=null;filtered=[];previewRows=[];selected.clear();dirty=false;
    $('editRows').replaceChildren();$('editFile').textContent='';
    $('editBody').hidden=$('editFoot').hidden=true;
  };
  document.addEventListener('drop',e=>{if(dialog.open){e.stopImmediatePropagation();e.preventDefault()}},true);
  return function open(source,song,callback){
    editor=AstroMerge.openEditor(source.bytes,songLibrary);
    scope=song;onSave=callback;
    $('editTitle').textContent=scope?'编辑本曲':'批量编辑';
    $('editFile').textContent=scope?scope.title+' · '+source.name:source.name;
    $('editBody').hidden=$('editFoot').hidden=false;
    $('editSearch').placeholder=scope?'仅在本曲内搜索':'搜索全部谱面';
    resetFilters();resetFields();filter();
    dialog.showModal();
  };
}
