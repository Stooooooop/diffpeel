#!/usr/bin/env node
'use strict';
const engine = require('./core.js');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');

const LIMIT = 4 * 1024 * 1024;
const HELP = `DiffPeel — separate line-ending changes from text edits.

  node cli.js --demo [edit|eof|mixed|clean|utf16] [--json] [--out NEWFILE]
  node cli.js BEFORE AFTER [--json] [--out NEWFILE]
  node cli.js --git FILE [--json]
  node cli.js --help

The first file supplies the format. Use -- before names starting with "-".
Inputs must be regular files, at most 4 MiB and 50,000 lines each.
--out writes a new copy of AFTER with the format of BEFORE. No overwrite.
--git compares the raw index blob with the working file, read-only.
      Git attributes and core.autocrlf can cause expected differences.
--json reports counts and format metadata only. No source text or paths.
Exit 0 on a completed comparison, 2 on error or a refused export.`;

function fail(message) {
  throw new Error(message);
}

function parse(args) {
  const files = [];
  let mode = 'files', out = null;
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === '--') {
      files.push(...args.slice(i + 1));
      break;
    }
    if (flag === '--json') continue;
    if (flag === '--demo' || flag === '--git') {
      if (mode !== 'files') fail('Choose one input mode. See --help.');
      mode = flag.slice(2);
    } else if (flag === '--out') {
      if (out !== null || !args[i + 1] || args[i + 1].startsWith('-')) {
        fail('Use --out once with a new file name. Prefix a leading dash with ./');
      }
      out = args[++i];
    } else if (flag.startsWith('-')) {
      fail('Unknown option. See --help or put -- before file names.');
    } else files.push(flag);
  }
  if (mode === 'git' && out !== null) fail('--git is read-only. Use two explicit files for --out.');
  if (mode === 'git' && files.length !== 1) fail('Use --git with one tracked file.');
  if (mode === 'files' && files.length !== 2) fail('Provide BEFORE and AFTER, or try --demo. See --help.');
  if (mode === 'demo' && (files.length > 1 || !Object.hasOwn(engine.examples, files[0] ?? 'edit'))) {
    fail('Choose edit, eof, mixed, clean or utf16 for --demo.');
  }
  return {mode, out, files};
}

