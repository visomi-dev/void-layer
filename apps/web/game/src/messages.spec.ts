import { describe, expect, it } from 'vitest';

import { resolveLocale } from './messages';

describe('locale', () => {
  it.each(['es', 'es-MX', 'ES-ES'])('uses Spanish for %s', (language) => {
    expect(resolveLocale(language)).toBe('es');
  });

  it.each(['en-US', 'fr-FR', ''])('uses English for %s', (language) => {
    expect(resolveLocale(language)).toBe('en');
  });
});
