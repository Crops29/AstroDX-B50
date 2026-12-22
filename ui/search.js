// Song IDs are shared for search only. Each score stays bound to its original folder.
(function(root){
  'use strict';
  const clean=s=>String(s??'').normalize('NFKC').trim().replace(/^\[(?:SD|DX)\]\s*/i,'').toLowerCase().replace(/\s+/g,'');
  const color={绿:'BASIC',黄:'ADVANCED',红:'EXPERT',紫:'MASTER',白:'Re:MASTER'};
  function create(rows){
    const byId=new Map(),byTitle=new Map();
    for(const [id,title,aliases] of rows){
      const key=clean(title);
      if(!key)continue;
      const song={id,key,aliases:aliases.map(name=>({name,key:clean(name)}))};
      byId.set(id,song);
      byTitle.set(key,byTitle.has(key)?null:song);
    }
    function identify(name,code){
      const id=Number(code),title=clean(name);
      if(!id)return byTitle.get(title)||null;
      const song=byId.get(id>10000&&id<20000?id-10000:id);
      return song?.key===title?song:null;
    }
    function index(name,code,folder='',artist=''){
      const song=identify(name,code);
      const fields=[clean(name),clean(folder),clean(artist)].filter(Boolean);
      const ids=code?[String(code),String(Number(code))]:[];
      if(song&&!ids.includes(String(song.id)))ids.push(String(song.id));
      return {title:clean(name),fields,ids,aliases:song?.aliases||[]};
    }
    function match(entry,q,level){
      if(!q)return {score:6};
      if(entry.title===q||entry.ids.includes(q))return {score:0};
      const exact=entry.aliases.find(a=>a.key===q);
      if(exact)return {score:1,alias:exact.name};
      if(entry.title.startsWith(q))return {score:2};
      if(entry.fields.some(k=>k.includes(q))||entry.ids.some(k=>k.includes(q)))return {score:3};
      const partial=entry.aliases.find(a=>a.key.includes(q));
      if(partial)return {score:4,alias:partial.name};
      const target=color[q[0]];
      if(target&&q.length>1&&(!level||target===level)){
        const term=q.slice(1),alias=entry.aliases.find(a=>a.key===term);
        if(entry.title===term||alias)return {score:1,alias:alias?.name,focus:target};
      }
      return null;
    }
    function search(groups,query){
      const q=clean(query),hits=[];
      for(const song of groups){
        const hit=match(song.entry,q);
        if(!hit||hit.focus&&!song.rows.some(r=>r.level===hit.focus))continue;
        hits.push({song,...hit});
      }
      return hits.sort((a,b)=>a.score-b.score||b.song.best-a.song.best);
    }
    function catalogue(bytes,library){
      const data=root.Best50.parseBytes(bytes,root.fflate);
      const editable=data.version===4&&!!data.level_metadata;
      const groups=new Map();
      function add(folder,title,artist,code,type,chart){
        let song=groups.get(folder);
        if(!song){
          const entry=index(title,code,folder,artist);
          song={folder,title:title.replace(/^\[(SD|DX)\]\s*/i,''),artist,code,type,entry,best:0,rows:[]};
          groups.set(folder,song);
        }
        song.best=Math.max(song.best,chart.achievement);
        song.rows.push(chart);
      }
      if(editable){
        for(const row of root.AstroMerge.openEditor(bytes,library).filter()){
          const st=row.original;
          const achievement=Math.round(st.achievementRate*10000)/10000;
          const status=root.AstroMerge.labels[st.clearType];
          const special=['宴','其他'].includes(row.level)||Number(row.code)>=20000;
          const type=special?row.level:(row.code?(+row.code>=10000?'DX':'SD'):row.name.match(/^\[(SD|DX)\]/i)?.[1]||'本地');
          const ds=row.constant!=null&&row.constant>0&&row.constant<=15&&!special&&/^\d+\.\d$/.test(row.value)?row.constant:null;
          add(row.folder,row.name,row.artist,row.code,type,{
            level:row.level,value:row.value,achievement,status,dx:st.dxScore,max:row.max,plays:st.completePlays,
            rating:achievement&&ds?root.Best50.points(ds,achievement,status):null,
            grade:achievement?root.Best50.gradeOf(achievement):null
          });
        }
      }else{
        const results=root.Best50.calculate(data);
        for(const r of results.allCharts){
          const code=String(r.chart_id).match(/^(?:music-)?(\d+)$/)?.[1]||'';
          const info=library[+code];
          const notes=r.totalNotes||(info&&clean(info[0])===clean(r.title)?info[1]?.[root.Best50.difficulties.indexOf(r.difficulty)]:0);
          add(JSON.stringify([r.chart_id,r.type,r.title]),r.title,r.artist,code,r.type||'本地',{
            level:root.Best50.labels[r.difficulty],value:r.constant.toFixed(1),achievement:r.achievement,
            status:r.marks[0]||(r.achievement>=80?'通关':'未通关'),dx:r.dx_score,max:notes?3*notes:0,
            plays:r.plays,rating:r.rating,grade:r.grade
          });
        }
      }
      if(!groups.size)throw Error('找不到谱面，请检查 cache 或成绩 JSON。');
      const order=[...Object.values(root.Best50.labels),'宴','其他'];
      for(const group of groups.values())group.rows.sort((a,b)=>order.indexOf(a.level)-order.indexOf(b.level));
      return {editable,groups:[...groups.values()]};
    }
    return {index,match,search,catalogue};
  }
  root.SongSearch={create,clean};
})(globalThis);
