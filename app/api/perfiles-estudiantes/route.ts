import { missingProfilePreferences, INCOMPLETE_PROFILE_MESSAGE } from "@/lib/orientacion-profile-quality";
import { requiredProfileQuestions, validateProfileAnswers } from "@/lib/orientacion-answers";
import { reviewAcademicScope } from "@/lib/orientacion-scope";
import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import {
  generateRecommendationsForProfile,
  isUndecidedAnswer,
  type RespuestasDetalle,
  validateProfileQuality,
} from "@/lib/recommendations";
import { createOrientationToken } from "@/lib/session";

type PerfilEstudianteInput = {
  carrera_especialidad?: string;
  nivel_academico?: string;
  intereses?: string;
  objetivos_aprendizaje?: string;
  consentimiento?: boolean;
  codigoAnonimo?: string;
  respuestas_detalle?: RespuestasDetalle;
};

function cleanText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function createParticipantCode() {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Lima",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date()).replaceAll("-", "");
  const random = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `ORI-${date}-${random}`;
}

function createStudentCode(existingCode?: string) {
  const cleanCode = cleanText(existingCode).toUpperCase();
  if (cleanCode && /^AP-[A-Z0-9]{8}$/i.test(cleanCode)) {
    return cleanCode;
  }
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const bytes = randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += chars[bytes[i] % chars.length];
  }
  return `AP-${code}`;
}

