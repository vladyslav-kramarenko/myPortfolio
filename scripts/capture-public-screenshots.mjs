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
// Numerical Methods can hold browser network connections open indefinitely.
// CDP can capture the rendered viewport without waiting for Chrome's page-load exit.
const captureWithCDP=async(url,file)=>{
 const {mkdtemp,rm,writeFile}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const userDir=await mkdtemp(join(tmpdir(),'screenshots-cdp-'));
 const child=spawn(chrome,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
 '--no-first-run','--disable-extensions','--disable-background-networking','--remote-allow-origins=*',
 '--remote-debugging-port=9327','--user-data-dir='+userDir,'about:blank'],{stdio:'ignore'});
 let ws;
 try{
  let endpoint;
  for(let i=0;i<100;i++){
   if(child.exitCode!==null)throw Error('CDP Chrome exited '+child.exitCode);
   try{
    const targets=await (await fetch('http://127.0.0.1:9327/json')).json();
    endpoint=targets.find(x=>x.type==='page')?.webSocketDebuggerUrl;
    if(endpoint)break;
   }catch{}
   await sleep(100);
  }
  assert.ok(endpoint,'CDP endpoint unavailable');
  ws=new WebSocket(endpoint);
  await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
  let seq=0;const pending=new Map();
  ws.addEventListener('message',ev=>{
   const msg=JSON.parse(ev.data),wait=pending.get(msg.id);if(!wait)return;
   pending.delete(msg.id);msg.error?wait.reject(Error(JSON.stringify(msg.error))):wait.resolve(msg.result);
  });
  const cmd=(method,params={})=>new Promise((resolve,reject)=>{
   const id=++seq;
   const timeout=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method));},30000);
   pending.set(id,{resolve:result=>{clearTimeout(timeout);resolve(result)},reject:e=>{clearTimeout(timeout);reject(e)}});
   ws.send(JSON.stringify({id,method,params}));
  });
  await cmd('Page.enable');
  // This is a static overview page. Disable scripts before navigation to avoid
  // long-running math/animation work blocking the compositor on hosted runners.
  await cmd('Emulation.setScriptExecutionDisabled',{value:true});
  await cmd('Emulation.setDeviceMetricsOverride',{width:1050,height:1536,deviceScaleFactor:1,mobile:false});
  await cmd('Page.navigate',{url});
  await sleep(1700);
  const result=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:false,fromSurface:false});
  await writeFile(file,Buffer.from(result.data,'base64'));
 }finally{
  ws?.close();child.kill('SIGKILL');await rm(userDir,{recursive:true,force:true});
 }
};
let failed=[];
for(const {slug,url} of sources){
 try{
  const head=await fetch(url,{redirect:'follow',signal:AbortSignal.timeout(12000)});
  assert.equal(head.status,200,url+' HTTP '+head.status);
  assert.match(head.headers.get('content-type')||'',/text\/html/i,url+' not HTML');
  const file=out+'/'+slug+'.png';
  if(slug==='numerical-methods'){
    await captureWithCDP(url,file);
  } else {
    await capture(url,file);
  }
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
