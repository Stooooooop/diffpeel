/* DiffPeel — byte-level format checks and a line-oriented text diff. */
const DiffPeel = (() => {
  'use strict';

  const MAX_BYTES = 4 * 1024 * 1024;
  const MAX_LINES = 50000;
  const MAX_DISTANCE = 2300;
  const MAX_CHECKS = 6000000;
  const utf8 = new TextEncoder();

  function read(bytes, side) {
    if (!(bytes instanceof Uint8Array)) throw new TypeError(side + ': expected a Uint8Array.');
    if (bytes.length > MAX_BYTES) throw new Error(side + ': file exceeds 4 MiB. Compare a smaller section.');
    let encoding = 'UTF-8', skip = 0;
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      skip = 3;
    } else if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      encoding = 'UTF-16LE';
      skip = 2;
    } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      encoding = 'UTF-16BE';
      skip = 2;
    }
    let text;
    try {
      // The signature was removed above. A second U+FEFF is content.
      const decoder = new TextDecoder(encoding, {fatal: true, ignoreBOM: true});
      text = decoder.decode(bytes.subarray(skip));
    } catch {
      throw new Error(side + ': invalid ' + encoding + '. Use UTF-8 or UTF-16 with a BOM.');
    }
    if (text.includes('\0')) throw new Error(side + ': NUL found. Check for binary data or UTF-16 without a BOM.');

    const info = {encoding, bom: skip !== 0, bytes: bytes.length, lf: 0, crlf: 0, cr: 0,
      final: text.endsWith('\n'), lines: 0};
    const lines = [];
    for (let start = 0; start < text.length;) {
      if (lines.length === MAX_LINES) throw new Error(side + ': more than 50,000 lines. Compare a smaller section.');
      const lf = text.indexOf('\n', start);
      const paired = lf > start && text[lf - 1] === '\r';
      const end = lf === -1 ? text.length : paired ? lf - 1 : lf;
      const body = text.slice(start, end);
      for (let i = body.indexOf('\r'); i !== -1; i = body.indexOf('\r', i + 1)) info.cr++;
      const eol = lf === -1 ? 'EOF' : paired ? 'CRLF' : 'LF';
      if (paired) info.crlf++;
      else if (lf !== -1) info.lf++;
      lines.push({body, eol});
      start = lf === -1 ? text.length : lf + 1;
    }
    info.lines = lines.length;
    return {info, lines};
  }

  function write(text, format) {
    if (format.encoding === 'UTF-8') return utf8.encode((format.bom ? '\uFEFF' : '') + text);
    const out = new Uint8Array(2 + text.length * 2);
    const view = new DataView(out.buffer);
    const little = format.encoding === 'UTF-16LE';
    view.setUint16(0, 0xfeff, little);
    for (let i = 0; i < text.length; i++) view.setUint16(2 * i + 2, text.charCodeAt(i), little);
    return out;
  }

  // Myers' shortest edit script. At depth d, slot i represents diagonal 2*i-d.
  // Keep only reachable diagonals by parity, bounded to ~11 MiB of trace.
  function middle(a, b, start, endA, endB) {
    const n = endA - start, m = endB - start;
    if (!n || !m) return Array(n).fill('delete').concat(Array(m).fill('add'));
    // Intern line bodies so repeated comparisons of long strings cost O(1).
    const ids = new Map();
    function id(line) {
      if (!ids.has(line.body)) ids.set(line.body, ids.size);
      return ids.get(line.body);
    }
    const xids = a.slice(start, endA).map(id);
    const count = ids.size;
    const yids = b.slice(start, endB).map(id);
    if (yids.every(x => x >= count)) return Array(n).fill('delete').concat(Array(m).fill('add'));

    const trace = [];
    let checks = 0;
    const tooLarge = () => new Error('Too many differences for an exact diff. Compare a smaller section.');
    function down(prev, i) {
      return i === 0 || (i < prev.length && prev[i - 1] < prev[i]);
    }
    for (let d = 0; d <= Math.min(n + m, MAX_DISTANCE); d++) {
      const prev = trace[d - 1], wave = new Int32Array(d + 1);
      trace.push(wave);
      for (let i = 0; i <= d; i++) {
        let x = !d ? 0 : down(prev, i) ? prev[i] : prev[i - 1] + 1;
        let y = x - (2 * i - d);
        while (x < n && y < m) {
          if (++checks > MAX_CHECKS) throw tooLarge();
          if (xids[x] !== yids[y]) break;
          x++;
          y++;
        }
        wave[i] = x;
        if (x !== n || y !== m) continue;
        const ops = [];
        for (let depth = d; depth > 0; depth--) {
          const last = trace[depth - 1];
          const insert = down(last, i);
          if (!insert) i--;
          const x0 = last[i];
          while (x > x0 + (insert ? 0 : 1)) {
            ops.push('equal');
            x--;
          }
          ops.push(insert ? 'add' : 'delete');
          x = x0;
        }
        while (x-- > 0) ops.push('equal');
        return ops.reverse();
      }
    }
    throw tooLarge();
  }

  function align(a, b) {
    let start = 0, endA = a.length, endB = b.length;
    while (start < endA && start < endB && a[start].body === b[start].body) start++;
    while (start < endA && start < endB && a[endA - 1].body === b[endB - 1].body) {
      endA--;
      endB--;
    }
    const ops = middle(a, b, start, endA, endB);
    let i = 0, j = 0, added = 0, removed = 0, eolOnly = 0;
    const rows = [];
    function append(kind) {
      const left = kind === 'add' ? null : a[i++];
      const right = kind === 'delete' ? null : b[j++];
      if (!left) added++;
      else if (!right) removed++;
      else if (left.eol !== right.eol) {
        kind = 'eol';
        eolOnly++;
      }
      rows.push({kind, a: left ? i : null, b: right ? j : null, text: (left || right).body,
        from: left ? left.eol : null, to: right ? right.eol : null});
    }
    while (i < start) append('equal');
    for (const op of ops) append(op);
    while (i < a.length) append('equal');
    return {rows, added, removed, eolOnly};
  }

  // Re-encode only if all edited line bodies can round-trip unchanged.
  function plan(before, after, lines) {
    if (before.encoding !== after.encoding) return 'encoding';
    if (before.cr || after.cr) return 'cr';
    if ((before.lf && before.crlf) || (after.lf && after.crlf)) return 'mixed';
    const switchStyle = (before.lf && after.crlf) || (before.crlf && after.lf);
    if (!switchStyle && before.bom === after.bom && before.final === after.final) return 'unchanged';
    if (!before.lines || !lines.length) return 'ambiguous';
    if (!before.lf && !before.crlf && lines.length > 1) return 'ambiguous';
    if (!before.final && lines[lines.length - 1].body === '') return 'ambiguous';
    if (!before.bom && lines[0].body.startsWith('\uFEFF')) return 'ambiguous';
    return 'ready';
  }

  function inspect(a, b) {
    const {info: before, lines: left} = read(a, 'Before');
    const {info: after, lines: right} = read(b, 'After');
    const delta = align(left, right);
    const reason = plan(before, after, right);
    const identical = before.bom === after.bom && before.encoding === after.encoding &&
      !delta.added && !delta.removed && !delta.eolOnly;
    return {result: {before, after, ...delta, canRepair: reason === 'ready', reason, identical}, right};
  }

  function compare(a, b) {
    return inspect(a, b).result;
  }

  function repair(a, b) {
    const {result, right} = inspect(a, b);
    if (!result.canRepair) throw new Error('Repair unavailable: ' + result.reason + '.');
    const {before} = result;
    const ending = before.crlf ? '\r\n' : '\n';
    const text = right.map(line => line.body).join(ending) + (before.final ? ending : '');
    return write(text, before);
  }

  const original = [
    'export async function send(url) {',
    '  const timeout = 3000;',
    '  const headers = {};',
    '  const retries = 2;',
    '  for (let i = 0; i < retries; i++) {',
    '    await request(url, { timeout, headers });',
    '  }',
    '}'
  ].join('\r\n') + '\r\n';
  const edited = original.replace('retries = 2', 'retries = 5');
  const le = {encoding: 'UTF-16LE', bom: true};
  const examples = {
    edit: [utf8.encode(original), utf8.encode(edited.replaceAll('\r\n', '\n'))],
    eof: [utf8.encode('x\n'), utf8.encode('x')],
    mixed: [utf8.encode('alpha\r\nbeta\r\ngamma\r\n'), utf8.encode('alpha\nbeta\r\ngamma\n')],
    clean: [utf8.encode(original), utf8.encode(edited)],
    utf16: [write('标题 🚀\r\n版本 1\r\n', le), write('标题 🚀\n版本 2\n', le)]
  };
  return {compare, repair, examples};
})();
if (typeof module !== 'undefined') module.exports = DiffPeel;
