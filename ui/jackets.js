/* Title cross-check avoids misidentifying nonstandard chart packs. */
(function (root) {
  const norm=text=>String(text).normalize('NFKC').toLowerCase().replace(/[\s\u200b]/gu,'');
  const byId=new Map(),byTitle=new Map();
  for(const [key,title,numbers] of root.jacketIndex){
    const k=norm(title);
    if(!byTitle.has(k))byTitle.set(k,[]);
    byTitle.get(k).push(key);
    for(const n of numbers)byId.set(n,[key,k]);
  }
  delete root.jacketIndex;
  function songId(row) {
    const match=/^music-(\d{1,5})$/.exec(row.chart_id);
    const id=Number(match?.[1]);
    return id>0 && id<20000 ? id : null;
  }
  function dxId(row) {
    const k=norm(row.title), entry=byId.get(songId(row));
    if(entry && entry[1]===k)return entry[0];
    const ids=byTitle.get(k);
    return ids?.length===1?ids[0]:null;
  }
  function fishId(id) {
    return String(id>10000&&id<=11000?id-10000:id).padStart(5,'0');
  }
  function urls(row) {
    const dx=dxId(row), n=songId(row);
    const candidates=[];
    if(dx)candidates.push(['DXRating','https://shama.dxrating.net/images/cover/v3/'+dx+'.jpg']);
    if(n && n%10000)candidates.push(['落雪','https://assets2.lxns.net/maimai/jacket/'+n%10000+'.png']);
    return candidates;
  }
  function localNames(row) {
    const n=songId(row),dx=dxId(row);
    return [...new Set([dx,...(n?[String(n),String(n%10000),fishId(n),String(n%10000).padStart(5,'0'),String(n).padStart(6,'0')]:[])].filter(Boolean))];
  }
  root.Jackets={dxId,songId,urls,fishId,localNames};
})(globalThis);
