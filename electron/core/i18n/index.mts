import { fr } from './fr.mts';
import { en } from './en.mts';

export type Language = 'fr' | 'en';
export type LanguageSetting = 'auto' | Language;
export const LANGUAGES: readonly Language[] = ['fr', 'en'];
export const catalogues: Record<Language, Record<string, string>> = { fr, en };

let current: Language = 'fr';
const listeners = new Set<() => void>();
/** For the interface: called after each change of the current language. Returns the unsubscribe function. */
export function onLanguageChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** `auto` follows the system locale (e.g. "en-US" → en); an unknown locale falls back to French. */
export function resolveLanguage(setting: unknown, systemLocale?: string): Language {
  if (setting === 'fr' || setting === 'en') return setting;
  const base = String(systemLocale ?? '').toLowerCase().split(/[-_]/)[0];
  return base === 'en' ? 'en' : 'fr';
}

/** One current language per process (worker, main, renderer): tests keep the default `fr`. */
export function setLanguage(language: Language): void {
  const next: Language = language === 'en' ? 'en' : 'fr';
  if (next === current) return;
  current = next;
  for (const listener of [...listeners]) listener();
}
export function getLanguage(): Language { return current; }

/** Variables used by a text, in order of appearance, without duplicates. */
export function variablesOf(text: string): string[] {
  return [...new Set([...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]))];
}

function fill(text: string, vars?: Record<string, string | number>): string {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : whole));
}

/** The text of `key` in the current language; missing in English → French; missing everywhere → the key itself (visible,
 * never an exception: a text must not break a turn). A `count` variable selects `key.one` / `key.other` when they exist. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let name = key;
  if (vars && typeof vars.count === 'number') {
    const form = new Intl.PluralRules(current).select(vars.count);
    if (Object.hasOwn(catalogues[current], `${key}.${form}`) || Object.hasOwn(fr, `${key}.${form}`)) name = `${key}.${form}`;
  }
  const text = Object.hasOwn(catalogues[current], name) ? catalogues[current][name]
    : Object.hasOwn(fr, name) ? fr[name] : key;
  return fill(text, vars);
}
