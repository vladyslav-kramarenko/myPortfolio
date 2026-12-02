import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
const home=await readFile('preview/index.html','utf8');
const library=await readFile('preview/portfolio.html','utf8');
for(const slug of ['lagrange','leo-racer','tic-tac-toe']){
 const src='/media/screenshots/'+slug+'.png';
 assert.ok(library.includes(src),'Screenshot missing in library '+slug);
 assert.ok((await stat('preview'+src)).size>18000,'Invalid screenshot '+slug);
}
assert.ok(home.includes('/media/screenshots/leo-racer.png'));
assert.ok(library.includes('Historical preview, not current UI'));
console.log('MEDIA PASS: three current screenshots, history correctly labeled');
