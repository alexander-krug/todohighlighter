# Build Minimal TODO Highlight in TypeScript

Start with one question: **what information does VS Code need to color a word
without changing the file?** It needs a style and a pair of positions. We will
find the positions first, then decide when to update them.

Use [the finished source](./src/extension.ts) as your answer key. To code along
without changing it, open a new untitled editor, set its language to TypeScript
and try steps 1–3 there. For the full rebuild, use a separate working copy of
this project and replace only its `src/extension.ts`. Work in the repository
root, not its parent. After `npm ci`, run `npm run build` at each checkpoint.
The debugger uses the compiled JavaScript, so restart it after changes.

## 1. Give a string a narrower type

Type this before reading the explanation:

```ts
type Keyword = 'TODO:' | 'FIXME:';

function width(keyword: Keyword): number {
    return keyword.length;
}

const lengthOfTodo = width('TODO:');
```

Hover over `lengthOfTodo`. Its type is `number`. Now remove the colon **inside
the quotes** in the call. TypeScript rejects the argument even though it is
still a string. The vertical bar is a **union**: either literal is allowed,
nothing else. Restore the colon. This function is a practice exercise; you
won't need it in the extension.

**Try:** Can the compiler stop a user from typing `todo:` into a document?
No. Types check our program before it runs. The document is arbitrary text.
We need a runtime test for it.

## 2. Find every match and predict its offsets

```ts
const pattern = /(?<!\p{ID_Continue})(?:TODO|FIXME):/gu;
const text = 'TODO: First FIXME: Second';

for (const match of text.matchAll(pattern)) {
    const word = match[0];
    const start = match.index;
    const end = start + word.length;
    console.log(word, start, end);
}
```

This example logs **only the sample string's matches**. Do not copy the log
into the extension. Read the pattern from the center out:

- `(?:TODO|FIXME)` chooses a word without making a capture group. The following
  `:` is literal and mandatory. There is no case-insensitive flag.
- `(?<!\p{ID_Continue})` rejects a preceding identifier character without
  consuming it. This rules out `NOTODO:`, `_TODO:` and `éTODO:`.
- `g` finds all matches; `u` enables Unicode-aware matching. Nothing tests
  the character after the colon, so `TODO:test` works.

**Check:** The first result spans [0, 5), the second [12, 18). The closing
parenthesis means the end is excluded. Count the space at index 5. If you
include it, you've colored one character too many.

## 3. Give each match a shape

Start your working copy of the source with the imports from the answer key,
then define `Keyword`, `pattern` and this object type:

```ts
type Mark = { keyword: Keyword; range: Range };
```

Here `Range` is imported from VS Code, not a browser's DOM. An import prefixed
with `type` disappears when compiled. `Position` and `Range` need real values
at runtime because we call their constructors with `new`.

Write `findMarks(document: TextDocument, first: number, last: number): Mark[]`.
Start with an empty `const marks: Mark[] = []`. You can still push into a
`const` array; you just cannot assign a different array to that variable.

1. Get the range from column zero of the first line through the end of the last.
2. Get its text and the document offset of its start.
3. Loop as in step 2. `match[0]` is a general string. Use the conditional
   expression in the answer key to narrow it to one of the two literals.
4. Compute `document.positionAt(offset + match.index)`. Translate that position
   horizontally by the keyword length to get the exclusive end. Push the mark.
5. Return the array. Keep the helper private; step 4 will call it.

**Why add the offset?** If the second line of `x\r\nTODO:` is scanned alone,
the match starts at zero in the substring but at three in the document.
VS Code and JavaScript both count UTF-16 code units. Don't count glyphs by eye.

## 4. Make a first working version

Copy only the `decoration` helper from the source. It creates a reusable style;
`ClosedClosed` prevents typing at either edge from stretching its range.
Add this **temporary** activation function:

