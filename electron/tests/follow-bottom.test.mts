import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOTTOM_SLACK, isAtBottom, shouldFollow } from '../renderer-src/src/state/follow-bottom.ts';

const view = (scrollTop: number, scrollHeight = 2000, clientHeight = 500) => ({ scrollTop, scrollHeight, clientHeight });

test('the view counts as at the bottom within a few pixels of it, not further up', () => {
  assert.equal(isAtBottom(view(1500)), true);
  assert.equal(isAtBottom(view(1500 - BOTTOM_SLACK)), true, 'a rounding or a line of slack still follows');
  assert.equal(isAtBottom(view(1500 - BOTTOM_SLACK - 1)), false);
  assert.equal(isAtBottom(view(0)), false, 'scrolled up to read');
  assert.equal(isAtBottom(view(0, 400, 500)), true, 'a conversation shorter than the view');
});

test('a reply growing follows the bottom only if the view was already there', () => {
  assert.equal(shouldFollow('content', true), true);
  assert.equal(shouldFollow('content', false), false, 'scrolling up during a reply is possible');
});

test('a send, a permission request, an error or another conversation bring the view back to the bottom', () => {
  for (const trigger of ['send', 'permission', 'error', 'conversation'] as const) {
    assert.equal(shouldFollow(trigger, false), true, trigger);
    assert.equal(shouldFollow(trigger, true), true, trigger);
  }
});
