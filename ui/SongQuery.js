// Read the full local file, independent of the current board and online cover loading.
function mountSongQuery({$,openEditor,songLibrary}){
  const launch=document.createElement('button');
  launch.id='songOpen';launch.className='btn';launch.type='button';
  launch.innerHTML='<svg><use href="#search"/></svg>单曲查询';
  $('fishStart').append(launch);
  const top=launch.cloneNode(true);
  top.id='songTop';$('export').before(top);
  const dialog=document.createElement('dialog');
  dialog.id='songDialog';dialog.setAttribute('aria-labelledby','songTitle');
  dialog.innerHTML=[
    '<div class="editHead"><h2 id="songTitle">单曲查询</h2><span id="songFile"></span>',
    '<button class="btn" id="songPick"><svg><use href="#folder"/></svg>选择文件</button>',
    '<input type="file" hidden id="songInput"><button class="plain" id="songClose" aria-label="关闭"><svg><use href="#close"/></svg></button></div>',
    '<p id="songNotice" role="status"></p>',
    '<div id="songBody" hidden><section id="songBrowser">',
    '<label class="songSearch"><svg><use href="#search"/></svg><input id="songSearch" type="search" placeholder="曲名、别名或编号" aria-label="曲名、别名或编号" autocomplete="off"></label>',
    '<div id="songTotal" aria-live="polite"></div><div id="songList"></div></section>',
    '<section id="songPane"><div id="songEmpty"><svg><use href="#disc"/></svg><b>选择一首歌查看成绩</b><span>也可以试试「皇冠」「打架2」或「白潘」</span></div>',
    '<div id="songDetail" hidden><div id="songIdentity"></div>',
    '<div class="songTable"><table><thead><tr><th>难度 · 定数</th><th>达成率</th><th>DX 分</th><th>状态</th><th>Rating</th></tr></thead><tbody id="songScores"></tbody></table></div>',
    '<div id="songActions" hidden><button id="songBatch" class="btn">批量编辑</button>',
    '<button id="songEdit" class="btn primary"><svg><use href="#pencil"/></svg>编辑本曲</button></div>',
    '<p id="songReadonly" hidden>当前文件只支持查询。要编辑成绩，请选择 AstroDX v4 的 cache。</p>',
    '</div></section></div>'
  ].join('');
  document.body.appendChild(dialog);
  let source=null,book=null,hits=[],current=null,offset=0,seq=0;
  function el(tag,cls,text){
    const item=document.createElement(tag);
    if(cls)item.className=cls;
    if(text!=null)item.textContent=text;
    return item;
  }
  function notice(message='',bad=false){
    $('songNotice').textContent=message;
    $('songNotice').hidden=!message;
    $('songNotice').classList.toggle('bad',bad);
  }
  function deselect(){
    current=null;
    $('songDetail').hidden=$('songActions').hidden=true;
    $('songEmpty').hidden=false;
    $('songIdentity').replaceChildren();
    $('songScores').replaceChildren();
  }
  function clear(){
    seq++;book=source=null;hits=[];deselect();
    $('songBody').hidden=true;
    $('songFile').textContent=$('songSearch').value='';
    $('songList').replaceChildren();
    $('songPick').disabled=false;
  }
  document.addEventListener('board-source',e=>{clear();source=e.detail});
  function show(hit){
    current=hit;
    const {song,focus}=hit;
    $('songEmpty').hidden=true;
    $('songDetail').hidden=false;
    for(const button of $('songList').querySelectorAll('[data-row]')){
      button.setAttribute('aria-pressed',String(hits[+button.dataset.row]===hit));
    }
    const identity=$('songIdentity'),meta=el('div','songMeta');
    const title=el('h3','',song.title);
    title.title=song.folder;
    const badge=el('span','songType',song.type);
    const sub=el('div','songSub');
    sub.append(badge,el('span','',song.code?'ID '+song.code:'本地谱面'));
    meta.append(sub,title);
    if(song.artist)meta.append(el('div','songArtist',song.artist));
    if(hit.alias)meta.append(el('div','songMatched','匹配别名 · '+hit.alias));
    const chartId='music-'+Number(song.code);
    const cover=source.cover?.(chartId)||jacketFiles[Jackets.dxId({title:song.title,chart_id:chartId})];
    const art=el('div','songArt');
    if(cover){
      const img=el('img');img.src=cover;img.alt='';art.append(img);
    }else art.innerHTML='<svg><use href="#disc"/></svg>';
    identity.replaceChildren(art,meta);
    const scores=$('songScores');
    scores.replaceChildren();
    for(const row of song.rows){
      const tr=scores.insertRow();
      if(row.level===focus)tr.className='focusChart';
      const label=el('span','songLevel',row.level);
      label.dataset.level=row.level;
      const level=tr.insertCell();
      level.append(label,el('b','songConstant',row.value||'—'));
      if(!(row.achievement>0)){
        const blank=tr.insertCell();blank.colSpan=4;blank.className='songUnplayed';
        blank.textContent='未游玩';continue;
      }
      const ac=tr.insertCell();
      ac.append(el('b','',row.achievement.toFixed(4)+'%'),el('small','songGrade',row.grade));
      tr.insertCell().textContent=row.dx==null?'—':String(row.dx)+(row.max?' / '+row.max:'');
      const status=tr.insertCell();status.textContent=row.status;
      if(row.status.startsWith('AP')||row.status.startsWith('FC'))status.className='songCombo';
      tr.insertCell().textContent=row.rating??'—';
    }
    $('songActions').hidden=!book.editable;$('songReadonly').hidden=book.editable;
  }
  function more(){
    const list=$('songList');
    $('songMore')?.remove();
    const end=Math.min(offset+60,hits.length);
    while(offset<end){
      const hit=hits[offset],song=hit.song;
      const button=el('button','songHit');
      button.type='button';button.dataset.row=String(offset++);
      button.setAttribute('aria-pressed','false');
      const name=el('b','',song.title);name.title=song.title;
      const id=[song.type,song.code,hit.alias||song.artist].filter(Boolean).join(' · ');
      button.append(name,el('span','',id));
      button.onclick=()=>show(hit);
      list.append(button);
    }
    if(offset<hits.length){
      const next=el('button','plain','显示更多');next.id='songMore';next.onclick=more;list.append(next);
    }
  }
  function search(keep){
    deselect();offset=0;
    const list=$('songList');list.replaceChildren();list.scrollTop=0;
    hits=songSearch.search(book.groups,$('songSearch').value);
    $('songTotal').textContent=hits.length?'找到 '+hits.length+' 个曲目版本':'没有匹配结果，试试其他别名或编号';
    const found=keep&&hits.find(hit=>hit.song.folder===keep);
    if(found){hits.splice(hits.indexOf(found),1);hits.unshift(found)}
    more();
    if(found)show(found);
  }
  function load(next,keep){
    const catalogue=songSearch.catalogue(next.bytes,songLibrary);
    source=next;book=catalogue;
    $('songFile').textContent=source.name;
    $('songBody').hidden=false;
    if(!keep)$('songSearch').value='';
    search(keep);notice();
    $('songSearch').focus();
  }
  function edit(batch){
    if(!current||!book.editable)return;
    const song=current.song;
    try{
      openEditor(source,batch?null:song,bytes=>{
        load({bytes,name:'已另存的 cache 副本',cover:source.cover},song.folder);
        notice('当前显示已另存的副本。原存档和已导入的榜单保持不变。');
      });
    }catch(e){notice(e.message,true)}
  }
  $('songEdit').onclick=()=>edit(false);$('songBatch').onclick=()=>edit(true);
  $('songSearch').oninput=()=>search();
  $('songSearch').onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&hits.length){e.preventDefault();show(hits[0])}
  };
  $('songInput').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file)return;
    const id=++seq;
    $('songPick').disabled=true;
    $('songBody').hidden=true;
    notice('正在读取本地谱面…');
    try{
      if(file.size>32*1024*1024)throw Error('请选择不超过 32 MB 的 cache 或成绩 JSON。');
      const bytes=new Uint8Array(await file.arrayBuffer());
      if(seq===id)load({bytes,name:file.name});
    }catch(err){
      if(seq===id){clear();notice(err.message,true)}
    }finally{if(seq===id)$('songPick').disabled=false}
  };
  $('songPick').onclick=()=>$('songInput').click();
  $('songClose').onclick=()=>dialog.close();
  document.addEventListener('drop',e=>{if(dialog.open){e.stopImmediatePropagation();e.preventDefault()}},true);
  launch.onclick=top.onclick=()=>{
    dialog.showModal();
    if(source){
      try{if(!book)load(source);else $('songSearch').focus()}
      catch(err){clear();notice(err.message,true)}
    }else{
      notice('选择 AstroDX 的 cache 或成绩 JSON 即可查询，无需先生成 B50。');
      $('songInput').click();
    }
  };
}