```ts
export function activate(context: ExtensionContext): void {
    const todo = decoration('#FFEB3B', '#000000');
    const fixme = decoration('#E53935', '#FFFFFF');
    context.subscriptions.push(todo, fixme);

    for (const editor of window.visibleTextEditors) {
        const doc = editor.document;
        const marks = findMarks(doc, 0, doc.lineCount - 1);
        const ranges: Record<Keyword, Range[]> = { 'TODO:': [], 'FIXME:': [] };
        for (const mark of marks) ranges[mark.keyword].push(mark.range);
        editor.setDecorations(todo, ranges['TODO:']);
        editor.setDecorations(fixme, ranges['FIXME:']);
    }
}
```

For this checkpoint omit the unused `workspace` and `TextDocumentChangeEvent`
imports; the compiler reports unused imports on purpose. Run `npm run build`.
Look at [the manifest](./package.json): `main` points to the JavaScript emitted
by [the compiler settings](./tsconfig.json), not to the TypeScript.

**Try:** Delete the `'FIXME:': []` property. A `Record<Keyword, Range[]>`
requires an array for **every** key. Restore it. Notice why an empty array
is useful: it also tells VS Code to clear old ranges.

**Limitation:** This version paints only editors visible at activation. A
document opened afterward receives nothing. That is a missing event, not a
regex bug.

## 5. Share the work between panes

Refactor toward `paint` and `syncVisible` in the finished source. Use the
`State` type above `activate`. Keep the map **inside** `activate` so its
nested functions can access it without global state. This is a closure.

- A `TextDocument` owns text. A `TextEditor` is one view of that text.
- A `Set` removes duplicate documents. A `Map<TextDocument, State>` associates
  each visible document with its marks, line count and optional timer.
- `states.get(document)` can return `undefined`. In an `if (!state)` branch,
  scan the document and store the result. After that branch TypeScript knows
  the state exists.

Call `syncVisible()` once, and subscribe to
`window.onDidChangeVisibleTextEditors(syncVisible)`. Add the subscription
to `context.subscriptions`. Passing `syncVisible` hands VS Code a function;
passing `syncVisible()` would run it now and hand VS Code its return value.

**Checkpoint:** Select **Run Minimal TODO Highlight** and press **F5**. Open a
file that already contains a marker, then split it. Both panes should show it.
Typing is not wired up yet.

## 6. Edit one line, not the whole document

Restore the two omitted imports. Add the `onChange` function and subscription
from the answer key. Work through it in this order:

1. The destructured parameter extracts `document` and `contentChanges`. Ignore
   hidden documents and events with no text edits. The `?.` operator returns
   `undefined` when there is no first change.
2. Find the first and last edited lines, including any pending work.
   `??` supplies a fallback only for missing values. Unlike `||`, it preserves
   line zero.
3. Compute `delta = newLineCount - oldLineCount`. Old marks inside the changed
   span must be replaced. Marks below it move by `delta`; earlier marks stay put.
4. Run immediately when a mark may become invalid or line numbers change.
   Otherwise cancel the previous timer and schedule one refresh in 100 ms.
   Keep the timer per document so typing in one pane cannot cancel another
   document's update.
5. Cancel timers when a document leaves the visible set and when VS Code
   disposes the extension. Add both styles, both event subscriptions and the
   cleanup object to `context.subscriptions`.

**Trace it:** A marker is on line 9. You press Enter on line 2. The old span
is [2, 2], the new span is [2, 3], and the marker moves to line 10. The
extension doesn't need to read line 10 to know this.

## 7. Check your reasoning

Run `npm test`. In [the tests](./test/extension.test.cjs), each range is
`[startLine, startColumn, endLine, endColumn]`. The simulated clock lets you
test 100 ms without waiting. Add a case for `'// TODO:FIXME:'`. Predict both
columns before running the test. The answer is `[3]` for TODO and `[8]` for FIXME.

Then run **Run editor smoke test** from **Run and Debug**. This checks real
VS Code events; the simulated tests check the exact ranges sent to VS Code.
For a visual check, use **Run Minimal TODO Highlight**, paste both markers,
switch between light and dark themes, and delete just one colon. Only that
mark should disappear. Undo to bring it back.
