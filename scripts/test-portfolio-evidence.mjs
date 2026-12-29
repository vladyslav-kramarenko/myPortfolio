import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const home=await readFile('preview/index.html','utf8');
const detail=await readFile('preview/projects/operational-reporting.html','utf8');
const portfolio=await readFile('preview/portfolio.html','utf8');
const featured=JSON.parse(await readFile('preview/featured-projects.json','utf8'));
assert.deepEqual(featured.featured,['leo-racer','numerical-methods']);
assert.ok(home.includes('data-project-id="proj-001" data-featured="false"'));
assert.ok(home.includes('data-project-id="proj-006" data-featured="false"'));
assert.ok(portfolio.includes('Not deployed as a public service.'));
assert.ok(home.includes('href="/projects/operational-reporting"'));
assert.ok(portfolio.includes('href="/projects/operational-reporting"'));
assert.ok(home.includes('LAGRANGE INTERPOLATION'));
assert.ok(home.includes('GAMEPLAY PREVIEW'));
for(const path of Array.from({length:11},(_,i)=>`leo-drive-film-${i}.webp`)){
  assert.ok(home.includes('/media/screenshots/'+path));
  const bytes=await readFile('preview/media/screenshots/'+path);
  assert.equal(bytes.toString('ascii',0,4),'RIFF');
  assert.equal(bytes.toString('ascii',8,12),'WEBP','Expected WebP screenshot');
}
const plot=home.match(/<path class="lagrange-curve" pathLength="1" d="([^"]+)"/)[1];
const samples=[...plot.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map(m=>[Number(m[1]),Number(m[2])]);
assert.equal(samples.length,121);
const knots=[[0,1],[1,3],[2,1],[3,2]];
for(let i=0;i<samples.length;i++){
  const x=i/40;
  const y=knots.reduce((sum,[xi,yi],j)=>sum+yi*knots.reduce((product,[xk],k)=>j===k?product:product*(x-xk)/(xi-xk),1),0);
  assert.ok(Math.abs(samples[i][0]-(38+82*x))<.011);
  assert.ok(Math.abs(samples[i][1]-(122-27*y))<.011);
}
for(let i=0;i<4;i++)assert.deepEqual(samples[i*40],[38+82*knots[i][0],122-27*knots[i][1]]);
assert.ok(home.includes('4 POINTS · DEGREE 3'));
assert.ok(detail.includes('No performance gains or quantified outcomes are claimed.'));
assert.ok(detail.includes('not a production architecture diagram or system screenshot.'));
console.log('EVIDENCE PASS: live public projects first, corporate and prototype links preserved, no invented metrics');
