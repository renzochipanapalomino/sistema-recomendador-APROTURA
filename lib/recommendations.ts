import { needsInterestGuidance, hasUsefulPreference, missingProfilePreferences, INCOMPLETE_PROFILE_MESSAGE } from "@/lib/orientacion-profile-quality";
import { createHash, randomUUID } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { pool, query } from "@/lib/db";
import { generateEmbedding, isGeminiMockEnabled, generateMockExplanation } from "@/lib/gemini-client";



const DEFAULT_MODEL = "gemini-embedding-001";
const TASK_TYPE = "SEMANTIC_SIMILARITY";
export const RECOMMENDATION_THRESHOLD = 0.82;



export const NO_RELEVANT_RECOMMENDATIONS_MESSAGE = "Por el momento no encontramos una capacitación suficientemente relacionada con tu perfil, intereses y objetivos. Puedes precisar mejor tus datos o consultar todas las capacitaciones disponibles";

export type RespuestasDetalle = {
  p1_carrera?: string;
  p2_etapa?: string;
  p3_actividades?: string;
  p4_aprender?: string;
  p5_motivo?: string;
  p6_situacion?: string;
  p7_experiencia?: string;
};

export function isUndecidedAnswer(value: unknown): boolean {
  if (typeof value !== "string") return true;
  const cleanVal = value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!cleanVal || needsInterestGuidance(value)) return true;
  return [
    "todavia no estoy seguro",
    "todavia no lo se",
    "todavia no se",
    "aun no lo se",
    "aun no se",
    "no estoy seguro",
    "no lo se",
    "no se",
    "no se todavia",
    "no lo tengo claro",
    "ninguna",
    "nada",
    "todavia no he comenzado",
    "todavia no estudio una carrera",
  ].includes(cleanVal);
}

type PerfilRow = {
  id: string;
  carrera_especialidad: string;
  nivel_academico: string;
  intereses: string;
  objetivos_aprendizaje: string;
  respuestas_detalle?: RespuestasDetalle | null;
};

type CapacitacionRow = {
  id: string;
  titulo: string;
  slug: string;
  tipo: string;
  descripcion: string;
  descripcion_completa: string | null;
  objetivos: string | null;
  dirigido_a: string | null;
  temario: string | null;
  requisitos: string | null;
  modalidad: string;
  fecha_inicio: string | Date | null;
  horario: string | null;
  precio: string | number | null;
  es_de_pago: boolean;
};

export type RecomendacionCurso = {
  id: string;
  titulo: string;
  slug: string;
  tipo: string;
  descripcion: string;
  modalidad: string;
  fecha_inicio: string | Date | null;
  horario: string | null;
  dirigido_a: string | null;
  precio: string | number | null;
  es_de_pago: boolean;
  razon: string;
  similitud?: number;
};

export type PerfilQualityInput = {
  intereses: string;
  objetivos_aprendizaje: string;
};

function getEmbeddingModel() {
  return process.env.GEMINI_EMBEDDING_MODEL || DEFAULT_MODEL;
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY no está configurada");
  return new GoogleGenAI({ apiKey });
}

function getChatModel() {
  const model = process.env.GEMINI_CHAT_MODEL;
  if (!model) throw new Error("GEMINI_CHAT_MODEL no está configurada");
  return model;
}

function clean(value: unknown) {
  return String(value ?? "").trim();
}

