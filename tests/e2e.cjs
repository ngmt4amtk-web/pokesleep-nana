const { chromium, webkit } = require('playwright');
const { spawn } = require('node:child_process');
const net = require('node:net');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const sample = name => path.join(root, 'app', 'samples', name);
const out = path.join(__dirname, 'out');
const strip = o => {o=structuredClone(o); delete o.exportedAt; delete o.rev; delete o.settings.lastBackupAt; return o;};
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
 stage='2 CSV'; await tab('出し入れ'); await page.locator('input#csv-file').setInputFiles(sample('sample.csv')); await page.waitForTimeout(300); assert.equal((await state()).pokemon.length,8); assert.match(await page.locator('.file-name').first().innerText(), /sample\.csv/); await shot('02-csv');
 stage='3 JSON 追加'; await page.locator('input#json-file').setInputFiles(sample('sample.json')); await page.waitForTimeout(300); assert.ok((await state()).pokemon.length>8); await shot('03-json');
 stage='4 手持ち'; await tab('手持ち'); assert.ok(await page.getByText(/育成|キープ|送る/).count()>0); await page.locator('.pokemon-row').first().click(); assert.ok(await page.locator('#app h3').filter({hasText:'評価'}).locator('xpath=following-sibling::p[1]').innerText()); assert.equal(await page.locator('#app .slots').nth(1).locator('.locked').count(),2); assert.match(await page.locator('.facts').innerText(), /約29分ごと/); assert.equal(await page.locator('.facts').getByText('モーモーミルク',{exact:true}).count(),0); await shot('04-detail');
 stage='5 朝の記録'; const priorLog=await state(); await tab('朝の記録'); await page.locator('[data-action=new-log]').click(); await page.locator('[data-action=add-caught]').click(); await page.locator('#species-search').fill('ぴかちゅう'); await page.getByText('ピカチュウ',{exact:true}).first().click(); await page.locator('#shiny').check(); await button('保存して評価を見る').click(); await button('手持ちに入れる').click(); await button('記録を保存').click(); const afterLog=await state(); assert.equal(afterLog.logs.length,priorLog.logs.length+1); assert.equal(afterLog.pokemon.length,priorLog.pokemon.length+1); assert.equal(afterLog.logs.at(-1).caught.length,1); assert.equal(afterLog.pokemon.at(-1).shiny,true); await shot('05-log');
 await tab('手持ち');
 await page.locator(`.pokemon-row[data-id="${afterLog.pokemon.at(-1).uid}"]`).click();
 assert.match(await page.locator('#app').innerText(),/色違い/);
 stage='6 計算'; await tab('計算'); await page.locator('input[type=checkbox]').first().check(); await button('計算する').click(); assert.ok(await page.getByText(/週のエナジー/).count()>0); await shot('06-simulation'); await button('編成のおすすめ').click(); await button('おすすめを探す').click(); assert.ok(await page.getByText(/1組目|第1位|1位/).count()>0); await shot('06-team');
 stage='7 書き出し'; await tab('出し入れ');
 const beforeDownload=(await state()).settings.lastBackupAt;
 const downloadJSON=async()=>(await Promise.all([page.waitForEvent('download'),button('全部を JSON で保存').click()]))[0];
 const download=await downloadJSON();
 assert.match(await page.locator('#app').innerText(),/ファイルに保存できましたか？/);
 assert.match(await page.locator('#app').innerText(),/ファイル アプリの ダウンロード を見てください/);
 assert.equal((await state()).settings.lastBackupAt,beforeDownload);
 await shot('07-backup-confirm');
 await button('まだ').click();
 assert.equal((await state()).settings.lastBackupAt,beforeDownload);
 await downloadJSON();
 assert.equal((await state()).settings.lastBackupAt,beforeDownload);
 await button('できた').click(); const downloaded=path.join(out,'backup.json'); await download.saveAs(downloaded); const exported=JSON.parse(await fs.readFile(downloaded,'utf8')); assert.equal(exported.app,'pokesleep-nana'); assert.ok((await state()).settings.lastBackupAt,'保存を確認して控え日時を更新');
 assert.ok(Array.isArray(exported.settings.selectedMembers)); await shot('07-export');
 stage='8 再読み込み'; const before=await state(); await page.reload({waitUntil:'networkidle'}); const after=await state(); assert.deepEqual(strip(after),strip(before),'再読み込みで全項目を保持'); await shot('08-reload');
 stage='9 改変後の入れ替え';
 await tab('手持ち');
 await page.locator('.pokemon-row').first().click();
 page.once('dialog',d=>d.accept());
 await page.locator('[data-action=delete]').click();
 await page.locator('.pokemon-row').first().click();
 await page.locator('[data-action=edit]').click();
 await page.locator('[name=nickname]').fill('復元前に変更した名前');
 await button('保存して評価を見る').click();
 const modified=await state();
 assert.equal(modified.pokemon.length,exported.pokemon.length-1);
 assert.ok(modified.pokemon.some(p=>p.nickname==='復元前に変更した名前'));
 assert.notDeepEqual(strip(modified),strip(exported));
 await tab('出し入れ'); await page.locator('[name=mode]').selectOption('replace'); page.once('dialog',d=>{assert.match(d.message(),new RegExp(`${exported.pokemon.length}体・${exported.logs.length}件の記録で入れ替えます。今の${modified.pokemon.length}体は消えます`));return d.accept();}); await page.locator('input#json-file').setInputFiles(downloaded); await page.waitForTimeout(300); const replaced=await state(); assert.deepEqual(strip(replaced),strip(exported)); await shot('09-replace');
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
   page.once('dialog',d=>d.accept());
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
 assert.match(await page.locator('#app').innerText(),/2025年1月19日（日）|2025年1月20日（月）/);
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


 stage='13 未保存の捕獲・送った子';
 await tab('朝の記録');
 const draftBefore=await state();
 await page.locator('[data-action=new-log]').click();
 await page.locator('[data-action=add-caught]').click();
 await page.locator('#species-search').fill('ピカチュウ');
 await page.getByText('ピカチュウ',{exact:true}).first().click();
 await button('保存して評価を見る').click();
 await button('送った（記録だけ残す）').click();
 assert.deepEqual(await state(),draftBefore,'記録保存前に捕獲個体を保存しない');
 let discardMessage='';
 page.once('dialog',d=>{discardMessage=d.message();return d.accept();});
 await page.locator('[data-action=cancel-log]').click();
 assert.match(discardMessage,/保存していません。閉じますか/);
 assert.deepEqual(await state(),draftBefore,'破棄した捕獲が残らない');
 await tab('手持ち');
 await page.getByLabel('送った子も見る',{exact:true}).check();
 const sentId=withNewCatch.pokemon.at(-1).uid;
 await page.locator(`.pokemon-row[data-id="${sentId}"]`).click();
 await button('手持ちに戻す').click();
 assert.equal((await state()).pokemon.find(p=>p.uid===sentId).status,'手持ち');
 // 後続の比較用に状態を元へ戻す。
 await page.evaluate(value=>localStorage.setItem('pokesleep-nana:v1',JSON.stringify(value)),deleted);
 await page.reload({waitUntil:'networkidle'});

 stage='14 コピー失敗と控え日時';
 await tab('出し入れ');
 const backupAt=(await state()).settings.lastBackupAt;
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('拒否');}}}));
 await page.locator('[data-action=copy-json]').click();
 assert.match(await page.locator('#app').innerText(),/長押しでコピーしてください/);
 assert.equal((await state()).settings.lastBackupAt,backupAt);
 const fallback=await page.locator('textarea').all();
 let fallbackJSON;
 for(const field of fallback){try{const value=JSON.parse(await field.inputValue());if(value.app==='pokesleep-nana')fallbackJSON=value;}catch{}}
 assert.deepEqual(strip(fallbackJSON),strip(await state()));
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedText=text;}}}));
 await page.locator('[data-action=copy-ai]').click();
 assert.equal((await state()).settings.lastBackupAt,backupAt,'AI文を控えに数えない');
 assert.match(await page.evaluate(()=>window.copiedText),/状態：手持ち|状態：送った/);
 assert.match(await page.evaluate(()=>window.copiedText),/色違い/);
 const [csvDownload]=await Promise.all([page.waitForEvent('download'),page.locator('[data-action=export-csv]').click()]);
 await csvDownload.path();
 assert.equal((await state()).settings.lastBackupAt,backupAt,'にとよんCSVを控えに数えない');
 await page.locator('[data-action=copy-json]').click();
 assert.ok((await state()).settings.lastBackupAt);
 assert.deepEqual(strip(JSON.parse(await page.evaluate(()=>window.copiedText))),strip(await state()));

 // ファイルを受け取った後の控え日時保存が失敗しても、次の書き出しは以前の日時を使う。
 const confirmedBackupAt=(await state()).settings.lastBackupAt;
 await downloadJSON();
 await page.evaluate(()=>{
   window.originalSetItem=Storage.prototype.setItem;
   Storage.prototype.setItem=function(){throw new DOMException('容量不足','QuotaExceededError');};
 });
 await button('できた').click();
 assert.equal((await state()).settings.lastBackupAt,confirmedBackupAt);
 await page.evaluate(()=>Storage.prototype.setItem=window.originalSetItem);
 const afterFailedConfirmation=await downloadJSON();
 const failedExport=JSON.parse(await fs.readFile(await afterFailedConfirmation.path(),'utf8'));
 assert.equal(failedExport.settings.lastBackupAt,confirmedBackupAt);
 await button('まだ').click();

 stage='15 0体の入れ替えを阻止';
 const invalidBefore=await state();
 await page.locator('[name=mode]').selectOption('replace');
 await page.locator('#paste').fill('ポケモン\n存在しない種');
 await page.locator('[data-action=paste]').click();
 assert.match(await page.locator('#status').innerText(),/読めた子が0体でした。何も変えていません/);
 assert.deepEqual(await state(),invalidBefore);

 stage='16 保存失敗';
 await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new DOMException('容量不足','QuotaExceededError');};});
 await page.locator('[name=mode]').selectOption('add');
 await page.locator('#paste').fill('ポケモン,ニックネーム\nピカチュウ,保存失敗の試験');
 await page.locator('[data-action=paste]').click();
 const failure=await page.locator('#app').innerText();
 assert.match(failure,/保存できませんでした。今の中身は再読み込みで消えます。書き出しで控えを/);
 assert.doesNotMatch(await page.locator('#status').innerText(),/体を足した|コピーしました/);
 await page.evaluate(()=>Storage.prototype.setItem=window.originalSetItem);
 await page.reload({waitUntil:'networkidle'});
 assert.deepEqual(await state(),invalidBefore);

 stage='17 未確定データ・HTML注入・好きなきのみ';
 const unresolved=JSON.parse(await fs.readFile(path.join(root,'app/data/pokemon.json'),'utf8')).find(p=>!p.freq&&!p.nameJa.includes('未確定'));
 const fixture={...structuredClone(deleted),pokemon:[{...deleted.pokemon[0],uid:'unresolved',species:unresolved.nameJa,nickname:'<b>そのままの文字</b>',level:10,ingredients:['','',''],status:'手持ち'}],logs:[]};
 await tab('出し入れ');
 await page.locator('[name=mode]').selectOption('replace');
 page.once('dialog',d=>d.accept());
 await page.locator('#paste').fill(JSON.stringify(fixture));
 await page.locator('[data-action=paste]').click();
 await tab('手持ち');
 assert.equal(await page.locator('.pokemon-row b').count(),0);
 assert.match(await page.locator('.pokemon-row').innerText(),/データ未確定/);
 await shot('17-unconfirmed');
 await page.locator('.pokemon-row').first().click();
 assert.match(await page.locator('#app').innerText(),/このポケモンはデータが未確定のため計算していません/);
 assert.doesNotMatch(await page.locator('#app').innerText(),/Infinity|NaN/);
 await tab('計算');
 await button('食材シミュレーター').click();
 await page.locator('[name=member]').check();
 await button('計算する').click();
 assert.match(await page.locator('#calc-result').innerText(),/データ未確定のため外した子[:：].*そのままの文字/);
 assert.doesNotMatch(await page.locator('#calc-result').innerText(),/週のエナジー/);
 await button('編成のおすすめ').click();
 await button('おすすめを探す').click();
 assert.equal(await page.locator('.team-card').count(),0);
 assert.doesNotMatch(await page.locator('#calc-result').innerText(),/Infinity|NaN/);
 await tab('手持ち');
 await page.locator('[data-action=add]').click();
 await page.locator('#species-search').fill(unresolved.nameJa);
 assert.equal(await page.locator('#species-results [data-species]').filter({hasText:unresolved.nameJa}).count(),0);
 await page.locator('[data-action=cancel-form]').click();
 await tab('出し入れ');
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedText=text;}}}));
 await page.locator('[data-action=copy-ai]').click();
 assert.match(await page.evaluate(()=>window.copiedText),/このポケモンはデータが未確定のため計算していません/);
 assert.doesNotMatch(await page.evaluate(()=>window.copiedText),/Infinity|NaN/);
 await page.evaluate(value=>localStorage.setItem('pokesleep-nana:v1',JSON.stringify(value)),deleted);
 await page.reload({waitUntil:'networkidle'});


 stage='18 今週の好きなタイプ';
 await tab('計算');
 await page.locator('[name=island]').selectOption('ワカクサ本島');
 for(const [i,value] of ['electric','water','grass'].entries())await page.locator(`[name=randomFavorite${i}]`).selectOption(value);
 await page.locator('[name=member]').first().check();
 await button('計算する').click();
 assert.deepEqual((await state()).settings.randomFavorites,['electric','water','grass']);
 const selectedMembers=(await state()).settings.selectedMembers;
 assert.ok(selectedMembers.length>0);
 await button('編成のおすすめ').click();
 await button('おすすめを探す').click();
 await button('食材シミュレーター').click();
 assert.deepEqual(await page.locator('[name=member]:checked').evaluateAll(inputs=>inputs.map(input=>input.value)),selectedMembers);
 await page.reload({waitUntil:'networkidle'});
 await tab('計算');
 await button('食材シミュレーター').click();
 assert.deepEqual(await page.locator('[name=member]:checked').evaluateAll(inputs=>inputs.map(input=>input.value)),selectedMembers);
 await tab('朝の記録');
 await page.locator('[data-action=new-log]').click();
 await page.locator('[name=island]').selectOption('ワカクサ本島');
 assert.equal(await page.locator('[name=randomFavorite0]').inputValue(),'electric');
 await page.locator('[name=randomFavorite0]').selectOption('fire');
 await button('記録を保存').click();
 assert.deepEqual((await state()).settings.randomFavorites,['fire','water','grass']);
 await page.evaluate(value=>localStorage.setItem('pokesleep-nana:v1',JSON.stringify(value)),deleted);
 await page.reload({waitUntil:'networkidle'});
 stage='19 60体の編成計算';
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
 stage='20 同一コンテキストの別画面';
 const other=await context.newPage();
 other.on('pageerror',e=>errors.push(e.message));
 await other.goto(url,{waitUntil:'networkidle'});
 const startPokemon=async (target,nickname)=>{
   await target.locator('[data-action=add]').click();
   await target.locator('#species-search').fill('ぴかちゅう');
   await target.locator('#species-results [data-species="ピカチュウ"]').click();
   await target.locator('#pokemon-form [name=nickname]').fill(nickname);
 };
 const savePokemon=target=>target.getByRole('button',{name:'保存して評価を見る',exact:true}).click();
 const otherNickname=other.locator('#pokemon-form [name=nickname]');
 await startPokemon(page,'別画面からの追加');
 await savePokemon(page);
 await other.locator('.pokemon-row').filter({hasText:'別画面からの追加'}).waitFor();
 const closeDetail=()=>page.locator('[data-action=back]').click();
 await closeDetail();
 await startPokemon(other,'競合する下書き');
 await startPokemon(page,'先に保存した子');
 await savePokemon(page);
 const updated=await state();
 await other.getByText('別の画面で中身が変わりました。入力を閉じた後に読み直します',{exact:true}).waitFor();
 assert.equal(await otherNickname.inputValue(),'競合する下書き','通知が入力途中のフォームを描き直さない');
 await other.screenshot({path:path.join(out,'20-conflict-draft.png'),fullPage:true});
 await savePokemon(other);
 await other.getByText('別の画面で中身が変わったので読み直しました。もう一度操作してください',{exact:true}).waitFor();
 assert.deepEqual(await state(),updated,'古い版の保存で上書きしない');
 await other.locator('.pokemon-row').filter({hasText:'先に保存した子'}).waitFor();
 assert.ok(!updated.pokemon.some(p=>p.nickname==='競合する下書き'));
 await closeDetail();
 await startPokemon(other,'破棄する下書き');
 await startPokemon(page,'破棄後に見える子');
 await savePokemon(page);
 await other.getByText('別の画面で中身が変わりました。入力を閉じた後に読み直します',{exact:true}).waitFor();
 assert.equal(await otherNickname.inputValue(),'破棄する下書き');
 other.once('dialog',d=>d.accept());
 await other.locator('[data-action=cancel-form]').click();
 await other.locator('.pokemon-row').filter({hasText:'破棄後に見える子'}).waitFor();
 await tab('出し入れ');
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
   writeText:()=>new Promise(resolve=>{window.finishClipboardCopy=resolve;}),
 }}));
 await page.locator('[data-action=copy-json]').click();
 await page.waitForFunction(()=>typeof window.finishClipboardCopy==='function');
 await startPokemon(other,'コピー中に保存した子');
 await savePokemon(other);
 const afterOtherCopySave=await state();
 await page.getByText('別の画面で中身が変わったので読み直しました。もう一度操作してください',{exact:true}).waitFor();
 await page.evaluate(()=>window.finishClipboardCopy());
 await page.locator('#status').filter({hasText:'控えを作った後に中身が変わりました。もう一度控えを作ってください'}).waitFor();
 assert.deepEqual(await state(),afterOtherCopySave,'古い版のコピーで新しい版の控え日時を更新しない');
 await other.close();

 stage='21 記録のみの入れ替え';
 const logOnly={...deleted,pokemon:[],logs:[{uid:'log-only',date:'2025-02-01',
   island:'ワカクサ本島',sleepType:'',score:null,memo:'個体なしの記録',caught:[]}]};
 await tab('出し入れ');
 await page.locator('[name=mode]').selectOption('replace');
 let replacePrompt;
 page.once('dialog',dialog=>{replacePrompt=dialog.message();return dialog.accept();});
 await page.locator('input#json-file').setInputFiles({name:'log-only.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(logOnly))});
 await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).logs[0]?.uid==='log-only',storageKey);
 assert.match(replacePrompt,/0体・1件の記録で入れ替えます/);
 assert.deepEqual((await state()).pokemon,[]);
 assert.deepEqual((await state()).logs,logOnly.logs);
 await tab('朝の記録');
 await page.getByText('個体なしの記録',{exact:true}).waitFor();

 stage='22 起動時の古いデータ補正';
 const legacy={...logOnly,logs:[{...logOnly.logs[0],date:null}],settings:{...logOnly.settings}};
 delete legacy.rev;
 delete legacy.settings.selectedMembers;
 const legacyText=JSON.stringify(legacy);
 await page.evaluate(({key,value})=>localStorage.setItem(key,value),{key:storageKey,value:legacyText});
 await page.reload({waitUntil:'networkidle'});
 const corrected=await state();
 assert.equal(corrected.logs[0].date,'');
 assert.deepEqual(corrected.settings.selectedMembers,[]);
 assert.ok(Number.isSafeInteger(corrected.rev));
 const beforeFix=await page.evaluate(()=>Object.keys(localStorage)
   .filter(key=>key.includes('before-fix')).map(key=>localStorage.getItem(key)));
 assert.ok(beforeFix.includes(legacyText),'補正する前の中身をそのまま退避する');
 await tab('朝の記録');
 await page.getByText('個体なしの記録',{exact:true}).waitFor();

 stage='23 朝の記録保存を再試行';
 await page.locator('[data-action=new-log]').click();
 await page.locator('[data-action=add-caught]').click();
 await page.locator('#species-search').fill('ぴかちゅう');
 await page.locator('#species-results [data-species="ピカチュウ"]').click();
 await button('保存して評価を見る').click();
 await button('手持ちに入れる').click();
 const beforeRetry=await state();
 await page.evaluate(()=>{
   window.originalSetItem=Storage.prototype.setItem;
   Storage.prototype.setItem=function(){throw new DOMException('容量不足','QuotaExceededError');};
 });
 await button('記録を保存').click();
 assert.deepEqual(await state(),beforeRetry);
 assert.equal(await page.locator('#log-form .caught-edit').count(),1);
 await page.evaluate(()=>Storage.prototype.setItem=window.originalSetItem);
 await button('記録を保存').click();
 const retried=await state();
 assert.equal(retried.pokemon.length,beforeRetry.pokemon.length+1);
 assert.equal(retried.logs.length,beforeRetry.logs.length+1);
 assert.deepEqual(retried.logs.at(-1).caught,[retried.pokemon.at(-1).uid]);

 stage='24 旧データの退避失敗';
 await page.evaluate(({key,value})=>localStorage.setItem(key,value),{key:storageKey,value:legacyText});
 await page.addInitScript(()=>{
   const originalSetItem=Storage.prototype.setItem;
   Storage.prototype.setItem=function(key,value){
     if(key.includes('before-fix'))throw new DOMException('容量不足','QuotaExceededError');
     return originalSetItem.call(this,key,value);
   };
 });
 await page.reload({waitUntil:'networkidle'});
 await tab('朝の記録');
 await page.getByText('個体なしの記録',{exact:true}).waitFor();
 await page.locator('[data-action=new-log]').click();
 await button('記録を保存').click();
 await page.getByText(/古い記録の控えを残せなかったため保存を止めています/).waitFor();
 assert.equal(await page.evaluate(key=>localStorage.getItem(key),storageKey),legacyText);

 stage='25 空JSONの案内は1つ';
 page.once('dialog',d=>d.accept());
 await tab('出し入れ');
 const emptyJSON={...exported,settings:{...exported.settings,selectedMembers:[]},pokemon:[],logs:[]};
 for(const mode of ['add','replace']){
   await page.locator('[name=mode]').selectOption(mode);
   const previousStatus=await page.locator('#status').elementHandle();
   await page.locator('input#json-file').setInputFiles({name:'empty.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(emptyJSON))});
   await page.waitForFunction(node=>!node.isConnected,previousStatus);
   await previousStatus.dispose();
   await page.locator('#status').filter({hasText:'読めた子と朝の記録が0件でした。何も変えていません'}).waitFor();
   assert.equal(await page.locator('#status').innerText(),'読めた子と朝の記録が0件でした。何も変えていません');
   assert.equal(await page.evaluate(key=>localStorage.getItem(key),storageKey),legacyText);
 }

 // Each recovery case gets an isolated storage area and fault injection.
 for(const failure of ['none','active-write','archive','conflict']){
   stage=`26 壊れた保存の復旧 (${failure})`;
   const recoveryContext=await browser.newContext({viewport:{width:390,height:664}});
   const recovery=await recoveryContext.newPage();
   recovery.on('pageerror',e=>errors.push(e.message));
   try{
     await recovery.goto(url,{waitUntil:'networkidle'});
     await recovery.evaluate(key=>localStorage.setItem(key,'{'),storageKey);
     if(failure!=='none')await recovery.addInitScript(failure=>{
       const setItem=Storage.prototype.setItem;
       let failed=false;
       Storage.prototype.setItem=function(key,value){
         const failArchive=failure==='archive'&&key.includes(':broken-');
         const failActive=failure==='active-write'&&!failed&&key==='pokesleep-nana:v1'&&this.getItem(key)==='{';
         if(failArchive||failActive){failed=true;throw new DOMException('容量不足','QuotaExceededError');}
         return setItem.call(this,key,value);
       };
     },failure==='conflict'?'active-write':failure);
     await recovery.reload({waitUntil:'networkidle'});
     assert.equal(await recovery.locator('.pokemon-row').count(),0);
     const archives=()=>recovery.evaluate(()=>Object.keys(localStorage).filter(key=>/^pokesleep-nana:v1:broken-\d{12}(?:-\d+)?$/.test(key)).map(key=>({key,value:localStorage.getItem(key)})));
     if(failure==='archive'){
       assert.deepEqual(await archives(),[]);
       assert.equal(await recovery.evaluate(key=>localStorage.getItem(key),storageKey),'{');
       assert.match(await recovery.locator('#save-error').innerText(),/控えを残せなかったため保存を止めています/);
     }else{
       assert.equal((await archives()).length,1);
       assert.equal((await archives())[0].value,'{');
       assert.equal(await recovery.locator('#state-notice').innerText(),'保存が壊れていたので、元の中身を別に残して空の手帳で始めました。控えの JSON を『全部入れ替える』で読むと戻せます');
       if(failure==='none'){
         assert.deepEqual(await recovery.evaluate(key=>JSON.parse(localStorage.getItem(key)).pokemon,storageKey),[]);
         // A second corruption must retain both originals, even within one minute.
         const firstArchive=(await archives())[0];
         await recovery.evaluate(key=>localStorage.setItem(key,'{'),storageKey);
         await recovery.reload({waitUntil:'networkidle'});
         assert.equal((await archives()).length,2);
         assert.ok((await archives()).some(a=>a.key===firstArchive.key&&a.value==='{'));
       }else{
         assert.equal(await recovery.evaluate(key=>localStorage.getItem(key),storageKey),'{');
         assert.match(await recovery.locator('#save-error').innerText(),/空の手帳を保存できませんでした/);
       }
     }
     if(failure==='conflict'){
       await recovery.locator('[data-action=add]').click();
       await recovery.locator('#species-search').fill('ぴかちゅう');
       await recovery.locator('#species-results [data-species="ピカチュウ"]').click();
       await recovery.locator('[name=nickname]').fill('競合で保存しない下書き');
       const peer=await recoveryContext.newPage();
       await peer.goto(url,{waitUntil:'networkidle'});
       const remote={...exported,rev:0};
       await peer.evaluate(({key,value})=>localStorage.setItem(key,value),{key:storageKey,value:JSON.stringify(remote)});
       await recovery.getByText('別の画面で中身が変わりました。入力を閉じた後に読み直します',{exact:true}).waitFor();
       await recovery.getByRole('button',{name:'保存して評価を見る',exact:true}).click();
       await recovery.getByText('別の画面で中身が変わったので読み直しました。もう一度操作してください',{exact:true}).waitFor();
       assert.deepEqual(await recovery.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey),remote,'退避後に別画面が保存したrev=0も上書きしない');
       continue;
     }
     await recovery.locator('[data-tab=io]').click();
     await recovery.locator('[name=mode]').selectOption('replace');
     recovery.once('dialog',d=>d.accept());
     await recovery.locator('input#json-file').setInputFiles({name:'restore.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(exported))});
     await recovery.locator('#status').filter({hasText:failure==='archive'?'保存を止めています':'件の記録に入れ替えました'}).waitFor();
     if(failure==='archive'){
       assert.equal(await recovery.evaluate(key=>localStorage.getItem(key),storageKey),'{','退避失敗時は原本を保持');
       assert.match(await recovery.locator('#status').innerText(),/保存を止めています/);
     }else{
       const restored=await recovery.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey);
       assert.deepEqual(strip(restored),strip(exported));
       assert.equal(await recovery.locator('#save-error').isHidden(),true);
       await recovery.reload({waitUntil:'networkidle'});
       assert.deepEqual(strip(await recovery.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey)),strip(exported),'控えの復元後、再起動でも全項目を維持');
       await recovery.locator('.pokemon-row').first().click();
       await recovery.locator('[data-action=edit]').click();
       await recovery.locator('[name=nickname]').fill('復旧後も保存できる');
       await recovery.getByRole('button',{name:'保存して評価を見る',exact:true}).click();
       assert.ok((await recovery.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey)).pokemon.some(p=>p.nickname==='復旧後も保存できる'));
       assert.ok((await archives()).every(a=>a.value==='{'));
     }
   }finally{await recoveryContext.close();}
 }
 assert.deepEqual(errors,[],'ブラウザのエラー');
 console.log('e2e: 全26段階成功（壊れた保存の復旧は4条件）');
}
main().catch(e=>{console.error(`e2e: ${stage} 失敗: ${e.stack||e}`);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();if(server)server.kill();});
