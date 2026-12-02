import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
const home=await readFile('preview/index.html','utf8');
const library=await readFile('preview/portfolio.html','utf8');
for(const slug of ['lagrange','leo-racer','tic-tac-toe','numerical-methods']){
 const src='/media/screenshots/'+slug+'.png';
 assert.ok(library.includes(src),'Screenshot missing in library '+slug);
 assert.ok((await stat('preview'+src)).size>18000,'Invalid screenshot '+slug);
}
assert.ok(home.includes('/media/screenshots/leo-racer.png'));
assert.ok(home.includes('/media/screenshots/numerical-methods.png'));
assert.ok(library.includes('id="cmvi"'),'Historical CMVI project must remain listed');
assert.ok(library.includes('Current live screenshot · 2026'),'Numerical Methods must display the current screenshot');
console.log('MEDIA PASS: four current screenshots, history correctly labeled');
