const {test} = require('node:test');
const assert = require('node:assert/strict');
const z = require('node:zlib');
global.fflate = require('../ui/assets/fflate.js');
require('../ui/merge.js');
const library = require('../data/catalog.json');

const score = {song_id:837,title:'Altale',level_index:1,type:'SD',achievements:99.321,dxScore:691,fc:'fc'};
const chart = {clearType:3,achievementRate:99.5,dxScore:680,totalNotesCount:256,completePlays:2,clearedPlays:1};
function cache(stats) {
  const data = {version:4,level_metadata:{'000837 Altale':{title:'[SD] Altale',difficulties:[{id:3,hash:'long',stats}]}}};
  return z.deflateRawSync(Buffer.from(JSON.stringify(data).replace('"long"', '18446744073709551615')));
}
function run(src,records){
  return AstroMerge.merge(src,Buffer.from(JSON.stringify({records})),library);
}
function unpack(bytes){
  const text = z.inflateRawSync(bytes).toString();
  assert.ok(text.includes('"hash":18446744073709551615'));
  return JSON.parse(text).level_metadata['000837 Altale'].difficulties[0].stats;
}
test('higher local achievement retains whole record',()=>{
  assert.equal(run(cache(chart),[score]).bytes,null);
});
test('empty local record, duplicated inputs and idempotent reimport',()=>{
  const input=cache(Object.fromEntries(Object.keys(chart).map(key=>[key,0])));
  const result=run(input,[score,{...score,achievements:97}]);
  assert.equal(result.summary.added,1);
  assert.equal(result.summary.repeats,1);
  assert.deepEqual(unpack(result.bytes),{...chart,achievementRate:99.321,dxScore:691,completePlays:0,clearedPlays:0});
  assert.equal(run(result.bytes,[score]).bytes,null);
  assert.equal(unpack(input).achievementRate,0);
});
test('better score never lowers an existing badge or DX best',()=>{
  const result=run(cache(chart),[{...score,achievements:99.99,fc:'',dxScore:670}]);
  assert.deepEqual(unpack(result.bytes),{...chart,achievementRate:99.99});
});
test('equal achievement can improve the badge',()=>{
  const result=run(cache(chart),[{...score,achievements:99.5,fc:'fcp'}]);
  assert.deepEqual(unpack(result.bytes),{...chart,clearType:4,dxScore:691});
});
test('reject wrong type, song, difficulty and impossible DX',()=>{
  const miss=[{type:'DX'},{title:'Other'},{song_id:100},{level_index:2},{dxScore:1000}];
  assert.equal(run(cache(chart),miss.map(fields=>({...score,...fields}))).bytes,null);
});
test('CSV can import a new score without erasing a badge',()=>{
  const csv=Buffer.from('曲名,类别,难度,等级,定数,达成率,DX分数, DX Rating\nAltale,SD,Advanced,7,7.0,100.1234,710,150\n');
  const result=AstroMerge.merge(cache(chart),csv,library);
  assert.deepEqual(unpack(result.bytes),{...chart,achievementRate:100.1234,dxScore:710});
});
const empty={clearType:0,achievementRate:0,dxScore:0,totalNotesCount:0,completePlays:0,clearedPlays:0};
const unmarked={...chart,clearType:0,completePlays:0,clearedPlays:0};
test('plain imports use the 80% threshold without changing play counts',()=>{
  for(const fc of [undefined,'','none']){
    const records=[{...score,fc}];
    const first=run(cache(empty),records);
    assert.deepEqual(unpack(first.bytes),{...empty,achievementRate:99.321,dxScore:691,totalNotesCount:256,clearType:2});
    assert.equal(run(first.bytes,records).bytes,null);
  }
  const csv=Buffer.from('曲名,类别,难度,达成率,DX分数\nAltale,SD,Advanced,99.321,691\n');
  assert.equal(unpack(AstroMerge.merge(cache(empty),csv,library).bytes).clearType,2);
  for(const [achievements,flag] of [[0.1,1],[79.9999,1],[80,2],[101,2]]){
    assert.equal(unpack(run(cache(empty),[{...score,achievements,fc:''}]).bytes).clearType,flag);
  }
  assert.equal(run(cache(empty),[{...score,achievements:0}]).bytes,null);
});
test('equal reimport can restore the missing flag; existing higher scores stay untouched',()=>{
  const src=cache(unmarked);
  const r=run(src,[{...score,achievements:99.5,dxScore:680,fc:''}]);
  assert.equal(r.summary.statusOnly,1);
  assert.deepEqual(unpack(r.bytes),{...unmarked,clearType:2});
  assert.deepEqual(unpack(run(src,[score]).bytes),{...unmarked,clearType:3});
  for(const [fc,flag] of [['fc',3],['fcp',4],['ap',5],['app',6]]){
    assert.equal(unpack(run(cache(empty),[{...score,fc}]).bytes).clearType,flag);
  }
});
test('offline repair only patches missing played flags and is idempotent',()=>{
  for(const completePlays of [0,1]){
    const stats={...unmarked,completePlays,criticalCount:5,offset:36};
    const src=cache(stats), r=AstroMerge.repair(src);
    assert.equal(r.summary.changed,1);
    assert.deepEqual(unpack(r.bytes),{...stats,clearType:2});
    assert.deepEqual(unpack(src),stats);
    assert.equal(AstroMerge.repair(r.bytes).bytes,null);
  }
  for(const st of [empty,{...unmarked,achievementRate:102},{...unmarked,clearType:null},
    {...unmarked,clearType:1,completePlays:1}, ...[2,3,4,5,6].map(clearType=>({...unmarked,clearType}))]){
    assert.equal(AstroMerge.repair(cache(st)).bytes,null);
  }
});
test('repair skips unplayed and special charts and preserves source format',()=>{
  const data=JSON.parse(z.inflateRawSync(cache(unmarked)));
  const song=data.level_metadata['000837 Altale'];
  song.difficulties.push({id:4,stats:empty},{id:5,stats:unmarked,community:true});
  data.level_metadata['100837 Altale']={...song,utage:true};
  const input=Buffer.from(JSON.stringify(data));
  for(const [pack,read] of [[x=>x,x=>x],[z.deflateSync,z.inflateSync],[z.gzipSync,z.gunzipSync]]){
    const r=AstroMerge.repair(pack(input));
    assert.equal(r.summary.changed,1);
    assert.equal(Buffer.from(read(r.bytes)).toString(),input.toString().replace('"clearType":0','"clearType":2'));
  }
});
test('highest badge independent of achievement or import order',()=>{
  const badge={...score,achievements:99,fc:'app'},high={...score,achievements:100.8,fc:''};
  assert.deepEqual(unpack(run(cache(chart),[badge]).bytes),{...chart,clearType:6});
  for(const records of [[badge,high],[high,badge]]){
    const stats=unpack(run(cache(chart),records).bytes);
    assert.equal(stats.clearType,6);assert.equal(stats.achievementRate,100.8);
  }
  for(const [achievementRate,clearType] of [[70,1],[80,2],[99.999,2]]){
    const result=AstroMerge.repair(cache({...unmarked,achievementRate,clearType:1}));
    if(clearType===1)assert.equal(result.bytes,null);
    else assert.equal(unpack(result.bytes).clearType,2);
  }
});
