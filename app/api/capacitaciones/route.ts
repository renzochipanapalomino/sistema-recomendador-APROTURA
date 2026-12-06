import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { invalidateRagFragments } from "@/lib/orientacion-rag";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const TIPOS = new Set(["curso", "taller", "seminario", "conferencia", "otro"]);
const MODALIDADES = new Set(["presencial", "virtual", "hibrida"]);
const ESTADOS = new Set(["borrador", "publicado", "oculto", "finalizado"]);

type CapacitacionInput = {
  id?: string;
  titulo?: string;
  slug?: string;
  tipo?: string;
  categoria?: string;
  descripcion?: string;
  programa_especializacion?: string;
  imagen_portada?: string;
  fecha_inicio?: string | null;
  fecha_fin?: string | null;
  horario?: string;
  modalidad?: string;
  lugar?: string;
  es_de_pago?: boolean;
  precio?: number | string | null;
  vacantes?: number | string | null;
  estado?: string;
  descripcion_completa?: string;
  objetivos?: string;
  dirigido_a?: string;
  temario?: string;
  que_incluye?: string;
  requisitos?: string;
  perfil_docente?: string;
  incluye_certificado?: boolean;
  certificacion_detalle?: string;
};

function unauthorized() {
  return NextResponse.json({ error: "Debe iniciar sesión como administrador" }, { status: 401 });
}

function isAdminSession(session: Awaited<ReturnType<typeof getSession>>) {
  return session?.role === "admin";
}

async function requireAdmin() {
  const session = await getSession("admin");
  return isAdminSession(session) ? session : null;
}

