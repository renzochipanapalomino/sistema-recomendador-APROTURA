import { getPublishedOrientationCourses } from "@/lib/orientacion-scope";
import { GoogleGenAI } from "@google/genai";

export const NEUTRAL_INTEREST = "Todavía no estoy seguro";
const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
export { needsInterestGuidance } from "@/lib/orientacion-profile-quality";

// Catalog-grounded fallback pools: 4 to 6 specific, realistic options directly from published courses.
const FALLBACK_POOLS: Record<string, { p3: string[]; p4: string[] }> = {
  atencion: {
    p3: [
      "Atender y orientar a visitantes en servicios turísticos",
      "Gestionar la recepción y atención personalizada a huéspedes",
      "Brindar atención inclusiva y accesible a turistas",
      "Supervisar la calidad y satisfacción en el servicio al cliente",
      "Aplicar normas de protocolo y comunicación intercultural"
    ],
    p4: [
      "Comunicación intercultural con visitantes",
      "Atención inclusiva y accesibilidad en servicios turísticos",
      "Calidad del servicio y experiencia del visitante",
      "Manejo y resolución de quejas o reclamos",
      "Protocolo institucional y atención al cliente"
    ]
  },
  hotel: {
    p3: [
      "Gestionar recepción y reservas en establecimientos de hospedaje",
      "Administrar tarifas, disponibilidad y ocupación hotelera",
      "Supervisar operaciones y equipamiento en habitaciones",
      "Organizar la atención y experiencia de los huéspedes",
      "Participar en la dirección y planificación estratégica hotelera"
    ],
    p4: [
      "Recepción y gestión de reservas hoteleras",
      "Revenue management y fijación de tarifas",
      "Dirección estratégica y planificación de hospedajes",
      "Diseño y equipamiento funcional de espacios",
      "Legislación hotelera y cumplimiento normativo"
    ]
  },
  marketing: {
    p3: [
      "Promocionar destinos y servicios turísticos en redes sociales",
      "Comercializar paquetes y servicios turísticos por canales digitales",
      "Crear contenidos visuales y audiovisuales para turismo",
      "Desarrollar la identidad y marca de empresas turísticas",
      "Investigar mercados y analizar el comportamiento del consumidor"
    ],
    p4: [
      "Marketing y publicidad turística en redes sociales",
      "Comercio electrónico y ventas digitales para turismo",
      "Storytelling y construcción de marca turística",
      "Neuromarketing y comportamiento del consumidor turístico",
      "Fotografía y producción audiovisual para turismo",
      "Investigación de mercado e inteligencia comercial"
    ]
  },
  guiado: {
    p3: [
      "Guiar recorridos por atractivos históricos y culturales",
      "Diseñar itinerarios y rutas turísticas locales o regionales",
      "Difundir costumbres, tradiciones y patrimonio cultural",
      "Conducir grupos turísticos y atender sus consultas",
      "Organizar excursiones y visitas de interpretación patrimonial"
    ],
    p4: [
      "Interpretación del patrimonio cultural e inmaterial",
      "Técnicas de guiado e historia arquitectónica",
      "Diseño de itinerarios y servicios de viajes",
      "Comunicación y manejo de grupos de visitantes",
      "Primeros auxilios y seguridad en recorridos turísticos"
    ]
  },
  gastronomia: {
    p3: [
      "Preparar bebidas y cócteles en barra",
      "Atender a comensales y visitantes en restaurantes o bares",
      "Diseñar y costear cartas de bebidas y cócteles",
      "Participar en el servicio de eventos y banquetes",
      "Supervisar la higiene y manipulación de alimentos y bebidas"
    ],
    p4: [
      "Técnicas de coctelería clásica y moderna",
      "Presentación, decoración y garnish de bebidas",
      "Atención y servicio profesional en barra",
      "Costeo y administración de insumos para bebidas",
      "Buenas prácticas de manipulación e higiene"
    ]
  },
  ecoturismo: {
    p3: [
      "Organizar experiencias de ecoturismo y turismo rural",
      "Guiar recorridos en entornos naturales y comunitarios",
      "Promover prácticas de sostenibilidad y conservación",
      "Coordinar actividades turísticas con comunidades locales",
      "Desarrollar iniciativas de turismo responsable"
    ],
    p4: [
      "Planificación y gestión de experiencias en ecoturismo",
      "Turismo comunitario y desarrollo local sostenible",
      "Primeros auxilios y prevención de emergencias en campo",
      "Interpretación ambiental y del patrimonio natural",
      "Diseño de circuitos y productos turísticos sostenibles"
    ]
  },
  general: {
    p3: [
      "Atender clientes y visitantes en servicios turísticos",
      "Gestionar recepción y reservas en hospedajes",
      "Promocionar servicios turísticos en medios digitales",
      "Guiar recorridos e interpretar patrimonio cultural",
      "Organizar viajes y diseñar itinerarios turísticos",
      "Preparar bebidas y cócteles o servicio gastronómico"
    ],
    p4: [
      "Calidad de servicio y atención a visitantes",
      "Marketing turístico y comercio electrónico",
      "Recepción y gestión de reservas hoteleras",
      "Técnicas de guiado e interpretación del patrimonio",
      "Atención inclusiva y accesibilidad turística",
      "Técnicas de coctelería y servicio en barra"
    ]
  }
};

