// Capture the CURRENT public site, not an old design mockup.
// Run in GitHub Actions with an installed Chrome, never on an internal/private site.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,stat} from 'node:fs/promises';
import {spawn} from 'node:child_process';
const chrome=['/usr/bin/google-chrome','/usr/bin/google-chrome-stable','/usr/bin/chromium'].find(existsSync);
assert.ok(chrome,'Chrome/Chromium not available');
const out='preview/media/screenshots';
await mkdir(out,{recursive:true});
const sources=[
 {slug:'numerical-methods',url:'https://numerical.kramarenko.info/'},
 {slug:'lagrange',url:'https://lagrange.kramarenko.info/'},
 {slug:'leo-racer',url:'https://leo-racer.kramarenko.info/'},
 {slug:'tic-tac-toe',url:'https://tic-tac-toe.kramarenko.info/'},
 {slug:'portfolio',url:'https://kramarenko.info/'}
];
const capture=(url,file)=>new Promise((resolve,reject)=>{
 const child=spawn(chrome,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
 '--hide-scrollbars','--window-size=1280,850','--force-device-scale-factor=1',
 '--virtual-time-budget=6000','--run-all-compositor-stages-before-draw',
 '--screenshot='+file,url],{stdio:['ignore','ignore','pipe']});
 let err='',timeout=setTimeout(()=>child.kill('SIGKILL'),28000);
 child.stderr.on('data',d=>err+=String(d).slice(-3000));
 child.on('error',reject);
 child.on('exit',code=>{clearTimeout(timeout);code===0?resolve():reject(Error('Chrome '+code+': '+err.slice(-600)))});
});
let failed=[];
for(const {slug,url} of sources){
 try{
  const head=await fetch(url,{redirect:'follow',signal:AbortSignal.timeout(12000)});
  assert.equal(head.status,200,url+' HTTP '+head.status);
  assert.match(head.headers.get('content-type')||'',/text\/html/i,url+' not HTML');
  const file=out+'/'+slug+'.png';
  await capture(url,file);
  const {size}=await stat(file);
  assert.ok(size>18000&&size<4000000,slug+' unexpected screenshot size '+size);
  console.log('CURRENT SCREENSHOT '+slug+' '+url+' '+size+' bytes');
 }catch(e){
  console.error('SCREENSHOT UNAVAILABLE '+slug+' '+url+' '+String(e));
  failed.push(slug);
 }
}
if(failed.length)console.log('SKIPPED SCREENSHOTS: '+failed.join(', '));
// Safety: never publish an old screenshot in place of a failed capture;
// only replace files successfully captured in this run.
