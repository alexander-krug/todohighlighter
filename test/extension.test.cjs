const assert = require('node:assert/strict');
const { test } = require('node:test');
const { registerHooks } = require('node:module');
const { pathToFileURL } = require('node:url');
const { Document, editor, window, workspace } = require('./editor.cjs');

// Substitute our test double only while loading the compiled entry point.
const hooks = registerHooks({
  resolve(name, context, next) {
    if (name !== 'vscode') return next(name, context);
    return { url: pathToFileURL(require.resolve('./editor.cjs')).href, shortCircuit: true };
  },
});
const { activate } = require('../dist/extension.js');
hooks.deregister();

function start(t, ...editors) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const subscriptions = [];
  window.visibleTextEditors = editors;
  activate({ subscriptions });
  const dispose = () => subscriptions.splice(0).forEach(item => item.dispose());
  t.after(dispose);
  return { subscriptions, dispose };
}

function check(view, todo = [], fixme = []) {
  assert.deepEqual(view.colors, { '#FFEB3B': todo, '#E53935': fixme });
}

test('exact ranges, including comments, adjacent keywords, Unicode and CRLF', t => {
  const cases = [
    ['TODO: Implement authentication', [0], []],
    ['FIXME: Incorrect calculation', [], [0]],
    ['// TODO: Refactor this', [3], []],
    ['# FIXME: Handle errors', [], [2]],
    ['TODO: First FIXME: Second', [0], [12]],
    ['TODO:', [0], []],
    ['TODO:test', [0], []],
    ['TODO', [], []],
    ['FIXME', [], []],
    ['todo:', [], []],
    ['Fixme:', [], []],
    ['NOTODO:', [], []],
    ['MYFIXME:', [], []],
    ['TODO :', [], []],
    ['_TODO: 2FIXME: éTODO: 中文FIXME:', [], []],
    ['🙂TODO:TODO:FIXME:FIXME:', [2, 7], [12, 18]],
  ];
  const text = cases.map(row => row[0]).join('\r\n');
  const view = editor(new Document(text));
  const { subscriptions } = start(t, view);
  const expected = (column, length) => cases.flatMap((row, line) =>
    row[column].map(start => [line, start, line, start + length]));
  check(view, expected(1, 5), expected(2, 6));
  assert.equal(view.document.text, text);
  const styles = subscriptions.filter(item => item.backgroundColor);
  assert.deepEqual(styles.map(s => [s.backgroundColor, s.color, s.fontWeight, s.rangeBehavior]),
    [['#FFEB3B', '#000000', 'bold', 1], ['#E53935', '#FFFFFF', 'bold', 1]]);
});

test('typing is debounced per document; removing or embedding a keyword clears it immediately', t => {
  const a = editor(new Document(''));
  const b = editor(new Document(''));
  start(t, a, b);
  check(a);
  a.document.replace(0, 0, 'TODO');
  b.document.replace(0, 0, 'FIXME:');
  t.mock.timers.tick(60);
  a.document.replace(4, 4, ':');
  t.mock.timers.tick(40);
  check(b, [], [[0, 0, 0, 6]]);
  check(a);
  t.mock.timers.tick(60);
  check(a, [[0, 0, 0, 5]]);
  assert.equal(a.document.reads.length, 2);
  a.document.replace(4, 5, '');
  b.document.replace(0, 0, 'MY');
  check(a);
  check(b);
  a.document.replace(4, 4, ':'); // undo
  t.mock.timers.tick(100);
  check(a, [[0, 0, 0, 5]]);
  a.document.replace(4, 5, ''); // redo
  check(a);
});

test('splits share one scan; switching cancels timers and excludes hidden files', t => {
  const doc = new Document('TODO:');
  const left = editor(doc);
  const right = editor(doc);
  const other = editor(new Document('FIXME:'));
  start(t, left, right, other);
  assert.equal(doc.reads.length, 1);
  check(left, [[0, 0, 0, 5]]);
  check(right, [[0, 0, 0, 5]]);
  doc.replace(0, 5, '');
  check(left);
  check(right);
  doc.replace(0, 0, 'TODO:');
  window.visibleTextEditors = [other];
  window.changed();
  doc.replace(0, 5, 'FIXME:');
  t.mock.timers.tick(200);
  assert.equal(doc.reads.length, 2);
  assert.equal(other.document.reads.length, 1);
  window.visibleTextEditors = [right];
  window.changed();
  check(right, [], [[0, 0, 0, 6]]);
});

test('a large document is scanned once; line insertions and deletions shift later marks', t => {
  const doc = new Document('x\n'.repeat(100_000) + 'FIXME:');
  const view = editor(doc);
  start(t, view);
  doc.replace(2, 3, 'TODO:');
  t.mock.timers.tick(100);
  check(view, [[1, 0, 1, 5]], [[100_000, 0, 100_000, 6]]);
  doc.replace(0, 0, '\n');
  check(view, [[2, 0, 2, 5]], [[100_001, 0, 100_001, 6]]);
  doc.replace(0, 3, '');
  check(view, [[0, 0, 0, 5]], [[99_999, 0, 99_999, 6]]);
  assert.deepEqual(doc.reads, [[0, 100_000], [1, 1], [0, 1], [0, 0]]);
});

test('a multi-cursor edit replaces both colors and includes pending typing', t => {
  const doc = new Document('TODO:\nx\nFIXME:');
  const view = editor(doc);
  start(t, view);
  doc.replace(6, 7, 'TODO:');
  const contentChanges = [[12, 18], [0, 5]].map(([start, end]) => ({
    range: { start: doc.positionAt(start), end: doc.positionAt(end) },
  }));
  doc.text = 'FIXME:\nTODO:\nTODO:';
  workspace.changed({ document: doc, contentChanges });
  check(view, [[1, 0, 1, 5], [2, 0, 2, 5]], [[0, 0, 0, 6]]);
  t.mock.timers.tick(100);
  assert.equal(doc.reads.length, 2);
});

test('deactivation disposes both styles, listeners and outstanding callbacks', t => {
  const doc = new Document('');
  const { subscriptions, dispose } = start(t, editor(doc));
  const styles = subscriptions.filter(item => item.backgroundColor);
  doc.replace(0, 0, 'TODO:');
  dispose();
  t.mock.timers.tick(200);
  assert.equal(doc.reads.length, 1);
  assert.equal(workspace.changed, undefined);
  assert.equal(window.changed, undefined);
  assert.ok(styles.every(style => style.disposed));
});
