import { generateTemporaryPassword } from './temp-password';

describe('generateTemporaryPassword', () => {
  it('produces 12 unambiguous characters with a letter and a digit', () => {
    for (let run = 0; run < 200; run++) {
      const password = generateTemporaryPassword();

      expect(password).toMatch(/^[A-HJ-NP-Za-km-z2-9]{12}$/);
      expect(password).toMatch(/[A-Za-z]/);
      expect(password).toMatch(/\d/);
      // Правило смены пароля.
      expect(password.length).toBeGreaterThanOrEqual(8);
      expect(password.length).toBeLessThanOrEqual(72);
      expect(password).toMatch(/\p{L}/u);
    }
  });

  it('differs between calls', () => {
    expect(generateTemporaryPassword()).not.toBe(generateTemporaryPassword());
  });
});
