#!/usr/bin/env python3
import json,sys
from pathlib import Path
P=Path(__file__).resolve().parent.parent; D=P/'app/data'; lines=[]; errors=[]
def check(ok,msg):
 lines.append(('OK: ' if ok else '失敗: ')+msg)
 if not ok: errors.append(msg)
try:
 data={n:json.loads((D/(n+'.json')).read_text()) for n in ('pokemon','ingredients','recipes','fields','meta')}
 p=data['pokemon']; i=data['ingredients']; r=data['recipes']; f=data['fields']; m=data['meta']; keys={x['key'] for x in i}
 for label,count,expected in [('ポケモン',len(p),None),('食材',len(i),20),('料理',len(r),None),('島',len(f),None),('せいかく',len(m['natures']),25),('サブスキル',len(m['subskills']),17)]: check(count==expected if expected else count>0,f'{label}: {count}件'+(f'（期待 {expected}）' if expected else ''))
 check(len(keys)==len(i) and all(x['value'] is not None for x in i),'食材キーが一意で全食材の基礎値がある')
 check(len({x['key'] for x in p})==len(p),'ポケモンキーが一意')
 bad=[(x['key'],a['key']) for x in p for a in x['ingredients'] if a['key'] not in keys]; check(not bad,'ポケモンの食材参照: '+str(bad))
 bad=[(x['key'],a['key']) for x in r for a in x['ingredients'] if a['key'] not in keys]; check(not bad,'料理の食材参照: '+str(bad))
 missing=[i for i in sorted({x['id'] for x in p}) if not (P/'app/img'/f'{i}.png').exists() or (P/'app/img'/f'{i}.png').read_bytes()[:8]!=b'\x89PNG\r\n\x1a\n']; check(not missing,'画像が必要な図鑑番号 '+str(len({x['id'] for x in p}))+' 件、欠損: '+str(missing))
except Exception as e: check(False,'検査例外: '+repr(e))
report=P/'materials/検査.txt'
if report.exists(): report=P/'materials/検査_再実行.txt'
report.write_text('\n'.join(lines)+'\n'); print('\n'.join(lines)); sys.exit(bool(errors))
