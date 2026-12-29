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
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg'};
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

  async function checkIndustries(viewport){
    assert.equal(await evaluate("document.querySelectorAll('#experience .experience-file').length"),3);
    assert.equal(await evaluate("document.querySelectorAll('.industry-scene').length"),5);
    for(let i=0;i<5;i++){
      const top=await evaluate(`document.querySelectorAll('.industry-scene')[${i}].getBoundingClientRect().top+scrollY`);
      await evaluate(`window.scrollTo({top:${Math.round(top-viewport*.78)},behavior:'instant'})`);
      await until(`(()=>{const p=parseFloat(document.querySelectorAll('.industry-scene')[${i}].style.getPropertyValue('--industry-progress'));return p>0&&p<1})()`,'Industry scene did not follow scroll '+i);
      await evaluate(`window.scrollTo({top:${Math.round(top-viewport*.35)},behavior:'instant'})`);
      await until(`parseFloat(document.querySelectorAll('.industry-scene')[${i}].style.getPropertyValue('--industry-progress'))===1`,'Industry scene did not complete '+i);
      await evaluate(`window.scrollTo({top:${Math.round(top-viewport*.78)},behavior:'instant'})`);
      await until(`parseFloat(document.querySelectorAll('.industry-scene')[${i}].style.getPropertyValue('--industry-progress'))<1`,'Industry scroll did not reverse '+i);
    }
    const orbitTop=await evaluate("document.querySelector('.prolisok-orbit').getBoundingClientRect().top+scrollY");
    await evaluate(`window.scrollTo({top:${Math.round(orbitTop-viewport*.92)},behavior:'instant'})`);
    await until("Array.from(document.querySelectorAll('.orbit-sheet')).every(i=>i.complete&&i.naturalWidth===2000&&i.naturalHeight===225)",'Original orbit strips not loaded');
    await until("Number(document.querySelector('.prolisok-orbit').dataset.orbitFrame)===0",'Orbit start frame not shown');
    await evaluate(`window.scrollTo({top:${Math.round(orbitTop-viewport*.67)},behavior:'instant'})`);
    await until("Number(document.querySelector('.prolisok-orbit').dataset.orbitFrame)>10 && Number(document.querySelector('.prolisok-orbit').dataset.orbitFrame)<24",'Orbit does not advance with scroll');
    await evaluate(`window.scrollTo({top:${Math.round(orbitTop-viewport*.35)},behavior:'instant'})`);
    await until("Number(document.querySelector('.prolisok-orbit').dataset.orbitFrame)===34",'Orbit final frame not shown');
    await evaluate(`window.scrollTo({top:${Math.round(orbitTop-viewport*.67)},behavior:'instant'})`);
    await until("Number(document.querySelector('.prolisok-orbit').dataset.orbitFrame)<24",'Orbit does not reverse');
    const catTop=await evaluate("document.querySelector('.justcat-preview').getBoundingClientRect().top+scrollY");
    await evaluate(`window.scrollTo({top:${Math.round(catTop-viewport*.92)},behavior:'instant'})`);
    await until("document.querySelectorAll('.justcat-strip').length===8&&Array.from(document.querySelectorAll('.justcat-strip')).every(i=>i.complete&&i.naturalWidth===1260&&i.naturalHeight===448)",'Just Cat strips not loaded');
    await until("Number(document.querySelector('.justcat-preview').dataset.videoFrame)===0",'Just Cat first frame not shown');
    await evaluate(`window.scrollTo({top:${Math.round(catTop-viewport*.67)},behavior:'instant'})`);
    await until("Number(document.querySelector('.justcat-preview').dataset.videoFrame)>12&&Number(document.querySelector('.justcat-preview').dataset.videoFrame)<28",'Just Cat does not rotate on scroll');
    await evaluate(`window.scrollTo({top:${Math.round(catTop-viewport*.35)},behavior:'instant'})`);
    await until("Number(document.querySelector('.justcat-preview').dataset.videoFrame)===39",'Just Cat final frame not shown');
    await evaluate(`window.scrollTo({top:${Math.round(catTop-viewport*.67)},behavior:'instant'})`);
    await until("Number(document.querySelector('.justcat-preview').dataset.videoFrame)<28",'Just Cat does not reverse');
    const ecoTop=await evaluate("document.querySelector('.ecofuel-preview').getBoundingClientRect().top+scrollY");
    await evaluate(`window.scrollTo({top:${Math.round(ecoTop-viewport*.92)},behavior:'instant'})`);
    await until("document.querySelectorAll('.ecofuel-frame').length===3&&Array.from(document.querySelectorAll('.ecofuel-frame')).every(i=>i.complete&&i.naturalWidth===202&&i.naturalHeight===360)",'Ecofuel original preview stills not loaded');
    await until("getComputedStyle(document.querySelector('.ecofuel-frame:last-child')).opacity==='0'",'Ecofuel first still missing');
    await evaluate(`window.scrollTo({top:${Math.round(ecoTop-viewport*.54)},behavior:'instant'})`);
    await until("Number(getComputedStyle(document.querySelector('.ecofuel-frame:last-child')).opacity)>0&&Number(getComputedStyle(document.querySelector('.ecofuel-frame:last-child')).opacity)<1",'Ecofuel dissolve missing');
    await evaluate(`window.scrollTo({top:${Math.round(ecoTop-viewport*.35)},behavior:'instant'})`);
    await until("getComputedStyle(document.querySelector('.ecofuel-frame:last-child')).opacity==='1'",'Ecofuel final still missing');
    await evaluate(`window.scrollTo({top:${Math.round(ecoTop-viewport*.92)},behavior:'instant'})`);
    await until("getComputedStyle(document.querySelector('.ecofuel-frame:last-child')).opacity==='0'",'Ecofuel dissolve does not reverse');
    const desireTop=await evaluate("document.querySelector('.desire-progress').getBoundingClientRect().top+scrollY");
    await evaluate(`window.scrollTo({top:${Math.round(desireTop-viewport*.35)},behavior:'instant'})`);
    await until("Array.from(document.querySelectorAll('.desire-frame img')).every(i=>i.complete&&i.naturalWidth===480&&i.naturalHeight===270)",'Authentic Desire photos not loaded');
    await until("getComputedStyle(document.querySelector('.desire-frame:last-child')).opacity==='1'",'Final Desire photo not shown');
    await evaluate(`window.scrollTo({top:${Math.round(desireTop-viewport*.92)},behavior:'instant'})`);
    await until("getComputedStyle(document.querySelector('.desire-frame:last-child')).opacity==='0'",'Desire photo does not reverse');
    assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'Industry dossier horizontal overflow');
    assert.ok(await evaluate("Array.from(document.querySelectorAll('.file-identity h3,.time-info .jobname')).every(e=>getComputedStyle(e).opacity==='1'&&e.getBoundingClientRect().height>0)"),'Employer text must remain readable');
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
  await evaluate("document.querySelector('.art-live').scrollIntoView({block:'center',behavior:'instant'})");
  await until("parseFloat(document.querySelector('.art-live').style.getPropertyValue('--image-scale'))>1.05",'Leo Racer screenshot motion missing');
  await until("Number(document.querySelector('.art-leo').dataset.leoFrame)===54",'Desktop Leo gameplay sequence did not settle');
  await until("document.querySelectorAll('.leo-film-strip').length===11&&Array.from(document.querySelectorAll('.leo-film-strip')).every(img=>img.complete&&img.naturalWidth===1600&&img.naturalHeight===400)",'Recorded gameplay strips not loaded');
  const desktopLagTop=await evaluate("Math.round(document.querySelector('.art-lagrange').getBoundingClientRect().top+scrollY)");
  await evaluate(`window.scrollTo({top:${Math.round(desktopLagTop-900*.62)},behavior:'instant'})`);
  await until("parseFloat(document.querySelector('.art-lagrange').style.getPropertyValue('--lagrange-curve-offset'))>0 && parseFloat(document.querySelector('.art-lagrange').style.getPropertyValue('--lagrange-curve-offset'))<1",'Desktop Lagrange curve does not follow scroll');
  await checkIndustries(900);
  await evaluate("window.scrollTo({top:0,behavior:'instant'})");
  await until("parseFloat(document.querySelector('.scene').style.getPropertyValue('--camera-scale'))===1",'Camera did not return to initial position');
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await until("matchMedia('(prefers-reduced-motion: reduce)').matches",'Chrome did not report emulated reduced-motion setting');
  await until("!document.documentElement.classList.contains('desk-motion')",'Reduced-motion preference not respected');
  assert.ok(await evaluate("getComputedStyle(document.querySelector('.scene')).transform==='none'"),'Camera remains transformed under reduced motion');
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  await send('Page.navigate',{url:base+'?mobile-test'});
  await until("document.readyState==='complete' && document.documentElement.classList.contains('desk-motion')",'Mobile motion controller unavailable');
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'Mobile horizontal overflow');
  assert.ok(await evaluate("document.querySelector('.desk-project-link').getBoundingClientRect().width>0"));
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('#featuredProjects .project-card'),c=>c.dataset.projectId)"),['leo-racer','numerical-methods']);
  await evaluate("window.scrollTo({top:Math.round(document.querySelector('.hero').offsetHeight*.42),behavior:'instant'})");
  await until("parseFloat(document.querySelector('.scene').style.getPropertyValue('--camera-scale'))>1.03",'Phone camera does not animate on scroll');
  assert.ok(await evaluate("getComputedStyle(document.querySelector('.scene')).transform!=='none'"),'Phone camera transform not rendered');
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'Mobile camera causes horizontal overflow');
  await until("!!document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left')",'Paper transition not updated on phone');
  const before=await evaluate("parseFloat(document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left'))");
  await evaluate("window.scrollTo({top:Math.max(0,scrollY+document.querySelector('.desk-paper-bridge').getBoundingClientRect().top-innerHeight*.42),behavior:'instant'})");
  await until("parseFloat(document.querySelector('.desk-paper-bridge').style.getPropertyValue('--paper-left'))<.5",'Paper transition does not unfold on phone');
  assert.ok(before>=0);

  await evaluate("document.querySelector('.art-live').scrollIntoView({block:'center',behavior:'instant'})");
  await until("parseFloat(document.querySelector('.art-live').style.getPropertyValue('--image-scale'))>1.05",'Leo Racer image has no scroll motion on phone');
  const leoTop=await evaluate("Math.round(document.querySelector('.art-leo').getBoundingClientRect().top+scrollY)");
  const leoHeight=await evaluate("innerHeight");
  await evaluate(`window.scrollTo({top:${Math.round(leoTop-leoHeight*.88)},behavior:'instant'})`);
  await until("Number(document.querySelector('.art-leo').dataset.leoFrame)===0",'Leo welcome does not remain visible on entry');
  await evaluate(`window.scrollTo({top:${Math.round(leoTop-leoHeight*.73)},behavior:'instant'})`);
  await until("Number(document.querySelector('.art-leo').dataset.leoFrame)>5 && Number(document.querySelector('.art-leo').dataset.leoFrame)<45",'Leo recorded gameplay does not advance');
  await evaluate(`window.scrollTo({top:${Math.round(leoTop-leoHeight*.40)},behavior:'instant'})`);
  await until("Number(document.querySelector('.art-leo').dataset.leoFrame)===54",'Gameplay view did not settle');
  await evaluate(`window.scrollTo({top:${Math.round(leoTop-leoHeight*.88)},behavior:'instant'})`);
  await until("Number(document.querySelector('.art-leo').dataset.leoFrame)===0",'Leo sequence did not reverse');
  // Scroll to the same geometry at three positions; the chart must be driven by scroll alone.
  const lagrangeTop=await evaluate("Math.round(document.querySelector('.art-lagrange').getBoundingClientRect().top+scrollY)");
  const lagrangeHeight=await evaluate("innerHeight");
  await evaluate(`window.scrollTo({top:${Math.round(lagrangeTop-lagrangeHeight*.85)},behavior:'instant'})`);
  await until("parseFloat(document.querySelector('.art-lagrange').style.getPropertyValue('--lagrange-progress'))>0 && parseFloat(document.querySelector('.art-lagrange').style.getPropertyValue('--lagrange-progress'))<1",'Lagrange knots do not reveal on phone');
  await evaluate(`window.scrollTo({top:${Math.round(lagrangeTop-lagrangeHeight*.62)},behavior:'instant'})`);
  await until("parseFloat(document.querySelector('.art-lagrange').style.getPropertyValue('--lagrange-curve-offset'))>0 && parseFloat(document.querySelector('.art-lagrange').style.getPropertyValue('--lagrange-curve-offset'))<1",'Lagrange curve not partially drawn');
  const partialCurve=await evaluate("parseFloat(document.querySelector('.art-lagrange').style.getPropertyValue('--lagrange-curve-offset'))");
  await evaluate(`window.scrollTo({top:${Math.round(lagrangeTop-lagrangeHeight*.40)},behavior:'instant'})`);
  await until("parseFloat(document.querySelector('.art-lagrange').style.getPropertyValue('--lagrange-curve-offset'))===0",'Lagrange curve not complete');
  await evaluate(`window.scrollTo({top:${Math.round(lagrangeTop-lagrangeHeight*.62)},behavior:'instant'})`);
  await until(`Math.abs(parseFloat(document.querySelector('.art-lagrange').style.getPropertyValue('--lagrange-curve-offset'))-${partialCurve})<.03`,'Lagrange did not reverse with scroll');
  assert.equal(await evaluate("document.querySelectorAll('.art-lagrange input,.art-lagrange button').length"),0);
  assert.ok(await evaluate("document.documentElement.scrollWidth<=innerWidth+1"),'Lagrange diagram overflow');
  await checkIndustries(844);
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await until("!document.documentElement.classList.contains('desk-motion')",'Mobile reduced motion not respected');
  assert.ok(await evaluate("getComputedStyle(document.querySelector('.scene')).transform==='none'"),'Phone still animated in reduced-motion mode');
  assert.equal(await evaluate("parseFloat(getComputedStyle(document.querySelector('.lagrange-curve')).strokeDashoffset)"),0,'Reduced-motion plot must show full curve');
  assert.equal(await evaluate("Number(getComputedStyle(document.querySelector('.leo-film-strip[data-sheet=\"0\"]')).opacity)"),1,'Reduced-motion Leo must show static welcome');
  assert.equal(await evaluate("document.querySelector('.art-leo').dataset.leoFrame"),'0');
  assert.ok(await evaluate("Array.from(document.querySelectorAll('.industry-scene')).every(e=>getComputedStyle(e).getPropertyValue('--industry-progress').trim()==='1')"),'Reduced-motion industry scenes must be complete');
  assert.equal(await evaluate("document.querySelector('.prolisok-orbit').dataset.orbitFrame"),'0');
  assert.equal(await evaluate("document.querySelector('.justcat-preview').dataset.videoFrame"),'0');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.ecofuel-frame:last-child')).opacity"),'0');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.justcat-strip[data-sheet=\"0\"]')).opacity"),'1');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.desire-frame:last-child')).opacity"),'1');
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
  for(const selector of ['h1','.desk-project-link','#projects','#featuredProjects article','.lagrange-curve','.leo-film-strip[data-sheet="0"]','#experience','.industry-siding','.industry-resort','.industry-building','.justcat-preview','.justcat-strip[data-sheet="0"]','.ecofuel-preview','.ecofuel-frame:first-child','#contact']){
    const match=await send('DOM.querySelector',{nodeId,selector});
    assert.ok(match.nodeId,'Static fallback missing '+selector);
  }
  console.log('IMMERSIVE PASS: desktop camera, public project scene, reverse scroll, reduced motion, 390px touch camera, paper, Leo welcome and reversible Sea to Sky transition, Lagrange knots and reversible curve, five reversible industry scenes, mobile reduced-motion, stable toolbar resize 390px/820px, fast swipe and reverse fold, no-JS content');
} finally {
  ws?.close();
  browser.kill('SIGKILL');
  server.close();
  if(browser.exitCode===null && browser.signalCode===null) await Promise.race([once(browser,'exit'),sleep(2000)]);
  await rm(chromeDir,{recursive:true,force:true,maxRetries:4,retryDelay:150});
}
