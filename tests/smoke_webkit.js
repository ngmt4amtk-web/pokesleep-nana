const { webkit } = require('playwright');
(async()=>{const b=await webkit.launch();const p=await b.newPage();await p.setContent('<p>ok</p>');console.log(await p.textContent('p'));await b.close();})();
