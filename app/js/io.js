// 入出力は通信を行わず、この端末の中で処理します。
export const normalize = s => String(s ?? '').normalize('NFKC').replace(/\s+/g, '').replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60)).toLowerCase();
const uid = () => globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const copy = x => JSON.parse(JSON.stringify(x));
export function parseCSV(text) {
  const rows=[]; let row=[], field='', quoted=false;
  text=String(text).replace(/^\uFEFF/, '');
  for(let i=0;i<text.length;i++) { const c=text[i];
    if(quoted) { if(c==='"' && text[i+1]==='"'){field+='"';i++;} else if(c==='"') quoted=false; else field+=c; }
    else if(c==='"' && field==='') quoted=true;
    else if(c===','){row.push(field);field='';}
    else if(c==='\n' || c==='\r'){if(c==='\r' && text[i+1]==='\n') i++;row.push(field);rows.push(row);row=[];field='';}
    else field+=c;
  }
  if(quoted) throw new Error('CSV の引用符が閉じられていません。');
  if(field || row.length){row.push(field);rows.push(row);}
  return rows.filter(r=>r.some(x=>x.trim()));
}
const aliases={
 'おてスピS':'おてつだいスピードS','おてスピM':'おてつだいスピードM','食材確率S':'食材確率アップS','食材確率M':'食材確率アップM',
 'スキル確率S':'スキル確率アップS','スキル確率M':'スキル確率アップM','スキルLvS':'スキルレベルアップS','スキルLvM':'スキルレベルアップM',
 '所持数S':'最大所持数アップS','所持数M':'最大所持数アップM','所持数L':'最大所持数アップL','おてボ':'おてつだいボーナス',
 'げんき回復B':'げんき回復ボーナス','かけらB':'ゆめのかけらボーナス','リサーチEXP':'リサーチEXPボーナス','睡眠EXP':'睡眠EXPボーナス','きのみS':'きのみの数S'
};
function canonical(value, options, alias={}) { const key=normalize(value); if(!key) return ''; const aliased=Object.entries(alias).find(([k])=>normalize(k)===key)?.[1] || value; return options.find(x=>normalize(x)===normalize(aliased)) || ''; }
const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s+'T00:00:00'));
const fingerprint = p => JSON.stringify([p.species,p.nickname,p.level,p.nature,p.subskills,p.ingredients,p.caughtAt,p.island]);
function merge(current, incoming, mode) {
 if(mode==='replace') return copy(incoming);
 const result=copy(current), ids=new Set(result.pokemon.map(p=>p.uid)), fps=new Set(result.pokemon.map(fingerprint));
 const mapping=new Map();
 for(const p of incoming.pokemon) { const match=result.pokemon.find(x=>x.uid===p.uid || fingerprint(x)===fingerprint(p)); if(match){mapping.set(p.uid,match.uid);continue;} result.pokemon.push(copy(p)); ids.add(p.uid);fps.add(fingerprint(p));mapping.set(p.uid,p.uid); }
 for(const log of incoming.logs) { const existing=result.logs.find(x=>x.uid===log.uid || (x.date===log.date && x.island===log.island)); const caught=(log.caught||[]).map(id=>mapping.get(id)||id); if(existing) existing.caught=[...new Set([...(existing.caught||[]),...caught])]; else result.logs.push({...copy(log),caught}); }
 return result;
}
export function importCSV(text,data,state,mode='add') {
 const rows=parseCSV(text); if(!rows.length) throw new Error('CSV が空です。');
 const headers=rows[0].map(normalize); const get=(row,...names)=>{const i=names.map(normalize).map(n=>headers.indexOf(n)).find(i=>i>=0);return i===undefined?'':String(row[i]||'').trim();};
 if(!headers.includes(normalize('ポケモン'))) throw new Error('CSV の見出しに「ポケモン」がありません。');
 const incoming={...copy(state),pokemon:[],logs:[]}, warnings=[];
 for(let n=1;n<rows.length;n++) {const row=rows[n];const read=(...a)=>get(row,...a); const warn=(label,v)=>{if(v) warnings.push(`${n+1}行目 ${label}「${v}」`);};
 const speciesText=read('ポケモン'), species=canonical(speciesText,data.pokemon.map(x=>x.nameJa)); if(!species){warn('ポケモン',speciesText||'空欄');continue;}
 const mon=data.pokemon.find(x=>x.nameJa===species); const natText=read('せいかく','性格'), nature=canonical(natText,data.meta.natures.map(x=>x.nameJa));if(natText&&!nature)warn('せいかく',natText);
 const subs=[10,25,50,70,80].map((lv,i)=>{let v=read(`サブスキル${i+1}`,`Lv${lv}`);let x=canonical(v,data.meta.subskills.map(x=>x.nameJa),aliases);if(v&&!x)warn(`サブスキル${i+1}`,v);return x;});
 const ingredients=[1,2,3].map(i=>{let v=read(`食材${i}`,`食材 ${i}`), x=canonical(v,mon.ingredients.filter(q=>q[`c${i}`]!=null).map(q=>q.nameJa));if(v&&!x)warn(`食材${i}`,v);return x;});
 let date=read('捕まえた日');if(date&&!validDate(date)){warn('捕まえた日',date);date='';} const islandText=read('島');const island=canonical(islandText,data.fields.map(x=>x.nameJa));if(islandText&&!island)warn('島',islandText);
 const shinyText=read('色違い'); const shiny=['1','はい','○','〇','true'].map(normalize).includes(normalize(shinyText)); if(shinyText&&!shiny&&!['0','イイエ','false'].map(normalize).includes(normalize(shinyText))) warn('色違い',shinyText);
 let dec=read('評価');if(!['育成','キープ','送る',''].includes(dec)){warn('評価',dec);dec='';}
 const numeric=(v,def,min,max,label)=>{if(!v)return def;let x=Number(v.normalize('NFKC'));if(!Number.isInteger(x)||x<min||x>max){warn(label,v);return def;}return x;};
 const p={uid:uid(),species,nickname:read('ニックネーム'),level:numeric(read('レベル'),10,1,100,'レベル'),nature,subskills:subs,ingredients,skillLevel:numeric(read('スキルレベル'),1,1,10,'スキルレベル'),shiny,caughtAt:date,island,memo:read('メモ'),decision:dec||'auto',status:'手持ち'}; incoming.pokemon.push(p);
 if(date&&island){let log=incoming.logs.find(x=>x.date===date&&x.island===island);if(!log){log={uid:uid(),date,island,sleepType:'',score:null,memo:'',caught:[]};incoming.logs.push(log);}log.caught.push(p.uid);}
 }
 const result=merge(state,incoming,mode); return {state:result,added:mode==='replace'?result.pokemon.length:result.pokemon.length-state.pokemon.length,logsAdded:mode==='replace'?result.logs.length:result.logs.length-state.logs.length,warnings};
}
export function importJSON(text,data,state,mode='add') {
 let obj;try{obj=typeof text==='string'?JSON.parse(text):copy(text);}catch{throw new Error('JSON を読めません。ファイルの中身を確かめてください。');}
 if(!obj || obj.app!=='pokesleep-nana') throw new Error('この手帳の JSON ではありません。');
 if(obj.version!==1) throw new Error('この JSON の版には対応していません。');
 if(!obj.settings || typeof obj.settings!=='object' || !Array.isArray(obj.pokemon) || !Array.isArray(obj.logs) || obj.pokemon.some(p=>!p || typeof p.uid!=='string'||typeof p.species!=='string'||!Array.isArray(p.subskills)||p.subskills.length!==5||!Array.isArray(p.ingredients)||p.ingredients.length!==3)||obj.logs.some(l=>!l||typeof l.uid!=='string'||!Array.isArray(l.caught))) throw new Error('JSON の形が違います。手帳から書き出したファイルを選んでください。');
 const result=merge(state,obj,mode);return {state:result,added:mode==='replace'?result.pokemon.length:result.pokemon.length-state.pokemon.length,logsAdded:mode==='replace'?result.logs.length:result.logs.length-state.logs.length,warnings:[]};
}
const csvCell = v => '"'+String(v??'').replace(/"/g,'""')+'"';
export function exportNitoyonCSV(state,data) {
 const rows=[['ニックネーム','ポケモン','レベル','スキルレベル','食材1','食材2','食材3','メインスキル','せいかく','せいかく無補正','Lv10','Lv25','Lv50','Lv70','Lv80','一緒に眠った時間','色違い','お気に入り']];
 for(const p of state.pokemon){let mon=data.pokemon.find(x=>x.nameJa===p.species);rows.push([p.nickname,p.species,p.level,p.skillLevel,...p.ingredients,mon?.skillJa||'',p.nature,'0',...p.subskills,'0',p.shiny?'1':'0','']);}return rows.map(r=>r.map(csvCell).join(',')).join('\r\n');
}
