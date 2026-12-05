import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createModalStack, MODAL_BASE_Z, MODAL_MAX_Z } from '../renderer-src/src/components/settings/modal-stack.ts';

test('the last modal opened is drawn on top AND is the one Escape closes', () => {
  const stack = createModalStack();
  const picker = {};
  const palette = {};
  const zPicker = stack.push(picker); // the prompt library, opened first
  const zPalette = stack.push(palette); // Ctrl+K while it is open
  assert.ok(zPalette > zPicker, 'the palette is above the library, not hidden behind it');
  assert.equal(stack.isTop(palette), true, 'Escape closes the palette first');
  assert.equal(stack.isTop(picker), false);
  stack.remove(palette);
  assert.equal(stack.isTop(picker), true, 'then the library');
});

test('a modal opened after a lower one closed still goes above every modal left open', () => {
  const stack = createModalStack();
  const a = {};
  const b = {};
  const c = {};
  stack.push(a);
  const zB = stack.push(b);
  stack.remove(a);
  const zC = stack.push(c);
  assert.ok(zC > zB, 'never level with one already open (the document order would then decide)');
  assert.equal(stack.isTop(c), true);
});

test('the levels start again from the base once all are closed, and never reach the toasts', () => {
  const stack = createModalStack();
  const first = {};
  assert.equal(stack.push(first), MODAL_BASE_Z);
  stack.remove(first);
  assert.equal(stack.push({}), MODAL_BASE_Z);
  let z = 0;
  for (let i = 0; i < 50; i++) z = stack.push({});
  assert.equal(z, MODAL_MAX_Z);
  assert.ok(MODAL_MAX_Z < 80, 'the toast host sits at z-index 80');
});

test('removing a modal that is not open changes nothing', () => {
  const stack = createModalStack();
  const a = {};
  stack.push(a);
  stack.remove({});
  assert.equal(stack.isTop(a), true);
});
