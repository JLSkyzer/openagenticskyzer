// The answers being filled in for the agent's questions (components/QuestionCard.tsx).
export interface DraftAnswer { selected: string[]; otherOn: boolean; other: string }

/** A question can be passed once one option is chosen, or « Autre » is on with some text. */
export function answerReady(draft: DraftAnswer): boolean {
  return draft.selected.length > 0 || (draft.otherOn && draft.other.trim() !== '');
}

/** What leaves for the agent: the options chosen and the user's own words, per question. */
export function toAnswers(drafts: readonly DraftAnswer[]): Array<{ selected: string[]; other?: string }> {
  return drafts.map(draft => ({ selected: draft.selected, ...(draft.otherOn && draft.other.trim() ? { other: draft.other.trim() } : {}) }));
}
