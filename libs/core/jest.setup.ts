// Jest setup file

// Suppress the Yjs "already imported" warning that occurs in test environments
// due to module resolution differences. This is a known issue: https://github.com/yjs/yjs/issues/438
const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
  const message = args[0];
  if (
    typeof message === 'string' &&
    message.includes('Yjs was already imported')
  ) {
    return; // Suppress this specific warning
  }
  originalConsoleError.apply(console, args);
};
// Stencil's mock-doc (the environment these specs run in) has no MutationObserver.
// prosemirror-view >= 1.43 constructs one unconditionally for every EditorView, so
// give mock-doc an inert stub. It matches what prosemirror-view < 1.43 did when the
// API was missing: nothing is observed, which is fine because the specs never rely on
// ProseMirror reading back DOM mutations.
//
// The stub goes on MockWindow.prototype rather than on `window`, because this file
// runs before Stencil's preset creates the global window (and it may be recreated).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { MockWindow } = require('@stencil/core/mock-doc');

class MutationObserverStub {
  constructor(_callback: MutationCallback) {}
  observe(_target: Node, _options?: MutationObserverInit): void {}
  disconnect(): void {}
  takeRecords(): MutationRecord[] {
    return [];
  }
}

if (typeof MockWindow.prototype.MutationObserver !== 'function') {
  MockWindow.prototype.MutationObserver = MutationObserverStub;
}
