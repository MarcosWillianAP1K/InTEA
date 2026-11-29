// Credencial do tablet pareado. O token só existe em claro na resposta do /parear;
// o banco guarda o SHA-256 (token aleatório de 256 bits dispensa salt/KDF).
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function gerarDeviceToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashDeviceToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function deviceTokenConfere(token: string, hashEsperado: string): boolean {
  const recebido = Buffer.from(hashDeviceToken(token), 'hex');
  const esperado = Buffer.from(hashEsperado.trim(), 'hex');
  return recebido.length === esperado.length && timingSafeEqual(recebido, esperado);
}
