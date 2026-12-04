const { chromium, webkit } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const sample = name => path.join(root, 'app', 'samples', name);
const out = path.join(__dirname, 'out');
let server, browser, stage = '準備';
async function freePort() { return new Promise((resolve,reject)=>{ const s=net.createServer(); s.on('error',reject); s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(()=>resolve(port));}); }); }
async function main() {
 await fs.mkdir(out,{recursive:true});
 let url=process.argv[2];
 if(!url) { const port=await freePort(); server=spawn('python3',['-m','http.server',String(port),'--bind','127.0.0.1'],{cwd:root,stdio:'ignore'}); url=`http://127.0.0.1:${port}/app/`; await new Promise(r=>setTimeout(r,400)); }
 browser=await webkit.launch({headless:true});
 const context=await browser.newContext({viewport:{width:390,height:664},isMobile:true,hasTouch:true,deviceScaleFactor:3,acceptDownloads:true});
 const page=await context.newPage(); const errors=[];
 page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
 const shot=async n=>page.screenshot({path:path.join(out,`${n}.png`),fullPage:true});
 const button = name => page.getByRole('button',{name,exact:true});
 const tab = async name => { const ids={'手持ち':'box','朝の記録':'logs','計算':'calc','出し入れ':'io','使い方':'help'}; await page.locator(`[data-tab="${ids[name]}"]`).click(); };
 const state = async()=>JSON.parse(await page.evaluate(()=>localStorage.getItem('pokesleep-nana:v1')));
 const noOverflow=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true,'横スクロールがある');
 stage='1 開く'; await page.goto(url,{waitUntil:'networkidle'}); await noOverflow(); assert.deepEqual(errors,[]); await shot('01-open');
 stage='2 CSV'; await tab('出し入れ'); await page.locator('input[type=file][accept*="csv"]').setInputFiles(sample('sample.csv')); await page.waitForTimeout(300); assert.equal((await state()).pokemon.length,8); await shot('02-csv');
 stage='3 JSON 追加'; await page.locator('input[type=file][accept*="json"]').setInputFiles(sample('sample.json')); await page.waitForTimeout(300); assert.ok((await state()).pokemon.length>8); await shot('03-json');
 stage='4 手持ち'; await tab('手持ち'); assert.ok(await page.getByText(/育成|キープ|送る/).count()>0); await page.locator('.pokemon-row').first().click(); assert.ok(await page.locator('#app h3').filter({hasText:'評価'}).locator('xpath=following-sibling::p[1]').innerText()); await shot('04-detail');
 stage='5 朝の記録'; const priorLog=await state(); await tab('朝の記録'); await page.locator('[data-action=new-log]').click(); await page.locator('[data-action=add-caught]').click(); await page.locator('#species-search').fill('ピカチュウ'); await page.getByText('ピカチュウ',{exact:true}).first().click(); await button('保存して評価を見る').click(); await button('手持ちに入れる').click(); await button('記録を保存').click(); const afterLog=await state(); assert.equal(afterLog.logs.length,priorLog.logs.length+1); assert.equal(afterLog.pokemon.length,priorLog.pokemon.length+1); assert.equal(afterLog.logs.at(-1).caught.length,1); await shot('05-log');
 stage='6 計算'; await tab('計算'); await page.locator('input[type=checkbox]').first().check(); await button('計算する').click(); assert.ok(await page.getByText(/週のエナジー/).count()>0); await shot('06-simulation'); await button('編成のおすすめ').click(); await button('おすすめを探す').click(); assert.ok(await page.getByText(/1組目|第1位|1位/).count()>0); await shot('06-team');
 stage='7 書き出し'; await tab('出し入れ'); const [download]=await Promise.all([page.waitForEvent('download'),button('全部を JSON で保存').click()]); const downloaded=path.join(out,'backup.json'); await download.saveAs(downloaded); const exported=JSON.parse(await fs.readFile(downloaded,'utf8')); assert.equal(exported.app,'pokesleep-nana'); await shot('07-export');
 stage='8 再読み込み'; const before=await state(); await page.reload({waitUntil:'networkidle'}); const after=await state(); assert.equal(after.pokemon.length,before.pokemon.length); assert.equal(after.logs.length,before.logs.length); await shot('08-reload');
 stage='9 入れ替え'; await tab('出し入れ'); await page.locator('[name=mode]').selectOption('replace'); page.once('dialog',d=>d.accept()); await page.locator('input[type=file][accept*="json"]').setInputFiles(downloaded); await page.waitForTimeout(300); const replaced=await state(); const strip=o=>{o=structuredClone(o); delete o.exportedAt; delete o.settings.lastBackupAt; return o;}; assert.deepEqual(strip(replaced),strip(exported)); await shot('09-replace');
 stage='10 小さい画面'; await page.setViewportSize({width:375,height:548}); await noOverflow(); await shot('10-small'); assert.deepEqual(errors,[],'ブラウザのエラー');
 console.log('e2e: 全10段階成功');
}
main().catch(e=>{console.error(`e2e: ${stage} 失敗: ${e.stack||e}`);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();if(server)server.kill();});
