// Desktop-only controls for the native Windows host.
(() => {
  'use strict';
  const host=window.chrome.webview;
  const $=id=>document.getElementById(id);
  const syncIcon='<svg><use href="#refresh"/></svg>';
  const launch=document.createElement('button');
  launch.id='fishOpen';launch.type='button';launch.className='btn';
  launch.innerHTML=syncIcon+'合并水鱼成绩';
  const group=document.createElement('div');
  group.id='fishStart';
  $('importFile').before(group);
  group.append($('importFile'),launch);
  const launchTop=launch.cloneNode(true);
  launchTop.id='fishTop';$('export').before(launchTop);
  const modal=document.createElement('dialog');
  modal.id='fishDialog';
  modal.setAttribute('aria-labelledby','fishTitle');
  modal.innerHTML=[
    '<div class="modalhead"><h2 id="fishTitle">合并水鱼成绩</h2><span id="fishReadOnly"><svg><use href="#shield"/></svg>水鱼只读</span><button id="fishClose" class="plain" aria-label="关闭"><svg><use href="#close"/></svg></button></div>',
    '<p class="fishIntro">同一谱面的达成率与通关状态分别取最高值。水鱼达成率满 80% 即通关。</p>',
    '<div class="fishChoices">',
      '<section><h3><svg><use href="#folder"/></svg> AstroDX 存档</h3><p id="cacheName">选择电脑上的原始 cache 文件</p><div><button id="pickCache" class="btn">选择 cache</button><button id="fishRepair" class="plain" hidden>修复旧合并档</button></div></section>',
      '<section><h3><svg><use href="#disc"/></svg> 水鱼个人成绩<span id="fishBound"></span></h3><p id="fishName"></p><div><button class="btn" id="fishFetch">用 Token 导入</button><button id="pickFish" class="plain">选择文件</button></div><input id="fishFile" type="file" hidden accept=".json,.csv"></section>',
    '</div>',
    '<div id="fishStatus"><p id="fishInfo" role="status"></p><div id="fishAccount" hidden><button class="plain" id="fishRebind">重新绑定</button><button class="plain" id="fishUnbind">解绑</button></div></div>',
    '<div id="fishPreview" hidden><div id="fishCounts"></div>',
      '<div id="fishTable"><table><thead><tr><th>曲目</th><th>谱面</th><th>合并结果</th></tr></thead><tbody id="fishRows"></tbody></table><button id="fishMore" class="plain">显示更多</button></div>',
      '<p class="fishNote" id="fishNote"></p>',
      '<div class="fishActions"><button id="fishView" class="plain">查看合并后的 B50</button><button id="fishWrite" class="btn">备份并写回</button><button id="fishCopy" class="btn primary">另存新 cache</button></div>',
    '</div>'
  ].join('');
  document.body.appendChild(modal);
  let cached=null,records=null,merged=null,session='',canWrite=false,busy=false,rows=[],pos=0,pending='';
  const idle='只更新电脑上的 cache，不向水鱼上传成绩。';
  let bound='0';
  function showBinding(value){
    bound=value;
    $('fishBound').textContent=bound==='1'?'已绑定':bound==='0'?'未绑定':'请检查凭据';
    $('fishAccount').hidden=bound==='0';
    $('fishFetch').textContent=bound==='1'?'导入水鱼成绩':'用 Token 导入';
    if(!records)$('fishName').textContent=bound==='1'?'已保存 Token，下次导入会自动使用':'首次验证成功后自动保存在 Windows 凭据管理器';
  }
  showBinding('0');
  function tell(text,bad=false){
    $('fishInfo').textContent=text;
    $('fishInfo').classList.toggle('bad',bad);
  }
  function lock(b,text){
    busy=b;
    for(const button of modal.querySelectorAll('button'))button.disabled=b;
    if(text)tell(text);
  }
  function clearPreview(){
    $('fishPreview').hidden=true;
    $('fishRows').replaceChildren();
    $('fishCounts').replaceChildren();
    merged=null;pos=0;rows=[];
  }
  function more(){
    const frag=document.createDocumentFragment(), end=Math.min(pos+100,rows.length);
    while(pos<end){
      const entry=rows[pos++],tr=document.createElement('tr');
      tr.className=entry.status;
      for(const value of [entry.name,entry.level,entry.reason]){
        const td=document.createElement('td');
        td.textContent=value;
        tr.append(td);
      }
      frag.append(tr);
    }
    $('fishRows').append(frag);
    $('fishMore').hidden=pos===rows.length;
  }
  function recompute(repair=false){
    clearPreview();
    $('fishRepair').hidden=!cached||!!records;
    if(!cached || (!repair&&!records)){lock(false);tell(cached?'请选择水鱼成绩来源。旧版导入后成绩不显示或全是 F，可点「修复旧合并档」。':'请选择 AstroDX 的 cache。');return;}
    lock(true,'正在核对谱面和校验存档…');
    setTimeout(()=>{
      try{
        const r=repair?AstroMerge.repair(cached):AstroMerge.merge(cached,records,songLibrary),s=r.summary;
        merged=r.bytes;
        const order={changed:0,skip:1,kept:2};
        rows=r.rows.sort((a,b)=>order[a.status]-order[b.status]);
        more();
        $('fishTable').scrollTop=0;
        const counts=repair?[['修复通关状态',s.changed]]:[['补入',s.added],['提分',s.improved],['只升状态',s.statusOnly],['同分补充',s.tied],['保留',s.kept],['跳过',s.missing+s.invalid],['重复',s.repeats]];
        for(const [label,n] of counts){
          const item=document.createElement('span'),number=document.createElement('b');
          number.textContent=n;item.append(label,number);
          $('fishCounts').append(item);
        }
        if(repair){
          tell(merged?'已生成修复预览。请核对后另存到空文件夹，原存档保持不变。':'没有找到需要修复的通关状态。');
          $('fishNote').textContent='修复缺失的标记和旧版导入的 F。达成率满 80% 标为通关，其余标为未通关。分数和游玩次数保持不变。';
        }else{
          tell('读取 '+s.count+' 条水鱼成绩。'+(merged?'可更新 '+s.changed+' 张谱面，尚未写入原文件。':'没有需要写入的成绩。'));
          $('fishNote').textContent=(s.csv?'CSV 通常缺少 FC 和 AP 标记。':'')+'保留最高通关状态，不推算 FC、AP 或游玩次数。未匹配的谱面会跳过。';
        }
        $('fishWrite').hidden=repair||!canWrite||!merged;
        $('fishCopy').hidden=!merged;
        $('fishView').textContent=merged?(repair?'查看修复后的 B50':'查看合并后的 B50'):'查看本地 B50';
        $('fishPreview').hidden=false;
      }catch(e){tell(e.message,true)}
      finally{lock(false)}
    },30);
  }
  function unpack(encoded){
    const text=atob(encoded),out=new Uint8Array(text.length);
    for(let i=0;i<out.length;i++)out[i]=text.charCodeAt(i);
    return out;
  }
  function pack(bytes){
    const chunks=[];
    for(let i=0;i<bytes.length;i+=8192)chunks.push(String.fromCharCode(...bytes.subarray(i,i+8192)));
    return btoa(chunks.join(''));
  }
  const openEditor=mountEditor({host,$,pack,songLibrary:editorLibrary});
  mountSongQuery({$,openEditor,songLibrary:editorLibrary});
  function request(action){
    if(busy)return;
    pending=action;
    const message=action==='copy'||action==='write'?action+':'+session+':'+pack(merged):action;
    lock(true,action==='fish'||action==='rebind'?'正在读取水鱼个人成绩…':action==='cache'?'请选择存档文件…':action==='unbind'?'请确认解绑。':'正在准备保存…');
    host.postMessage(message);
  }
  host.addEventListener('message',event=>{
    if(typeof event.data==='string' && event.data.startsWith('binding:')){
      showBinding(event.data.slice(8));return;
    }
    if(!modal.open || !busy || typeof event.data!=='string')return;
    const data=event.data,action=pending;
    pending='';
    lock(false);
    if(data==='cancel'){tell('操作已取消。');return}
    const start=data.indexOf(':'),tag=data.slice(0,start),payload=data.slice(start+1);
    try{
      if(tag==='cache'){
        const [key,writable,name,encoded]=payload.split(':');
        cached=unpack(encoded);session=key;canWrite=writable==='1';
        $('cacheName').textContent=name+'  ·  '+Math.ceil(cached.length/1024)+' KB';
        recompute();
      }else if(tag==='fish'){
        records=unpack(payload);$('fishName').textContent='已读取水鱼完整成绩';
        recompute();
      }else if(tag==='removed'){
        clearPreview();records=null;$('fishRepair').hidden=!cached;showBinding('0');tell(payload);
      }else if(tag==='written'){
        $('fishWrite').hidden=true;$('fishCopy').hidden=true;
        cached=merged;merged=null;canWrite=false;session='';
        $('fishView').textContent='查看写入后的 B50';
        tell(payload);
      }else if(tag==='saved'||tag==='error'){
        if(tag==='error' && (action==='fish'||action==='cache'||action==='rebind')){
          clearPreview();
          if(action!=='cache'){records=null;showBinding(bound)}
          else{cached=null;session='';$('cacheName').textContent='请重新选择存档文件'}
          $('fishRepair').hidden=!cached||!!records;
        }
        tell(payload,tag==='error');
      }
    }catch(e){tell('读取失败，请重新选择文件。',true)}
  });
  let viewing=false;
  launchTop.onclick=launch.onclick=()=>{if(!viewing)tell(idle);viewing=false;modal.showModal()};
  $('fishClose').onclick=()=>modal.close();
  modal.oncancel=e=>{if(busy)e.preventDefault()};
  modal.onclose=()=>{
    if(viewing)return;
    clearPreview();session='';cached=records=null;canWrite=false;$('fishRepair').hidden=true;
    $('cacheName').textContent='选择电脑上的原始 cache 文件';
    showBinding(bound);
    host.postMessage('forget');
  };
  document.addEventListener('drop',e=>{if(modal.open){e.stopImmediatePropagation();e.preventDefault()}},true);
  $('pickCache').onclick=()=>request('cache');
  $('fishRepair').onclick=()=>recompute(true);
  $('fishFetch').onclick=()=>request('fish');
  $('fishRebind').onclick=()=>request('rebind');
  $('fishUnbind').onclick=()=>request('unbind');
  $('pickFish').onclick=()=>$('fishFile').click();
  $('fishFile').onchange=async event=>{
    const file=event.target.files[0];event.target.value='';
    if(!file)return;
    lock(true,'正在读取成绩文件…');
    clearPreview();
    try {
      if(!file.size||file.size>12582912)throw Error('请选择有效的水鱼成绩文件，最大 12 MB。');
      records=new Uint8Array(await file.arrayBuffer());
      $('fishName').textContent=file.name;
      recompute();
    }catch(e){records=null;$('fishRepair').hidden=!cached;$('fishName').textContent='请重新选择文件';lock(false);tell(e.message,true)}
  };
  $('fishMore').onclick=more;
  $('fishCopy').onclick=()=>request('copy');
  $('fishWrite').onclick=()=>request('write');
  $('fishView').onclick=()=>{
    const dt=new DataTransfer();
    dt.items.add(new File([merged||cached],'cache'));
    viewing=true;
    modal.close();
    $('file').files=dt.files;
    $('file').dispatchEvent(new Event('change'));
  };
})();
