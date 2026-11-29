import type { ExtraLangCode } from './indianLanguages';

export const EXTRA_LANG_ORDER: readonly ExtraLangCode[] = [
  'ta', 'te', 'mr', 'gu', 'kn', 'ml', 'pa', 'or', 'as', 'ur',
  'kok', 'ne', 'mni', 'mai', 'ks', 'doi', 'brx', 'sat', 'lus', 'trp', 'kha',
];

export type PhraseTuple21 = readonly [
  string, string, string, string, string, string, string, string, string, string,
  string, string, string, string, string, string, string, string, string, string, string
];

export function expandPhraseTuples(
  rows: Record<string, PhraseTuple21>
): Record<string, Partial<Record<ExtraLangCode, string>>> {
  const out: Record<string, Partial<Record<ExtraLangCode, string>>> = {};
  for (const [en, tuple] of Object.entries(rows)) {
    const map: Partial<Record<ExtraLangCode, string>> = {};
    for (let i = 0; i < EXTRA_LANG_ORDER.length; i++) {
      if (tuple[i]) map[EXTRA_LANG_ORDER[i]] = tuple[i];
    }
    out[en] = map;
  }
  return out;
}
