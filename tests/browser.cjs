'use strict';
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');

async function check() {
  const browser = await chromium.launch({channel:'chrome',headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1160,height:840},acceptDownloads:true});
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.on('request', r => { if (/^https?:/.test(r.url())) errors.push('Unexpected request'); });
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(path.resolve('dist/DiffPeel.html')).href);
    const get = id => page.locator('#'+id);
    const press = id => get(id).click({timeout:4000});
    const example = key => get('examples').selectOption(key);
    const input = async (i,buffer) => {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'),press('pick'+i)]);
      await chooser.setFiles({name:'personal.txt',mimeType:'text/plain',buffer});
    };
    const download = async id => {
      const [save] = await Promise.all([page.waitForEvent('download'),press(id)]);
      return fs.readFileSync(await save.path());
    };
    assert.match(await get('counts').innerText(),/7 ↵/);
    assert.match(await get('rows').innerText(),/retries = 5/);
    await page.screenshot({path:'dist/DiffPeel.png',fullPage:true});
    await press('eol');
    assert.equal(await page.locator('.line.eol').count(),7);
    await press('all');
    assert.equal(await page.locator('.line:not(.head)').count(),9);
    assert.deepEqual(await download('save'),fs.readFileSync('examples/clean.after.txt'));
    await example('mixed');
    assert.ok(!await get('save').isVisible());
    await example('eof');
    assert.match(await get('rows').innerText(),/LF → EOF/);
    await example('clean');
    assert.ok(!await get('save').isVisible());
    await example('utf16');
    assert.deepEqual(await download('save'),Buffer.from('\ufeff标题 🚀\r\n版本 2\r\n','utf16le'));
    await press('lang');
    assert.equal(await get('own').innerText(),'比较我的文件');
    await page.setViewportSize({width:360,height:740});
    await page.screenshot({path:'dist/DiffPeel-mobile.png',fullPage:true});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    await press('own');
    const src = 'private\r\n<script>\r\n';
    await input(0, Buffer.from(src));
    await input(1, Buffer.from('private\n<img>\n'));
    await get('report').waitFor({state:'visible'});
    assert.equal(await page.locator('#rows img').count(),0);
    assert.equal((await download('save')).toString(),'private\r\n<img>\r\n');
    const raw = (await download('json')).toString();
    assert.doesNotMatch(raw,/personal|private|rows|img/);
    assert.equal(JSON.parse(raw).eolOnly,1);
    await press('swap');
    assert.equal((await download('save')).toString(),'private\n<script>\n');
    await input(1, Buffer.from([0]));
    await get('status').getByText(/NUL/).waitFor({state:'visible'});
    assert.ok(!await get('report').isVisible());
    await input(1,Buffer.from('private\n<img>\n'));
    await get('report').waitFor({state:'visible'});
    assert.equal(JSON.parse((await download('json')).toString()).identical,true);
    await press('clear');
    assert.ok(!await get('report').isVisible());
    assert.deepEqual(errors,[]);
    console.log('Chrome offline, both languages, narrow layout, five samples, files, errors and exports passed.');
  } finally { await browser.close(); }
}
check().catch(err => { console.error(err);process.exitCode=1; });
