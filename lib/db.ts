import { Pool } from "pg";
import { hashPassword } from "@/lib/password";

// Obtiene la dirección de conexión a PostgreSQL desde las variables de entorno
const connectionString = process.env.DATABASE_URL || process.env["\uFEFFDATABASE_URL"];

if (!connectionString) {
  console.warn("DATABASE_URL is not set in environment variables");
}

const isLocalDatabase = /(?:localhost|127\.0\.0\.1)/i.test(connectionString || "");

// Crea un grupo de conexiones reutilizables (Pool) para optimizar las consultas a la base de datos
export const pool = new Pool({
  connectionString,
  // Exige una conexión cifrada y valida el certificado del servidor remoto.
  // En bases de datos locales (sin TLS) se mantiene desactivado.
  ssl: isLocalDatabase ? false : { rejectUnauthorized: true },
});



let initialized = false;
let initializationPromise: Promise<void> | null = null;

async function initDbUnsafe() {
  if (initialized) return;

  try {
    // Tabla para limitar intentos de autenticación de forma global (entre instancias).
    await pool.query(`
      CREATE TABLE IF NOT EXISTS auth_rate_limits (
        key VARCHAR(255) PRIMARY KEY,
        count INTEGER NOT NULL DEFAULT 0,
        reset_at BIGINT NOT NULL
      );
    `);
    await pool.query("DELETE FROM auth_rate_limits WHERE reset_at < $1", [Date.now() - 24 * 60 * 60 * 1000]);

    // Si las tablas principales ya existen, no re-ejecutar las 25+ sentencias DDL en cada cold start
    const check = await pool.query(
      "SELECT to_regclass('public.usuarios') as u, to_regclass('public.capacitaciones') as c, to_regclass('public.perfiles_estudiantes') as p"
    );
    if (check.rows[0]?.u && check.rows[0]?.c && check.rows[0]?.p) {
      // Mantener las migraciones pequeñas activas aunque las tablas ya existan.
      // Esto permite incorporar campos nuevos sin recrear la base de datos.
      await pool.query("ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS categoria VARCHAR(80);");
      // Migración compatible con instalaciones antiguas: renombra cuando sea
      // posible y copia los valores si ambas columnas ya existen.
      await pool.query(`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'capacitaciones' AND column_name = 'docente')
             AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'capacitaciones' AND column_name = 'programa_especializacion') THEN
            ALTER TABLE capacitaciones RENAME COLUMN docente TO programa_especializacion;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'capacitaciones' AND column_name = 'docente_info')
             AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'capacitaciones' AND column_name = 'perfil_docente') THEN
            ALTER TABLE capacitaciones RENAME COLUMN docente_info TO perfil_docente;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'capacitaciones' AND column_name = 'imagen')
             AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'capacitaciones' AND column_name = 'imagen_portada') THEN
            ALTER TABLE capacitaciones RENAME COLUMN imagen TO imagen_portada;
          END IF;
        END $$;
      `);
      await pool.query("ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS programa_especializacion VARCHAR(150);");
      await pool.query("ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS perfil_docente TEXT;");
      await pool.query("ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS imagen_portada TEXT;");
      await pool.query(`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'capacitaciones' AND column_name = 'docente') THEN
            UPDATE capacitaciones SET programa_especializacion = docente WHERE programa_especializacion IS NULL AND docente IS NOT NULL;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'capacitaciones' AND column_name = 'docente_info') THEN
            UPDATE capacitaciones SET perfil_docente = docente_info WHERE perfil_docente IS NULL AND docente_info IS NOT NULL;
          END IF;
          IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'capacitaciones' AND column_name = 'imagen') THEN
            UPDATE capacitaciones SET imagen_portada = imagen WHERE imagen_portada IS NULL AND imagen IS NOT NULL;
          END IF;
        END $$;
      `);
      await pool.query("ALTER TABLE perfiles_estudiantes ADD COLUMN IF NOT EXISTS codigo_recuperacion VARCHAR(60);");
      await pool.query("ALTER TABLE recomendaciones_sesiones ADD COLUMN IF NOT EXISTS codigo_recuperacion VARCHAR(60);");
      await pool.query("ALTER TABLE recomendaciones_sesiones ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT now();");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_perfiles_codigo_rec ON perfiles_estudiantes (codigo_recuperacion);");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_sesiones_codigo_rec ON recomendaciones_sesiones (codigo_recuperacion);");
      initialized = true;
      return;
    }

    // Crea la tabla de usuarios del sistema
    await pool.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id VARCHAR(50) PRIMARY KEY,
        nombre VARCHAR(100) NOT NULL,
        documento_tipo VARCHAR(20) NOT NULL,
        documento_numero VARCHAR(50) NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        celular VARCHAR(20) NOT NULL,
        password VARCHAR(255) NOT NULL
      );
    `);
    await pool.query("ALTER TABLE usuarios ALTER COLUMN password TYPE VARCHAR(255)");

    // Crea la tabla de solicitudes de mesa de partes
    await pool.query(`
      CREATE TABLE IF NOT EXISTS solicitudes (
        id VARCHAR(50) PRIMARY KEY,
        codigo VARCHAR(50) UNIQUE NOT NULL,
        fecha VARCHAR(50) NOT NULL,
        remitente VARCHAR(150) NOT NULL,
        documento_tipo VARCHAR(20) NOT NULL,
        documento_numero VARCHAR(50) NOT NULL,
        email VARCHAR(100) NOT NULL,
        celular VARCHAR(20) NOT NULL,
        tramite_tipo VARCHAR(100) NOT NULL,
        asunto VARCHAR(250) NOT NULL,
        mensaje TEXT NOT NULL,
        adjunto_url VARCHAR(250) NOT NULL,
        adjunto_nombre VARCHAR(250) NOT NULL,
        status VARCHAR(50) DEFAULT 'Pendiente'
      );
    `);

    // Gestión documental interna del sistema (gestion.aprotura.pe)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS gestion_areas (
        id VARCHAR(50) PRIMARY KEY,
        nombre VARCHAR(150) UNIQUE NOT NULL,
        descripcion TEXT,
        activa BOOLEAN DEFAULT true
      );
      CREATE TABLE IF NOT EXISTS gestion_usuarios (
        id VARCHAR(50) PRIMARY KEY,
        nombre VARCHAR(150) NOT NULL,
        email VARCHAR(100) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        area_id VARCHAR(50) REFERENCES gestion_areas(id),
        rol VARCHAR(30) NOT NULL DEFAULT 'trabajador',
        activo BOOLEAN DEFAULT true,
        created_at TIMESTAMP DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS gestion_documentos (
        id VARCHAR(50) PRIMARY KEY,
        codigo VARCHAR(50) UNIQUE NOT NULL,
        asunto VARCHAR(250) NOT NULL,
        descripcion TEXT NOT NULL,
        area_origen_id VARCHAR(50) REFERENCES gestion_areas(id),
        area_destino_id VARCHAR(50) REFERENCES gestion_areas(id),
        creado_por_id VARCHAR(50) REFERENCES gestion_usuarios(id),
        estado VARCHAR(50) NOT NULL DEFAULT 'Recibido',
        created_at TIMESTAMP DEFAULT now(),
        updated_at TIMESTAMP DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS gestion_historial (
        id VARCHAR(50) PRIMARY KEY,
        documento_id VARCHAR(50) REFERENCES gestion_documentos(id) ON DELETE CASCADE,
        usuario_id VARCHAR(50) REFERENCES gestion_usuarios(id),
        accion VARCHAR(100) NOT NULL,
        detalle TEXT,
        created_at TIMESTAMP DEFAULT now()
      );
    `);
    // Mantiene compatibles las instalaciones que ya tenían la tabla creada.
    await pool.query(`ALTER TABLE gestion_usuarios ADD COLUMN IF NOT EXISTS foto_url VARCHAR(500);`);
    await pool.query(`ALTER TABLE gestion_usuarios ADD COLUMN IF NOT EXISTS requiere_cambio_password BOOLEAN DEFAULT false;`);
    await pool.query(`
      ALTER TABLE gestion_documentos ADD COLUMN IF NOT EXISTS detalle TEXT;
      ALTER TABLE gestion_documentos ADD COLUMN IF NOT EXISTS prioridad VARCHAR(30) DEFAULT 'Normal';
      ALTER TABLE gestion_documentos ADD COLUMN IF NOT EXISTS remitente_id VARCHAR(50) REFERENCES gestion_usuarios(id);
      ALTER TABLE gestion_documentos ADD COLUMN IF NOT EXISTS adjunto_url TEXT;
      ALTER TABLE gestion_documentos ADD COLUMN IF NOT EXISTS adjunto_nombre VARCHAR(250);
      ALTER TABLE gestion_documentos ADD COLUMN IF NOT EXISTS respuesta_url TEXT;
      ALTER TABLE gestion_documentos ADD COLUMN IF NOT EXISTS respuesta_nombre VARCHAR(250);
      ALTER TABLE gestion_documentos ADD COLUMN IF NOT EXISTS respuesta_detalle TEXT;
      ALTER TABLE gestion_documentos ADD COLUMN IF NOT EXISTS creado_por_id VARCHAR(50) REFERENCES gestion_usuarios(id);
      ALTER TABLE gestion_documentos ADD COLUMN IF NOT EXISTS descripcion TEXT;
    `);
    // Crea la tabla de galería de fotos y eventos
    await pool.query(`
      CREATE TABLE IF NOT EXISTS galeria (
        id VARCHAR(50) PRIMARY KEY,
        titulo VARCHAR(250) NOT NULL,
        categoria VARCHAR(100) NOT NULL,
        imagen VARCHAR(500) NOT NULL,
        descripcion TEXT NOT NULL,
        ubicacion VARCHAR(250) NOT NULL,
        fecha VARCHAR(100) NOT NULL,
        created_at TIMESTAMP DEFAULT now()
      );
    `);

    // Crea la tabla de noticias y comunicados
    await pool.query(`
      CREATE TABLE IF NOT EXISTS noticias (
        id VARCHAR(50) PRIMARY KEY,
        titulo VARCHAR(250) NOT NULL,
        categoria VARCHAR(100) NOT NULL,
        resumen TEXT NOT NULL,
        lugar VARCHAR(250),
        fecha VARCHAR(100) NOT NULL,
        imagen TEXT,
        imagenes JSONB DEFAULT '[]'::jsonb,
        link TEXT,
        contenido TEXT,
        created_at TIMESTAMP DEFAULT now()
      );
    `);

    // Crea la tabla de mensajes del formulario de contacto
    await pool.query(`
      CREATE TABLE IF NOT EXISTS contacto_mensajes (
        id VARCHAR(50) PRIMARY KEY,
        nombre VARCHAR(150) NOT NULL,
        email VARCHAR(100) NOT NULL,
        telefono VARCHAR(50),
        asunto VARCHAR(250) NOT NULL,
        mensaje TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT now()
      );
    `);

    // Crea la tabla del catálogo de capacitaciones
    await pool.query(`
      CREATE TABLE IF NOT EXISTS capacitaciones (
        id VARCHAR(50) PRIMARY KEY,
        titulo VARCHAR(250) NOT NULL,
        slug VARCHAR(250) UNIQUE NOT NULL,
        tipo VARCHAR(30) NOT NULL CHECK (tipo IN ('curso', 'taller', 'seminario', 'conferencia', 'otro')),
        categoria VARCHAR(80),
        descripcion TEXT NOT NULL,
        programa_especializacion VARCHAR(150),
        imagen_portada TEXT,
        fecha_inicio DATE,
        fecha_fin DATE,
        horario VARCHAR(150),
        modalidad VARCHAR(30) NOT NULL CHECK (modalidad IN ('presencial', 'virtual', 'hibrida')),
        lugar VARCHAR(250),
        es_de_pago BOOLEAN NOT NULL DEFAULT false,
        precio NUMERIC(10,2),
        vacantes INTEGER,
        estado VARCHAR(30) NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador', 'publicado', 'oculto', 'finalizado')),
        created_at TIMESTAMP DEFAULT now(),
        updated_at TIMESTAMP DEFAULT now()
      );
    `);
    await pool.query(`ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT now();`);
    await pool.query(`ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS categoria VARCHAR(80);`);
    await pool.query(`
      ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS descripcion_completa TEXT;
      ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS objetivos TEXT;
      ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS dirigido_a TEXT;
      ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS temario TEXT;
      ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS que_incluye TEXT;
      ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS requisitos TEXT;
      ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS perfil_docente TEXT;
      ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS incluye_certificado BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE capacitaciones ADD COLUMN IF NOT EXISTS certificacion_detalle TEXT;
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_capacitaciones_estado_created_at
      ON capacitaciones (estado, created_at DESC);
    `);

    // Crea la tabla de inscripciones a capacitaciones
    await pool.query(`
      CREATE TABLE IF NOT EXISTS capacitaciones_inscripciones (
        id VARCHAR(50) PRIMARY KEY,
        codigo VARCHAR(50) UNIQUE NOT NULL,
        capacitacion_id VARCHAR(50) NOT NULL REFERENCES capacitaciones(id) ON DELETE CASCADE,
        nombres VARCHAR(180) NOT NULL,
        documento VARCHAR(50) NOT NULL,
        telefono VARCHAR(50) NOT NULL,
        email VARCHAR(120) NOT NULL,
        estado VARCHAR(30) NOT NULL CHECK (estado IN ('confirmado', 'pendiente_pago', 'pago_confirmado', 'cancelado')),
        created_at TIMESTAMP DEFAULT now(),
        updated_at TIMESTAMP DEFAULT now(),
        UNIQUE (capacitacion_id, documento),
        UNIQUE (capacitacion_id, email)
      );
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_capacitaciones_inscripciones_capacitacion_estado
      ON capacitaciones_inscripciones (capacitacion_id, estado);
    `);

    // Tabla para almacenar el perfil académico del estudiante con un identificador único (UUID)
    // Guarda la carrera, nivel académico, intereses y objetivos de aprendizaje recopilados por el chatbot
    await pool.query(`
      CREATE TABLE IF NOT EXISTS perfiles_estudiantes (
        id UUID PRIMARY KEY,
        codigo_participante VARCHAR(50) UNIQUE NOT NULL,
        carrera_especialidad VARCHAR(180) NOT NULL,
        nivel_academico VARCHAR(120) NOT NULL,
        intereses TEXT NOT NULL,
        objetivos_aprendizaje TEXT NOT NULL,
        consentimiento BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMP DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_perfiles_estudiantes_created_at
      ON perfiles_estudiantes (created_at DESC);
    `);


    await pool.query(`
      CREATE TABLE IF NOT EXISTS capacitaciones_embeddings (
        capacitacion_id VARCHAR(50) PRIMARY KEY REFERENCES capacitaciones(id) ON DELETE CASCADE,
        embedding JSONB NOT NULL,
        modelo VARCHAR(120) NOT NULL,
        task_type VARCHAR(80) NOT NULL,
        content_hash VARCHAR(64) NOT NULL,
        updated_at TIMESTAMP DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_capacitaciones_embeddings_model_task
      ON capacitaciones_embeddings (modelo, task_type);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS recomendaciones_sesiones (
        id UUID PRIMARY KEY,
        perfil_id UUID NOT NULL REFERENCES perfiles_estudiantes(id) ON DELETE CASCADE,
        modelo VARCHAR(120) NOT NULL,
        task_type VARCHAR(80) NOT NULL,
        created_at TIMESTAMP DEFAULT now()
      );
    `);
    await pool.query(`ALTER TABLE perfiles_estudiantes ADD COLUMN IF NOT EXISTS codigo_recuperacion VARCHAR(60);`);
    await pool.query(`ALTER TABLE perfiles_estudiantes ADD COLUMN IF NOT EXISTS respuestas_detalle JSONB DEFAULT '{}'::jsonb;`);
    await pool.query(`ALTER TABLE recomendaciones_sesiones ADD COLUMN IF NOT EXISTS codigo_recuperacion VARCHAR(60);`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS recomendaciones_resultados (
        id UUID PRIMARY KEY,
        sesion_id UUID NOT NULL REFERENCES recomendaciones_sesiones(id) ON DELETE CASCADE,
        perfil_id UUID NOT NULL REFERENCES perfiles_estudiantes(id) ON DELETE CASCADE,
        capacitacion_id VARCHAR(50) NOT NULL REFERENCES capacitaciones(id) ON DELETE CASCADE,
        posicion INTEGER NOT NULL,
        similitud DOUBLE PRECISION NOT NULL,
        modelo VARCHAR(120) NOT NULL,
        task_type VARCHAR(80) NOT NULL,
        created_at TIMESTAMP DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_recomendaciones_resultados_sesion_posicion
      ON recomendaciones_resultados (sesion_id, posicion);
    `);



// Compara el perfil del estudiante con las capacitaciones disponibles
// Guarda el nivel de coincidencia y el mínimo requerido (0.82)
// Registra si cada capacitación cumple las condiciones para ser recomendada
    await pool.query(`
      CREATE TABLE IF NOT EXISTS recomendaciones_evaluaciones (
        id UUID PRIMARY KEY,
        sesion_id UUID NOT NULL REFERENCES recomendaciones_sesiones(id) ON DELETE CASCADE,
        perfil_id UUID NOT NULL REFERENCES perfiles_estudiantes(id) ON DELETE CASCADE,
        capacitacion_id VARCHAR(50) NOT NULL REFERENCES capacitaciones(id) ON DELETE CASCADE,
        similitud DOUBLE PRECISION NOT NULL,
        umbral DOUBLE PRECISION NOT NULL,
        aceptada BOOLEAN NOT NULL,
        motivo VARCHAR(180) NOT NULL,
        modelo VARCHAR(120) NOT NULL,
        task_type VARCHAR(80) NOT NULL,
        created_at TIMESTAMP DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_recomendaciones_evaluaciones_sesion
      ON recomendaciones_evaluaciones (sesion_id, aceptada, similitud DESC);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS capacitaciones_rag_fragmentos (
        id UUID PRIMARY KEY,
        capacitacion_id VARCHAR(50) NOT NULL REFERENCES capacitaciones(id) ON DELETE CASCADE,
        titulo VARCHAR(250) NOT NULL,
        slug VARCHAR(250) NOT NULL,
        fragmento TEXT NOT NULL,
        embedding JSONB NOT NULL,
        modelo VARCHAR(120) NOT NULL,
        task_type VARCHAR(80) NOT NULL,
        content_hash VARCHAR(64) NOT NULL,
        updated_at TIMESTAMP DEFAULT now()
      );
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_capacitaciones_rag_fragmentos_capacitacion
      ON capacitaciones_rag_fragmentos (capacitacion_id);
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_capacitaciones_rag_fragmentos_model_task
      ON capacitaciones_rag_fragmentos (modelo, task_type);
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS orientacion_chat_mensajes (
        id UUID PRIMARY KEY,
        sesion_id UUID NOT NULL REFERENCES recomendaciones_sesiones(id) ON DELETE CASCADE,
        rol VARCHAR(20) NOT NULL CHECK (rol IN ('user', 'assistant')),
        contenido TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT now()
      );
    `);
    await pool.query(`ALTER TABLE recomendaciones_sesiones ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT now();`);
    await pool.query(`ALTER TABLE orientacion_chat_mensajes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT now();`);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_orientacion_chat_mensajes_sesion_created
      ON orientacion_chat_mensajes (sesion_id, created_at DESC);
    `);

    // Registra la cuenta de administrador inicial solo si existe una contraseña
    // inicial configurada por variable de entorno. No se usan credenciales fijas.
    const initialAdminPassword = process.env.ADMIN_INITIAL_PASSWORD;
    const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const checkAdmin = adminEmail
      ? await pool.query("SELECT id FROM usuarios WHERE email = $1", [adminEmail])
      : { rows: [{ id: "sin_admin_configurado" }] };
    if (checkAdmin.rows.length === 0) {
      if (initialAdminPassword) {
        const adminId = "usr_admin_default";
        await pool.query(
          "INSERT INTO usuarios (id, nombre, documento_tipo, documento_numero, email, celular, password) VALUES ($1, $2, $3, $4, $5, $6, $7)",
          [
            adminId,
            "Administrador General",
            "DNI",
            "00000000",
            adminEmail,
            "999999999",
            await hashPassword(initialAdminPassword)
          ]
        );
        console.log("Cuenta administrador inicial creada desde ADMIN_INITIAL_PASSWORD.");
      } else {
        console.warn("No existe la cuenta administrador y ADMIN_INITIAL_PASSWORD no está configurada. No se creó automáticamente.");
      }
    }
    const adminForGestion = adminEmail
      ? await pool.query("SELECT nombre, email, password FROM usuarios WHERE email = $1", [adminEmail])
      : { rows: [] };
    if (adminForGestion.rows[0]) {
      await pool.query(
        "INSERT INTO gestion_usuarios (id, nombre, email, password, rol, activo) VALUES ($1, $2, $3, $4, $5, true) ON CONFLICT (email) DO NOTHING",
        ["gusr_owner", adminForGestion.rows[0].nombre, adminForGestion.rows[0].email, adminForGestion.rows[0].password, "dueno"]
      );
    }

    initialized = true;
    console.log("Database tables checked/created successfully.");
  } catch (error) {
    console.error("Database schema initialization failed:", error);
    throw error;
  }
}

export async function initDb() {
  if (initialized) return;
  if (!initializationPromise) {
    initializationPromise = initDbUnsafe().finally(() => {
      initializationPromise = null;
    });
  }
  return initializationPromise;
}

export async function query(text: string, params?: unknown[]) {
  if (!initialized) {
    await initDb();
  }
  return pool.query(text, params);
}