function contentHash(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

function joinSections(sections: Array<[string, string | null | undefined]>) {
  return sections
    .map(([label, value]) => {
      const cleanValue = String(value || "").trim();
      return cleanValue ? `${label}: ${cleanValue}` : "";
    })
    .filter(Boolean)
    .join("\n");
}

export function buildPerfilText(perfil: PerfilRow): string {
  const det = perfil.respuestas_detalle;
  if (det && typeof det === "object" && Object.keys(det).length > 0) {
    const sections: Array<[string, string | null | undefined]> = [];
    if (det.p1_carrera && !isUndecidedAnswer(det.p1_carrera)) {
      sections.push(["Carrera o especialidad", det.p1_carrera]);
    }
    if (det.p2_etapa && !isUndecidedAnswer(det.p2_etapa)) {
      sections.push(["Etapa de estudios", det.p2_etapa]);
    }
    if (det.p3_actividades && !isUndecidedAnswer(det.p3_actividades)) {
      sections.push(["Actividades de interés", det.p3_actividades]);
    }
    if (det.p4_aprender && !isUndecidedAnswer(det.p4_aprender)) {
      sections.push(["Temas a aprender o mejorar", det.p4_aprender]);
    }
    if (det.p5_motivo && !isUndecidedAnswer(det.p5_motivo)) {
      sections.push(["Motivo de capacitación", det.p5_motivo]);
    }
    if (det.p6_situacion && !isUndecidedAnswer(det.p6_situacion)) {
      sections.push(["Situación de aplicación", det.p6_situacion]);
    }
    if (det.p7_experiencia && !isUndecidedAnswer(det.p7_experiencia)) {
      sections.push(["Conocimientos o experiencia previa", det.p7_experiencia]);
    }

    if (sections.length === 0) {
      if (det.p1_carrera) sections.push(["Carrera", det.p1_carrera]);
      if (det.p2_etapa) sections.push(["Etapa", det.p2_etapa]);
    }

    const text = joinSections(sections);
    if (text) return text;
  }

  return joinSections([
    ["Carrera o especialidad", isUndecidedAnswer(perfil.carrera_especialidad) ? null : perfil.carrera_especialidad],
    ["Nivel académico o ciclo", isUndecidedAnswer(perfil.nivel_academico) ? null : perfil.nivel_academico],
    ["Intereses de capacitación", isUndecidedAnswer(perfil.intereses) ? null : perfil.intereses],
    ["Objetivos de aprendizaje", isUndecidedAnswer(perfil.objetivos_aprendizaje) ? null : perfil.objetivos_aprendizaje],
  ]);
}

function buildCapacitacionText(capacitacion: CapacitacionRow) {
  return joinSections([
    ["Título", capacitacion.titulo],
    ["Descripción", capacitacion.descripcion],
    ["Descripción completa", capacitacion.descripcion_completa],
    ["Objetivos", capacitacion.objetivos],
    ["Público al que está dirigida", capacitacion.dirigido_a],
    ["Temario", capacitacion.temario],
    ["Requisitos", capacitacion.requisitos],
  ]);
}

async function embedText(text: string) {
  return generateEmbedding(text, async () => {
    const response = await getGeminiClient().models.embedContent({
      model: getEmbeddingModel(),
      contents: text,
      config: { taskType: TASK_TYPE },
    });
    const embedding = response.embeddings?.[0]?.values;
    if (!embedding || embedding.length === 0) throw new Error("Gemini no devolvió un embedding válido");
    return embedding;
  });
}

// Calcula la similitud coseno para medir la afinidad entre dos vectores numéricos
function cosineSimilarity(a: number[], b: number[]) {
  const length = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  // Acumula el producto escalar y las normas al cuadrado de ambos vectores
  for (let index = 0; index < length; index += 1) {
    dot += a[index] * b[index];
    normA += a[index] * a[index];
    normB += b[index] * b[index];
  }
  // Evita una división entre cero si algún vector tiene magnitud nula
  if (normA === 0 || normB === 0) return 0;
  // Retorna el grado de similitud dividiendo el producto escalar entre sus magnitudes
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}


function parseEmbedding(value: unknown) {
  if (Array.isArray(value)) return value.map(Number).filter(Number.isFinite);
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(Number).filter(Number.isFinite);
    } catch {
      return [];
    }
  }
  return [];
}

