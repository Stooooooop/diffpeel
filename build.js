'use strict';
const fs = require('node:fs');
const path = require('node:path');
process.chdir(__dirname);
const read = name => fs.readFileSync(name, 'utf8');
const write = (name, data) => fs.writeFileSync(name, data);
const logo = read('docs/assets/logo.svg').trim();
const core = read('core.js');
const html = read('app.html')
  .replace('<!--LOGO-->', () => logo)
  .replace('ICON_DATA', () => Buffer.from(logo).toString('base64'))
  .replace('/*ENGINE*/', () => core.trim());
fs.mkdirSync('dist', {recursive:true});
write('docs/index.html', html);
write('dist/DiffPeel.html', html);
const engine = "const engine = require('./core.js');";
const cli = read('cli.js');
if (!cli.includes(engine)) throw new Error('Unexpected CLI entry point');
write('dist/diffpeel.cjs', cli.replace(engine, () => core + '\nconst engine = DiffPeel;'));
const {examples} = require('./core.js');
for (const [key, pair] of Object.entries(examples)) {
  ['before','after'].forEach((side, i) => write(path.join('examples',key+'.'+side+'.txt'),pair[i]));
}
