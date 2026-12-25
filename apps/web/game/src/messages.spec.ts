import { describe, expect, it } from 'vitest';

import { expeditionMessage } from './messages';

describe('expedition message', () => {
  it.each(['es', 'es-MX', 'ES-ES'])('uses Spanish for %s', (language) => {
    expect(expeditionMessage(language)).toEqual({
      locale: 'es',
      message: 'La primera expedición se está preparando.',
    });
  });

  it.each(['en-US', 'fr-FR', ''])('uses English for %s', (language) => {
    expect(expeditionMessage(language)).toEqual({
      locale: 'en',
      message: 'The first expedition is being prepared.',
    });
  });
});
