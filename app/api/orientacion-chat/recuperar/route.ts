import { NextResponse } from "next/server";
import { recoverOrientationSessionByCode } from "@/lib/orientacion-rag";
import { createOrientationToken } from "@/lib/session";

type RecoverInput = {
  codigoRecuperacion?: string;
};

// Rate limiter en memoria para prevenir fuerza bruta sobre claves privadas REC-XXXX-XXXX
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
const MAX_ATTEMPTS = 10;
const WINDOW_MS = 60 * 1000; // 1 minuto

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const record = rateLimitMap.get(ip);
  if (!record || now > record.resetTime) {
    rateLimitMap.set(ip, { count: 1, resetTime: now + WINDOW_MS });
    return false;
  }
  record.count += 1;
  return record.count > MAX_ATTEMPTS;
}

function cleanText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(request: Request) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "127.0.0.1";
    if (isRateLimited(ip)) {
      return NextResponse.json(
        { error: "Demasiados intentos de recuperación. Por seguridad, espera 1 minuto." },
        { status: 429 }
      );
    }

    const input = (await request.json()) as RecoverInput;
    const codigoRecuperacion = cleanText(input.codigoRecuperacion).toUpperCase();

    if (!codigoRecuperacion) {
      return NextResponse.json({ error: "Ingresa tu código de estudiante (ejemplo: AP-K7M29R4P) para continuar." }, { status: 400 });
    }

    // Validación de formato seguro AP-XXXXXXXX o REC-XXXX-XXXX (retrocompatible)
    if (!/^(AP-[A-Z0-9]{8}|REC-[A-Z0-9]{4}-[A-Z0-9]{4})$/i.test(codigoRecuperacion)) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return NextResponse.json(
        { error: "El formato de código no es válido. Debe tener 8 caracteres alfanuméricos (ejemplo: AP-K7M29R4P)." },
        { status: 400 }
      );
    }

    const result = await recoverOrientationSessionByCode(codigoRecuperacion);
    if (result.status !== 200 || !result.data) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const token = createOrientationToken({
      sessionId: result.data.sessionId,
      perfilId: result.data.perfilId,
      codigoParticipante: result.data.codigoParticipante,
    });

    return NextResponse.json({
      success: true,
      data: result.data,
      token,
    });
  } catch (error) {
    console.error("Orientacion chat recuperar POST error:", error);
    return NextResponse.json({ error: "No se pudo recuperar la sesión de orientación" }, { status: 500 });
  }
}
