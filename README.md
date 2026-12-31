# Minimal TODO Highlight

Highlight TODO: and FIXME: in any VS Code text editor, including plain text. Only the keyword and colon are styled. The rest of the line stays unchanged.

Available as local installation see below or directly from Visual Studio Code marketplace: https://marketplace.visualstudio.com/items?itemName=AlexanderKrug.minimal-todo-highlight

Highlight **TODO:** and **FIXME:** in any VS Code text editor, including plain text.
Only the keyword and colon are styled. The rest of the line stays unchanged.

| Keyword | Background | Text | Weight |
| --- | --- | --- | --- |
| `TODO:` | Yellow `#FFEB3B` | Black `#000000` | Bold |
| `FIXME:` | Red `#E53935` | White `#FFFFFF` | Bold |

## Usage

Install the extension and open a text file. Highlighting starts automatically
after VS Code starts. There are no commands or settings. Both light and dark
themes use the same colors.

```text
// TODO: Refactor this
# FIXME: Handle errors
TODO: First FIXME: Second
TODO:test
```

Both markers on the third line are highlighted. A space after the colon is
optional. Matching is case-sensitive and includes comments, strings and prose.
`TODO`, `TODO :`, `todo:` and `NOTODO:` do not match. Letters, digits, underscores
and other Unicode identifier characters immediately before a marker prevent a match.

The extension scans a document when it becomes visible. Split views share that
scan. Ordinary typing is grouped over 100 ms; edits that can invalidate a marker
or change the line count are handled immediately. Only the span of lines
affected by the edits is read again.

## Security and privacy

- Uses VS Code decorations, never document edits. Supports Restricted Mode.
- Reads only documents in visible text editors, including lines outside the
  viewport. Never searches the workspace or opens background files.
- Keeps match positions and pending update information in memory only while a
  document is visible. No persistent storage, user data collection or telemetry.
- No network requests, external services, direct file access, shell commands,
  subprocesses or dynamic code evaluation.
- No third-party runtime dependencies. The compiler emits readable JavaScript
  without bundling or minification.

## Development

Use Node.js 24 LTS or newer and npm. Open the repository root in VS Code.
The extension targets VS Code 1.57 or newer, starting with the release that
introduced Workspace Trust.

```sh
npm ci
npm run build
npm test
```

The build compiles TypeScript from `src/` into `dist/`. The tests recompile and
use Node's test runner with a simulated editor and clock. No VS Code download
is required.

In **Run and Debug**, select **Run Minimal TODO Highlight** and press **F5**.
In the new window, paste the examples into an untitled file, split the editor,
and delete and restore a colon. To exercise activation, switching, splits and
undo/redo automatically, select **Run editor smoke test** instead. Let the test
finish without editing its temporary buffers.

## Local installation

From the repository root, install the development dependencies and package
the extension:

```sh
npm ci
npx @vscode/vsce package
```

Packaging runs the build automatically and creates
`minimal-todo-highlight-1.0.0.vsix` in the repository root. No Marketplace
account is needed.

In the VS Code Command Palette, run **Extensions: Install from VSIX…** and
select the file. Alternatively, with the VS Code CLI on your PATH, run:

```sh
code --install-extension minimal-todo-highlight-1.0.0.vsix
```

To verify the installation, paste the [usage examples](#usage) into a new
plain text file. Only `TODO:` and `FIXME:` should be highlighted, in yellow
and red respectively.

After editing the source, repackage and reinstall the same version:

```sh
npx @vscode/vsce package
code --install-extension minimal-todo-highlight-1.0.0.vsix --force
```

Run **Developer: Reload Window** to load the updated extension.

To try the source without packaging or installing it, use **F5** as above.

## License

[MIT](./LICENSE)
