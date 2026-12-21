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
