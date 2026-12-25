export const locales = ['en', 'es'] as const;
export type Locale = (typeof locales)[number];

export function resolveLocale(language: string): Locale {
  return language.toLowerCase().split('-')[0] === 'es' ? 'es' : 'en';
}
