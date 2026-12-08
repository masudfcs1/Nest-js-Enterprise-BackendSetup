import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';

export async function hashPassword(plainPassword: string): Promise<string> {
  return argon2.hash(plainPassword, {
    type: argon2.argon2id,
  });
}

export async function verifyPassword(hash: string, plainPassword: string): Promise<boolean> {
  return argon2.verify(hash, plainPassword);
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function generateRandomToken(byteLength = 48): string {
  return randomBytes(byteLength).toString('hex');
}
