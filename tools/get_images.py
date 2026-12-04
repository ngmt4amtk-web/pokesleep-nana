#!/usr/bin/env python3
import json,subprocess,concurrent.futures,tempfile
from pathlib import Path
P=Path(__file__).resolve().parent.parent; out=P/'app/img'; out.mkdir(parents=True,exist_ok=True)
ids=sorted({x['id'] for x in json.loads((P/'app/data/pokemon.json').read_text())})
def get(i):
 url=f'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/{i}.png'; dest=out/f'{i}.png'
 if dest.exists(): return i,url,'既存' if dest.read_bytes()[:8]==b'\x89PNG\r\n\x1a\n' else '失敗: 既存ファイルがPNGではない'
 with tempfile.TemporaryDirectory(dir=out) as temp:
  p=Path(temp)/'image.png'; r=subprocess.run(['curl','-fsSL','--retry','2',url,'-o',str(p)],capture_output=True)
  if r.returncode or not p.exists() or p.read_bytes()[:8]!=b'\x89PNG\r\n\x1a\n': return i,url,'失敗: 取得またはPNG検査'
  r=subprocess.run(['sips','-Z','160',str(p),'--out',str(dest)],capture_output=True)
  if r.returncode or not dest.exists() or dest.read_bytes()[:8]!=b'\x89PNG\r\n\x1a\n': return i,url,'失敗: 縮小'
 return i,url,'取得'
with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex: result=list(ex.map(get,ids))
report=out/'出どころ.txt'
if report.exists(): report=out/'出どころ_再取得.txt'
report.write_text('姿の違いは未確認。同じ図鑑番号には同じ絵を使用。\n'+'\n'.join(f'{i} {url} {status}' for i,url,status in result)+'\n')
print('画像:',len(result),'失敗:',sum('失敗' in x[2] for x in result))
