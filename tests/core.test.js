'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {compare, repair, examples} = require('../core.js');
const u = text => new TextEncoder().encode(text);
const utf16 = (text, big = false) => {
  const buf = Buffer.from('\uFEFF' + text, 'utf16le');
  return Uint8Array.from(big ? buf.swap16() : buf);
};

function blocked(a, b, reason) {
  const result = compare(a, b);
  assert.equal(result.reason, reason);
  assert.equal(result.canRepair, false);
  assert.throws(() => repair(a, b), new RegExp(reason));
}

test('example separates the one text change from seven changed line endings', () => {
  const result = compare(...examples.edit);
  assert.deepEqual(result.before, {encoding: 'UTF-8', bom: false, bytes: 199, lines: 8,
    crlf: 8, lf: 0, cr: 0, final: true});
  assert.equal(result.after.lf, 8);
  assert.equal(result.after.bytes, 191);
  assert.deepEqual([result.added, result.removed, result.eolOnly], [1, 1, 7]);
  assert.equal(result.canRepair, true);
  assert.deepEqual(result.rows.slice(3, 5), [
    {kind: 'delete', a: 4, b: null, text: '  const retries = 2;', from: 'CRLF', to: null},
    {kind: 'add', a: null, b: 4, text: '  const retries = 5;', from: null, to: 'LF'}
  ]);
  assert.deepEqual(repair(...examples.edit), examples.clean[1]);
  blocked(...examples.clean, 'unchanged');
  assert.equal(compare(...examples.clean).identical, false);
});

test('BOM is a signature, not a content edit', () => {
  const a = u('\uFEFFhello'), b = u('hello');
  for (const [before, after] of [[a, b], [b, a]]) {
    const result = compare(before, after);
    assert.equal(result.identical, false);
    assert.equal(result.rows[0].kind, 'equal');
    assert.deepEqual(repair(before, after), before);
  }
  blocked(b, u('\uFEFF\uFEFFhello'), 'ambiguous');
  assert.deepEqual(repair(a, u('\uFEFF\uFEFFhello\n')), u('\uFEFF\uFEFFhello'));
});

test('UTF-16 in both byte orders keeps non-BMP characters and exact line bodies', () => {
  assert.deepEqual(repair(...examples.utf16), utf16('标题 🚀\r\n版本 2\r\n'));
  for (const big of [true, false]) {
    const a = utf16('标题 🚀\r\n', big), b = utf16('新😀\n第2行', big);
    const result = compare(a, b);
    assert.equal(result.before.encoding, big ? 'UTF-16BE' : 'UTF-16LE');
    assert.deepEqual(repair(a, b), utf16('新😀\r\n第2行\r\n', big));
    blocked(a, u('a'), 'encoding');
    blocked(a, utf16('a', !big), 'encoding');
  }
});

test('trailing whitespace, Unicode forms and indentation remain significant', () => {
  const a = u('x\r\n\té \r\n'), b = u('x\n  e\u0301\n');
  assert.equal(compare(a, b).added, 1);
  assert.deepEqual(repair(a, b), u('x\r\n  e\u0301\r\n'));
});

test('a missing final newline appears as EOF, including single-line files', () => {
  const a = u('x\r\n'), b = u('x');
  assert.deepEqual(compare(a, b).rows, [
    {kind: 'eol', a: 1, b: 1, text: 'x', from: 'CRLF', to: 'EOF'}
  ]);
  assert.deepEqual(repair(a, b), a);
  assert.deepEqual(repair(b, a), b);
  assert.deepEqual(repair(u('a\nb'), u('c\r\n\r\nd\r\n')), u('c\n\nd'));
});

test('mixed endings and literal carriage returns are inspectable but unsafe to repair', () => {
  blocked(...examples.mixed, 'mixed');
  blocked(examples.mixed[1], examples.mixed[0], 'mixed');
  const a = u('a\rb\r\r\n\r');
  assert.equal(compare(a, a).before.cr, 3);
  assert.equal(compare(a, a).rows[0].text, 'a\rb\r');
  blocked(a, u('a\n'), 'cr');
  blocked(u('a\n'), a, 'cr');
});

test('empty files, final blank lines and missing baseline styles', () => {
  const empty = compare(u(''), u(''));
  assert.equal(empty.identical, true);
  assert.deepEqual(empty.rows, []);
  assert.equal(compare(u('\n'), u('\n\n')).added, 1);
  blocked(u('x'), u('a\nb\n'), 'ambiguous');
  blocked(u('x\ny'), u('x\ny\n\n'), 'ambiguous');
  blocked(u('x'), u('\n'), 'ambiguous');
  blocked(u(''), u('abc\n'), 'ambiguous');
  blocked(u('abc\n'), u(''), 'ambiguous');
});

test('invalid text and NULs fail on either side, without leaking source content', () => {
  for (const invalid of [u('a\0'), Uint8Array.of(0xc0, 0x80), Uint8Array.of(0xff, 0xfe, 1),
    Uint8Array.of(0xfe, 0xff, 0xd8, 0), Uint8Array.of(0xff, 0xfe, 0, 0)]) {
    assert.throws(() => compare(invalid, u('')), /Before: (invalid|NUL)/);
    assert.throws(() => compare(u(''), invalid), /After: (invalid|NUL)/);
  }
  assert.throws(() => compare('abc', u('')), /Uint8Array/);
});

test('file and search limits fail explicitly rather than emitting partial diffs', () => {
  const max = u('\n'.repeat(50000));
  assert.equal(compare(max, max).rows.length, 50000);
  assert.throws(() => compare(u('\n'.repeat(50001)), max), /50,000/);
  assert.throws(() => compare(max, new Uint8Array(4194305)), /4 MiB/);
  const a = u('a\n'.repeat(1200) + 'b\n'), b = u('b\n' + 'c\n'.repeat(1200));
  assert.throws(() => compare(a, b), /Too many differences/);
});

test('shortest edit scripts agree with LCS on all binary texts through five lines', () => {
  const inputs = Array.from({length: 63}, (_, i) => (i + 1).toString(2).slice(1).split(''));
  const encode = x => u(x.map(c => c + '\n').join(''));
  for (const a of inputs) for (const b of inputs) {
    const result = compare(encode(a), encode(b));
    const lcs = Array.from({length: a.length + 1}, () => Array(b.length + 1).fill(0));
    a.forEach((x, i) => b.forEach((y, j) => {
      lcs[i+1][j+1] = x === y ? lcs[i][j] + 1 : Math.max(lcs[i+1][j], lcs[i][j+1]);
    }));
    assert.equal(result.removed, a.length - lcs[a.length][b.length]);
    assert.equal(result.added, b.length - lcs[a.length][b.length]);
    assert.deepEqual(result.rows.filter(r => r.a).map(r => r.text), a);
    assert.deepEqual(result.rows.filter(r => r.b).map(r => r.text), b);
  }
});

test('737 aligned rows keep only two replacements after restoring the original format', () => {
  const lines = Array.from({length:737}, (_, i) => 'key_' + i + '=0');
  const edited = lines.map((s,i) => i === 99 || i === 499 ? 'key_' + i + '=1' : s);
  const pack = (list,end) => u(list.join(end) + end);
  const a = pack(lines, '\r\n'), b = pack(edited, '\n');
  const r = compare(a,b);
  assert.deepEqual([r.added,r.removed,r.eolOnly],[2,2,735]);
  assert.deepEqual(repair(a,b),pack(edited,'\r\n'));
  assert.deepEqual(repair(...examples.eof),u('x\n'));
});
