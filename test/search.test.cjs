const {test}=require('node:test');
const assert=require('node:assert/strict');
const z=require('node:zlib');
global.fflate=require('../ui/assets/fflate.js');
require('../ui/search.js');
require('../ui/merge.js');
require('../ui/scores.js');
global.songSearch=SongSearch.create(require('../data/aliases.json'));
const library={...require('../data/editor-notes.json'),...require('../data/catalog.json')};
const raw=levels=>z.deflateRawSync(Buffer.from(JSON.stringify({version:4,level_metadata:levels})));
function song(title,level=5,achievementRate=99,clearType=2){
  return {title,difficulties:[{id:level,value:'14.4',stats:{clearType,achievementRate,
    dxScore:0,totalNotesCount:0,completePlays:0,clearedPlays:0}}]};
}
const bytes=raw({
  '000779 怒槌':song('[SD] 怒槌'),
  '000834 PANDORA PARADOXXX':{title:'PANDORA PARADOXXX',difficulties:[
    ...song('',5,0,0).difficulties,...song('',6,101,6).difficulties]},
  '011746 Divide et impera!':song('Divide et impera!'),
  '000799 QZKago Requiem':song('QZKago Requiem'),
  '000456 Glorious Crown':song('Glorious Crown'),
  '100456 special':song('[蔵] Glorious Crown',7)
});
test('same normalized name, alias, difficulty prefix and base or DX ID in search and editor',()=>{
  const {groups,editable}=songSearch.catalogue(bytes,library);
  const editor=AstroMerge.openEditor(bytes,library);
  assert.equal(editable,true);
  for(const [query,code] of [['怒锤',779],['IKAZUCHI',779],['皇冠',456],['分而治之',11746],
      ['打 架２',11746],['1746',11746],['011746',11746],['白潘',834]]){
    assert.deepEqual(songSearch.search(groups,query).map(r=>+r.song.code),[code]);
    assert.deepEqual(editor.filter({query}).map(r=>+r.code),[code]);
  }
  const white=songSearch.search(groups,'白潘')[0];
  assert.equal(white.focus,'Re:MASTER');
  assert.equal(white.song.rows.length,2);
  assert.equal(white.song.rows[0].achievement,0);
  assert.equal(white.song.rows[1].status,'AP+');
  assert.equal(white.song.rows[1].rating,Best50.points(14.4,101,'AP+'));
  assert.equal(editor.filter({query:'白潘'})[0].level,'Re:MASTER');
  assert.equal(editor.filter({query:'怒锤',level:'EXPERT'}).length,0);
});
test('do not merge shared aliases, duplicate names, SD/DX or custom chart folders',()=>{
  const {groups}=songSearch.catalogue(bytes,library);
  assert.deepEqual(songSearch.search(groups,'猫娘打架').map(r=>+r.song.code).sort((a,b)=>a-b),[799,11746]);
  const songs=SongSearch.create([[1,'Song',['同名']],[2,'Song',['另一个']]]);
  assert.equal(songs.index('Song','').aliases.length,0);
  assert.equal(songs.index('Unrelated','1').aliases.length,0);
  assert.equal(songs.index('[DX] Song','10001').aliases[0].name,'同名');
  assert.equal(songs.index('Song','100001').aliases.length,0);
  const both=songs.catalogue(raw({'000001 a':song('[SD] Song'),'010001 b':song('[DX] Song')}),{});
  assert.deepEqual(songs.search(both.groups,'同名').map(r=>r.song.type),['SD','DX']);
});
test('query sees all installed charts including unplayed and scores outside top 50',()=>{
  const levels=Object.fromEntries(Array.from({length:54},(_,n)=>['local '+n,song('Test '+n)]));
  levels['000779 怒槌']=song('[SD] 怒槌',5,82);
  const {groups}=songSearch.catalogue(raw(levels),library);
  assert.equal(groups.length,55);
  assert.equal(songSearch.search(groups,'怒锤')[0].song.rows[0].achievement,82);
  assert.equal(songSearch.search(groups,'missing song').length,0);
  assert.equal(songSearch.catalogue(raw({a:song('Nothing',5,0,0)}),{}).groups[0].rows[0].rating,null);
});
test('read-only record JSON and B50 reuse the input without affecting file contents',async()=>{
  const data=Buffer.from(JSON.stringify({records:[{song_id:11746,title:'Divide et impera!',type:'DX',level_index:3,
      achievements:100.125,ds:14.8,dxScore:3456,fc:'fc'}]}));
  const b=await Best50.readFile(new File([data],'scores.json'));
  assert.equal(b.localSource.name,'scores.json');
  assert.deepEqual(Buffer.from(b.localSource.bytes),data);
  assert.equal(JSON.stringify(b).includes('localSource'),false);
  const {groups,editable}=songSearch.catalogue(b.localSource.bytes,library);
  assert.equal(editable,false);
  const detail=songSearch.search(groups,'打架2')[0].song.rows[0];
  assert.equal(detail.status,'FC');assert.equal(detail.max,3675);
});
