// Public endpoint smoke check — HTTP -> HTTPS after Cloudflare Always Use HTTPS.
import assert from 'node:assert/strict';
const get=url=>fetch(url,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{'Cache-Control':'no-cache'}});
for(const path of ['/','/resume','/projects/lagrange-interpolation']){
 const url='http://kramarenko.info'+path;
 const r=await get(url);
 const location=r.headers.get('location');
 console.log('APEX HTTP '+JSON.stringify({url,status:r.status,location}));
 assert.equal(r.status,301,'Cloudflare should issue 301 for HTTP '+path);
 assert.equal(new URL(location,url).href,'https://kramarenko.info'+path,'Bad redirect target '+path);
 const t=await fetch('https://kramarenko.info'+path,{redirect:'follow',signal:AbortSignal.timeout(12000)});
 assert.equal(t.status,200,'HTTPS destination does not load '+path);
}
for(const host of ['dev','old','lagrange']){
 const url='https://'+host+'.kramarenko.info/';
 const r=await get(url);
 console.log('SUBDOMAIN '+JSON.stringify({url,status:r.status,robots:r.headers.get('x-robots-tag')}));
 assert.equal(r.status,200,'Subdomain '+host+' is not reachable');
 if(host==='dev')assert.match(r.headers.get('x-robots-tag')||'',/noindex/i,'DEV should remain noindex');
}
for(const path of ['/', '/resume', '/projects/lagrange-interpolation?ref=check&v=1']){
 const from='https://www.kramarenko.info'+path;
 const r=await get(from);
 const loc=r.headers.get('location');
 console.log('WWW '+JSON.stringify({from,status:r.status,location:loc}));
 assert.equal(r.status,301,'Expected permanent www to apex redirect for '+path);
 assert.equal(new URL(loc,from).href,'https://kramarenko.info'+path,
   'WWW redirect must preserve path and query: '+path);
 const end=await fetch(from,{redirect:'follow',signal:AbortSignal.timeout(12000)});
 assert.equal(end.status,200,'Redirected www destination must load: '+path);
 assert.equal(end.url,'https://kramarenko.info'+path,
   'WWW request ended at an unexpected URL: '+path);
}
console.log('HTTPS AND WWW REDIRECT PASS');


// Exact historical URLs reported in Google Search Console on 2026-12-05.
// Read-only checks: follow each hop, disallow loops and off-site destinations.
const apex='https://kramarenko.info';
const legacyCases=[
 ['https://kramarenko.info/index.html','/'],
 ['http://kramarenko.info/','/'],
 ['http://www.kramarenko.info/','/'],
 ['https://www.kramarenko.info/index.html','/'],
 ['https://www.kramarenko.info/','/'],
 ['https://www.kramarenko.info/home','/'],
 ['https://kramarenko.info/home','/'],
 ['https://www.kramarenko.info/portfolio/ecofuel-plus','/archive#ecofuel-plus']
];
for(const [start,expected] of legacyCases){
 const seen=new Set();
 const chain=[];
 let url=new URL(start);
 for(let hop=0;hop<6;hop++){
  assert.ok(!seen.has(url.href),'Redirect loop: '+start);
  seen.add(url.href);
  const r=await get(url);
  if([301,302,303,307,308].includes(r.status)){
   const location=r.headers.get('location');
   assert.ok(location,'Missing redirect Location: '+url);
   const next=new URL(location,url);
   assert.ok(['kramarenko.info','www.kramarenko.info'].includes(next.hostname),'Unexpected redirect host: '+next);
   chain.push({status:r.status,from:url.href,to:next.href});
   url=next;
   continue;
  }
  assert.equal(r.status,200,'Broken historical URL: '+start+' -> '+url);
  assert.equal(url.href,apex+expected,'Wrong final destination: '+start);
  assert.ok(chain.length>0,'Historical URL must redirect: '+start);
  const html=await r.text();
  assert.ok(html.includes('<link rel="canonical" href="'+apex+url.pathname+'">'),'Missing canonical at '+url);
  if(url.hash)assert.ok(html.includes('id="'+decodeURIComponent(url.hash.slice(1))+'"'),'Missing archive anchor: '+url);
  console.log('GSC HISTORICAL URL PASS '+JSON.stringify({start,chain,destination:url.href}));
  break;
 }
 assert.ok(seen.size<=6 && chain.length<6,'Too many redirects: '+start);
}
const expectedRoutes=['/','/resume','/portfolio','/archive','/projects/local-rag-support-bot','/projects/teus-website','/projects/production-workflow-integration','/projects/lagrange-interpolation','/projects/numerical-methods','/projects/operational-reporting'];
const sitemap=await get(apex+'/sitemap.xml');
assert.equal(sitemap.status,200,'Public sitemap unavailable');
const xml=await sitemap.text();
const actual=[...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)].map(m=>m[1].trim());
assert.deepEqual(actual.slice().sort(),expectedRoutes.map(p=>apex+p).sort(),'Public sitemap must contain exactly all ten canonical pages');
const robots=await get(apex+'/robots.txt');
assert.equal(robots.status,200,'Public robots.txt unavailable');
assert.ok((await robots.text()).includes('Sitemap: '+apex+'/sitemap.xml'),'Public robots.txt missing sitemap declaration');
for(const route of expectedRoutes){
 const r=await get(apex+route);
 assert.equal(r.status,200,'Sitemap URL not directly available: '+route);
 assert.ok(!/noindex/i.test(r.headers.get('x-robots-tag')||''),'Sitemap URL has noindex header: '+route);
 const html=await r.text();
 assert.ok(html.includes('<link rel="canonical" href="'+apex+route+'">'),'Sitemap canonical mismatch: '+route);
 assert.ok(html.includes('<meta name="robots" content="index,follow">'),'Sitemap URL not indexable: '+route);
}
console.log('GSC SITEMAP PASS: '+expectedRoutes.length+' canonical URLs, robots declaration and live HTML');
