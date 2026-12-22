// Offline, byte-preserving merge for AstroDX v4. No requests or persistent storage here.
(function(global) {
  'use strict';
  const maxCache=32*1024*1024, maxScores=12*1024*1024;
  const names=['BASIC','ADVANCED','EXPERT','MASTER','Re:MASTER'];
  const badges=new Map([['',0],['none',0],['fc',3],['fcp',4],['fc+',4],['ap',5],['app',6],['ap+',6]]);
  const labels=['无','未通关','通关','FC','FC+','AP','AP+'];
  const clearFor=(score,badge=0)=>score>=80?Math.max(2,badge):score>0?1:0;
  // The official song with ID 11422 has exactly one ideographic space as its name.
  const norm=s=>s==='\u3000'?s:String(s??'').normalize('NFKC').trim().replace(/^\[(SD|DX)\]\s*/i,'').toLowerCase().replace(/\s+/g,'');
  const display=s=>s==='\u3000'?'空白曲名（11422）':String(s??'未知曲目').slice(0,100);
  const num=v=>typeof v==='number'?v:typeof v==='string' && /^\d+(?:\.\d+)?$/.test(v.trim())?Number(v):NaN;
  const fail=msg=>{throw Error(msg)};
  const textDecoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  function unpack(bytes) {
    if(!bytes.length || bytes.length>maxCache) fail('请选择有效的 cache，最大 32 MB。');
    const lib=global.fflate;
    const formats=bytes[0]===31&&bytes[1]===139?['gzip','deflate','json']:
      (bytes[0]&15)===8 && (bytes[0]*256+bytes[1])%31===0?['zlib','deflate','json']:['json','deflate'];
    for(const kind of formats) {
      let size=0;
      try {
        let raw=bytes;
        if(kind!=='json') {
          const chunks=[];
          const Inflate=({gzip:lib.Gunzip,deflate:lib.Inflate,zlib:lib.Unzlib})[kind];
          const decoder=new Inflate(block=>{
            size+=block.length;
            if(size>maxCache) throw RangeError();
            chunks.push(block);
          });
          for(let i=0;i<bytes.length;i+=4096)decoder.push(bytes.subarray(i,i+4096),i+4096>=bytes.length);
          raw=new Uint8Array(size);
          let pos=0;
          for(const c of chunks){raw.set(c,pos);pos+=c.length}
        }
        const source=textDecoder.decode(raw);
        const data=JSON.parse(source.replace(/^\uFEFF/,''));
        return {data,kind,source};
      } catch(_) { if(size>maxCache) fail('cache 解压后超过 32 MB。'); }
    }
    fail('无法读取这个文件。请使用 AstroDX 原始 cache。');
  }
  function pack(text,kind) {
    const bytes=new TextEncoder().encode(text);
    if(bytes.length>maxCache)fail('转换结果超过 32 MB。');
    if(kind==='json')return bytes;
    const lib=global.fflate;
    return ({deflate:lib.deflateSync,zlib:lib.zlibSync,gzip:lib.gzipSync})[kind](bytes,{level:6});
  }
  // JSON.stringify on the complete cache would round uint64 chart hashes.
  // Visit the already parsed object in source order and patch only known stats numbers.
  function rewrite(source,data,changes) {
    const token=/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}[\],:]/g;
    let from=0, edited=0;
    const chunks=[];
    function next(){const m=token.exec(source);if(!m)fail('缓存包含不完整的结构。');return m[0]}
    function walk(obj,t,depth) {
      if(depth>100)fail('缓存嵌套过深。');
      if(t==='{'){
        const fields=changes.get(obj);
        let k=next();
        if(k==='}')return;
        for(;;) {
          const key=k.includes('\\')?JSON.parse(k):k.slice(1,-1);
          if(next()!==':')fail('缓存字段无法定位。');
          const value=next();
          if(fields && Object.hasOwn(fields,key)) {
            if(typeof obj[key]!=='number'||Number(value)!==obj[key])fail('成绩格式不匹配。');
            chunks.push(source.slice(from,token.lastIndex-value.length),String(fields[key]));
            from=token.lastIndex;
            edited++;
          }else walk(obj[key],value,depth+1);
          if(next()==='}')return;
          k=next();
        }
      }else if(t==='['){
        let item=next(),i=0;
        if(item===']')return;
        for(;;) {
          walk(obj[i++],item,depth+1);
          if(next()===']')return;
          item=next();
        }
      }
    }
    walk(data,next(),0);
    let expected=0;
    for(const patch of changes.values())expected+=Object.keys(patch).length;
    if(!edited||edited!==expected)fail('写入校验失败，保留原文件。');
    chunks.push(source.slice(from));
    return chunks.join('');
  }
  function csvRows(text) {
    // 水鱼「导出乐谱」首列可能包含逗号或未转义的双引号。其余各列为固定格式。
    const lines=text.split(/\r\n|\n|\r/).filter(s=>s.trim());
    const headers=(lines.shift()||'').split(',').map(h=>h.trim().replace(/^"|"$/g,''));
    if(headers[0]!=='曲名'||!['类别','难度','达成率'].every(k=>headers.includes(k)))fail('请选择水鱼「导出乐谱」的 CSV 或完整成绩 JSON。');
    return lines.map(line=>{
      const fields=line.split(',');
      if(fields.length<headers.length)return {};
      const rest=fields.splice(-headers.length+1);
      const values=[fields.join(','),...rest].map(v=>(v==='\u3000'?v:v.trim()).replace(/^"(.*)"$/,'$1').replace(/""/g,'"'));
      const field=name=>values[headers.indexOf(name)];
      return {title:field('曲名'),type:field('类别'),level_label:field('难度'),
        achievements:field('达成率').replace(/%$/,''),dxScore:field('DX分数'),fc:field('FC')};
    });
  }
  function parseScores(input) {
    if(input.length>maxScores)fail('成绩文件超过 12 MB。');
    let text;
    try {text=textDecoder.decode(input).trim()}
    catch(_){text=new TextDecoder('gb18030',{fatal:true}).decode(input).trim()}
    let records,csv=false;
    if(/^[\[{]/.test(text)){
      let obj;
      try{obj=JSON.parse(text)}catch(_){fail('成绩 JSON 无法解析。')}
      const body=obj?.divingFish_records??obj?.data??obj;
      records=Array.isArray(body)?body:body?.records;
      if(!Array.isArray(records)&&body?.charts)fail('这是 B50 摘要，请使用水鱼完整成绩 records。');
    }else{records=csvRows(text);csv=true}
    if(!Array.isArray(records)||!records.length)fail('没有找到水鱼完整成绩。请先确认街机成绩已同步。');
    if(records.length>50000)fail('成绩条目超过 5 万条。');
    return {records,csv};
  }
  function index(data) {
    const levels=data?.level_metadata;
    if(data?.version!==4 || !levels || Array.isArray(levels) || typeof levels!=='object')
      fail('仅支持已核对的 AstroDX v4 格式 cache。请使用玩过歌曲的设备上的原始文件。');
    const byId=new Map(), byTitle=new Map();
    function add(map,key,item){if(map.has(key))map.set(key,null);else map.set(key,item)}
    for(const [folder,level] of Object.entries(levels)){
      const match=/^(\d{1,6})\s/.exec(folder.split(/[\\/]/).pop());
      const id=match?Number(match[1]):null;
      const tag=/^\s*\[(SD|DX)\]/i.exec(level?.title||'')?.[1].toUpperCase();
      if(!Array.isArray(level?.difficulties)||!level?.title||id>=20000||id===0||
        /^\s*(?:\[宴\]|【宴】|\[utage\]|\[X\](?=.+))/i.test(level.title)||
        level.community || level.utage || level.isCustom || level.isUtage ||
        level.tags?.some?.(tag=>/^(?:宴|utage)$/i.test(tag)))continue;
      const type=id?(id>=10000?'DX':'SD'):tag;
      if(!type || (tag && tag!==type))continue;
      const title=norm(level.title);
      const base=level.difficulties.some(d=>Number(d?.id)===1)?1:2;
      for(const diff of level.difficulties) {
        const i=Number(diff?.id)-base, stats=diff?.stats;
        if(!Number.isInteger(i)||i<0||i>4||!stats||typeof stats!=='object'||diff.community||diff.utage||diff.isCustom||diff.isUtage)continue;
        const entry={id,type,title,i,stats,name:display(level.title)};
        if(id)add(byId,id+'/'+i,entry);
        add(byTitle,[title,type,i].join('\0'),entry);
      }
    }
    if(!byId.size&&!byTitle.size)fail('找不到可匹配的舞萌谱面。请先在 AstroDX 中安装曲包并完成索引。');
    return {byId,byTitle};
  }
  function validStats(st) {
    return [st.achievementRate,st.dxScore,st.clearType,st.totalNotesCount,st.completePlays,st.clearedPlays]
      .every(v=>Number.isFinite(v)&&v>=0)&&st.achievementRate<=101&&Number.isInteger(st.clearType)&&st.clearType<=6;
  }
  function finish({source,kind,data},changes,rows,summary) {
    if(!changes.size)return {summary,rows,bytes:null};
    const result=rewrite(source,data,changes);
    const bytes=pack(result,kind);
    const check=unpack(bytes);
    if(check.source!==result||check.kind!==kind)fail('打包校验失败，未生成文件。');
    return {summary,rows,bytes};
  }
  // Offline, preview-only until the user saves a separate copy. No score file needed.
  function repair(cache) {
    const input=unpack(cache);
    const {byId,byTitle}=index(input.data);
    const changes=new Map(),rows=[];
    // A numbered chart must have an unambiguous ID. Use titles only for unnumbered charts.
    for(const entry of [...byId.values(), ...Array.from(byTitle.values()).filter(e=>e&&!e.id)]) {
      if(!entry)continue;
      const {stats:st,name,type,i}=entry;
      if(!validStats(st)||st.achievementRate<=0)continue;
      // v1.1 used 0, v1.1.1 used 1 for plain imports. Keep actual native failures.
      if(st.clearType!==0 && !(st.clearType===1 && !st.completePlays && !st.clearedPlays))continue;
      const clearType=clearFor(st.achievementRate);
      if(clearType<=st.clearType)continue;
      changes.set(st,{clearType});
      rows.push({name,level:type+' '+names[i],status:'changed',
        reason:st.achievementRate.toFixed(4)+'% · '+labels[st.clearType]+' → '+labels[clearType]});
    }
    return finish(input,changes,rows,{changed:changes.size,kind:input.kind});
  }
  function merge(cache,scoreFile,library={}) {
    const input=unpack(cache);
    const {kind,data}=input;
    const {byId,byTitle}=index(data);
    const {records,csv}=parseScores(scoreFile);
    const winners=new Map(),changes=new Map(),rows=[];
    let missing=0, invalid=0, repeats=0, kept=0, added=0, improved=0, tied=0, statusOnly=0;
    function report(row,reason) {
      rows.push({name:display(row?.title),level:String(row?.level_label??row?.level_index??'').slice(0,20),status:'skip',reason});
    }
    for(const row of records) {
      if(!row||typeof row!=='object'){invalid++;report(row,'格式无效');continue}
      const i=row.level_index==null ? names.findIndex(n=>n.toUpperCase()===String(row.level_label).toUpperCase()):num(row.level_index);
      const title=norm(row.title);
      const id=row.song_id==null?null:num(row.song_id);
      const type=String(row.type??(id?(id>=10000?'DX':'SD'):'')).toUpperCase();
      const score=num(row.achievements);
      const dx=row.dxScore??row.dx_score;
      const dxScore=dx==null||dx===''?0:num(dx);
      const badge=badges.get(String(row.fc??'').trim().toLowerCase());
      if(!Number.isInteger(i)||i<0||i>4||!['DX','SD'].includes(type)||typeof row.title!=='string'||!title||
        (id!==null&&(!Number.isSafeInteger(id)||id<=0||id>=20000))||
        !(score>0&&score<=101)||badge===undefined||!Number.isSafeInteger(dxScore)||dxScore<0||dxScore>60000) {
        invalid++;report(row,'无效、未游玩或特殊谱面');continue;
      }
      const titleMatch=byTitle.get([title,type,i].join('\0'));
      let entry=titleMatch;
      if(id && byId.has(id+'/'+i)) entry=byId.get(id+'/'+i);
      if(!entry||entry.type!==type||entry.title!==title||(id&&entry.id&&id!==entry.id)||
         (title==='\u3000'&&entry.id!==11422)){
        missing++;report(row,'曲目、类型或难度未唯一匹配');continue;
      }
      const st=entry.stats;
      if(!validStats(st)){
        invalid++;report(row,'本地成绩格式不兼容');continue;
      }
      const info=library[entry.id??id];
      const known=info&&norm(info[0])===title?info[1][i]:0;
      const notes=st.totalNotesCount||known||0;
      if((known&&st.totalNotesCount&&known!==st.totalNotesCount)||(notes&&dxScore>notes*3)){
        missing++;report(row,'物量或 DX 分数与谱面不符');continue;
      }
      const prev=winners.get(st);
      if(prev)repeats++;
      // Best combo and highest achievement may come from different plays.
      const status=Math.max(prev?.badge??0,clearFor(score,badge));
      const bestDx=!prev||score>prev.score?dxScore:score===prev.score?Math.max(prev.dx,dxScore):prev.dx;
      winners.set(st,{name:display(row.title),level:type+' '+names[i],notes,
        score:Math.max(score,prev?.score??0),dx:bestDx,badge:status});
    }
    for(const [st,best] of winners) {
      const local=st.achievementRate;
      const patch={};
      const raise=(key,v)=>{if(v>st[key])patch[key]=v};
      raise('achievementRate',best.score);
      if(local<=best.score)raise('dxScore',best.dx);
      const legacy=st.clearType===0||(st.clearType===1&&!st.completePlays&&!st.clearedPlays);
      raise('clearType',Math.max(best.badge,legacy?clearFor(local):0));
      if(!Object.keys(patch).length){kept++;rows.push({...best,status:'kept',reason:'已保留本地最佳'});continue}
      if(local<=best.score && best.notes && !st.totalNotesCount)patch.totalNotesCount=best.notes;
      changes.set(st,patch);
      const onlyStatus=Object.keys(patch).length===1&&patch.clearType!==undefined;
      if(!local)added++;
      else if(best.score>local)improved++;
      else if(onlyStatus)statusOnly++;
      else tied++;
      const action=!local?'水鱼补入':best.score>local?'水鱼更高':onlyStatus?'只升通关状态':'同分补充';
      rows.push({...best,status:'changed',reason: action+' · '+Object.entries(patch).map(([k,v])=>{
        const label=({achievementRate:'达成率',dxScore:'DX',clearType:'标记',totalNotesCount:'物量'})[k];
        const show=n=>k==='clearType'?labels[n]:k==='achievementRate'?n.toFixed(4)+'%':String(n);
        return label+' '+show(st[k])+' → '+show(v);
      }).join(' · ')});
    }
    const summary={count:records.length,changed:changes.size,added,improved,tied,statusOnly,kept,missing,invalid,repeats,csv,kind};
    return finish(input,changes,rows,summary);
  }
  // Keep the source snapshot intact. Selections point to specific difficulty objects,
  // even when two chart folders have the same name or song ID.
  function openEditor(cache,library={}) {
    const input=unpack(cache),data=input.data;
    if(data?.version!==4||!data.level_metadata||Array.isArray(data.level_metadata)||typeof data.level_metadata!=='object')
      fail('请选择 AstroDX v4 的 cache。');
    const charts=[],pending=new Map(),history=[];
    for(const [folder,level] of Object.entries(data.level_metadata)){
      if(!Array.isArray(level?.difficulties))continue;
      const code=folder.split(/[\\/]/).pop().match(/^(\d{1,6})\s/)?.[1]||'';
      const info=library[Number(code)];
      const start=level.difficulties.some(d=>Number(d?.id)===1)?1:2;
      const name=display(level.title||folder),artist=String(level.artist??'');
      const lookup=global.songSearch?.index(name,code,folder,artist);
      for(const diff of level.difficulties){
        const st=diff?.stats,i=Number(diff?.id)-start;
        if(!st||!validStats(st)||!Number.isSafeInteger(i)||i<0)continue;
        const known=i<5&&info&&norm(info[0])===norm(level.title)&&!level.isCustom&&!diff.isCustom?info[1]?.[i]:0;
        const notes=st.totalNotesCount||known||0;
        const max=Number.isSafeInteger(notes)&&notes>0?3*notes:0;
        const value=String(diff.constant??diff.value??'').trim();
        const constant=/^\d{1,2}(?:\.\d+)?$/.test(value)?Number(value):null;
        charts.push({key:charts.length,name,artist,folder,code,lookup,level:names[i]||(i===5?'宴':'其他'),value,constant,max,
          search:norm(folder+' '+name+' '+Number(code)),original:st});
      }
    }
    if(!charts.length)fail('存档里没有可编辑的谱面。');
    function current(row){return pending.get(row.key)??row.original}
    function filter({query='',level='',min='',max='',played=''}={}) {
      const lo=min===''?0:num(min),hi=max===''?Infinity:num(max),q=norm(query);
      if(!(lo>=0&&hi>=lo))fail('请检查定数范围，下限不能超过上限。');
      return charts.filter(row=>(!q||(row.lookup?global.songSearch.match(row.lookup,q,row.level):row.search.includes(q)))&&(!level||row.level===level)&&
        ((min===''&&max==='')||(row.constant!==null&&row.constant>=lo&&row.constant<=hi))&&
        (!played||(played==='changed'?pending.has(row.key):(current(row).achievementRate>0)===(played==='yes'))));
    }
    let last=null;
    function preview(keys,{achievement='',dx='',mode='points',status=''}={}){
      last=null;
      const ac=String(achievement).trim(),ds=String(dx).trim(),pct=mode==='percent';
      if(!ac&&!ds&&!status)fail('请至少填写一项要修改的内容。');
      if(ac&&(!/^\d+(?:\.\d{1,4})?$/.test(ac)||!(+ac>0&&+ac<=101)))fail('达成率须大于 0 且不超过 101，最多 4 位小数。');
      if(ds&&(pct?(!/^\d+(?:\.\d{1,4})?$/.test(ds)||+ds>100):(!/^\d+$/.test(ds)||!Number.isSafeInteger(+ds))))
        fail(pct?'DX 比例须在 0–100 之间。':'DX 分须为非负整数。');
      if(status&&!/^[2-6]$/.test(String(status)))fail('无效的通关状态。');
      if(!['points','percent'].includes(mode))fail('无效的 DX 模式。');
      const entries=[],skipped=[];
      for(const key of new Set(keys)){
        const row=charts[key];
        if(!row||key!==row.key)fail('谱面选择无效，请重新选择。');
        const before=current(row),score=ac?+ac:before.achievementRate;
        const skip=reason=>skipped.push({row,reason});
        if(!score){skip('未游玩，需同时填写达成率');continue}
        if(status&&score<80){skip('低于 80% 不能设为通关');continue}
        const after={...before,achievementRate:score};
        if(ds){
          if(!row.max&&(+ds||pct)){skip('物量未知，无法验证 DX 上限');continue}
          const points=pct?Math.floor(row.max*Math.round(+ds*10000)/1000000):+ds;
          if(points>row.max){skip('DX 分超过上限 '+row.max);continue}
          after.dxScore=points;
          if(!after.totalNotesCount&&row.max)after.totalNotesCount=row.max/3;
        }
        if(ac||status)after.clearType=score<80?1:Math.max(before.clearType,clearFor(score,+status));
        if(!after.clearType)after.clearType=clearFor(score);
        if(Object.keys(after).some(k=>after[k]!==before[k]))entries.push({row,before,after});
      }
      last={entries,skipped};
      return last;
    }
    function stage(row,stats){
      if(Object.keys(stats).every(k=>stats[k]===row.original[k]))pending.delete(row.key);
      else pending.set(row.key,stats);
    }
    function apply(plan){
      if(!plan||plan!==last||!plan.entries.length)fail('预览已过期，请重新预览。');
      for(const {row,after} of plan.entries)stage(row,after);
      history.push(plan.entries.map(({row,before})=>({row,before})));
      last=null;
    }
    function undo(){
      last=null;
      for(const {row,before} of history.pop()||[])stage(row,before);
    }
    function toBytes(){
      const changes=new Map();
      for(const [key,after] of pending){
        const st=charts[key].original,patch={};
        for(const k of ['achievementRate','dxScore','clearType','totalNotesCount'])if(st[k]!==after[k])patch[k]=after[k];
        changes.set(st,patch);
      }
      return finish(input,changes,[],{}).bytes;
    }
    return {filter,current,preview,apply,undo,toBytes,get count(){return pending.size},get canUndo(){return history.length>0}};
  }
  global.AstroMerge={merge,repair,openEditor,labels};
})(globalThis);
