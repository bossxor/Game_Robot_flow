import test from 'node:test';
import assert from 'node:assert/strict';
import { loadSave, storeSave } from '../src/storage.js';

test('a blocked storage getter neither breaks startup nor falsely reports writes', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new DOMException('blocked','SecurityError'); } });
  try {
    let failed = 0;
    const save = loadSave(undefined, () => { failed++; });
    assert.equal(save.lastLevel, 1);
    assert.equal(failed, 1);
    assert.equal(storeSave(save), false);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});
