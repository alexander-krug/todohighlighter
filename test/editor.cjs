// Only the editor API used by this extension. No disk-backed files or real timers.
class Position {
  constructor(line, character) {
    this.line = line;
    this.character = character;
  }
  translate(lines, characters = 0) {
    return new Position(this.line + lines, this.character + characters);
  }
  isBefore(other) {
    return this.line < other.line || (this.line === other.line && this.character < other.character);
  }
  isAfter(other) { return other.isBefore(this); }
}

class Range {
  constructor(start, end) {
    this.start = start;
    this.end = end;
  }
}

class Document {
  reads = [];
  constructor(text) { this.text = text; }
  get lineCount() { return this.text.split('\n').length; }
  lineAt(line) {
    const value = this.text.split('\n')[line].replace(/\r$/, '');
    return { range: new Range(new Position(line, 0), new Position(line, value.length)) };
  }
  positionAt(offset) {
    const lines = this.text.slice(0, offset).split('\n');
    return new Position(lines.length - 1, lines.at(-1).length);
  }
  offsetAt(position) {
    let offset = 0;
    for (let i = 0; i < position.line; i++) offset = this.text.indexOf('\n', offset) + 1;
    return offset + position.character;
  }
  getText(range) {
    this.reads.push([range.start.line, range.end.line]);
    return this.text.slice(this.offsetAt(range.start), this.offsetAt(range.end));
  }
  replace(start, end, text) {
    const range = new Range(this.positionAt(start), this.positionAt(end));
    this.text = this.text.slice(0, start) + text + this.text.slice(end);
    workspace.changed({ document: this, contentChanges: [{ range }] });
  }
}

function editor(document) {
  return {
    document,
    colors: {},
    setDecorations(style, ranges) {
      this.colors[style.backgroundColor] = ranges.map(({ start, end }) =>
        [start.line, start.character, end.line, end.character]);
    },
  };
}

const window = {
  visibleTextEditors: [],
  onDidChangeVisibleTextEditors(listener) {
    window.changed = listener;
    return { dispose() { delete window.changed; } };
  },
  createTextEditorDecorationType(options) {
    return { ...options, dispose() { this.disposed = true; } };
  },
};
const workspace = {
  onDidChangeTextDocument(listener) {
    workspace.changed = listener;
    return { dispose() { delete workspace.changed; } };
  },
};
module.exports = {
  Position, Range, Document, editor, window, workspace,
  DecorationRangeBehavior: { ClosedClosed: 1 },
};
