import { NextResponse } from "next/server";
import { answerOrientationChat, getOrientationChatHistory } from "@/lib/orientacion-rag";
import { createOrientationToken, verifyOrientationToken } from "@/lib/session";

type ChatInput = {
  sessionId?: string;
  message?: string;
  token?: string;
};

function cleanText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function extractToken(request: Request, bodyToken?: string) {
  if (bodyToken) return bodyToken;
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  const customHeader = request.headers.get("x-orientation-token");
  if (customHeader) return customHeader.trim();
  const url = new URL(request.url);
  return url.searchParams.get("token") || "";
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sessionId = cleanText(url.searchParams.get("sessionId"));
    const token = extractToken(request);

    if (!sessionId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)) {
      return NextResponse.json({ error: "La sesión de orientación no es válida" }, { status: 400 });
    }

    const verified = verifyOrientationToken(token);
    if (!verified || verified.sessionId !== sessionId) {
      return NextResponse.json({ error: "Acceso no autorizado a la sesión de conversación" }, { status: 401 });
    }

    const result = await getOrientationChatHistory(sessionId);
    if (result.status !== 200) {
      return NextResponse.json({ error: result.error, expired: result.expired ?? false }, { status: result.status });
    }

    // Renovación deslizante de token de sesión por actividad
    const renewedToken = createOrientationToken({
      sessionId: verified.sessionId,
      perfilId: verified.perfilId,
      codigoParticipante: verified.codigoParticipante,
    });

    return NextResponse.json({ success: true, data: result.data, token: renewedToken });
  } catch (error) {
    console.error("Orientacion chat GET error:", error);
    return NextResponse.json({ error: "No se pudo recuperar el historial de la conversación" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as ChatInput;
    const sessionId = cleanText(input.sessionId);
    const message = cleanText(input.message);
    const token = extractToken(request, cleanText(input.token));

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sessionId)) {
      return NextResponse.json({ error: "La sesión de orientación no es válida" }, { status: 400 });
    }

    const verified = verifyOrientationToken(token);
    if (!verified || verified.sessionId !== sessionId) {
      return NextResponse.json({ error: "Acceso no autorizado a la sesión de conversación" }, { status: 401 });
    }

    if (!message) {
      return NextResponse.json({ error: "Escribe una consulta para continuar" }, { status: 400 });
    }
    if (message.length > 700) {
      return NextResponse.json({ error: "La consulta es demasiado extensa" }, { status: 400 });
    }

    const result = await answerOrientationChat(sessionId, message);
    if (result.status !== 200) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    // Renovación deslizante del token al conversar activamente
    const renewedToken = createOrientationToken({
      sessionId: verified.sessionId,
      perfilId: verified.perfilId,
      codigoParticipante: verified.codigoParticipante,
    });

    return NextResponse.json({ success: true, data: result.data, token: renewedToken });
  } catch (error) {
    console.error("Orientacion chat POST error:", error);
    return NextResponse.json({ error: "No se pudo preparar la respuesta del chatbot" }, { status: 500 });
  }
}