function detectContextTopic(contextSources: string[]): string {
  const combined = contextSources.join(" ");
  if (/coctel|cocktail|bartend|mixolog|barman|bebida|vino|licor|cocina|gastronom|culinari/.test(combined)) return "gastronomia";
  if (/hotel|hospedaje|alojamiento|habitacion|reserva|front desk|housekeeping/.test(combined)) return "hotel";
  if (/market|redes sociales|publicidad|comercio electronico|digital|ventas|branding|fotografia|audiovisual|neuromarket/.test(combined)) return "marketing";
  if (/guia|guiad|patrimonio|arquitecton|monumento|histori|cultur|itinerario|agencia|viajes|recorrido/.test(combined)) return "guiado";
  if (/ecoturis|sostenib|rural|comunitari|naturaleza|ambiente|biodiversidad/.test(combined)) return "ecoturismo";
  if (/cliente|visitante|atencion|servicio|pasajero|huesped|reclamo|queja|protocolo|publico/.test(combined)) return "atencion";
  return "general";
}

async function generateGuidanceWithGemini(
  questionKey: string,
  context: Record<string, unknown>,
  courses: Array<{ titulo: string; [key: string]: unknown }>
): Promise<string[] | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_CHAT_MODEL || "gemini-3.5-flash-lite";
  if (!apiKey || !courses.length) return null;
  try {
    const catalogSummary = courses.slice(0, 25).map(c => ({
      titulo: c.titulo,
      tipo: typeof c.tipo === "string" ? c.tipo : "curso",
      objetivos: String(c.objetivos || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160),
      temario: String(c.temario || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200),
    }));

    const response = await new GoogleGenAI({ apiKey }).models.generateContent({
      model,
      config: {
        temperature: 0.1,
        maxOutputTokens: 600,
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: "object",
          additionalProperties: false,
          required: ["options"],
          properties: {
            options: {
              type: "array",
              items: { type: "string" },
              description: "Entre 4 y 6 opciones breves (de 3 a 7 palabras cada una), concretas, útiles y distintas.",
            },
          },
        },
        systemInstruction: `Eres el orientador académico APROBOT de APROTURA. El estudiante expresó dudas o respuestas vagas ("no sé", "no estoy seguro", etc.) en su orientación vocacional turística.
Ofrece entre 4 y 6 opciones diferentes, específicas y orientadas a la acción, ESTRICTAMENTE respaldadas por el catálogo publicado de APROTURA.
REGLAS OBLIGATORIAS:
- No inventes temas inexistentes en el catálogo provisto de APROTURA.
- Cada opción debe responder con precisión a la dimensión que se pregunta:
  * Si questionKey es "p3_actividades": actividades y tareas que le gustaría realizar o ejercer (ej. "Atender y orientar a visitantes", "Organizar eventos y banquetes", "Diseñar paquetes y viajes turísticos", "Guiar recorridos patrimoniales", "Gestionar recepción y reservas en hospedajes", "Preparar bebidas y cócteles en barra").
  * Si questionKey es "p4_aprender": habilidades técnicas y conocimientos específicos que desea aprender. Si ya conocemos su interés general de P3 (por ejemplo atención al cliente, guiado o marketing), NO repitas la misma frase general como única opción; desglósala en 4 a 6 habilidades formativas concretas basadas en los cursos reales de APROTURA (ej. si P3 fue atención al cliente: "Comunicación intercultural con visitantes", "Atención inclusiva y accesibilidad turística", "Calidad de servicio y fidelización del cliente", "Manejo y resolución de quejas o reclamos", "Protocolo institucional en turismo").
- Las opciones deben ser frases claras en español, de 3 a 7 palabras, sin viñetas, sin números y sin relleno.
- Adapta las opciones a la carrera del estudiante, a sus respuestas previas y a las capacitaciones publicadas.`,
      },
      contents: JSON.stringify({
        questionKey,
        studentContext: {
          carrera: context.carrera || context.p1_carrera,
          p2_etapa: context.p2_etapa,
          p3_actividades: context.p3_actividades,
          p4_aprender: context.p4_aprender,
          ultimoMensaje: context.guidanceResponse,
        },
        catalog: catalogSummary,
      }),
    });
    const parsed = JSON.parse(response.text || "{}");
    if (Array.isArray(parsed.options) && parsed.options.length >= 4) {
      const cleanOptions = (parsed.options as unknown[])
        .filter((opt: unknown): opt is string => typeof opt === "string" && opt.trim().length >= 4)
        .map((opt: string) => opt.trim());
      const previousNorm = normalize(String(context.p3_actividades || ""));
      const filtered = cleanOptions.filter((opt: string) => normalize(opt) !== previousNorm);
      if (filtered.length >= 4) {
        return filtered.slice(0, 6);
      }
      return cleanOptions.slice(0, 6);
    }
    return null;
  } catch {
    return null;
  }
}

export async function publishedInterestAreas(questionKey = "p3_actividades", context: Record<string, unknown> = {}): Promise<string[]> {
  const courses = await getPublishedOrientationCourses();
  
  // 1. Try dynamic AI generation strictly grounded in published courses and student profile
  const aiOptions = await generateGuidanceWithGemini(questionKey, context, courses);
  if (aiOptions && aiOptions.length >= 4) {
    return aiOptions;
  }

  // 2. Catalog-grounded fallback pool
  const contextSources = [
    context.guidanceResponse,
    context.p4_aprender,
    context.p3_actividades,
    context.carrera || context.p1_carrera
  ].filter((value): value is string => typeof value === "string").map(normalize);

  const topic = detectContextTopic(contextSources);
  const pool = FALLBACK_POOLS[topic] || FALLBACK_POOLS.general;
  const isP4 = questionKey === "p4_aprender";
  const rawList = isP4 ? pool.p4 : pool.p3;

  // Filter out any option that literally duplicates what was already said in P3
  const previousNorm = normalize(String(context.p3_actividades || ""));
  const filtered = rawList.filter(item => normalize(item) !== previousNorm);
  return (filtered.length >= 4 ? filtered : rawList).slice(0, 6);
}
