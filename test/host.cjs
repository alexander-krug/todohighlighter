// Run in an isolated Extension Development Host, not with node --test.
const assert = require('node:assert/strict');
const { commands, extensions, Uri, ViewColumn, window, workspace } = require('vscode');
const { name, publisher } = require('../package.json');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function waitFor(condition, message) {
  const deadline = Date.now() + 10_000;
  while (!condition()) {
    if (Date.now() >= deadline) assert.fail(message);
    await delay(50);
  }
}

exports.run = async function () {
  const extension = extensions.getExtension(`${publisher}.${name}`);
  assert.ok(extension, 'Extension not installed in the test host');
  // Calling activate() here would mask a broken startup event.
  await waitFor(() => extension.isActive, 'Automatic activation timed out');

  const doc = await workspace.openTextDocument({ language: 'plaintext' });
  const left = await window.showTextDocument(doc, ViewColumn.One);
  const right = await window.showTextDocument(doc, { viewColumn: ViewColumn.Two, preview: false });
  const views = () => window.visibleTextEditors.filter(editor => editor.document === doc);
  assert.equal(views().length, 2);

  const text = 'TODO: First FIXME: Second';
  assert.ok(await right.edit(edit => edit.insert(doc.positionAt(0), text)));
  await delay(200); // Let the extension's typing debounce expire.
  assert.equal(left.document.getText(), text, 'Highlighting must not edit the text');
  await commands.executeCommand('undo');
  await waitFor(() => doc.getText() === '', 'Undo did not remove the keywords');
  await commands.executeCommand('redo');
  await waitFor(() => doc.getText() === text, 'Redo did not restore the keywords');
  await commands.executeCommand('undo');
  // An untitled buffer can remain dirty even when undo restores empty text.
  await waitFor(() => doc.getText() === '', 'Second undo did not clear the text');

  // Open the project's own Markdown file without writing a fixture to disk.
  const file = Uri.joinPath(extension.extensionUri, 'README.md');
  const { document: other } = await window.showTextDocument(file, { viewColumn: ViewColumn.Two });
  assert.equal(views().length, 1);
  assert.equal(window.activeTextEditor.document, other);
  assert.equal(other.isDirty, false);
  await commands.executeCommand('workbench.action.closeActiveEditor');
  await waitFor(() => views().length === 2, 'Switching back did not restore the split');
  assert.equal(window.activeTextEditor.document, doc);
  await commands.executeCommand('workbench.action.closeActiveEditor');
  await waitFor(() => views().length === 1, 'Closing a split did not hide its editor');
  await window.showTextDocument(doc, ViewColumn.One);
  assert.equal(window.activeTextEditor.document, doc);
  assert.equal(doc.getText(), '');
  await commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  await waitFor(() => doc.isClosed, 'The last editor did not release its document');
  console.log('Minimal TODO Highlight: editor smoke test passed');
};