function normalizedWords(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9ñ\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function hasRepeatedPattern(words: string[]) {
  if (words.length < 4) return false;
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
  const mostRepeated = Math.max(...counts.values());
  return mostRepeated / words.length >= 0.55;
}

function hasLowMeaning(value: string) {
  const clean = value.trim();
  const words = normalizedWords(clean);
  const letters = clean.replace(/[^a-záéíóúüñ]/gi, "");
  const repeatedCharacters = /(.)\1{4,}/i.test(letters);
  return (
    clean.length < 2 ||
    letters.length < 2 ||
    repeatedCharacters ||
    hasRepeatedPattern(words)
  );
}

export function validateProfileQuality(input: PerfilQualityInput & { respuestas_detalle?: RespuestasDetalle | null }) {
  if (input.respuestas_detalle ? missingProfilePreferences(input.respuestas_detalle).length : (!hasUsefulPreference(input.intereses) || !hasUsefulPreference(input.objetivos_aprendizaje))) return INCOMPLETE_PROFILE_MESSAGE;
  if (!isUndecidedAnswer(input.intereses) && hasLowMeaning(input.intereses)) {
    return "Describe tus actividades o intereses. Evita textos repetidos o sin significado.";
  }
  if (!isUndecidedAnswer(input.objetivos_aprendizaje) && hasLowMeaning(input.objetivos_aprendizaje)) {
    return "Describe lo que te gustaría aprender o mejorar. Evita textos repetidos o sin significado.";
  }
  return "";
}

async function getOrCreateCapacitacionEmbedding(capacitacion: CapacitacionRow) {
  const model = getEmbeddingModel();
  const text = buildCapacitacionText(capacitacion);
  const hash = contentHash(text);
  const cached = await query(
    `SELECT embedding
     FROM capacitaciones_embeddings
     WHERE capacitacion_id = $1 AND modelo = $2 AND task_type = $3 AND content_hash = $4
     LIMIT 1`,
    [capacitacion.id, model, TASK_TYPE, hash]
  );
  const cachedEmbedding = parseEmbedding(cached.rows[0]?.embedding);
  if (cachedEmbedding.length > 0) return cachedEmbedding;

  const embedding = await embedText(text);
  await query(
    `INSERT INTO capacitaciones_embeddings (capacitacion_id, embedding, modelo, task_type, content_hash, updated_at)
     VALUES ($1, $2::jsonb, $3, $4, $5, now())
     ON CONFLICT (capacitacion_id) DO UPDATE SET
       embedding = EXCLUDED.embedding,
       modelo = EXCLUDED.modelo,
       task_type = EXCLUDED.task_type,
       content_hash = EXCLUDED.content_hash,
       updated_at = now()`,
    [capacitacion.id, JSON.stringify(embedding), model, TASK_TYPE, hash]
  );
  return embedding;
}

function unavailableRecommendationReason(course: CapacitacionRow) {
  return `La explicación personalizada de «${course.titulo}» no está disponible en este momento. Puedes consultar su información oficial para valorar si responde a tus intereses y objetivos.`;
}

// Explains an already selected, immutable set. No scoring or embedding calls here.
export async function generateRecommendationExplanations(perfil: PerfilRow, courses: CapacitacionRow[]): Promise<Map<string, string>> {
  const reasons = new Map(courses.map(course => [course.id, unavailableRecommendationReason(course)]));
  if (!courses.length) return reasons;
  let fragments: Array<{ capacitacion_id: string; fragmento: string }> = [];
  try {
    const result = await query(`SELECT capacitacion_id, fragmento FROM capacitaciones_rag_fragmentos WHERE capacitacion_id = ANY($1::varchar[]) ORDER BY capacitacion_id, id`, [courses.map(course => course.id)]);
    fragments = result.rows;
  } catch {
    // The current official course records were already retrieved from PostgreSQL.
    // Use those documents if the RAG index has no available fragments; never sync it here.
  }
  const documents = courses.map(course => ({
    id: course.id, titulo: course.titulo,
    officialDocument: buildCapacitacionText(course),
    retrievedFragments: fragments.filter(fragment => fragment.capacitacion_id === course.id).map(fragment => fragment.fragmento),
  }));
  const dimensionNames = {
    p1_carrera: "Formación u ocupación", p2_etapa: "Etapa o formación previa", p3_actividades: "Actividades de interés",
    p4_aprender: "Habilidades deseadas", p5_motivo: "Objetivo", p6_situacion: "Aplicación", p7_experiencia: "Experiencia previa",
  };
  const profile = Object.fromEntries(Object.entries(dimensionNames).map(([key, dimension]) => [dimension, perfil.respuestas_detalle?.[key as keyof RespuestasDetalle] || null]));
  if (isGeminiMockEnabled()) {
    for (const course of courses) {
      reasons.set(course.id, generateMockExplanation({ profileText: JSON.stringify(profile), courseTitle: course.titulo, courseText: buildCapacitacionText(course) }));
    }
    return reasons;
  }
  try {
    const response = await getGeminiClient().models.generateContent({
      model: getChatModel(),
      config: { temperature: 0.3, maxOutputTokens: 2400, responseMimeType: "application/json", httpOptions: { timeout: 12000 },
        responseJsonSchema: { type: "object", required: ["explanations"], properties: { explanations: { type: "array", items: {
          type: "object", required: ["id", "paragraphs", "evidence"], properties: {
            id: { type: "string", enum: courses.map(course => course.id) },
            paragraphs: { type: "array", minItems: 1, maxItems: 4, items: { type: "string" } },
            evidence: { type: "array", minItems: 1, items: { type: "string" } },
          },
        } } } },
        systemInstruction: `Eres el orientador académico personalizado de APROTURA. Tu ÚNICA labor es redactar la explicación de «¿Por qué se recomienda?» para capacitaciones que ya fueron seleccionadas. Jamás selecciones, cambies ni alteres los cursos asignados.

REGLAS OBLIGATORIAS DE PERSONALIZACIÓN Y ENFOQUE:
1. Enfoque 100% en el estudiante: La explicación debe centrarse en él, en su formación u ocupación, en lo que busca aprender y en sus metas reales. NUNCA hagas un resumen del temario ni hables de los módulos del curso como si fuera un catálogo o programa de estudios.
2. Relaciona las respuestas del perfil: Conecta de forma natural sus intereses, carrera/ocupación, etapa académica, habilidades que desea aprender, motivo y situaciones concretas de aplicación con lo que le brinda la capacitación. No copies respuestas literales ni uses una plantilla fija.
3. Aprendizaje y aplicación práctica: Explica qué competencias específicas desarrollará, cómo las aplicará en sus situaciones reales (ej. salidas a campo, proyectos, trabajo, prácticas) y por qué le conviene según sus necesidades reales.
4. Justificación diferenciada: Para CADA curso genera una justificación única con argumentos convincentes, concretos y honestos, sin exagerar ni prometer beneficios no documentados (no prometas empleo ni aumentos de sueldo).
5. Uso del temario como evidencia de apoyo: Utiliza los contenidos del curso únicamente como evidencia que respalda la relación con el estudiante, jamás listes módulos ni describas el temario por sí solo.
6. Formato de lectura estructurado: Redacta entre 85 y 145 palabras por curso. Incluye un párrafo breve de contextualización personal y luego 2 o 3 viñetas con sangría usando guión (- ) para destacar puntos clave de valor (ej. qué aprenderá y cómo lo aplicará), usando palabras clave importantes en **negrita**. Cada viñeta debe comenzar con "- " en su propia línea o elemento de lista.
7. Evita la monotonía: Varía la estructura y los comienzos entre capacitaciones. No uses saludos, despedidas, encabezados genéricos tipo "Módulo 1" ni emojis.

Devuelve JSON con explanations: array de objetos con "id", "paragraphs" (array de 2 a 4 cadenas: párrafo introductorio y viñetas con guión "- ") y "evidence" (citas textuales breves de los documentos oficiales del curso que justifican la relación).`,
      },
      contents: JSON.stringify({ profile, legacyProfile: perfil.respuestas_detalle ? undefined : { formacion: perfil.carrera_especialidad, etapa: perfil.nivel_academico, intereses: perfil.intereses, objetivos: perfil.objetivos_aprendizaje }, selectedCourses: documents }),
    });
    const result = JSON.parse(response.text || "{}");
    const normalize = (text: string) => text.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    const used = new Set<string>();
    for (const document of documents) {
      const matches = Array.isArray(result.explanations) ? result.explanations.filter((item: { id?: unknown }) => item?.id === document.id) : [];
      if (matches.length !== 1) continue;
      const item = matches[0];
      if (!Array.isArray(item.paragraphs) || !item.paragraphs.length || !item.paragraphs.every((paragraph: unknown) => typeof paragraph === "string" && paragraph.trim())) continue;
      const official = normalize(document.officialDocument);
      const sources = [document.officialDocument, ...document.retrievedFragments].map(normalize);
      if (!Array.isArray(item.evidence) || !item.evidence.length || !item.evidence.every((quote: unknown) => typeof quote === "string" && quote.trim().length >= 10 && sources.some(source => source.includes(normalize(quote))) && official.includes(normalize(quote)))) continue;
      const text = item.paragraphs.map((paragraph: string) => paragraph.trim()).join("\n\n");
      const key = normalize(text);
      if (text.length > 2000 || used.has(key) || /garantiza(?:do|mos|ras)?|conseguiras empleo|aumentaras tus ingresos|sin requisitos/i.test(key)) continue;
      reasons.set(document.id, text);
      used.add(key);
    }
  } catch {
    // Keep a transparent explanation-only fallback, never invent a matching benefit.
  }
  return reasons;
}

export async function generateRecommendationsForProfile(perfilId: string, targetSessionId?: string) {
  const model = getEmbeddingModel();
  const [perfilResult, capacitacionesResult] = await Promise.all([
    query(
      `SELECT id, carrera_especialidad, nivel_academico, intereses, objetivos_aprendizaje, codigo_recuperacion, respuestas_detalle
       FROM perfiles_estudiantes
       WHERE id = $1
       LIMIT 1`,
      [perfilId]
    ),
    query(
      `SELECT id, titulo, slug, tipo, descripcion, descripcion_completa, objetivos,
              dirigido_a, temario, requisitos, modalidad, fecha_inicio, horario, precio, es_de_pago
       FROM capacitaciones
       WHERE estado = 'publicado'
         AND COALESCE(fecha_fin::date, fecha_inicio::date, CURRENT_DATE) >= CURRENT_DATE
       ORDER BY created_at DESC`
    ),
  ]);
  const perfil = perfilResult.rows[0] as (PerfilRow & { codigo_recuperacion?: string }) | undefined;
  if (!perfil) throw new Error("El perfil de orientación no existe");
  const qualityError = validateProfileQuality(perfil);
  if (qualityError) throw new Error(qualityError);
  const capacitaciones = capacitacionesResult.rows as CapacitacionRow[];

  let sessionId = targetSessionId;
  if (sessionId) {
    const checkSesion = await query(
      `SELECT id FROM recomendaciones_sesiones WHERE id = $1 OR perfil_id = $2 ORDER BY created_at DESC LIMIT 1`,
      [sessionId, perfil.id]
    );
    if (checkSesion.rows[0]) {
      sessionId = checkSesion.rows[0].id;
      await query(
        `UPDATE recomendaciones_sesiones SET updated_at = NOW(), modelo = $1, task_type = $2, codigo_recuperacion = COALESCE(codigo_recuperacion, $3) WHERE id = $4`,
        [model, TASK_TYPE, perfil.codigo_recuperacion || null, sessionId]
      );
    } else {
      await query(
        `INSERT INTO recomendaciones_sesiones (id, perfil_id, modelo, task_type, codigo_recuperacion, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
        [sessionId, perfil.id, model, TASK_TYPE, perfil.codigo_recuperacion || null]
      );
    }
  } else {
    const checkSesion = await query(
      `SELECT id FROM recomendaciones_sesiones WHERE perfil_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [perfil.id]
    );
    if (checkSesion.rows[0]) {
      sessionId = checkSesion.rows[0].id;
      await query(
        `UPDATE recomendaciones_sesiones SET updated_at = NOW(), modelo = $1, task_type = $2, codigo_recuperacion = COALESCE(codigo_recuperacion, $3) WHERE id = $4`,
        [model, TASK_TYPE, perfil.codigo_recuperacion || null, sessionId]
      );
    } else {
      sessionId = randomUUID();
      await query(
        `INSERT INTO recomendaciones_sesiones (id, perfil_id, modelo, task_type, codigo_recuperacion, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW(), NOW())`,
        [sessionId, perfil.id, model, TASK_TYPE, perfil.codigo_recuperacion || null]
      );
    }
  }
  const finalSessionId: string = sessionId || randomUUID();

  if (capacitaciones.length === 0) {
    return {
      sessionId: finalSessionId,
      message: "Actualmente no hay capacitaciones disponibles para recomendar",
      recommendations: [] as RecomendacionCurso[],
    };
  }

  // Ejecuta concurrentemente el embedding del perfil y la carga en lote de los embeddings del catálogo
  const capIds = capacitaciones.map((c) => c.id);
  const [perfilEmbedding, embeddingsResult] = await Promise.all([
    embedText(buildPerfilText(perfil)),
    query(
      `SELECT capacitacion_id, embedding, content_hash
       FROM capacitaciones_embeddings
       WHERE capacitacion_id = ANY($1) AND modelo = $2 AND task_type = $3`,
      [capIds, model, TASK_TYPE]
    ),
  ]);

  const embeddingsMap = new Map<string, { embedding: number[]; hash: string }>();
  for (const row of embeddingsResult.rows) {
    embeddingsMap.set(row.capacitacion_id, {
      embedding: parseEmbedding(row.embedding),
      hash: row.content_hash,
    });
  }

  const scored = [];
  for (const capacitacion of capacitaciones) {
    const text = buildCapacitacionText(capacitacion);
    const hash = contentHash(text);
    let cached = embeddingsMap.get(capacitacion.id);

    // Si por alguna razón falta el embedding en la BD o cambió el contenido, se genera y actualiza
    if (!cached || cached.hash !== hash || cached.embedding.length === 0) {
      const newEmbedding = await embedText(text);
      await query(
        `INSERT INTO capacitaciones_embeddings (capacitacion_id, embedding, modelo, task_type, content_hash, updated_at)
         VALUES ($1, $2::jsonb, $3, $4, $5, now())
         ON CONFLICT (capacitacion_id) DO UPDATE SET
           embedding = EXCLUDED.embedding,
           modelo = EXCLUDED.modelo,
           task_type = EXCLUDED.task_type,
           content_hash = EXCLUDED.content_hash,
           updated_at = now()`,
        [capacitacion.id, JSON.stringify(newEmbedding), model, TASK_TYPE, hash]
      );
      cached = { embedding: newEmbedding, hash };
      embeddingsMap.set(capacitacion.id, cached);
    }

    // Cálculo de similitud coseno
    scored.push({
      capacitacion,
      similarity: cosineSimilarity(perfilEmbedding, cached.embedding),
    });
  }

  // Ordenamiento de resultados
  const sorted = scored.sort((a, b) => b.similarity - a.similarity);

  // Registro en lote (batch insert) de todas las evaluaciones en una sola consulta SQL optimizada
  if (sorted.length > 0) {
    const evalValues: unknown[] = [];
    const evalPlaceholders: string[] = [];
    let pIdx = 1;
    for (const item of sorted) {
      const accepted = item.similarity >= RECOMMENDATION_THRESHOLD;
      evalPlaceholders.push(
        `($${pIdx}, $${pIdx + 1}, $${pIdx + 2}, $${pIdx + 3}, $${pIdx + 4}, $${pIdx + 5}, $${pIdx + 6}, $${pIdx + 7}, $${pIdx + 8}, $${pIdx + 9})`
      );
      evalValues.push(
        randomUUID(),
        finalSessionId,
        perfil.id,
        item.capacitacion.id,
        item.similarity,
        RECOMMENDATION_THRESHOLD,
        accepted,
        accepted ? "aceptada_por_superar_umbral_minimo" : "rechazada_por_baja_similitud",
        model,
        TASK_TYPE
      );
      pIdx += 10;
    }

    await query(
      `INSERT INTO recomendaciones_evaluaciones (
        id, sesion_id, perfil_id, capacitacion_id, similitud, umbral, aceptada, motivo, modelo, task_type
      ) VALUES ${evalPlaceholders.join(", ")}`,
      evalValues
    );
  }

  // Filtra los cursos que superaron el umbral mínimo de similitud
  // Selecciona un máximo de hasta tres recomendaciones principales
  const top = sorted
    .filter((item) => item.similarity >= RECOMMENDATION_THRESHOLD)
    .slice(0, 3);

  // Transacción en PostgreSQL para garantizar atomicidad y consistencia en el reemplazo
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Bloqueo pesimista sobre la sesión para evitar condiciones de carrera si dos solicitudes llegan en paralelo
    await client.query(
      `SELECT id FROM recomendaciones_sesiones WHERE id = $1 FOR UPDATE`,
      [finalSessionId]
    );

    // Reemplaza las recomendaciones anteriores eliminándolas atómicamente para esta sesión
    await client.query(
      `DELETE FROM recomendaciones_resultados WHERE sesion_id = $1`,
      [finalSessionId]
    );

    // Si existen capacitaciones que superaron el umbral, se insertan los nuevos resultados en una sola consulta por lote
    if (top.length > 0) {
      const resPlaceholders: string[] = [];
      const resValues: unknown[] = [];
      let rIdx = 1;
      for (let index = 0; index < top.length; index += 1) {
        resPlaceholders.push(
          `($${rIdx}, $${rIdx + 1}, $${rIdx + 2}, $${rIdx + 3}, $${rIdx + 4}, $${rIdx + 5}, $${rIdx + 6}, $${rIdx + 7})`
        );
        resValues.push(
          randomUUID(),
          finalSessionId,
          perfil.id,
          top[index].capacitacion.id,
          index + 1,
          top[index].similarity,
          model,
          TASK_TYPE
        );
        rIdx += 8;
      }

      await client.query(
        `INSERT INTO recomendaciones_resultados (
          id, sesion_id, perfil_id, capacitacion_id, posicion, similitud, modelo, task_type
        ) VALUES ${resPlaceholders.join(", ")}`,
        resValues
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  if (top.length === 0) {
    return {
      sessionId: finalSessionId,
      message: NO_RELEVANT_RECOMMENDATIONS_MESSAGE,
      recommendations: [] as RecomendacionCurso[],
    };
  }

  const explanations = await generateRecommendationExplanations(perfil, top.map(item => item.capacitacion));
  const recommendations = await Promise.all(top.map(async ({ capacitacion, similarity }) => ({
    id: capacitacion.id,
    titulo: capacitacion.titulo,
    slug: capacitacion.slug,
    tipo: capacitacion.tipo,
    descripcion: capacitacion.descripcion,
    modalidad: capacitacion.modalidad,
    fecha_inicio: capacitacion.fecha_inicio,
    horario: capacitacion.horario,
    dirigido_a: capacitacion.dirigido_a,
    precio: capacitacion.precio,
    es_de_pago: capacitacion.es_de_pago,
    razon: explanations.get(capacitacion.id) || unavailableRecommendationReason(capacitacion),
    similitud: similarity,
  })));

  return {
    sessionId: finalSessionId,
    message: "",
    recommendations,
  };
}
