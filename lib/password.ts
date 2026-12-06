import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt:${salt}:${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  if (!stored.startsWith("scrypt:")) {
    // Compatibilidad con contraseñas heredadas, comparando en tiempo constante.
    const provided = Buffer.from(password);
    const expected = Buffer.from(stored);
    return provided.length === expected.length && timingSafeEqual(provided, expected);
  }

  const [, salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const derived = (await scrypt(password, salt, 64)) as Buffer;
  const storedBuffer = Buffer.from(hash, "hex");
  return derived.length === storedBuffer.length && timingSafeEqual(derived, storedBuffer);
}

export function passwordNeedsUpgrade(stored: string) {
  return !stored.startsWith("scrypt:");
}

export function validatePasswordStrength(password: string): string | null {
  if (typeof password !== "string" || password.length < 10)
    return "La contraseña debe tener al menos 10 caracteres.";
  if (password.length > 128) return "La contraseña es demasiado larga.";
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password))
    return "La contraseña debe incluir letras y números.";
  return null;
}

