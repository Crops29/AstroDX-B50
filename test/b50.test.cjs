const {test} = require('node:test');
const assert = require('node:assert/strict');
const z = require('node:zlib');
global.window = global;
global.fflate = require('../ui/assets/fflate.js');
require('../ui/scores.js');
require('../ui/catalog.js');
require('../ui/jackets.js');

test('Deflate, gzip, zlib and plain native cache with four-decimal scoring',async()=>{
  const song={title:'Credits',difficulties:[{id:5,value:'14.6',stats:{achievementRate:100.510812,dxScore:1947,totalNotesCount:733}}]};
  const bytes=Buffer.from(JSON.stringify({level_metadata:{'000689 Credits':song}}));
  for(const raw of [bytes,z.deflateRawSync(bytes),z.gzipSync(bytes),z.deflateSync(bytes)]){
    const r=await Best50.readFile(new File([raw],'cache'));
    assert.equal(r.total,328);assert.equal(r.charts[0].achievement,100.5108);
    assert.equal(r.charts[0].difficulty,'master');assert.equal(r.sss,1);
  }
});
test('Top 50 across versions, distinct difficulty, no duplicate, special or missing-constant rows',()=>{
  const row={title:'Test',difficulty:'master',achievement:100.5,constant:14.8,chart_id:'song'};
  const result=Best50.calculate({rating:{charts:[row,{...row,achievement:99},{...row,difficulty:'expert'},
    {...row,chart_id:'x',utage:true},{...row,chart_id:'y',community:true},{...row,chart_id:'z',constant:null}]}});
  assert.equal(result.charts.length,2);assert.equal(result.missing,1);assert.equal(result.excluded,2);
  const many=Best50.calculate(Array.from({length:74},(_,i)=>({...row,chart_id:String(i),constant:7+i/10})));
  assert.equal(many.eligible,74);assert.equal(many.charts.length,50);
  assert.equal(many.charts[0].chart_id,'73');assert.equal(many.charts.at(-1).chart_id,'24');
  assert.equal(Best50.points(14.7,101),Best50.points(14.7,100.5));
  assert.equal(Best50.points(14.7,100.4999),319);
});
test('Malformed data and integer-only or plus notation do not invent constants',async()=>{
  await assert.rejects(Best50.readFile(new File(['corrupted'],'cache')));
  for(const value of ['14','14+']){
    const v=Best50.calculate({level_metadata:{abc:{title:'Song',difficulties:[{id:5,value,stats:{achievementRate:100}}]}}});
    assert.equal(v.missing,1);assert.equal(v.total,0);
  }
});
test('DXRating cover ID, local names and Diving-Fish zero padding',()=>{
  const s={title:'VIIIbit Explorer',chart_id:'music-11235'};
  assert.equal(Jackets.dxId(s),'dsng_njdya5k3yr');
  assert(Jackets.localNames(s).includes('1235'));assert(Jackets.localNames(s).includes('11235'));
  assert.equal(Jackets.fishId(10038),'00038');assert.equal(Jackets.fishId(11000),'01000');
  assert.equal(Jackets.fishId(11235),'11235');
  assert.equal(Jackets.dxId({...s,title:'Unknown custom track'}),null);
});

