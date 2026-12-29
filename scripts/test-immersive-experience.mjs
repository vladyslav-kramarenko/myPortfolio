// Real Chromium acceptance test for the immersive experiment; no npm dependencies.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, extname, sep } from 'node:path';
import { once } from 'node:events';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const root = resolve('preview');
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp'};
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const file = resolve(root, '.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)));
    if (!file.startsWith(root+sep)) throw Error('Invalid path');
    const bytes = await readFile(file);
    res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});
    res.end(bytes);
  } catch {res.writeHead(404);res.end();}
});
server.listen(0, '127.0.0.1');
await once(server,'listening');

const chromePath = ['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/google-chrome-stable']
  .find(path => existsSync(path));
assert.ok(chromePath,'No system Chrome/Chromium available for mobile motion regression');
const chromeDir = await mkdtemp(join(tmpdir(),'paper-motion-'));
const browser = spawn(chromePath, [
  '--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
  '--no-first-run','--disable-extensions','--remote-allow-origins=*',
  '--remote-debugging-port=0','--user-data-dir='+chromeDir,'about:blank'
], {stdio:'ignore'});

let ws;
try {
  let pageSocket;
  for (let attempt=0;attempt<250;attempt++) {
    if (browser.exitCode !== null) throw Error('Chrome exited with '+browser.exitCode);
    try {
      const port = (await readFile(join(chromeDir, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      const response = await fetch(`http://127.0.0.1:${port}/json`);
      const targets = await response.json();
      pageSocket = targets.find(t => t.type === 'page')?.webSocketDebuggerUrl;
      if (pageSocket) break;
    } catch {}
    await sleep(120);
  }
  assert.ok(pageSocket,'Could not connect to the headless Chrome debugging endpoint');

  ws = new WebSocket(pageSocket);
  await new Promise((resolve,reject)=>{
    ws.addEventListener('open',resolve,{once:true});
    ws.addEventListener('error',reject,{once:true});
  });
  let nextId=0;
  const pending=new Map();
  ws.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    const request=pending.get(message.id);
    if (!request) return;
    pending.delete(message.id);
    if(message.error)request.reject(Error(JSON.stringify(message.error)));
    else request.resolve(message.result);
  });
  function send(method,params={}) {
    return new Promise((resolve,reject)=>{
      const id=++nextId;
      pending.set(id,{resolve,reject});
      ws.send(JSON.stringify({id,method,params}));
    });
  }
  const errors=[];
  ws.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    if(message.method==='Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
  });
  async function evaluate(expression) {
    const response=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(response.exceptionDetails) throw Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
  }
  async function until(expression,message) {
    for(let i=0;i<100;i++) {
      if(await evaluate(expression))return;
      await sleep(80);
    }
    throw Error(message);
  }
  const base='http://127.0.0.1:'+server.address().port+'/';
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  // External activity/analytics is irrelevant to this offline browser test.
  await send('Network.setBlockedURLs',{urls:['https://*','http://raw.githubusercontent.com/*']});
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await send('Page.navigate',{url:base});
  await until("document.documentElement.classList.contains('desk-motion')",'Desktop controller not initialized');
  assert.equal(await evaluate("document.querySelector('.desk-project-link').getAttribute('href')"),'#projects');
  assert.equal(await evaluate("document.querySelector('.desk-resume-link').getAttribute('href')"),'/resume');
  assert.ok(await evaluate("document.querySelector('h1').getBoundingClientRect().width>0"));
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'Desktop horizontal overflow');
  await evaluate("window.scrollTo({top:Math.round(document.querySelector('.hero').offsetHeight*.35),behavior:'instant'})");
  await until("parseFloat(document.querySelector('.scene').style.getPropertyValue('--camera-scale'))>1",'Scroll camera did not advance');
  await evaluate("document.querySelector('.art-rag').scrollIntoView({block:'center',behavior:'instant'})");
  await until("document.querySelector('.art-rag').classList.contains('immersive-flow-active')",'RAG scene did not activate');
  await evaluate("window.scrollTo({top:0,behavior:'instant'})");
  await until("parseFloat(document.querySelector('.scene').style.getPropertyValue('--camera-scale'))===1",'Camera did not return to initial position');
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await until("!document.documentElement.classList.contains('desk-motion')",'Reduced-motion preference not respected');
  assert.ok(await evaluate("getComputedStyle(document.querySelector('.scene')).transform==='none'"),'Camera remains transformed under reduced motion');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await send('Page.navigate',{url:base+'?mobile-test'});
  await until("document.readyState==='complete' && document.documentElement.classList.contains('desk-motion')",'Mobile motion controller unavailable');
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'Mobile horizontal overflow');
  assert.ok(await evaluate("document.querySelector('.desk-project-link').getBoundingClientRect().width>0"));
  assert.ok(await evaluate("document.querySelectorAll('#featuredProjects article').length>=3"));
  await evaluate("window.scrollTo({top:Math.round(document.querySelector('.hero').offsetHeight*.42),behavior:'instant'})");
  await until("parseFloat(document.querySelector('.scene').style.getPropertyValue('--camera-scale'))>1.03",'Phone camera does not animate on scroll');
  assert.ok(await evaluate("getComputedStyle(document.querySelector('.scene')).transform!=='none'"),'Phone camera transform not rendered');
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'Mobile camera causes horizontal overflow');
  await until("!!document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left')",'Paper transition not updated on phone');
  const before=await evaluate("parseFloat(document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left'))");
  await evaluate("window.scrollTo({top:Math.max(0,scrollY+document.querySelector('.desk-paper-bridge').getBoundingClientRect().top-innerHeight*.42),behavior:'instant'})");
  await until("parseFloat(document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left'))<.5",'Paper transition does not unfold on phone');
  assert.ok(before>=0);

  await evaluate("document.querySelector('.art-rag').scrollIntoView({block:'center',behavior:'instant'})");
  await until("document.querySelector('.art-rag').classList.contains('immersive-flow-active')",'RAG flow does not animate on phone');
  await until("!!document.querySelector('#featuredProjects [data-rag-demo]:not([hidden])')",'RAG demo missing');
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#featuredProjects .project-card'),c=>c.dataset.projectId)"),['proj-006','leo-racer','numerical-methods']);
  await evaluate("document.querySelector('[data-question=\"invoice copy\"]').click()");
  assert.match(await evaluate("document.querySelector('[data-rag-source]').textContent"),/Billing guide/);
  await evaluate("document.querySelector('[data-question=\"international shipping\"]').click()");
  assert.equal(await evaluate("document.querySelector('[data-rag-source]').textContent"),'No matching source');
  await evaluate("document.querySelector('[data-question=\"password reset\"]').click()");
  assert.match(await evaluate("document.querySelector('[data-rag-answer]').textContent"),/Reset password/);
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'RAG demo overflows mobile');
  await evaluate("document.querySelector('.art-live').scrollIntoView({block:'center',behavior:'instant'})");
  await until("parseFloat(document.querySelector('.art-live').style.getPropertyValue('--image-scale'))>1.05",'Leo Racer image has no scroll motion on phone');
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await until("!document.documentElement.classList.contains('desk-motion')",'Mobile reduced motion not respected');
  assert.ok(await evaluate("getComputedStyle(document.querySelector('.scene')).transform==='none'"),'Phone still animated in reduced-motion mode');
  // Reproduce an Android Chrome toolbar collapse/expansion at a constant layout width.
  // Cover both normal phone and "desktop site" (wide CSS viewport) modes.
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  for(const [width,height] of [[390,844],[820,1180]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await send('Page.navigate',{url:base+'?toolbar='+width});
    await until("document.readyState==='complete' && document.documentElement.classList.contains('desk-motion') && !!document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left')",'Viewport fold not initialized');
    const range=await evaluate(`(()=>{const h=innerHeight,top=document.querySelector('.desk-paper-bridge').getBoundingClientRect().top+scrollY;const start=Math.max(0,top-h*.94),end=Math.max(start+90,top-h*.48);return {start,end,mid:Math.round((start+end)/2)};})()`);
    await evaluate(`window.scrollTo({top:${range.mid},behavior:'instant'})`);
    await until("parseFloat(document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left'))>0.5 && parseFloat(document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left'))<30",'Fold not in intermediate perspective');
    const intermediate=await evaluate("document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left')");
    for(const nextHeight of [height-120,height+100,height]){
      await send('Emulation.setDeviceMetricsOverride',{width,height:nextHeight,deviceScaleFactor:1,mobile:true});
      await evaluate(`window.scrollTo({top:${range.mid},behavior:'instant'})`);
      await sleep(180);
      assert.equal(await evaluate("document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left')"),intermediate,`Paper perspective changed at fixed scrollY on ${width}px toolbar resize`);
    }
    await evaluate(`window.scrollTo({top:${Math.ceil(range.end+Math.max(150,height))},behavior:'instant'})`);
    await until("document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left')==='0.00%'",'Fast swipe failed to settle flat paper');
    await send('Emulation.setDeviceMetricsOverride',{width,height:height-160,deviceScaleFactor:1,mobile:true});
    await sleep(180);
    assert.equal(await evaluate("document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left')"),'0.00%','Flat paper returned to perspective during toolbar resize');
    await evaluate(`window.scrollTo({top:${range.mid},behavior:'instant'})`);
    await until("parseFloat(document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left'))>0.5",'Intentional reverse scroll did not fold paper');
  }
  assert.deepEqual(errors,[],'Unhandled browser exceptions');
  // Disable scripts: statically published navigation and case descriptions remain present.
  await send('Emulation.setScriptExecutionDisabled',{value:true});
  await send('Page.navigate',{url:base+'?no-js'});
  await sleep(500);
  await send('DOM.enable');
  const document=await send('DOM.getDocument');
  const nodeId=document.root.nodeId;
  for(const selector of ['h1','.desk-project-link','#projects','#featuredProjects article','#experience','#contact']){
    const match=await send('DOM.querySelector',{nodeId,selector});
    assert.ok(match.nodeId,'Static fallback missing '+selector);
  }
  console.log('IMMERSIVE PASS: desktop camera, workflow, reverse scroll, reduced motion, 390px touch camera, paper, RAG retrieval, image motion, mobile reduced-motion, stable toolbar resize 390px/820px, fast swipe and reverse fold, no-JS content');
} finally {
  ws?.close();
  browser.kill('SIGKILL');
  server.close();
  if(browser.exitCode===null && browser.signalCode===null) await Promise.race([once(browser,'exit'),sleep(2000)]);
  await rm(chromeDir,{recursive:true,force:true,maxRetries:4,retryDelay:150});
}
