// Read-only SEO deployment gate. Never deploys or changes Cloudflare.
import assert from 'node:assert/strict';

const apex = 'https://kramarenko.info';
const worker = 'https://myportfolio-production.kramarenko-vladyslav-92.workers.dev';
const routes = [
  '/', '/resume', '/portfolio', '/archive',
  '/projects/local-rag-support-bot', '/projects/teus-website',
  '/projects/production-workflow-integration', '/projects/lagrange-interpolation',
  '/projects/numerical-methods', '/projects/operational-reporting'
];
const get = async url => fetch(url, {
  redirect: 'manual', signal: AbortSignal.timeout(15000),
  headers: {'Cache-Control': 'no-cache'}
});

async function check(origin) {
  const sm = await get(origin + '/sitemap.xml');
  assert.equal(sm.status, 200, origin + '/sitemap.xml must return 200');
  assert.match(sm.headers.get('content-type') || '', /(?:application|text)\/xml/i, 'Invalid sitemap MIME');
  assert.doesNotMatch(sm.headers.get('x-robots-tag') || '', /noindex/i);
  const xml = await sm.text();
  assert.match(xml, /<urlset\b/);
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
  assert.deepEqual([...urls].sort(), routes.map(p => apex + p).sort(), origin + ': sitemap URLs differ from expected canonical routes');
  const robots = await get(origin + '/robots.txt');
  assert.equal(robots.status, 200, origin + '/robots.txt must return 200');
  const body = await robots.text();
  assert.ok(body.includes('Sitemap: ' + apex + '/sitemap.xml'), 'Missing canonical sitemap in robots.txt');
  assert.doesNotMatch(body, /^\s*Disallow:\s*\/\s*$/mi, 'robots.txt blocks the site');
  for (const path of routes) {
    const r = await get(origin + path);
    assert.equal(r.status, 200, origin + path + ' must return 200');
    assert.doesNotMatch(r.headers.get('x-robots-tag') || '', /noindex|nofollow/i);
    const html = await r.text();
    assert.ok(html.includes('<link rel="canonical" href="' + apex + path + '">'), 'Canonical mismatch: ' + origin + path);
    assert.match(html, /<meta name="robots" content="index,follow">/, 'Missing indexable robots meta: ' + origin + path);
  }
  console.log('SEO PASS: ' + origin + ' — sitemap, robots and ' + routes.length + ' canonical routes');
}
const results = await Promise.allSettled([check(apex), check(worker)]);
for (const [i, result] of results.entries()) {
  if (result.status === 'rejected') console.error([apex, worker][i] + ': ' + result.reason);
}
const www = await get('https://www.kramarenko.info/');
assert.ok([301, 308].includes(www.status), 'www must redirect permanently');
assert.equal(new URL(www.headers.get('location'), 'https://www.kramarenko.info/').href, apex + '/');
if (results.some(r => r.status === 'rejected')) process.exitCode = 1;
