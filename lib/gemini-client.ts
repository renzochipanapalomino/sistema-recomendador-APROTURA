import { createHash } from "node:crypto";

const MOCK_MODE = "mock";
const MOCK_EMBEDDING_DIMENSION = 768;

function mockModeRequested() {
  return process.env.RECOMMENDER_GEMINI_MODE === MOCK_MODE;
}

function assertMockModeAllowed() {
  if (process.env.NODE_ENV === "production" && mockModeRequested()) {
    throw new Error("El modo simulado de Gemini está prohibido en producción");
  }

  if (!mockModeRequested()) {
    throw new Error("El cliente simulado de Gemini no está habilitado");
  }
}

function digestFor(text: string, counter: number) {
  return createHash("sha256")
    .update(`${counter}:${text}`, "utf8")
    .digest();
}

/**
 * Devuelve un embedding determinista para pruebas aisladas.
 * No crea clientes externos ni realiza solicitudes de red.
 */
export function generateMockEmbedding(text: string): number[] {
  assertMockModeAllowed();

  const values: number[] = [];
  let counter = 0;
  while (values.length < MOCK_EMBEDDING_DIMENSION) {
    const digest = digestFor(String(text ?? ""), counter++);
    for (const byte of digest) {
      values.push(byte / 127.5 - 1);
      if (values.length === MOCK_EMBEDDING_DIMENSION) break;
    }
  }

  const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0));
  return norm === 0 ? values : values.map((value) => value / norm);
}

/**
 * Devuelve una explicación estable para pruebas, sin llamar a Gemini.
 */
export function generateMockExplanation(input: {
  profileText?: string;
  courseTitle: string;
  courseText?: string;
}): string {
  assertMockModeAllowed();

  const title = String(input.courseTitle || "la capacitación").trim();
  const fingerprint = createHash("sha256")
    .update(
      `${input.profileText ?? ""}\n${title}\n${input.courseText ?? ""}`,
      "utf8"
    )
    .digest("hex")
    .slice(0, 8)
    .toUpperCase();

  return `Recomendación simulada para pruebas: ${title} (referencia ${fingerprint}).`;
}

export function isGeminiMockEnabled() {
  return mockModeRequested() && process.env.NODE_ENV !== "production";
}

export async function generateEmbedding(text: string, real: () => Promise<number[]>): Promise<number[]> {
  if (isGeminiMockEnabled()) return generateMockEmbedding(text);
  return real();
}

export async function generateExplanation(
  input: { profileText?: string; courseTitle: string; courseText?: string },
  real: () => Promise<string>
): Promise<string> {
  if (isGeminiMockEnabled()) return generateMockExplanation(input);
  return real();
}

