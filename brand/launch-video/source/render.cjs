const { chromium } = require('playwright');
const { spawn } = require('child_process');
const FPS=30, DUR=30.5, N=Math.round(FPS*DUR);
(async()=>{
 const ff=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-framerate',String(FPS),'-i','-','-i','music.wav','-c:v','libx264','-preset','medium','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-shortest','-movflags','+faststart','handlepay-launch.mp4'],{stdio:['pipe','inherit','inherit']});
 const b=await chromium.launch();const p=await b.newPage({viewport:{width:1920,height:1080}});
 await p.goto('file:///tmp/claude-0/video/film.html');await p.evaluate(()=>document.fonts.ready);
 const t0=Date.now();
 for(let i=0;i<N;i++){await p.evaluate(t=>window.render(t),i/FPS);const buf=await p.screenshot({type:'jpeg',quality:95});
  if(!ff.stdin.write(buf))await new Promise(r=>ff.stdin.once('drain',r));
  if(i%150===0)console.log('frame',i,((Date.now()-t0)/1000).toFixed(0)+'s');}
 ff.stdin.end();await b.close();await new Promise(r=>ff.on('close',r));console.log('done');})();
