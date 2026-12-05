// When the chat view scrolls itself to the bottom. A reply growing (text, reasoning, tools, the status line) follows the
// bottom only while the view is already there, so the user can scroll up to read during a reply. A send, a permission
// request, an error and another conversation (folder, branch) always bring it back: each needs to be seen.

/** Pixels from the bottom that still count as « at the bottom » (rounding, a line of slack). */
export const BOTTOM_SLACK = 24;

export function isAtBottom(view: { scrollTop: number; scrollHeight: number; clientHeight: number }, slack = BOTTOM_SLACK): boolean {
  return view.scrollHeight - view.clientHeight - view.scrollTop <= slack;
}

export type FollowTrigger = 'content' | 'send' | 'permission' | 'error' | 'conversation';

export function shouldFollow(trigger: FollowTrigger, wasAtBottom: boolean): boolean {
  return trigger !== 'content' || wasAtBottom;
}
