import {
    DecorationRangeBehavior, Position, Range, window, workspace,
    type ExtensionContext, type TextDocument, type TextDocumentChangeEvent, type TextEditorDecorationType,
} from 'vscode';

type Keyword = 'TODO:' | 'FIXME:';
type Mark = { keyword: Keyword; range: Range };

// The left neighbor must not be part of an identifier. No space is needed after ':'.
const pattern = /(?<!\p{ID_Continue})(?:TODO|FIXME):/gu;

function findMarks(document: TextDocument, first: number, last: number): Mark[] {
    const start = new Position(first, 0);
    const end = document.lineAt(last).range.end;
    const text = document.getText(new Range(start, end));
    const offset = document.offsetAt(start);
    const marks: Mark[] = [];

    for (const match of text.matchAll(pattern)) {
        const keyword = match[0] === 'TODO:' ? 'TODO:' : 'FIXME:';
        const from = document.positionAt(offset + match.index);
        const to = from.translate(0, keyword.length);
        marks.push({ keyword, range: new Range(from, to) });
    }
    return marks;
}

type State = {
    marks: Mark[];
    lineCount: number;
    pending?: { first: number; last: number; timer: NodeJS.Timeout };
};

function decoration(backgroundColor: string, color: string): TextEditorDecorationType {
    return window.createTextEditorDecorationType({
        backgroundColor,
        color,
        fontWeight: 'bold',
        rangeBehavior: DecorationRangeBehavior.ClosedClosed,
    });
}

export function activate(context: ExtensionContext): void {
    const todo = decoration('#FFEB3B', '#000000');
    const fixme = decoration('#E53935', '#FFFFFF');
    const states = new Map<TextDocument, State>();

    function paint(document: TextDocument, marks: Mark[]): void {
        const ranges: Record<Keyword, Range[]> = { 'TODO:': [], 'FIXME:': [] };
        for (const mark of marks) {
            ranges[mark.keyword].push(mark.range);
        }
        for (const editor of window.visibleTextEditors) {
            if (editor.document === document) {
                editor.setDecorations(todo, ranges['TODO:']);
                editor.setDecorations(fixme, ranges['FIXME:']);
            }
        }
    }

    // Remove states for documents that are no longer visible, and create states for newly visible documents.
    function syncVisible(): void {
        const visible = new Set(window.visibleTextEditors.map(editor => editor.document));
        for (const [document, state] of states) {
            if (!visible.has(document)) {
                if (state.pending) clearTimeout(state.pending.timer);
                states.delete(document);
            }
        }
        for (const document of visible) {
            let state = states.get(document);
            if (!state) {
                const marks = findMarks(document, 0, document.lineCount - 1);
                state = { marks, lineCount: document.lineCount };
                states.set(document, state);
            }
            paint(document, state.marks);
        }
    }

    // Update the marks for a document when it changes. 
    // For small changes, not invalidating existing marks, delay the update to avoid flicker.
    function onChange({ document, contentChanges }: TextDocumentChangeEvent): void {
        const state = states.get(document);
        let start = contentChanges[0]?.range.start;
        if (!state || !start) return;

        // Change ranges use the old line numbers. Include any unscanned typing.
        let last = state.pending?.last ?? -1;
        if (state.pending) clearTimeout(state.pending.timer);
        for (const { range } of contentChanges) {
            if (range.start.isBefore(start)) start = range.start;
            last = Math.max(last, range.end.line);
        }
        const first = Math.min(start.line, state.pending?.first ?? start.line);
        const delta = document.lineCount - state.lineCount;
        const mayInvalidate = state.marks.some(({ range }) =>
            range.end.isAfter(start) && range.start.line <= last);

        const refresh = () => {
            delete state.pending;
            if (!window.visibleTextEditors.some(editor => editor.document === document)) return;

            const fresh = findMarks(document, first, last + delta);
            state.lineCount = document.lineCount;
            if (!mayInvalidate && !delta && !fresh.length) return;

            // Replace the edited lines and shift later marks without reading their text.
            const kept = state.marks.filter(({ range }) =>
                range.start.line < first || range.start.line > last);
            if (delta) {
                for (const mark of kept) {
                    const { start, end } = mark.range;
                    if (start.line > last) {
                        mark.range = new Range(start.translate(delta), end.translate(delta));
                    }
                }
            }
            state.marks = kept.concat(fresh);
            paint(document, state.marks);
        };

        // Never delay invalidation or carry pending line numbers across a line shift.
        if (mayInvalidate || delta) {
            refresh();
        } else {
            state.pending = { first, last, timer: setTimeout(refresh, 100) };
        }
    }

    context.subscriptions.push(
        todo, fixme,
        window.onDidChangeVisibleTextEditors(syncVisible),
        workspace.onDidChangeTextDocument(onChange),
        { dispose() {
            for (const state of states.values()) {
                if (state.pending) clearTimeout(state.pending.timer);
            }
            states.clear();
        } },
    );
    syncVisible();
}
