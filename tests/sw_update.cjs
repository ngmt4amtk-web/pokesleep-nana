const {webkit}=require('playwright');
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../app');
let upgraded=false,browser;
const server=http.createServer(async(req,res)=>{
 try{
  let file=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  file=path.resolve(root,'.'+file+(file.endsWith('/')?'index.html':''));
  if(!file.startsWith(root+path.sep))throw Error('outside app');
  let body=await fs.readFile(file);
  if(file.endsWith('/sw.js')&&!upgraded)body=Buffer.from(body.toString().replace('pokesleep-nana-v3','pokesleep-nana-v2-test'));
  const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.png':'image/png'};
  res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'text/plain','Cache-Control':'no-store'});res.end(body);
 }catch{res.writeHead(404);res.end();}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 browser=await webkit.launch();
 const context=await browser.newContext({viewport:{width:390,height:664}});
 const page=await context.newPage();
 await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'networkidle'});
 await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
 await page.reload({waitUntil:'networkidle'});
 assert.ok(await page.evaluate(()=>!!navigator.serviceWorker.controller));
 await page.evaluate(()=>localStorage.setItem('update-test','データを保持'));
 upgraded=true;
 await page.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();});
 await page.locator('#update-alert').waitFor({state:'visible',timeout:15000});
 assert.match(await page.locator('#update-alert').innerText(),/新しい版があります.*押すと更新/);
 await Promise.all([page.waitForEvent('load'),page.locator('#update-alert').click()]);
 await page.waitForLoadState('networkidle');
 assert.equal(await page.evaluate(()=>localStorage.getItem('update-test')),'データを保持');
 assert.ok(await page.evaluate(async()=>{const keys=await caches.keys();return keys.includes('pokesleep-nana-v3')&&!keys.includes('pokesleep-nana-v2-test');}));
 assert.equal(await page.locator('#update-alert').isHidden(),true);
 console.log('sw_update: 旧キャッシュ→更新帯→押下再読み込み・データ保持 exit 0');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();server.close();});
