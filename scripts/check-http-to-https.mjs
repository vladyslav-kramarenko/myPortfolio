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


// Diagnose GSC sitemap fetch errors without changing public content or security settings.
const sitemapDiagnostics=[
 ['https://kramarenko.info',10],
 ['https://fizz.kramarenko.info',21],
];
const diagnosticAgents=[
 ['default','SEO-sitemap-diagnostic/1.0'],
 ['browser','Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'],
 ['googlebot-UA','Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'],
 ['inspection-UA','Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)']
];
const diagnosticFailures=[];
for(const [origin,count] of sitemapDiagnostics){
 for(const [agent,userAgent] of diagnosticAgents){
  for(const path of ['/robots.txt','/sitemap.xml']){
   try{
    const res=await fetch(origin+path,{redirect:'manual',signal:AbortSignal.timeout(20000),headers:{'User-Agent':userAgent,'Accept':'*/*','Cache-Control':'no-cache'}});
    const body=await res.text();
    const type=res.headers.get('content-type')||'';
    const urls=[...body.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/g)].map(x=>x[1].trim());
    console.log('SITEMAP FETCH DIAGNOSTIC '+JSON.stringify({origin,path,agent,status:res.status,type,location:res.headers.get('location'),robots:res.headers.get('x-robots-tag'),cfMitigated:res.headers.get('cf-mitigated'),cache:res.headers.get('cf-cache-status'),bytes:Buffer.byteLength(body),urlCount:urls.length,bodyStart:body.slice(0,180)}));
    assert.equal(res.status,200,'Unexpected HTTP status');
    assert.ok(!res.headers.get('cf-mitigated'),'Cloudflare challenge response');
    if(path==='/sitemap.xml'){
     assert.match(type,/^(application|text)\/xml(?:\s*;|$)/i,'Unexpected XML MIME type');
     assert.match(body,/^\s*(?:<\?xml[^?]*\?>\s*)?<urlset\b/,'Response is not XML sitemap');
     assert.match(body,/<\/urlset>\s*$/,'Sitemap incomplete');
     assert.equal(urls.length,count,'Unexpected URL count');
     assert.equal(new Set(urls).size,count,'Duplicate URLs');
     assert.ok(urls.every(u=>new URL(u).origin===origin),'Unexpected sitemap origin');
    }else{
     assert.match(type,/^text\/plain(?:\s*;|$)/i,'Unexpected robots MIME type');
     assert.ok(body.includes('Sitemap: '+origin+'/sitemap.xml'),'Missing sitemap directive');
    }
   }catch(e){diagnosticFailures.push({origin,path,agent,error:String(e)});}
  }
 }
}
assert.deepEqual(diagnosticFailures,[],'Sitemap diagnostics failed (synthetic user agents, not verified Google traffic)');
console.log('SITEMAP FETCH DIAGNOSTIC PASS');
