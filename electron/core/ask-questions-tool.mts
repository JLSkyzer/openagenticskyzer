import type { AgentTool } from './agent.mts';

// ask_questions: the agent puts one to four multiple-choice questions to the user, who answers in the chat (one or several
// options, or free text under « Autre »), and gets the answers back as the tool result. No permission is asked: the
// question is the interaction. The page shows them one at a time, with Retour and Envoyer.

export const MAX_QUESTIONS = 4;
export const MAX_OPTIONS = 6;
export const MIN_OPTIONS = 2;

export interface QuestionOption { label: string; description?: string }
export interface Question { question: string; header?: string; multiple?: boolean; options: QuestionOption[] }
/** One answer per question: the labels chosen and/or the user's own words. */
export interface Answer { selected: string[]; other?: string }

export const QUESTIONS_SKIPPED = 'L’utilisateur n’a pas répondu aux questions : continue avec ton meilleur jugement, ou demande-le en texte.';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The questions as the model wrote them, checked and cleaned; throws a message the model can act on. */
export function parseQuestions(value: unknown): Question[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > MAX_QUESTIONS) throw new Error(`questions doit contenir de 1 à ${MAX_QUESTIONS} questions`);
  return value.map((raw, index) => {
    const at = `questions[${index}]`;
    if (!isRecord(raw)) throw new Error(`${at} doit être un objet`);
    const text = typeof raw.question === 'string' ? raw.question.trim() : '';
    if (!text || text.length > 500) throw new Error(`${at}.question : texte de 1 à 500 caractères requis`);
    if (!Array.isArray(raw.options) || raw.options.length < MIN_OPTIONS || raw.options.length > MAX_OPTIONS) throw new Error(`${at}.options doit contenir de ${MIN_OPTIONS} à ${MAX_OPTIONS} choix`);
    const options = raw.options.map((option, optionIndex) => {
      const label = isRecord(option) ? option.label : option; // a bare string is accepted as a label
      if (typeof label !== 'string' || !label.trim() || label.length > 200) throw new Error(`${at}.options[${optionIndex}].label : texte de 1 à 200 caractères requis`);
      const description = isRecord(option) && typeof option.description === 'string' && option.description.trim() ? option.description.trim().slice(0, 500) : undefined;
      return { label: label.trim(), ...(description ? { description } : {}) };
    });
    const header = typeof raw.header === 'string' && raw.header.trim() ? raw.header.trim().slice(0, 40) : undefined;
    return { question: text, ...(header ? { header } : {}), multiple: raw.multiple === true, options };
  });
}

/** The answers as text for the model, one block per question. */
export function formatAnswers(questions: readonly Question[], answers: readonly Answer[]): string {
  return questions.map((question, index) => {
    const answer = answers[index];
    const parts = [...(answer?.selected ?? []), ...(answer?.other?.trim() ? [`Autre : ${answer.other.trim()}`] : [])];
    return `${index + 1}. ${question.question}\n   → ${parts.length ? parts.join(' ; ') : '(sans réponse)'}`;
  }).join('\n');
}

export function askQuestionsTool(ask: (questions: Question[], signal: AbortSignal) => Promise<Answer[] | null>): AgentTool {
  return {
    name: 'ask_questions',
    description: 'Poser à l’utilisateur de 1 à 4 questions à choix (un seul choix ou plusieurs, avec un champ « Autre » ajouté automatiquement) quand une décision lui revient et que tu ne peux pas la déduire. Chaque question a 2 à 6 options, la recommandée en premier. Rend ses réponses. Pas pour des questions auxquelles le projet répond déjà.',
    category: 'read',
    parameters: {
      type: 'object',
      properties: {
        questions: {
          type: 'array', minItems: 1, maxItems: MAX_QUESTIONS,
          items: {
            type: 'object',
            properties: {
              question: { type: 'string', description: 'La question, complète et claire' },
              header: { type: 'string', description: 'Étiquette courte (quelques mots)' },
              multiple: { type: 'boolean', description: 'true : plusieurs choix possibles' },
              options: {
                type: 'array', minItems: MIN_OPTIONS, maxItems: MAX_OPTIONS,
                items: { type: 'object', properties: { label: { type: 'string' }, description: { type: 'string' } }, required: ['label'], additionalProperties: false },
              },
            },
            required: ['question', 'options'], additionalProperties: false,
          },
        },
      },
      required: ['questions'], additionalProperties: false,
    },
    validate(args) {
      if (!isRecord(args)) throw new Error('Arguments invalides');
      for (const key of Object.keys(args)) if (key !== 'questions') delete args[key];
      args.questions = parseQuestions(args.questions) as unknown as Record<string, unknown>[];
    },
    async execute(args, signal) {
      const questions = args.questions as unknown as Question[];
      const answers = await ask(questions, signal);
      return answers ? formatAnswers(questions, answers) : QUESTIONS_SKIPPED;
    },
  };
}