function normalizeSlug(value: string) {
  return value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function cleanText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function cleanOptionalText(value: unknown) {
  const text = cleanText(value);
  return text || null;
}

function cleanDate(value: unknown) {
  const text = cleanText(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function cleanBoolean(value: unknown) {
  return value === true || value === "true";
}

function cleanPrice(value: unknown, isPaid: boolean) {
  if (!isPaid) return null;
  if (value === null || value === undefined || value === "") return 0;
  const price = Number(value);
  return Number.isFinite(price) ? price : 0;
}

function cleanVacancies(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const vacancies = Number(value);
  return Number.isInteger(vacancies) ? vacancies : null;
}

function validateInput(input: CapacitacionInput, partial = false) {
  const titulo = cleanText(input.titulo);
  const slug = cleanText(input.slug) ? normalizeSlug(String(input.slug)) : normalizeSlug(titulo);
  const tipo = cleanText(input.tipo) || "curso";
  const descripcion = cleanText(input.descripcion);
  const modalidad = cleanText(input.modalidad) || "presencial";
  const estado = cleanText(input.estado) || "borrador";
  const esDePago = cleanBoolean(input.es_de_pago);
  const incluyeCertificado = cleanBoolean(input.incluye_certificado);
  const precio = cleanPrice(input.precio, esDePago);
  const vacantes = cleanVacancies(input.vacantes);
  const fechaInicio = cleanDate(input.fecha_inicio);
  const fechaFin = cleanDate(input.fecha_fin);

  if (!partial && (!titulo || !slug || !descripcion)) {
    return { error: "Título, slug y descripción son obligatorios" };
  }
  if (typeof precio === "number" && precio < 0) {
    return { error: "El precio no puede ser negativo" };
  }
  if (vacantes !== null && vacantes < 0) {
    return { error: "Las vacantes no pueden ser negativas" };
  }
  if (fechaInicio && fechaFin && fechaFin < fechaInicio) {
    return { error: "La fecha de fin no puede ser anterior a la fecha de inicio" };
  }
  if (input.tipo !== undefined && !TIPOS.has(tipo)) {
    return { error: "Tipo de capacitación no válido" };
  }
  if (input.modalidad !== undefined && !MODALIDADES.has(modalidad)) {
    return { error: "Modalidad no válida" };
  }
  if (input.estado !== undefined && !ESTADOS.has(estado)) {
    return { error: "Estado no válido" };
  }

  return {
    data: {
      titulo,
      slug,
      tipo,
      categoria: cleanOptionalText(input.categoria),
      descripcion,
      programa_especializacion: cleanOptionalText(input.programa_especializacion),
      imagen_portada: cleanOptionalText(input.imagen_portada),
      fecha_inicio: fechaInicio,
      fecha_fin: fechaFin,
      horario: cleanOptionalText(input.horario),
      modalidad,
      lugar: cleanOptionalText(input.lugar),
      es_de_pago: esDePago,
      precio,
      vacantes,
      estado,
      descripcion_completa: cleanOptionalText(input.descripcion_completa),
      objetivos: cleanOptionalText(input.objetivos),
      dirigido_a: cleanOptionalText(input.dirigido_a),
      temario: cleanOptionalText(input.temario),
      que_incluye: cleanOptionalText(input.que_incluye),
      requisitos: cleanOptionalText(input.requisitos),
      perfil_docente: cleanOptionalText(input.perfil_docente),
      incluye_certificado: incluyeCertificado,
      certificacion_detalle: incluyeCertificado ? cleanOptionalText(input.certificacion_detalle) : null,
    },
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const adminRequest = searchParams.get("admin") === "1";

    if (adminRequest) {
      const session = await requireAdmin();
      if (!session) return unauthorized();
      const result = await query("SELECT * FROM capacitaciones ORDER BY created_at DESC");
      return NextResponse.json({ success: true, data: result.rows }, { headers: { "Cache-Control": "no-store" } });
    }

    const rawLimit = Number(searchParams.get("limit"));
    const rawPage = Number(searchParams.get("page") || 1);
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : null;
    const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    const offset = limit ? (page - 1) * limit : 0;

    let sql = "SELECT * FROM capacitaciones WHERE estado = 'publicado' ORDER BY created_at DESC";
    const params: unknown[] = [];
    if (limit) {
      sql += " LIMIT $1 OFFSET $2";
      params.push(limit, offset);
    }

    const result = await query(sql, params);
    return NextResponse.json({ success: true, data: result.rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Capacitaciones GET error:", error);
    return NextResponse.json({ error: "No se pudieron obtener las capacitaciones" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAdmin();
    if (!session) return unauthorized();

    const input = (await request.json()) as CapacitacionInput;
    const validated = validateInput(input);
    if ("error" in validated) return NextResponse.json({ error: validated.error }, { status: 400 });

    const data = validated.data;
    const id = `cap_${Date.now()}`;
    const result = await query(
      `INSERT INTO capacitaciones (
        id, titulo, slug, tipo, categoria, descripcion, programa_especializacion, imagen_portada, fecha_inicio, fecha_fin,
        horario, modalidad, lugar, es_de_pago, precio, vacantes, estado,
        descripcion_completa, objetivos, dirigido_a, temario, que_incluye, requisitos,
        perfil_docente, incluye_certificado, certificacion_detalle
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)
      RETURNING *`,
      [
        id,
        data.titulo,
        data.slug,
        data.tipo,
        data.categoria,
        data.descripcion,
        data.programa_especializacion,
        data.imagen_portada,
        data.fecha_inicio,
        data.fecha_fin,
        data.horario,
        data.modalidad,
        data.lugar,
        data.es_de_pago,
        data.precio,
        data.vacantes,
        data.estado,
        data.descripcion_completa,
        data.objetivos,
        data.dirigido_a,
        data.temario,
        data.que_incluye,
        data.requisitos,
        data.perfil_docente,
        data.incluye_certificado,
        data.certificacion_detalle,
      ]
    );

    return NextResponse.json({ success: true, data: result.rows[0] }, { status: 201 });
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "23505") {
      return NextResponse.json({ error: "Ya existe una capacitación con ese slug" }, { status: 409 });
    }
    console.error("Capacitaciones POST error:", error);
    return NextResponse.json({ error: "No se pudo crear la capacitación" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const session = await requireAdmin();
    if (!session) return unauthorized();

    const input = (await request.json()) as CapacitacionInput;
    const id = cleanText(input.id);
    if (!id) return NextResponse.json({ error: "El id es obligatorio" }, { status: 400 });

    const validated = validateInput(input);
    if ("error" in validated) return NextResponse.json({ error: validated.error }, { status: 400 });

    const data = validated.data;
    const result = await query(
      `UPDATE capacitaciones SET
        titulo=$1, slug=$2, tipo=$3, categoria=$4, descripcion=$5, programa_especializacion=$6, imagen_portada=$7,
        fecha_inicio=$8, fecha_fin=$9, horario=$10, modalidad=$11, lugar=$12,
        es_de_pago=$13, precio=$14, vacantes=$15, estado=$16,
        descripcion_completa=$17, objetivos=$18, dirigido_a=$19, temario=$20,
        que_incluye=$21, requisitos=$22, perfil_docente=$23,
        incluye_certificado=$24, certificacion_detalle=$25, updated_at=now()
      WHERE id=$26
      RETURNING *`,
      [
        data.titulo,
        data.slug,
        data.tipo,
        data.categoria,
        data.descripcion,
        data.programa_especializacion,
        data.imagen_portada,
        data.fecha_inicio,
        data.fecha_fin,
        data.horario,
        data.modalidad,
        data.lugar,
        data.es_de_pago,
        data.precio,
        data.vacantes,
        data.estado,
        data.descripcion_completa,
        data.objetivos,
        data.dirigido_a,
        data.temario,
        data.que_incluye,
        data.requisitos,
        data.perfil_docente,
        data.incluye_certificado,
        data.certificacion_detalle,
        id,
      ]
    );

    if (result.rows.length === 0) {
      return NextResponse.json({ error: "La capacitación no existe" }, { status: 404 });
    }
    await query("DELETE FROM capacitaciones_embeddings WHERE capacitacion_id = $1", [id]);
    await invalidateRagFragments(id);
    return NextResponse.json({ success: true, data: result.rows[0] });
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "23505") {
      return NextResponse.json({ error: "Ya existe una capacitación con ese slug" }, { status: 409 });
    }
    console.error("Capacitaciones PUT error:", error);
    return NextResponse.json({ error: "No se pudo actualizar la capacitación" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireAdmin();
    if (!session) return unauthorized();

    const { id, permanent } = (await request.json()) as { id?: string; permanent?: boolean };
    const cleanId = cleanText(id);
    if (!cleanId) return NextResponse.json({ error: "El id es obligatorio" }, { status: 400 });

    if (permanent === true) {
      const result = await query(
        "DELETE FROM capacitaciones WHERE id = $1 RETURNING *",
        [cleanId]
      );
      if (result.rows.length === 0) {
        return NextResponse.json({ error: "La capacitación no existe" }, { status: 404 });
      }
      return NextResponse.json({ success: true, data: result.rows[0], deleted: true });
    }

    const result = await query(
      "UPDATE capacitaciones SET estado = 'oculto', updated_at = now() WHERE id = $1 RETURNING *",
      [cleanId]
    );
    if (result.rows.length === 0) {
      return NextResponse.json({ error: "La capacitación no existe" }, { status: 404 });
    }
    await query("DELETE FROM capacitaciones_embeddings WHERE capacitacion_id = $1", [cleanId]);
    await invalidateRagFragments(cleanId);
    return NextResponse.json({ success: true, data: result.rows[0] });
  } catch (error) {
    console.error("Capacitaciones DELETE error:", error);
    return NextResponse.json({ error: "No se pudo ocultar la capacitación" }, { status: 500 });
  }
}
