import { useState } from 'react';
import { useChat } from '../state/ChatProvider';
import { cleanIpcError } from '../ipc/errors';
import type { PendingQuestion } from '../state/reducer';
import { answerReady, toAnswers, type DraftAnswer } from '../state/question-view';
import { useT } from '../i18n/useT';

// The agent's questions (ask_questions), one at a time: the options as radio buttons (one choice) or checkboxes (several),
// an « Autre » that opens a text field, Retour to the previous question, Suivant / Envoyer, and Ignorer.
export function QuestionCard() {
  const { state } = useChat();
  const pending = state.pendingQuestion;
  if (!pending) return null;
  return <Questions key={pending.requestId} pending={pending} />;
}

function Questions({ pending }: { pending: PendingQuestion }) {
  const { answer } = useChat();
  const t = useT();
  const [step, setStep] = useState(0);
  const [drafts, setDrafts] = useState<DraftAnswer[]>(() => pending.questions.map(() => ({ selected: [], otherOn: false, other: '' })));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const question = pending.questions[step];
  const draft = drafts[step];
  const last = step === pending.questions.length - 1;
  const update = (patch: Partial<DraftAnswer>) => setDrafts(current => current.map((item, index) => (index === step ? { ...item, ...patch } : item)));

  const toggle = (label: string) => {
    if (question.multiple) update({ selected: draft.selected.includes(label) ? draft.selected.filter(item => item !== label) : [...draft.selected, label] });
    else update({ selected: [label], otherOn: false });
  };
  const toggleOther = () => {
    if (question.multiple) update({ otherOn: !draft.otherOn });
    else update({ otherOn: true, selected: [] });
  };
  const submit = async (value: ReturnType<typeof toAnswers> | null) => {
    if (sending) return;
    setSending(true);
    setError(null);
    try { await answer(value); }
    catch (reason) { setError(t('question.sendFailed', { reason: cleanIpcError(reason) })); setSending(false); }
  };

  const box = 'flex cursor-pointer items-start gap-2 rounded-lg px-3 py-2 text-xs text-gray-200';
  return (
    <div data-testid="oa-question-card" className="mx-4 my-2 rounded-xl p-4" style={{ background: '#111827', border: '1px solid #4c1d95' }}>
      <div className="mb-1 flex items-center gap-2 text-[11px] text-gray-500">
        {question.header && <span className="rounded bg-purple-900 px-2 py-0.5 text-purple-200">{question.header}</span>}
        <span>{t('question.step', { n: step + 1, total: pending.questions.length })}</span>
      </div>
      <div className="mb-3 text-sm text-gray-100">{question.question}</div>
      <div className="flex flex-col gap-1.5">
        {question.options.map(option => (
          <label key={option.label} className={box} style={{ background: draft.selected.includes(option.label) ? '#1a0f2e' : '#1a1a1a', border: draft.selected.includes(option.label) ? '1px solid #4c1d95' : '1px solid #2a2a2a' }}>
            <input type={question.multiple ? 'checkbox' : 'radio'} name={`q${step}`} checked={draft.selected.includes(option.label)} onChange={() => toggle(option.label)} className="mt-0.5" />
            <span><span className="font-medium">{option.label}</span>{option.description && <span className="block text-gray-500">{option.description}</span>}</span>
          </label>
        ))}
        <label className={box} style={{ background: draft.otherOn ? '#1a0f2e' : '#1a1a1a', border: draft.otherOn ? '1px solid #4c1d95' : '1px solid #2a2a2a' }}>
          <input type={question.multiple ? 'checkbox' : 'radio'} name={`q${step}`} checked={draft.otherOn} onChange={toggleOther} className="mt-0.5" />
          <span className="flex-1">
            <span className="font-medium">{t('question.other')}</span>
            {draft.otherOn && (
              <input
                autoFocus
                data-testid="oa-question-other"
                value={draft.other}
                onChange={event => update({ other: event.target.value })}
                placeholder={t('question.placeholder')}
                className="mt-1 w-full rounded px-2 py-1 text-xs text-gray-200 outline-none"
                style={{ background: '#0d0d0d', border: '1px solid #2a2a2a' }}
              />
            )}
          </span>
        </label>
      </div>
      {error && <div className="mt-2 text-xs text-red-400">{error}</div>}
      <div className="mt-3 flex items-center gap-2">
        <button type="button" disabled={step === 0 || sending} onClick={() => setStep(step - 1)} className="rounded-lg border border-gray-700 bg-gray-900 px-3 py-1.5 text-xs text-gray-300 hover:border-purple-500 disabled:opacity-30">{t('question.back')}</button>
        <button type="button" data-testid="oa-question-next" disabled={!answerReady(draft) || sending} onClick={() => (last ? void submit(toAnswers(drafts)) : setStep(step + 1))} className="rounded-lg bg-purple-600 px-4 py-1.5 text-xs text-white hover:bg-purple-700 disabled:opacity-40">
          {last ? t('question.send') : t('question.next')}
        </button>
        <button type="button" disabled={sending} onClick={() => void submit(null)} className="ml-auto text-xs text-gray-500 hover:text-gray-300">{t('question.skip')}</button>
      </div>
    </div>
  );
}
