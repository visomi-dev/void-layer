const messages = {
  en: 'The first expedition is being prepared.',
  es: 'La primera expedición se está preparando.',
};

export function expeditionMessage(language: string) {
  const locale = language.toLowerCase().split('-')[0] === 'es' ? 'es' : 'en';

  return { locale, message: messages[locale] };
}
