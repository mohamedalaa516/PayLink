import { randomBytes, scryptSync } from 'crypto';

const KEY_LENGTH = 32;

/**
 * Stores a salted scrypt digest in password_hash.
 * There is no login or session layer in this project yet.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const digest = scryptSync(password, salt, KEY_LENGTH).toString('hex');
  return `scrypt$${salt}$${digest}`;
}