function read(file, label) {
  const onlyRegular = label + ': use a regular file, not a symlink, directory or device.';
  const tooBig = label + ': file exceeds 4 MiB. Compare a smaller section.';
  let fd;
  try {
    const prior = fs.lstatSync(file);
    if (!prior.isFile()) fail(onlyRegular);
    if (prior.size > LIMIT) fail(tooBig);
    const {O_RDONLY, O_NOFOLLOW, O_NONBLOCK} = fs.constants;
    fd = fs.openSync(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    const info = fs.fstatSync(fd);
    if (!info.isFile() || prior.dev !== info.dev || prior.ino !== info.ino) fail(onlyRegular);
    if (info.size > LIMIT) fail(tooBig);
    const bytes = Buffer.alloc(info.size + 1);
    let count = 0;
    while (count < bytes.length) {
      const n = fs.readSync(fd, bytes, count, bytes.length - count, null);
      if (n === 0) break;
      count += n;
    }
    if (count !== info.size) fail(label + ': file size changed while reading. Retry.');
    return bytes.subarray(0, count);
  } catch (e) {
    if (e.code) fail(label + ': could not read the file. Check the path and permissions.');
    throw e;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function fromGit(file) {
  const full = path.resolve(file);
  const name = path.basename(full);
  const after = read(full, 'Working file');
  function git(...args) {
    const proc = spawnSync('git', ['--literal-pathspecs', '-c', 'core.fsmonitor=false', ...args], {
      cwd: path.dirname(full), shell: false, windowsHide: true, timeout: 15000,
      stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: LIMIT + 1,
      env: {...process.env, GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1'}
    });
    if (proc.error || proc.status !== 0) {
      fail('Git could not read the index or blob. Check Git, the working tree and local objects.');
    }
    return proc.stdout;
  }

  // Resolve the exact stage-0 object ID. Never run a checkout, diff driver or clean/smudge filter.
  const entries = git('ls-files', '--stage', '-z', '--', name).toString().split('\0');
  const entry = /^(100644|100755) ([0-9a-f]{40}|[0-9a-f]{64}) 0\t/.exec(entries[0]);
  if (!entry || entries.length !== 2) fail('Use a tracked regular file with no unresolved merge conflicts.');
  const oid = entry[2];
  const size = Number(git('cat-file', '-s', oid).toString().trim());
  if (!Number.isSafeInteger(size) || size < 0 || size > LIMIT) fail('Index blob exceeds 4 MiB or has invalid size.');
  const before = git('cat-file', 'blob', oid);
  if (before.length !== size) fail('The index blob could not be read completely.');
  const eol = git('ls-files', '--eol', '-z', '--', name).toString();
  const fields = /^i\/([a-z-]*) +w\/([a-z-]*) +attr\/([a-zA-Z0-9= -]*)\t/.exec(eol);
  if (!fields) fail('Git could not report line endings. Check git ls-files --eol.');
  const gitEol = 'i/' + fields[1] + ' w/' + fields[2] + ' attr/' + fields[3].trim();
  return {pair: [before, after], gitEol};
}

const advice = {
  mixed: 'Mixed endings. Review each section manually.',
  cr: 'Lone CR found in the text. Check the source format.',
  encoding: 'Different encodings. Confirm the intended encoding first.',
  ambiguous: 'No reliable format baseline or a blank line could be lost. Review manually.',
  unchanged: 'No formatting change to restore.',
  ready: 'Check the original format, then use --out NEWFILE to save a separate copy.'
};

function describe(info) {
  return [info.encoding, info.bom ? 'BOM' : 'no BOM', info.bytes + ' bytes', info.lines + ' lines',
    'LF ' + info.lf, 'CRLF ' + info.crlf, 'lone CR ' + info.cr,
    'final newline ' + (info.final ? 'yes' : 'no')].join(' | ');
}

function run(args, json) {
  if (!args.length || (args.length === 1 && ['-h', '--help'].includes(args[0]))) {
    console.log(HELP.replaceAll('cli.js',path.basename(process.argv[1])));
    return;
  }
  const {mode, out, files} = parse(args);
  let pair, gitEol;
  if (mode === 'git') ({pair, gitEol} = fromGit(files[0]));
  else if (mode === 'demo') pair = engine.examples[files[0] ?? 'edit'];
  else pair = [read(files[0], 'Before'), read(files[1], 'After')];

  const {rows, ...report} = engine.compare(...pair);
  if (gitEol) report.gitEol = gitEol;
  if (out !== null) {
    if (!report.canRepair) fail('Export refused. ' + advice[report.reason]);
    const bytes = engine.repair(...pair);
    try {
      fs.writeFileSync(out, bytes, {flag: 'wx', mode: 0o600});
    } catch (e) {
      if (e.code === 'EEXIST') fail('Output already exists. Choose a new file name.');
      fail('Could not write the copy. Check permissions and available space.');
    }
  }
  if (json) {
    console.log(JSON.stringify(report));
    return;
  }
  console.log('Text changes: +' + report.added + ' / -' + report.removed);
  console.log('Line ending only: ' + report.eolOnly);
  console.log('Before: ' + describe(report.before));
  console.log('After:  ' + describe(report.after));
  if (report.identical) console.log('Files are byte-identical.');
  if (gitEol) {
    console.log('git ls-files --eol: ' + gitEol);
    console.log('Before is the raw Git index, not a previous working copy.');
    console.log('Check .gitattributes and core.autocrlf before interpreting line-ending changes.');
    if (!report.canRepair) console.log(advice[report.reason]);
  } else console.log(out === null ? advice[report.reason] : 'Saved a new copy. Review it before replacing anything.');
}

const args = process.argv.slice(2);
const options = args.includes('--') ? args.slice(0, args.indexOf('--')) : args;
const json = options.includes('--json');
try {
  run(args, json);
} catch (error) {
  const message = error.code ? 'Could not complete the operation. Check the inputs.' : error.message;
  console.error(json ? JSON.stringify({error: message}) : 'DiffPeel: ' + message);
  process.exitCode = 2;
}