test('Combo boards use all plays and rank the best qualifying play per chart independently',()=>{
  const base={title:'Test',difficulty:'master',achievement:100.5,constant:14.8};
  const rows=Array.from({length:55},(_,i)=>({...base,chart_id:'regular'+i}));
  const play={...base,chart_id:'repeat',constant:13.4};
  const data=Best50.calculate([...rows, {...play,achievement:100.6}, {...play,achievement:100.3,fc:'fc'},
    {...play,achievement:100.2,fc:'fcp'}, {...play,achievement:100.1,fc:'ap'},
    {...play,achievement:100,fc:'ap'}, {...play,chart_id:'plus',fc:'app'}]);
  assert.equal(data.charts.length,50);
  assert(!data.charts.some(c=>c.chart_id==='repeat'));
  for(const [key,score] of [['fc50',100.3],['fcp50',100.2],['ap50',100.1]]){
    const board=data.comboBoards[key];
    assert.equal(board.charts.length,2);
    assert.equal(board.charts[0].marks[0],'AP+');
    assert.equal(board.charts[1].achievement,score);
    assert.equal(board.total,board.oldRating+board.latestRating);
  }
  for(const board of Object.values(Best50.calculate(rows.map(r=>({...r,apPlus:true}))).comboBoards)){
    assert.equal(board.eligible,55);
    assert.equal(board.charts.length,50);
    assert.equal(board.charts.at(-1).rank,50);
  }
});
test('Native clear types, judgment fallback, missing fields and JSON combo flags',()=>{
  const native=Best50.calculate({level_metadata:Object.fromEntries([1,2,3,4,5,6].map(clearType=>
    ['song'+clearType,{title:'Song '+clearType,difficulties:[{id:5,value:'13.2',stats:{achievementRate:100,clearType}}]}]))});
  const counts=data=>['fc50','fcp50','ap50'].map(k=>data.comboBoards[k].charts.length);
  assert.deepEqual(counts(native),[4,3,2]);
  const row={title:'Test',difficulty:'master',achievement:101,constant:12.3};
  assert.deepEqual(counts(Best50.calculate([row])),[0,0,0]);
  const stats={goodCount:0,greatCount:0,perfectCount:5,criticalCount:20,totalNotesCount:25};
  const flags=[{fc:true},{fcPlus:true},{marks:['AP+']},{stats},{stats:{...stats,totalNotesCount:26}},
    {stats:{...stats,clearType:1}},{marks:['FS+']},{stats:{...stats,perfectCount:null}}];
  assert.deepEqual(counts(Best50.calculate(flags.map((x,i)=>({...row,...x,chart_id:'x'+i})))),[4,3,2]);
});

test('Pandora preview fills all boards with max DX and keeps normal import deduplication',()=>{
  const data=Best50.pandoraSample();
  for(const b of [data, ...Object.values(data.comboBoards)]){
    assert.equal(b.total,16900);
    assert.equal(b.charts.length,50);
    assert(b.charts.every((r,i)=>r.chart_id==='music-834' && r.rank===i+1 &&
      r.difficulty==='remaster' && r.achievement===101 && r.marks[0]==='AP+' &&
      r.dx_score===4026 && r.dx_score===3*r.totalNotes));
  }
  assert.equal(Best50.selectRange(data,15,15).charts.length,50);
  assert.equal(Best50.calculate(data.allCharts).charts.length,1);
});

test('AP and AP+ gain exactly one point before deduplication, cutoff and range totals',()=>{
  const row={title:'Test',difficulty:'master',constant:15,achievement:101};
  for (const mark of [undefined,'fc','fcp','ap','app','AP+']) {
    assert.equal(Best50.points(15,101,mark),['ap','app','AP+'].includes(mark) ? 338 : 337);
  }
  const ordinary=Array.from({length:50},(_,i)=>({...row,chart_id:'n'+i,fc:'fcp'}));
  const result=Best50.calculate([...ordinary,{...row,chart_id:'last',achievement:100.5,fc:'ap'},
    {...row,chart_id:'n1',marks:['AP+','AP'],achievement:100.6}]);
  assert.deepEqual(result.charts.slice(0,2).map(r=>[r.chart_id,r.rating]),[['n1',338],['last',338]]);
  assert.equal(result.total,50*337+2);
  assert.equal(result.oldRating+result.latestRating,result.total);
  assert.equal(result.comboBoards.ap50.total,676);
  assert.equal(Best50.selectRange(result,15,15).totalRating,51*337+2);
  const native=Best50.calculate({level_metadata:{chart:{title:'Test',difficulties:[
    {id:5,value:'15.0',stats:{achievementRate:101,clearType:5}}]}}});
  assert.equal(native.total,338);
});
