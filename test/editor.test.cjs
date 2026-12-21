const {test}=require('node:test');
const assert=require('node:assert/strict');
const z=require('node:zlib');
global.fflate=require('../ui/assets/fflate.js');
require('../ui/merge.js');
require('../ui/scores.js');
const stats={clearType:3,achievementRate:97.1,dxScore:270,totalNotesCount:100,completePlays:2,clearedPlays:1,criticalCount:80};
const empty={clearType:0,achievementRate:0,dxScore:0,totalNotesCount:0,completePlays:0,clearedPlays:0,criticalCount:0};
const diff=(value,stats,id=5)=>({id,value,stats,hash:'big'});
function fixture(){
  const levels={
    '000011 Example':{title:'[SD] Example',difficulties:[diff('14.2',stats),diff('14.2',stats,6)]},
    '010011 Example':{title:'[DX] Example',difficulties:[diff('14.4',{...stats,totalNotesCount:200})]},
    '000012 New':{title:'New',difficulties:[diff('13.7',empty)]},
    'Other':{title:'Other',difficulties:[diff('14+',empty)]}
  };
  const json=JSON.stringify({version:4,level_metadata:levels}).replaceAll('"big"','18123456789123456789');
  return z.deflateRawSync(Buffer.from(json));
}
const start=()=>AstroMerge.openEditor(fixture(),{12:['New',[1,2,3,400]]});
test('single edit remains local to one difficulty, precise numbers, preserved hashes, undo',()=>{
  const editor=start();
  const [row]=editor.filter({level:'MASTER',query:'000011'});
  const change=editor.preview([row.key],{achievement:'100.1234',dx:'300'});
  assert.equal(editor.toBytes(),null);
  editor.apply(change);
  assert.throws(()=>editor.apply(change));
  const text=z.inflateRawSync(fixture()).toString();
  assert.equal(z.inflateRawSync(editor.toBytes()).toString(),text.replace('"achievementRate":97.1,"dxScore":270','"achievementRate":100.1234,"dxScore":300'));
  assert.equal(editor.count,1);
  editor.undo();assert.equal(editor.toBytes(),null);
});
test('batch filters, DX cap, ratio, and rolling back sequential edits',()=>{
  const e=start();
  const keys=e.filter({query:'example',level:'MASTER',min:'14.2',max:'14.4',played:'yes'}).map(x=>x.key);
  assert.equal(keys.length,2);
  assert.throws(()=>e.filter({min:15,max:14}));
  const first=e.preview(keys,{dx:'500',achievement:'99'});
  assert.equal(first.entries.length,1);assert.equal(first.skipped.length,1);
  e.apply(first);
  const second=e.preview(keys,{dx:'83.69',mode:'percent',status:'5'});
  assert.deepEqual(second.entries.map(r=>r.after.dxScore),[251,502]);
  e.apply(second);
  assert.equal(e.count,2);
  assert.deepEqual(e.filter({played:'changed'}).map(r=>e.current(r).clearType),[5,5]);
  e.undo();assert.equal(e.count,1);
  e.undo();assert.equal(e.toBytes(),null);
});
test('validates inputs, handles unknown chart limit, 80% boundary and unplayed charts',()=>{
  const e=start(),keys=e.filter({played:'no'}).map(x=>x.key);
  for(const entry of [{},{achievement:'0'},{achievement:'101.01'},{achievement:'93.00001'},{dx:'1.2'},{dx:'-1'},{mode:'percent',dx:'101'}]){
    assert.throws(()=>e.preview(keys,entry));
  }
  assert.equal(e.preview(keys,{dx:'11'}).skipped.length,2);
  const p=e.preview(keys,{achievement:'80',dx:'1200'});
  assert.equal(p.skipped.length,1);assert.equal(p.entries[0].after.clearType,2);
  assert.equal(p.entries[0].after.totalNotesCount,400);
  e.apply(p);
  e.apply(e.preview(keys,{achievement:'0.1424'}));
  const data=JSON.parse(z.inflateRawSync(e.toBytes()));
  for(const key of ['000012 New','Other']){
    const st=data.level_metadata[key].difficulties[0].stats;
    assert.equal(st.clearType,1);assert.equal(st.achievementRate,0.1424);assert.equal(st.completePlays,0);
  }
  assert(Best50.calculate(data).allCharts.some(x=>x.achievement===0.1424));
});
