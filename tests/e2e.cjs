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
 stage='2 CSV'; await tab('出し入れ'); await page.locator('input[type=file][accept*="csv"]').setInputFiles(sample('sample.csv')); await page.waitForTimeout(300); assert.equal((await state()).pokemon.length,8); assert.match(await page.locator('.file-name').first().innerText(), /sample\.csv/); await shot('02-csv');
 stage='3 JSON 追加'; await page.locator('input[type=file][accept*="json"]').setInputFiles(sample('sample.json')); await page.waitForTimeout(300); assert.ok((await state()).pokemon.length>8); await shot('03-json');
 stage='4 手持ち'; await tab('手持ち'); assert.ok(await page.getByText(/育成|キープ|送る/).count()>0); await page.locator('.pokemon-row').first().click(); assert.ok(await page.locator('#app h3').filter({hasText:'評価'}).locator('xpath=following-sibling::p[1]').innerText()); assert.equal(await page.locator('#app .slots').nth(1).locator('.locked').count(),2); assert.match(await page.locator('.facts').innerText(), /約29分ごと/); assert.equal(await page.locator('.facts').getByText('モーモーミルク',{exact:true}).count(),0); await shot('04-detail');
 stage='5 朝の記録'; const priorLog=await state(); await tab('朝の記録'); await page.locator('[data-action=new-log]').click(); await page.locator('[data-action=add-caught]').click(); await page.locator('#species-search').fill('ピカチュウ'); await page.getByText('ピカチュウ',{exact:true}).first().click(); await button('保存して評価を見る').click(); await button('手持ちに入れる').click(); await button('記録を保存').click(); const afterLog=await state(); assert.equal(afterLog.logs.length,priorLog.logs.length+1); assert.equal(afterLog.pokemon.length,priorLog.pokemon.length+1); assert.equal(afterLog.logs.at(-1).caught.length,1); await shot('05-log');
 stage='6 計算'; await tab('計算'); await page.locator('input[type=checkbox]').first().check(); await button('計算する').click(); assert.ok(await page.getByText(/週のエナジー/).count()>0); await shot('06-simulation'); await button('編成のおすすめ').click(); await button('おすすめを探す').click(); assert.ok(await page.getByText(/1組目|第1位|1位/).count()>0); await shot('06-team');
 stage='7 書き出し'; await tab('出し入れ'); const [download]=await Promise.all([page.waitForEvent('download'),button('全部を JSON で保存').click()]); const downloaded=path.join(out,'backup.json'); await download.saveAs(downloaded); const exported=JSON.parse(await fs.readFile(downloaded,'utf8')); assert.equal(exported.app,'pokesleep-nana'); await shot('07-export');
 stage='8 再読み込み'; const before=await state(); await page.reload({waitUntil:'networkidle'}); const after=await state(); assert.equal(after.pokemon.length,before.pokemon.length); assert.equal(after.logs.length,before.logs.length); await shot('08-reload');
 stage='9 入れ替え'; await tab('出し入れ'); await page.locator('[name=mode]').selectOption('replace'); page.once('dialog',d=>d.accept()); await page.locator('input[type=file][accept*="json"]').setInputFiles(downloaded); await page.waitForTimeout(300); const replaced=await state(); const strip=o=>{o=structuredClone(o); delete o.exportedAt; delete o.settings.lastBackupAt; return o;}; assert.deepEqual(strip(replaced),strip(exported)); await shot('09-replace');
 stage='10 小さい画面'; await page.setViewportSize({width:375,height:548}); await noOverflow(); await shot('10-small'); assert.deepEqual(errors,[],'ブラウザのエラー');

 stage='11 画面幅と表示';
 for (const viewport of [{width:390,height:664}, {width:375,height:548}]) {
   await page.setViewportSize(viewport);
   const suffix = viewport.width === 375 ? '-small' : '';
   const capture = async name => {
     const width = await page.evaluate(() => document.documentElement.scrollWidth);
     assert.ok(width <= viewport.width, `${name} の幅が ${viewport.width}px を超えた (${width}px)`);
     await shot(name + suffix);
   };
   await tab('使い方');
   await capture('11-usage');
   await tab('手持ち');
   await capture('11-box');
   await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
   const lastRow = await page.locator('.pokemon-row').last().boundingBox();
   const addButton = await page.locator('[data-action=add]').boundingBox();
   assert.ok(lastRow.y + lastRow.height < addButton.y, '最後の子に足すボタンが重なる');
   await page.screenshot({path:path.join(out,`11-box-bottom${suffix}.png`)});
   await page.locator('.pokemon-row').first().click();
   await capture('11-detail');
   await page.locator('[data-action=edit]').click();
   assert.equal(await page.locator('#pokemon-form [name=caughtAt]').getAttribute('type'), 'date');
   await capture('12-form');
   await tab('朝の記録');
   await capture('11-logs');
   await page.locator('[data-action=new-log]').click();
   assert.equal(await page.locator('#log-form [name=date]').getAttribute('type'), 'date');
   await capture('12-log-form');
   await page.locator('[data-action=cancel-log]').click();
   await tab('計算');
   await button('食材シミュレーター').click();
   await page.locator('input[name=member]').first().check();
   await button('計算する').click();
   await capture('11-calc');
   await button('編成のおすすめ').click();
   await button('おすすめを探す').click();
   assert.equal(await page.locator('.team-card').count(), 3);
   assert.equal(await page.locator('.team-card .team-members').count(), 3);
   assert.ok(await page.locator('.team-card .ingredient-tags').count() > 0);
   await capture('11-teams');
   await tab('出し入れ');
   for (const id of ['csv-file', 'json-file']) {
     const input = page.locator(`#${id}[type=file]`);
     await input.waitFor({state:'attached'});
     assert.equal(await input.isVisible(), false, id);
   }
   await capture('11-io');
 }

 stage='12 朝の記録の編集';
 await tab('朝の記録');
 const beforeEdit = await state();
 const originalLog = beforeEdit.logs.find(log => log.uid === afterLog.logs.at(-1).uid);
 const action = name => page.locator(`.log-card[data-action="${name}"][data-id="${originalLog.uid}"]`);
 const editLog = () => action('edit-log').click();
 await editLog();
 const logForm = page.locator('#log-form');
 const field = name => logForm.locator(`[name="${name}"]`);
 const date = originalLog.date === '2025-01-19' ? '2025-01-20' : '2025-01-19';
 const islands = await field('island').locator('option').evaluateAll(options => options.map(option => option.value));
 const island = islands.find(value => value && value !== originalLog.island);
 assert.ok(island);
 const sleepType = originalLog.sleepType === 'ぐっすり' ? 'すやすや' : 'ぐっすり';
 const score = originalLog.score === 83 ? 84 : 83;
 await field('date').fill(date);
 await field('island').selectOption(island);
 await field('sleepType').selectOption(sleepType);
 await field('score').fill(String(score));
 await field('memo').fill('朝の記録を編集するテスト');
 await button('記録を保存').click();
 const edited = await state();
 assert.equal(edited.logs.length, beforeEdit.logs.length);
 assert.deepEqual(edited.logs.find(log => log.uid === originalLog.uid), {
   ...originalLog, date, island, sleepType, score, memo:'朝の記録を編集するテスト',
 });
 assert.deepEqual(edited.pokemon, beforeEdit.pokemon);

 await editLog();
 await logForm.locator('[data-action=remove-caught]').click();
 await button('記録を保存').click();
 const unlinked = await state();
 assert.deepEqual(unlinked.logs.find(log => log.uid === originalLog.uid).caught, []);
 assert.deepEqual(unlinked.pokemon, edited.pokemon);

 await editLog();
 await logForm.locator('[data-action=add-caught]').click();
 await page.locator('#species-search').fill('ピカチュウ');
 await page.getByText('ピカチュウ',{exact:true}).first().click();
 await button('保存して評価を見る').click();
 await button('送った（記録だけ残す）').click();
 assert.match(await page.locator('.caught-edit').innerText(), /送った/);
 await button('記録を保存').click();
 const withNewCatch = await state();
 assert.equal(withNewCatch.logs.length, beforeEdit.logs.length);
 assert.equal(withNewCatch.pokemon.length, beforeEdit.pokemon.length + 1);
 assert.equal(withNewCatch.pokemon.at(-1).status,'送った');
 assert.match(await page.locator(`.log-card[data-id="${originalLog.uid}"]`).innerText(), /送った/);
 assert.deepEqual(withNewCatch.logs.find(log => log.uid === originalLog.uid).caught, [withNewCatch.pokemon.at(-1).uid]);

 let dialogType;
 await editLog();
 page.once('dialog', dialog => { dialogType = dialog.type(); return dialog.dismiss(); });
 await page.locator('[data-action=delete-log]').click();
 assert.equal(dialogType, 'confirm');
 assert.deepEqual(await state(), withNewCatch);
 dialogType = undefined;
 page.once('dialog', dialog => { dialogType = dialog.type(); return dialog.accept(); });
 await page.locator('[data-action=delete-log]').click();
 assert.equal(dialogType, 'confirm');
 const deleted = await state();
 assert.deepEqual(deleted.logs, withNewCatch.logs.filter(log => log.uid !== originalLog.uid));
 assert.deepEqual(deleted.pokemon, withNewCatch.pokemon);

 stage='13 60体の編成計算';
 const storageKey = 'pokesleep-nana:v1';
 const savedState = await page.evaluate(key => localStorage.getItem(key), storageKey);
 let elapsed;
 try {
   const roster = deleted.pokemon;
   const pokemon = Array.from({length:60}, (_, index) => {
     const member = roster[index % roster.length];
     const subskills = [...member.subskills];
     if (index < 16) subskills[0] = 'おてつだいボーナス';
     return {...member, uid:`benchmark-${index}`, nickname:`${member.species} ${index + 1}`,
       level:Math.max(10, member.level), subskills, status:'手持ち'};
   });
   await page.evaluate(({key, value}) => localStorage.setItem(key, JSON.stringify(value)),
     {key:storageKey, value:{...deleted, pokemon}});
   await page.reload({waitUntil:'networkidle'});
   assert.equal((await state()).pokemon.length, 60);
   await tab('計算');
   await button('編成のおすすめ').click();
   elapsed = await page.locator('#calc-form button[type=submit]').evaluate(element => new Promise((resolve, reject) => {
     const started = performance.now();
     const observer = new MutationObserver(() => {
       if (document.querySelectorAll('#calc-result .team-card').length !== 3) return;
       observer.disconnect();
       clearTimeout(timeout);
       resolve(performance.now() - started);
     });
     const timeout = setTimeout(() => {
       observer.disconnect();
       reject(new Error('編成結果が表示されない'));
     }, 10000);
     observer.observe(document.querySelector('#app'), {childList:true, subtree:true});
     element.click();
   }));
   console.log(`e2e: WebKitで60体から編成を計算 ${elapsed.toFixed(1)} ms`);
 } finally {
   await page.evaluate(({key, value}) => localStorage.setItem(key, value), {key:storageKey, value:savedState});
   await page.reload({waitUntil:'networkidle'});
   assert.deepEqual(await state(), deleted);
 }
 assert.ok(elapsed <= 2000, `60体の編成計算が2秒を超えた (${elapsed.toFixed(1)} ms)`);
 assert.deepEqual(errors,[],'ブラウザのエラー');
 console.log('e2e: 全10段階成功');
 console.log('e2e: 追加3段階成功');
}
main().catch(e=>{console.error(`e2e: ${stage} 失敗: ${e.stack||e}`);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();if(server)server.kill();});
