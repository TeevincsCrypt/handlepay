const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1920,height:1080}});
 const errs=[];p.on('pageerror',e=>errs.push(e.message));
 await p.goto('file:///tmp/claude-0/video/film.html');await p.evaluate(()=>document.fonts.ready);
 const ts=(process.argv[2]||'1.8,4.6,6.6,8.8,10.4,12.8,15.0,17.2,19.1,21.8,24.6,27.6,29.3').split(',').map(Number);
 for(const t of ts){await p.evaluate(t=>window.render(t),t);await p.screenshot({path:`prev_${t.toFixed(1)}.jpg`,type:'jpeg',quality:70});}
 console.log(errs.join('\n')||'no errors');await b.close();})();
