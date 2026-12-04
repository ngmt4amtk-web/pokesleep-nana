import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {daily,team,recommend,evaluate} from '../app/js/calc.js';
import {ingredientOptions} from '../app/js/ingredients.js';
const data=Object.fromEntries(await Promise.all(['pokemon','meta','ingredients','recipes','fields'].map(async n=>[n,JSON.parse(await readFile(new URL(`../app/data/${n}.json`,import.meta.url)))])));
const mon=(species,overrides={})=>({uid:species,species,level:10,nature:'',subskills:['','','','',''],ingredients:['','',''],skillLevel:1,...overrides});
const settings={island:'ワカクサ本島',potSize:57,genre:'カレー',randomFavorites:[]};
const finite=x=>{if(typeof x==='number')assert.ok(Number.isFinite(x));else if(x&&typeof x==='object')Object.values(x).forEach(finite);};

// 実データの未確定種・freq欠落・非有限値をすべて計算対象から外す。
const unknown=data.pokemon.filter(s=>!s.freq).map(s=>mon(s.nameJa,{subskills:['おてつだいボーナス','','','','']}));
assert.ok(unknown.length>=3);
for(const p of unknown)assert.equal(daily(p,data),null);
const known=mon('ライチュウ');
for(const freq of [undefined,0,-1,NaN,Infinity]){
 const changed={...data,pokemon:data.pokemon.map(s=>s.nameJa===known.species?{...s,freq}:s)};
 assert.equal(daily(known,changed),null);
 assert.deepEqual(recommend([known],changed,settings),[]);
}
assert.deepEqual(team([...unknown,known],data,settings),team([known],data,settings));
assert.deepEqual(recommend(unknown,data,settings),[]);
finite(team([...unknown,known],data,settings));
assert.equal(/Infinity|NaN/.test(JSON.stringify(team([...unknown,known],data,settings))),false);

// 進化しない種の -1 は最大所持数を減らさない。
assert.equal(daily(mon('カイロス'),data).carry,24);
assert.equal(daily(mon('ミュウ'),data).carry,26);

const mew=data.pokemon.find(p=>p.nameJa==='ミュウ');
const egg='とくせんエッグ';
for(const [index,count] of [2,4,6].entries()){
 const slot=index+1;
 assert.equal(ingredientOptions(mew,slot,data).find(item=>item.nameJa===egg)?.count,count);
 const ingredients=['','',''];ingredients[index]=egg;
 const result=daily(mon('ミュウ',{level:60,ingredients}),data);
 assert.ok(Math.abs(result.directIngredients[egg]/(result.normalHelpCount*result.ingRate)-count/3)<1e-9);
 assert.ok(!result.missing.includes(slot));
}
const fullMew=daily(mon('ミュウ',{level:60,ingredients:[egg,egg,egg]}),data);
assert.deepEqual(fullMew.missing,[]);
assert.ok(Math.abs(fullMew.directIngredients[egg]/(fullMew.normalHelpCount*fullMew.ingRate)-4)<1e-9);

// オールの基本きのみ2個を、同一データでberryと比較。
for(const name of ['ミュウ','ダークライ']){
 const p=mon(name), original=daily(p,data);
 const berryData={...data,pokemon:data.pokemon.map(s=>s.nameJa===name?{...s,specialty:'berry'}:s)};
 assert.equal(original.berries,daily(p,berryData).berries);
}

// ボーナス持ち12体を前に置き、強い13体目を落とさない。
const weak=Array.from({length:12},(_,i)=>mon('ピチュー',{uid:`weak-${i}`,level:10,subskills:['おてつだいボーナス','','','','']}));
const strong=mon('ライチュウ',{uid:'strong-13',level:100,nature:'いじっぱり',subskills:['きのみの数S','おてつだいスピードM','','','']});
const best=recommend([...weak,strong],data,settings);
assert.ok(best[0].arr.includes(strong));
assert.ok(best[0].t.total>team(weak.slice(0,5),data,settings).total);
assert.deepEqual(best[0].t,team(best[0].arr,data,settings));

// 上位12体を維持し、枠外のボーナス持ちは個体点順で4体まで。
const top=Array.from({length:12},(_,i)=>({...strong,uid:`top-${i}`}));
const bonus=Array.from({length:8},(_,i)=>mon('ピチュー',{uid:`bonus-${i}`,level:10+i,subskills:['おてつだいボーナス','','','','']}));
const allowed=new Set([...top,...bonus.slice(-4)]);
for(const result of recommend([...bonus,...top],data,settings))assert.ok(result.arr.every(p=>allowed.has(p)));

// ランダム島だけ今週のタイプを使い、固定島には波及させない。
const neutral=daily(known,data,settings.island,undefined,[]);
const favorite=daily(known,data,settings.island,undefined,['electric','grass','water']);
assert.equal(favorite.berryEnergy,neutral.berryEnergy*2);
assert.equal(team([known],data,{...settings,randomFavorites:['electric']}).berryEnergy,team([known],data,settings).berryEnergy*2);
assert.equal(daily(known,data,'シアンの砂浜',undefined,['electric']).favorite,false);
assert.equal(evaluate(mon('ピチュー'),data).decision,'送る候補');
console.log('unit_calc_v3: 未確定・所持数・オール・候補選定・今週のタイプ 全項目成功');