export function syncClassicFieldsFromDetalle(
  detalle: RespuestasDetalle | null | undefined,
  fallback?: {
    carrera_especialidad?: string;
    nivel_academico?: string;
    intereses?: string;
    objetivos_aprendizaje?: string;
  }
) {
  const det = detalle || {};
  const p1 = cleanText(det.p1_carrera) || cleanText(fallback?.carrera_especialidad) || "Turismo";
  const p2 = cleanText(det.p2_etapa) || cleanText(fallback?.nivel_academico) || "Estudiante";

  const interesesPartes: string[] = [];
  if (det.p3_actividades && !isUndecidedAnswer(det.p3_actividades)) {
    interesesPartes.push(cleanText(det.p3_actividades));
  }
  if (det.p7_experiencia && !isUndecidedAnswer(det.p7_experiencia)) {
    interesesPartes.push(`Nivel previo: ${cleanText(det.p7_experiencia)}`);
  }
  const intereses = interesesPartes.length > 0
    ? interesesPartes.join(". ")
    : (cleanText(fallback?.intereses) || cleanText(det.p3_actividades) || "Interés en capacitación");

  const objetivosPartes: string[] = [];
  if (det.p4_aprender && !isUndecidedAnswer(det.p4_aprender)) {
    objetivosPartes.push(`Aprender: ${cleanText(det.p4_aprender)}`);
  }
  if (det.p5_motivo && !isUndecidedAnswer(det.p5_motivo)) {
    objetivosPartes.push(`Motivo: ${cleanText(det.p5_motivo)}`);
  }
  if (det.p6_situacion && !isUndecidedAnswer(det.p6_situacion)) {
    objetivosPartes.push(`Aplicación: ${cleanText(det.p6_situacion)}`);
  }
  const objetivosAprendizaje = objetivosPartes.length > 0
    ? objetivosPartes.join(". ")
    : (cleanText(fallback?.objetivos_aprendizaje) || cleanText(det.p4_aprender) || "Fortalecer competencias técnicas");

  return {
    carreraEspecialidad: p1,
    nivelAcademico: p2,
    intereses,
    objetivosAprendizaje,
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = cleanText(searchParams.get("id"));
    const codigo = cleanText(searchParams.get("codigo"));

    if (!id && !codigo) {
      return NextResponse.json({ error: "Se requiere un identificador o código" }, { status: 400 });
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    const result = await query(
      `SELECT id, codigo_participante, codigo_recuperacion, carrera_especialidad,
              nivel_academico, intereses, objetivos_aprendizaje, respuestas_detalle, created_at
       FROM perfiles_estudiantes
       WHERE (${isUuid ? "id = $1::uuid" : "false"} 
          OR UPPER(codigo_recuperacion) = UPPER($2) 
          OR UPPER(codigo_participante) = UPPER($2))
       LIMIT 1`,
      [isUuid ? id : "00000000-0000-0000-0000-000000000000", codigo || id]
    );

    if (result.rows.length === 0) {
      return NextResponse.json({ error: "Perfil no encontrado" }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: result.rows[0] });
  } catch (error) {
    console.error("Perfiles estudiantes GET error:", error);
    return NextResponse.json({ error: "Error al recuperar el perfil" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as PerfilEstudianteInput;
    const consentimiento = input.consentimiento === true;

    if (!consentimiento) {
      return NextResponse.json(
        { error: "Debes aceptar el registro anónimo para continuar" },
        { status: 400 }
      );
    }

    const detalle = input.respuestas_detalle || null;
    if (missingProfilePreferences(detalle || {}).length) return NextResponse.json({ error: INCOMPLETE_PROFILE_MESSAGE, profileIncomplete: true }, { status: 422 });
    const answerValidation = await validateProfileAnswers(detalle || {}, requiredProfileQuestions(detalle || {}));
    if (!answerValidation.valid) return NextResponse.json({ error: answerValidation.clarification, invalidQuestion: answerValidation.questionKey }, { status: 422 });
    const synced = syncClassicFieldsFromDetalle(detalle, {
      carrera_especialidad: cleanText(input.carrera_especialidad),
      nivel_academico: cleanText(input.nivel_academico),
      intereses: cleanText(input.intereses),
      objetivos_aprendizaje: cleanText(input.objetivos_aprendizaje),
    });

    const carreraEspecialidad = synced.carreraEspecialidad;
    const nivelAcademico = synced.nivelAcademico;
    const intereses = synced.intereses;
    const objetivosAprendizaje = synced.objetivosAprendizaje;

    if (!carreraEspecialidad || !nivelAcademico || !intereses || !objetivosAprendizaje) {
      return NextResponse.json(
        { error: "Completa todos los campos de la ficha de orientación" },
        { status: 400 }
      );
    }

    // Revalidate on the server before saving or generating recommendations.
    const scope = await reviewAcademicScope(JSON.stringify({ carrera: carreraEspecialidad, intereses, objetivos: objetivosAprendizaje }), true);
    if (scope.reply) return NextResponse.json({ error: scope.reply, assistantMessage: scope.reply, orientationFinalized: scope.finalized }, { status: scope.finalized ? 422 : 503 });

    const qualityError = validateProfileQuality({
      intereses,
      objetivos_aprendizaje: objetivosAprendizaje,
    });
    if (qualityError) {
      return NextResponse.json({ error: qualityError }, { status: 400 });
    }

    const codigoRecuperacion = createStudentCode(input.codigoAnonimo);

    const existingPerfil = await query(
      `SELECT id, codigo_participante, codigo_recuperacion, respuestas_detalle, created_at
       FROM perfiles_estudiantes
       WHERE UPPER(codigo_recuperacion) = UPPER($1)
       LIMIT 1`,
      [codigoRecuperacion]
    );

    let profileRow;
    const detalleJson = JSON.stringify(detalle || {});

    if (existingPerfil.rows[0]) {
      const updated = await query(
        `UPDATE perfiles_estudiantes
         SET carrera_especialidad = $1,
             nivel_academico = $2,
             intereses = $3,
             objetivos_aprendizaje = $4,
             consentimiento = $5,
             respuestas_detalle = $6::jsonb
         WHERE id = $7
         RETURNING id, codigo_participante, codigo_recuperacion, carrera_especialidad,
                   nivel_academico, intereses, objetivos_aprendizaje, respuestas_detalle, created_at`,
        [
          carreraEspecialidad,
          nivelAcademico,
          intereses,
          objetivosAprendizaje,
          consentimiento,
          detalleJson,
          existingPerfil.rows[0].id,
        ]
      );
      profileRow = updated.rows[0];
    } else {
      const inserted = await query(
        `INSERT INTO perfiles_estudiantes (
          id, codigo_participante, carrera_especialidad, nivel_academico,
          intereses, objetivos_aprendizaje, consentimiento, codigo_recuperacion, respuestas_detalle
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
        RETURNING id, codigo_participante, codigo_recuperacion, carrera_especialidad,
                  nivel_academico, intereses, objetivos_aprendizaje, respuestas_detalle, created_at`,
        [
          randomUUID(),
          createParticipantCode(),
          carreraEspecialidad,
          nivelAcademico,
          intereses,
          objetivosAprendizaje,
          consentimiento,
          codigoRecuperacion,
          detalleJson,
        ]
      );
      profileRow = inserted.rows[0];
    }

    const recommendations = await generateRecommendationsForProfile(profileRow.id);
    const token = createOrientationToken({
      sessionId: recommendations.sessionId,
      perfilId: profileRow.id as string,
      codigoParticipante: (profileRow.codigo_participante || "") as string,
    });

    return NextResponse.json({
      success: true,
      data: profileRow,
      recommendations,
      token,
    }, { status: 201 });
  } catch (error) {
    console.error("Perfiles estudiantes POST error:", error);
    return NextResponse.json(
      { error: "No se pudo registrar el perfil de orientación" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const input = (await request.json()) as Record<string, unknown>;
    const id = cleanText(input.id || input.perfilId);
    const codigoParticipante = cleanText(input.codigo_participante);
    const codigoRecuperacion = cleanText(input.codigo_recuperacion || input.codigoAnonimo);

    if (!id && !codigoParticipante && !codigoRecuperacion) {
      return NextResponse.json(
        { error: "Se requiere el identificador o código del perfil a actualizar" },
        { status: 400 }
      );
    }

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    const currentRes = await query(
      `SELECT id, codigo_participante, codigo_recuperacion, carrera_especialidad,
              nivel_academico, intereses, objetivos_aprendizaje, respuestas_detalle
       FROM perfiles_estudiantes
       WHERE (${isUuid ? "id = $1::uuid" : "false"}
          OR codigo_participante = $2
          OR UPPER(codigo_recuperacion) = UPPER($3))
       LIMIT 1`,
      [
        isUuid ? id : "00000000-0000-0000-0000-000000000000",
        codigoParticipante || "",
        codigoRecuperacion || "",
      ]
    );

    if (currentRes.rows.length === 0) {
      return NextResponse.json({ error: "No se encontró el perfil para actualizar" }, { status: 404 });
    }

    const currentRow = currentRes.rows[0];
    let currentDetalle: RespuestasDetalle = {};
    if (currentRow.respuestas_detalle && typeof currentRow.respuestas_detalle === "object") {
      currentDetalle = { ...currentRow.respuestas_detalle };
    }

    // Merge de respuestas_detalle
    if (input.respuestas_detalle && typeof input.respuestas_detalle === "object") {
      currentDetalle = {
        ...currentDetalle,
        ...(input.respuestas_detalle as RespuestasDetalle),
      };
    }

    // Soporte para edición individual de campo directo
    if (input.fieldKey && typeof input.fieldKey === "string") {
      const key = input.fieldKey as keyof RespuestasDetalle;
      currentDetalle[key] = cleanText(input.fieldValue);
    }

    if (missingProfilePreferences(currentDetalle || {}).length) return NextResponse.json({ error: INCOMPLETE_PROFILE_MESSAGE, profileIncomplete: true }, { status: 422 });
    const answerValidation = await validateProfileAnswers(currentDetalle, requiredProfileQuestions(currentDetalle));
    if (!answerValidation.valid) return NextResponse.json({ error: answerValidation.clarification, invalidQuestion: answerValidation.questionKey }, { status: 422 });

    // Sincronización con los 4 campos clásicos
    const synced = syncClassicFieldsFromDetalle(currentDetalle, {
      carrera_especialidad: cleanText(input.carrera_especialidad) || currentRow.carrera_especialidad,
      nivel_academico: cleanText(input.nivel_academico) || currentRow.nivel_academico,
      intereses: cleanText(input.intereses) || currentRow.intereses,
      objetivos_aprendizaje: cleanText(input.objetivos_aprendizaje) || currentRow.objetivos_aprendizaje,
    });

    const scope = await reviewAcademicScope(JSON.stringify({ carrera: synced.carreraEspecialidad, intereses: synced.intereses, objetivos: synced.objetivosAprendizaje }), true);
    if (scope.reply) return NextResponse.json({ error: scope.reply, assistantMessage: scope.reply, orientationFinalized: scope.finalized }, { status: scope.finalized ? 422 : 503 });

    const qualityError = validateProfileQuality({
      intereses: synced.intereses,
      objetivos_aprendizaje: synced.objetivosAprendizaje,
    });
    if (qualityError) {
      return NextResponse.json({ error: qualityError }, { status: 400 });
    }

    const updated = await query(
      `UPDATE perfiles_estudiantes
       SET carrera_especialidad = $1,
           nivel_academico = $2,
           intereses = $3,
           objetivos_aprendizaje = $4,
           respuestas_detalle = $5::jsonb
       WHERE id = $6
       RETURNING id, codigo_participante, codigo_recuperacion, carrera_especialidad,
                 nivel_academico, intereses, objetivos_aprendizaje, respuestas_detalle, created_at`,
      [
        synced.carreraEspecialidad,
        synced.nivelAcademico,
        synced.intereses,
        synced.objetivosAprendizaje,
        JSON.stringify(currentDetalle),
        currentRow.id,
      ]
    );

    const updatedProfile = updated.rows[0];
    const recommendations = await generateRecommendationsForProfile(updatedProfile.id);
    const token = createOrientationToken({
      sessionId: recommendations.sessionId,
      perfilId: updatedProfile.id as string,
      codigoParticipante: (updatedProfile.codigo_participante || "") as string,
    });

    return NextResponse.json({
      success: true,
      data: updatedProfile,
      recommendations,
      token,
    });
  } catch (error) {
    console.error("Perfiles estudiantes PATCH error:", error);
    return NextResponse.json(
      { error: "No se pudo actualizar el perfil y recalcular recomendaciones" },
      { status: 500 }
    );
  }
}
