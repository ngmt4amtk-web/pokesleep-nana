#!/usr/bin/env python3
import json,re,html,math
from pathlib import Path
from datetime import datetime
P=Path(__file__).resolve().parent.parent; M=P/'materials'; D=P/'app/data'; D.mkdir(parents=True,exist_ok=True)
def read(n): return (M/n).read_text()
def js(n): return json.loads(read(n))
def save(n,x):
 p=D/n
 p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
notes=[]
d=js('nitoyon_src_i18n_ja_data.json'); pok=js('nitoyon_src_i18n_ja_pokemons.json')['pokemons']; skills=js('nitoyon_src_i18n_ja_skills.json')['skills']; areas=js('nitoyon_src_i18n_ja_common.json')['area']
berries=dict(zip(d['types'],['キーのみ','ヒメリのみ','オレンのみ','ウブのみ','ドリのみ','チーゴのみ','クラボのみ','カゴのみ','フィラのみ','シーヤのみ','マゴのみ','ラムのみ','オボンのみ','ブリーのみ','ヤチェのみ','ウイのみ','ベリブのみ','モモンのみ']))
# Correspondence between nitoyon keys and nerolis English ingredient names.
english=dict(zip(['leek','mushroom','egg','potato','apple','herb','sausage','milk','honey','oil','ginger','tomato','cacao','tail','soy','corn','coffee','pumpkin','avocado','nuts'],['Leek','Mushroom','Egg','Potato','Apple','Herb','Sausage','Milk','Honey','Oil','Ginger','Tomato','Cacao','Tail','Soybean','Corn','Coffee','Pumpkin','Avocado','Nut']))
s=read('nerolis_common_src_types_ingredient_ingredients.ts'); constants=dict(re.findall(r'const (\w+_VALUE) = (\d+);',s)); entries={}
for const,body in re.findall(r'export const (\w+): Ingredient = createIngredient\(\{(.*?)\}\);',s,re.S):
 name=re.search(r"name: '([^']+)'",body).group(1); v=re.search(r'value: ([\w]+)',body).group(1); entries[name]=(const,int(constants.get(v,v)))
ing=[]; constkey={}
for k,name in d['ingredients'].items():
 v=entries.get(english[k]); ing.append(dict(key=k,nameJa=name,value=v[1] if v else None))
 if v: constkey[v[0]]=k
 else: notes.append('食材値未対応: '+k)
values={x['key']:x['value'] for x in ing}; save('ingredients.json',ing)
ps=[]
name_counts={}
for p in js('nitoyon_src_data_pokemon.json'):
 k=p['name']; name=pok.get(k); typ=p['type']
 if not name:
  base, sep, form=k.partition(' (')
  label=pok.get(base,base)
  name=f'{label}（{form.removesuffix(")")}・データ未確定）' if sep else f'{label}（データ未確定）'
 name=name.replace(' (','（').replace(')','）')
 count=name_counts[name]=name_counts.get(name,0)+1
 if count>1:
  name=f'{name[:-1]}{count}）' if name.endswith('）') else f'{name}（{count}）'
 item=dict(key=k,id=p['id'],nameJa=name,type=typ,typeJa=d['types'][typ],berryJa=berries[typ],specialty={'Berries':'berry','Ingredients':'ingredient','Skills':'skill','All':'all'}[p['specialty']],skillKey=p['skill'],skillJa=skills.get(p['skill'],{}).get('name',p['skill']),freq=p['frequency'],ingRate=p['ingRate'],skillRate=p['skillRate'],carryLimit=p['carryLimit'],evolutionCount=p['evolutionCount'],isFullyEvolved=p['isFullyEvolved'],ingredients=[])
 for n in ('ing1','ing2','ing3'):
  if p.get(n) and p[n]['name'] != 'unknown':
   a=p[n]; item['ingredients'].append(dict(key=a['name'],nameJa=d['ingredients'].get(a['name'],a['name']),**{c:a.get(c) for c in ('c1','c2','c3')}))
 if 'mythIng' in p: item['mythIng']=p['mythIng']
 ps.append(item)
assert len({p['key'] for p in ps})==len(ps)
assert len({p['nameJa'] for p in ps})==len(ps)
save('pokemon.json',ps)
# The wiki's recipe list has one table per genre, in curry/salad/dessert order.
w=read('wiki_レシピ一覧.html'); tables=re.findall(r'<table\b.*?</table>',w,re.S); wiki={}
genre_tables=[t for t in tables if '料理名' in t and '食材' in t and len(re.findall(r'<tr\b',t))>1]
for table_genre, table in zip(('curry','salad','dessert'),genre_tables):
 for row in re.findall(r'<tr\b.*?</tr>',table,re.S):
  cells=re.findall(r'<td\b[^>]*>(.*?)</td>',row,re.S)
  if len(cells)<4: continue
  title=re.sub(r'<span class="tooltip".*?</span>','',cells[2],flags=re.S)
  title=html.unescape(re.sub(r'<[^>]+>','',title)).strip()
  pairs=re.findall(r'alt="([^"]+)"[^>]*>\s*</span>\s*×\s*(\d+)',cells[3])
  if pairs: wiki.setdefault((table_genre,tuple(sorted((name,int(count)) for name,count in pairs))),set()).add(title)
