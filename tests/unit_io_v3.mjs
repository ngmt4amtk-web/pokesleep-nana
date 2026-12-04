import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {importJSON,importCSV,parseCSV,exportNitoyonCSV,validDate,normalize} from '../app/js/io.js';
const read=async name=>JSON.parse(await readFile(new URL(name,import.meta.url),'utf8'));
const data=Object.fromEntries(await Promise.all(['pokemon','meta','ingredients','fields'].map(async n=>[n,await read(`../app/data/${n}.json`)])));
const sample=await read('../app/samples/sample.json');
const empty=()=>({...structuredClone(sample),pokemon:[],logs:[]});
const incoming=(pokemon,logs=[])=>({...structuredClone(sample),pokemon,logs});
const mon=()=>structuredClone(sample.pokemon[0]);
assert.equal(validDate('2026-02-30'),false);assert.equal(validDate('2024-02-29'),true);assert.equal(validDate('2025-02-29'),false);assert.equal(validDate('0000-01-01'),false);
// Reject unsafe types and impossible values, validate every enum and reference.
const bad=mon();Object.assign(bad,{nickname:3,level:'<img src=x onerror=alert(1)>',nature:'偽物',subskills:['偽物'],ingredients:['偽物'],skillLevel:8,shiny:'true',caughtAt:'2026-02-30',island:'偽物',memo:{html:'x'},decision:'偽物',status:'偽物'});
const dirty=incoming([bad,{...mon(),uid:bad.uid}], [{uid:bad.uid,date:'2026-02-30',island:1,sleepType:'偽物',score:101,memo:false,caught:[bad.uid,'missing',3]}]);
dirty.settings={island:4,potSize:-1,genre:'偽物',lastBackupAt:'2026-02-30T00:00:00Z',randomFavorites:['electric','electric','fake']};
const cleaned=importJSON(dirty,data,empty(),'replace');const fixed=cleaned.state.pokemon[0];
for(const key of ['nickname','level','nature','skillLevel','shiny','caughtAt','island','memo','decision','status'])assert.equal(fixed[key],'',key);
assert.deepEqual(fixed.subskills,['','','','','']);assert.deepEqual(fixed.ingredients,['','','']);
assert.equal(new Set([...cleaned.state.pokemon,...cleaned.state.logs].map(x=>x.uid)).size,3);
assert.deepEqual(cleaned.state.logs[0].caught,[fixed.uid]);assert.equal(cleaned.state.logs[0].date,'');assert.equal(cleaned.state.logs[0].score,null);
assert.equal(cleaned.state.settings.lastBackupAt,null);assert.deepEqual(cleaned.state.settings.randomFavorites,['electric']);assert.ok(cleaned.warnings.length>=20);assert.ok(cleaned.warnings.some(w=>w.includes('参照は最初の子へ紐付け')));
for(const level of [0,101,1.5,null,{},true])assert.equal(importJSON(incoming([{...mon(),level}]),data,empty(),'replace').state.pokemon[0].level,'');
for(const skillLevel of [0,8,1.5,'7',true])assert.equal(importJSON(incoming([{...mon(),skillLevel}]),data,empty(),'replace').state.pokemon[0].skillLevel,'');
// Same UID + same full content skips. Same UID + different content survives and updates references.
const base=incoming([mon()]);assert.equal(importJSON(base,data,base).added,0);
const changed={...mon(),memo:'別の子'};const collision=importJSON(incoming([changed],[{...sample.logs[0],caught:[changed.uid]}]),data,base);
assert.equal(collision.added,1);assert.notEqual(collision.state.pokemon[1].uid,changed.uid);assert.deepEqual(collision.state.logs[0].caught,[collision.state.pokemon[1].uid]);
// Different UID + identity fields equal skips, even if bookkeeping differs.
assert.equal(importJSON(incoming([{...mon(),uid:'different',nickname:'別名',memo:'メモ',status:'送った',decision:'育成',island:'ワカクサ本島'}]),data,base).added,0);
for(const patch of [{shiny:true},{skillLevel:2},{level:11},{caughtAt:'2026-11-02'},{nature:'がんばりや'},{subskills:['','','','','']},{ingredients:['','','']}])assert.equal(importJSON(incoming([{...mon(),uid:'different',...patch}]),data,base).added,1,JSON.stringify(patch));
// Log identity includes its caught children; UID collisions do not overwrite existing logs.
const withLog=incoming([mon()],[{...sample.logs[0],caught:[mon().uid]}]);
assert.equal(importJSON({...withLog,logs:withLog.logs.map(l=>({...l,uid:'another',memo:'other'}))},data,withLog).logsAdded,0);
assert.equal(importJSON({...withLog,logs:withLog.logs.map(l=>({...l,date:'2026-11-03'}))},data,withLog).logsAdded,1);
// Zero readable individuals must never mutate either replace or add.
for(const mode of ['add','replace']){
 const result=importCSV('ポケモン\n未知の子',data,withLog,mode);assert.equal(result.state,withLog);assert.equal(result.unchanged,true);assert.ok(result.warnings.includes('読めた子が0体でした。何も変えていません'));
 const json=importJSON(incoming([{...mon(),species:'未知'}]),data,withLog,mode);assert.equal(json.state,withLog);
}
const csv='\uFEFFポケモン,メモ,捕まえた日,評価,スキルレベル\r\n\r\nピカチュウ,"一行目\r\n二行目",2026-02-30,ｷｰﾌﾟ,8\r\n\r\n不明,,,,';
const rows=parseCSV(csv);assert.deepEqual(rows.map(r=>r.line),[1,3,6]);
const csvResult=importCSV(csv,data,empty());assert.equal(csvResult.state.pokemon[0].caughtAt,'');assert.equal(csvResult.state.pokemon[0].decision,'キープ');assert.equal(csvResult.state.pokemon[0].skillLevel,'');assert.ok(csvResult.warnings.some(w=>w.startsWith('3行目 捕まえた日')));assert.ok(csvResult.warnings.some(w=>w.startsWith('6行目 ポケモン')));
// Compare export headings with the upstream BoxImporter translation mapping, without executing TS.
const importer=await readFile(new URL('../materials/nitoyon_src_util_Formatter_BoxImporter.ts',import.meta.url),'utf8');
const translations={...await read('../materials/nitoyon_src_i18n_ja_common.json'),...await read('../materials/nitoyon_src_i18n_ja_data.json'),...await read('../materials/nitoyon_src_i18n_ja_IvCalc.json')};
const translatedKeys=[...importer.matchAll(/labelToField\.set\(normalizeKey\(t\("([^"]+)"(?:, \{ n: (\d) \})?\)\), "([^"]+)"\);/g)];
const recognized=new Set(translatedKeys.map(m=>normalize((translations[m[1]]||m[1]).replace('{{n}}',m[2]||''))));
for(const lv of [10,25,50,70,80])recognized.add(normalize('Lv'+lv));
const names=(await read('../materials/nitoyon_src_i18n_ja_pokemons.json')).pokemons;
const roster=incoming(data.pokemon.map((s,i)=>({...mon(),uid:'m'+i,species:s.nameJa})));
const exported=parseCSV(exportNitoyonCSV(roster,data));assert.ok(exported[0].includes('まっしろミント'));
for(const header of exported[0])assert.ok(recognized.has(normalize(header)),`BoxImporter does not recognize ${header}`);
for(let i=0;i<data.pokemon.length;i++){assert.equal(exported[i+1][1],names[data.pokemon[i].key]||data.pokemon[i].key);if(data.pokemon[i].skillKey==='Versatile')assert.equal(exported[i+1][7],'');}
assert.deepEqual(importJSON(sample,data,empty(),'replace').state,sample);
console.log('unit_io_v3: 型・範囲・参照・衝突・0体保護・CSV物理行・にとよん見出し 全成功');
