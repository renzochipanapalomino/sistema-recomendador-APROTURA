import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { query } from "@/lib/db";

export const SESSION_COOKIE = "aprotura_session";
export const USER_SESSION_COOKIE = "aprotura_user_session";
export const ADMIN_SESSION_COOKIE = "aprotura_admin_session";
export const GESTION_SESSION_COOKIE = "aprotura_gestion_session";
export type SessionContext = "user" | "admin" | "gestion";

export type SessionUser = {
  id: string;
  email: string;
  role: "admin" | "user";
  rol?: string;
  area_id?: string | null;
  exp: number;
};

function getSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET no está configurado");
  return secret;
}

function isAdminEmail(email: string) {
  const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  return adminEmail !== "" && email.toLowerCase() === adminEmail;
}

function sign(payload: string) {
  return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

export function createSessionToken(user: { id: string; email: string; rol?: string; area_id?: string | null }) {
  const payload: SessionUser = {
    id: user.id,
    email: user.email.toLowerCase(),
    role: isAdminEmail(user.email) ? "admin" : "user",
    rol: user.rol,
    area_id: user.area_id ?? null,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
}

export function verifySessionToken(token?: string | null): SessionUser | null {
  if (!token) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;

  const expected = sign(encoded);
  const providedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const session = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionUser;
    return session.exp > Date.now() ? session : null;
  } catch {
    return null;
  }
}

export async function getSession(
  context: SessionContext = "user",
  options: { allowPendingPassword?: boolean } = {}
) {
  const cookieStore = await cookies();
  const cookieName = context === "admin"
    ? ADMIN_SESSION_COOKIE
    : context === "gestion"
      ? GESTION_SESSION_COOKIE
      : USER_SESSION_COOKIE;
  const session = verifySessionToken(cookieStore.get(cookieName)?.value);
  if (!session) return null;

  if (context === "gestion" && !options.allowPendingPassword) {
    const result = await query(
      "SELECT activo, requiere_cambio_password FROM gestion_usuarios WHERE id=$1",
      [session.id]
    );
    const row = result.rows[0];
    if (!row || row.activo === false || row.requiere_cambio_password) return null;
  }

  return session;
}

export const ORIENTATION_SESSION_COOKIE = "aprotura_orientacion_session";

export type OrientationSessionData = {
  sessionId: string;
  perfilId: string;
  codigoParticipante: string;
  exp: number;
};

export function createOrientationToken(data: { sessionId: string; perfilId: string; codigoParticipante: string }) {
  const payload: OrientationSessionData = {
    sessionId: data.sessionId,
    perfilId: data.perfilId,
    codigoParticipante: data.codigoParticipante,
    exp: Date.now() + 24 * 60 * 60 * 1000,
  };
  const secret = getSecret();
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

export function verifyOrientationToken(token?: string | null): OrientationSessionData | null {
  if (!token) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;

  const secret = getSecret();
  const expected = createHmac("sha256", secret).update(encoded).digest("base64url");
  const providedBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);

  if (
    providedBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as OrientationSessionData;
    return payload.exp > Date.now() ? payload : null;
  } catch {
    return null;
  }
}
