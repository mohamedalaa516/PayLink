import { hashPassword } from './password.util';

describe('hashPassword', () => {
  it('does not store the plaintext password', () => {
    const password = 'correct-horse-1';
    const first = hashPassword(password);
    const second = hashPassword(password);

    expect(first.startsWith('scrypt$')).toBe(true);
    expect(first).not.toContain(password);
    expect(first).not.toBe(second);
  });
});