recipes=[]
for genre in ('curry','salad','dessert'):
 s=read('nerolis_common_src_types_recipe_'+genre+'.ts')
 for body in re.findall(r'create(?:Curry|Salad|Dessert)\(\{(.*?)\}\)',s,re.S):
  key=re.search(r"name: '([^']+)'",body); display=re.search(r'displayName: ([\'\"])(.*?)\1\s*,',body,re.S); bonus=re.search(r'bonus: ([\d.]+)',body)
  if not (key and display and bonus): raise ValueError(body[:120])
  pairs=re.findall(r'amount:\s*(\d+),\s*ingredient:\s*(\w+)',body); parts=[dict(key=constkey[c],amount=int(n)) for n,c in pairs]
  sig=tuple(sorted((d['ingredients'][x['key']],x['amount']) for x in parts)); matches=wiki.get((genre,sig),set())
  name=next(iter(matches)) if len(matches)==1 else display.group(2)
  r=dict(key=key.group(1),genre=genre,nameEn=display.group(2),nameJa=name,bonusPct=float(bonus.group(1)),ingredients=parts,total=sum(x['amount'] for x in parts),baseEnergy=math.floor(sum(values[x['key']]*x['amount'] for x in parts)*(1+float(bonus.group(1))/100)+0.5))
  if not parts: r['nameJa']={'curry':'ごちゃまぜカレー','salad':'ごちゃまぜサラダ','dessert':'ごちゃまぜジュース'}[genre]
  elif len(matches)!=1: r['nameJaUnverified']=True; notes.append('料理名未照合: '+r['key']+' 候補 '+str(sorted(matches)))
  recipes.append(r)
save('recipes.json',recipes)
fs=read('nitoyon_src_data_fields.ts'); switches={int(i):re.findall(r'"([a-z]+)"',b) for i,b in re.findall(r'case (\d+):\s*return \[([^]]*)\]',fs)}
fields=[]
for f in js('nitoyon_src_data_field.json'):
 i=f['index']; x=dict(index=i,nameJa=areas[i],favoriteTypes=switches[i],expert=f['expert'])
 if not x['favoriteTypes']: x['random']=True
 fields.append(x)
save('fields.json',fields)
nature=read('nitoyon_src_util_Nature.ts'); effect={'EnergyRecovery':'energy','ExpGains':'exp','SpeedOfHelp':'speed','MainSkillChance':'skill','IngredientFinding':'ingredient'}; ups={}; downs={}
for e,dir,body in re.findall(r'type (EnergyRecovery|ExpGains|SpeedOfHelp|MainSkillChance|IngredientFinding)(Up|Down)NatureType\s*=\s*(.*?);',nature,re.S):
 for name in re.findall(r'"([A-Za-z]+)"',body): (ups if dir=='Up' else downs)[name]=effect[e]
natures=[dict(key=k,nameJa=v,up=ups.get(k),down=downs.get(k)) for k,v in d['natures'].items()]
colors={'gold':['Sleep EXP Bonus','Helping Bonus','Energy Recovery Bonus','Dream Shard Bonus','Research EXP Bonus','Berry Finding S','Skill Level Up M'],'blue':['Skill Level Up S','Inventory Up L','Inventory Up M','Helping Speed M','Ingredient Finder M','Skill Trigger M'],'white':['Inventory Up S','Helping Speed S','Ingredient Finder S','Skill Trigger S']}
sub=[dict(key=k,nameJa=d['subskill'][k],color=c) for c,ks in colors.items() for k in ks]
b=read('nitoyon_src_util_Berry.ts').split('export const berryBaseStrength',1)[1].split('};',1)[0]; strength={k:int(v) for k,v in re.findall(r'\b(\w+):\s*(\d+)',b)}
meta=dict(builtAt=datetime.now().astimezone().isoformat(),sources=[dict(name='nitoyon/pokesleep-tool',url='https://github.com/nitoyon/pokesleep-tool',license='MIT',fetchedAt='2026-12-04'),dict(name='nerolis-lab/nerolis-lab',url='https://github.com/nerolis-lab/nerolis-lab',license='Apache-2.0',fetchedAt='2026-12-04'),dict(name='ポケモンスリープ攻略・検証 Wiki レシピ一覧',url='https://wikiwiki.jp/poke_sleep/料理/レシピの一覧',license='ライセンス表示なし',usage='料理の日本語名の照合に使用（ライセンス表示なし・ページの文や絵は使っていない）',fetchedAt='2026-12-04')],subskillUnlockLevels=[10,25,50,70,80],natures=natures,subskills=sub,berryBaseStrength=strength)
save('meta.json',meta)
# Values are transcribed from the linked MIT-licensed upstream MainSkill.ts.
# Random S is upstream's mean per activation.
main_skill_values = {
 'Charge Strength S': [400, 569, 785, 1083, 1496, 2066, 3212],
 'Charge Strength M': [880, 1251, 1726, 2383, 3290, 4546, 6858],
 'Charge Strength S (Random)': [500, 711.5, 981.5, 1354, 1870, 2582.5, 4015],
 'Ingredient Magnet S': [6, 8, 11, 14, 17, 21, 24],
}
save('skills_energy.json', {'source': 'https://github.com/nitoyon/pokesleep-tool/blob/main/src/util/MainSkill.ts', 'license': 'MIT', 'values': main_skill_values})
notes.append('ミュウとダークライの unknown 食材は未確定のため省略。')
notes.insert(0,'きのみ名: 指定の日本語名を採用。取得した nitoyon の日本語データにはきのみ名の対応表が見つからず、照合未実施。')
notes.append('MIXED の日本語名は wiki の各ジャンルの行を確認して採用。')
(M/'照合.txt').write_text('\n'.join(notes)+'\n')
print('ポケモン',len(ps),'食材',len(ing),'料理',len(recipes),'島',len(fields),'せいかく',len(natures),'サブスキル',len(sub),'料理名未照合',sum(bool(x.get('nameJaUnverified')) for x in recipes))
