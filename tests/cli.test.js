'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync, execFileSync} = require('node:child_process');

const cli = path.resolve(__dirname, '..', 'cli.js');
const hasGit = spawnSync('git', ['--version']).status === 0;
function sandbox(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diffpeel-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const env = {...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(dir, 'test.gitconfig')};
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_CONFIG_COUNT']) delete env[key];
  const opts = {cwd: dir, env, encoding: 'utf8'};
  return {
    file: name => path.join(dir, name),
    put: (name, body) => fs.writeFileSync(path.join(dir, name), body),
    get: name => fs.readFileSync(path.join(dir, name), 'utf8'),
    git: (...args) => execFileSync('git', args, opts),
    run: (...args) => spawnSync(process.execPath, [cli, ...args], opts)
  };
}

test('help and examples work without a project directory', t => {
  const {run} = sandbox(t);
  assert.match(run('--help').stdout, /--git FILE/);
  const demo = run('--demo');
  assert.equal(demo.status, 0);
  assert.match(demo.stdout, /\+1 \/ -1\nLine ending only: 7/);
  assert.doesNotMatch(demo.stdout, /retries/);
  for (const [key, reason] of Object.entries({edit: 'ready', mixed: 'mixed', clean: 'unchanged', utf16: 'ready'})) {
    const p = run('--json', '--demo', key);
    assert.equal(p.status, 0);
    const result = JSON.parse(p.stdout);
    assert.equal(result.reason, reason);
    assert.ok(!('rows' in result));
  }
});

test('a new copy retains all edited text, refuses overwrite and prints only aggregates', t => {
  const {put, get, run} = sandbox(t);
  put('private one', 'secret\r\nold\r\n');
  put('private two', 'secret\nnew\n');
  const args = ['--json', '--out', 'private copy', 'private one', 'private two'];
  const p = run(...args);
  assert.equal(p.status, 0);
  assert.equal(JSON.parse(p.stdout).eolOnly, 1);
  assert.doesNotMatch(p.stdout + p.stderr, /secret|private|rows/);
  assert.equal(get('private copy'), 'secret\r\nnew\r\n');
  assert.equal(get('private two'), 'secret\nnew\n');
  put('private copy', 'precious');
  const repeat = run(...args);
  assert.equal(repeat.status, 2);
  assert.match(JSON.parse(repeat.stderr).error, /already exists/);
  assert.equal(get('private copy'), 'precious');
});

test('demo export and unsupported export modes', t => {
  const {run, file} = sandbox(t);
  assert.equal(run('--demo', 'edit', '--out', 'example').status, 0);
  const p = run('example', 'example', '--json');
  assert.equal(JSON.parse(p.stdout).identical, true);
  assert.equal(JSON.parse(p.stdout).before.crlf, 8);
  for (const flags of [['--demo', 'mixed'], ['--demo', 'clean'], ['--git', 'example']]) {
    assert.equal(run(...flags, '--out', 'target').status, 2);
    assert.ok(!fs.existsSync(file('target')));
  }
});

test('argument and filesystem errors exclude names, source and external errors', t => {
  const {put, run} = sandbox(t);
  put('private.bin', 'secret\0');
  for (const flags of [['--demo', 'constructor'], ['--demo', '--out'], ['--unknown'], ['private.bin', 'private.bin'],
    ['--git', 'private.bin'], ['private.bin', 'private.missing'], ['.', 'private.bin']]) {
    const p = run('--json', ...flags);
    assert.equal(p.status, 2, p.stderr);
    assert.equal(p.stdout, '');
    assert.ok(JSON.parse(p.stderr).error);
    assert.doesNotMatch(p.stderr, /private|secret|fatal:|ENOENT|\.git\//);
  }
});

test('literal names after --, including --json', t => {
  const {put, run} = sandbox(t);
  put('--json', 'A\n');
  put('-x', 'A\r\n');
  assert.match(run('--', '--json', '-x').stdout, /Line ending only: 1/);
});

test('reject symbolic links on input and output', t => {
  const {put, file, run, get} = sandbox(t);
  put('real', 'important\n');
  try { fs.symlinkSync(file('real'), file('link')); }
  catch (e) {
    if (e.code === 'EPERM') return t.skip('Symlinks unavailable on this host');
    throw e;
  }
  for (const args of [['link', 'real'], ['real', 'link'], ['--git', 'link'], ['--demo', '--out', 'link']]) {
    assert.equal(run(...args).status, 2);
  }
  assert.equal(get('real'), 'important\n');
});

test('Git reads the exact stage-0 blob, reports attributes and avoids filters', {skip: !hasGit}, t => {
  const {put, run, git, file, get} = sandbox(t);
  git('init', '-q');
  git('config', 'core.autocrlf', 'false');
  git('config', 'core.safecrlf', 'false');
  put('private [a].txt', 'secret\nold\n');
  put('private a.txt', 'different\n');
  put('.gitattributes', '*.txt text eol=crlf\n');
  git('add', '--all');
  put('.gitattributes', '*.txt text eol=crlf filter=marker\n');
  git('config', 'filter.marker.clean', 'echo clean > called');
  git('config', 'filter.marker.smudge', 'echo smudge > called');
  put('private [a].txt', 'secret\r\nnew\r\n');
  const args = ['--git', 'private [a].txt'];
  const p = run(...args, '--json');
  assert.equal(p.status, 0, p.stderr);
  assert.doesNotMatch(p.stdout + p.stderr, /secret|private|rows/);
  const report = JSON.parse(p.stdout);
  assert.equal(report.gitEol, 'i/lf w/crlf attr/text eol=crlf');
  assert.deepEqual([report.added, report.removed, report.eolOnly], [1, 1, 1]);
  assert.equal(report.before.lf, 2);
  const text = run(...args).stdout;
  assert.match(text, /raw Git index/);
  assert.match(text, /core.autocrlf/);
  assert.equal(get('private [a].txt'), 'secret\r\nnew\r\n');
  assert.ok(!fs.existsSync(file('called')));
  put('untracked', 'test');
  assert.match(run('--git', 'untracked').stderr, /tracked regular file/);
});
