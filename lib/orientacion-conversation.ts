import { hasUsefulPreference } from "@/lib/orientacion-profile-quality";

export const CONVERSATION_KEYS = ["p1_carrera", "p2_etapa", "p3_actividades", "p4_aprender", "p5_motivo", "p6_situacion", "p7_experiencia"] as const;
export type ConversationKey = typeof CONVERSATION_KEYS[number];
export function remainingProfileQuestions(answers: Record<string, unknown>) {
  const learn = typeof answers.p4_aprender === "string" ? answers.p4_aprender.toLowerCase().trim() : "";
  const undecided = ["todavia no lo se", "todavía no lo sé", "no lo se", "no lo sé", "no se", "no sé", "indeciso", "ninguno", "nada", "todavia no estoy seguro", "todavía no estoy seguro", "no estoy seguro"];
  return CONVERSATION_KEYS.filter(key => (key !== "p7_experiencia" || (learn.length >= 4 && !undecided.some(term => learn === term || learn.startsWith(term)))) && (key === "p3_actividades" || key === "p4_aprender" ? !hasUsefulPreference(answers[key]) : typeof answers[key] !== "string" || !answers[key].trim()));
}
export function fallbackProfileQuestion(key: ConversationKey, answers: Record<string, unknown> = {}) {
  return {
    p1_carrera: "¿Cuál es tu formación u ocupación actual?",
    p2_etapa: isClearFormationAnswer("Solo tuve experiencia", answers.p1_carrera)
      ? "¿Qué formación o experiencia tienes en tu actividad?"
      : typeof answers.p1_carrera === "string" && /\b(?:estudio|estudiante|cursando|egresad[oa])\b/i.test(answers.p1_carrera)
        ? "¿En qué etapa de tus estudios estás?"
        : "¿Qué formación has recibido hasta ahora?",
    p3_actividades: "¿Qué actividad te gusta o te gustaría realizar?",
    p4_aprender: "¿Qué te gustaría aprender para realizar esa actividad?",
    p5_motivo: "¿Para qué te gustaría llevar un curso?",
    p6_situacion: "¿En qué situación usarías lo aprendido?",
    p7_experiencia: "¿Qué experiencia tienes en lo que deseas aprender?",
  }[key];
}
// Same wording checks in the API and browser; factual validation stays separate.
export function isClearProfileQuestion(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const text = value.trim();
  const simple = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return text.startsWith("¿") && text.endsWith("?") && text.length <= 260
    && text.split(/\s+/).length <= 30 && (text.match(/\?/g) || []).length === 1
    && (text.match(/¿/g) || []).length === 1 && !/[\n;]/.test(text)
    && !/\by (?:que|como|cual|cuanto|donde|en que|para que|por que|ademas)\b/.test(simple);
}
// Only literal student evidence can fill another dimension. Existing answers win.
export function groundedProfileAnswers(raw: unknown, existing: Record<string, unknown>, sources: string[]) {
  const accepted: Partial<Record<ConversationKey, string>> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return accepted;
  for (const key of CONVERSATION_KEYS) {
    if (key === "p1_carrera" || existing[key]) continue;
    const candidate = (raw as Record<string, unknown>)[key];
    if (!candidate || typeof candidate !== "object") continue;
    const { quote, valid } = candidate as { quote?: unknown; valid?: unknown };
    if (valid !== true || typeof quote !== "string" || quote.trim().length < 2 || quote.length > 700) continue;
    const source = sources.find(text => text.toLocaleLowerCase().includes(quote.toLocaleLowerCase()));
    if (!source) continue;
    const offset = source.toLocaleLowerCase().indexOf(quote.toLocaleLowerCase());
    const original = source.slice(offset, offset + quote.length);
    if ((key === "p3_actividades" || key === "p4_aprender" || key === "p6_situacion") && !hasUsefulPreference(original)) continue;
    accepted[key] = original;
  }
  return accepted;
}

// A negative training answer is factual, not uncertainty, in a non-degree context.
export function isClearFormationAnswer(answer: string, career: unknown, question = "") {
  const norm = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const situation = norm(typeof career === "string" ? career : "");
  const asked = norm(question);
  const nonDegree = /\b(?:no|sin|ninguna|nunca)\b.{0,45}\b(?:carrera|estudiado|estudie|estudios)\b/.test(situation);
  const trainingQuestion = /(?:recib|realiz|hech|tenid|tien|cuent).{0,35}(?:capacitacion|formacion)|aprend.{0,60}(?:experiencia|empiric)|formacion.{0,50}(?:experiencia|capacitacion)/.test(asked);
  if (!nonDegree && !trainingQuestion) return false;
  const text = norm(answer);
  if (/\b(?:no se|no estoy segur|no recuerdo)\b/.test(text)) return false;
  return /^(?:ningun[ao]?|nada|no he recibido nada|ninguna capacitacion|sin capacitacion(?:es)?)$/.test(text)
    || /\b(?:no|nunca|ningun[ao]?)\b.{0,45}\b(?:recibi|recibido|recivido|capacitacion|curso|formacion|estudiado|estudie|nada)\b/.test(text)
    || /\b(?:solo|solamente|unicamente|tuve|tengo|tuv|tubo|por|con)\b.{0,25}\bexperiencia\b/.test(text)
    || /\b(?:empiric[ao]|autodidacta)\b/.test(text)
    || /aprend.{0,30}(?:trabajando|practicando|practica)/.test(text);
}

export function getContextualOptions(key: ConversationKey | number, career?: unknown): string[] {
  const stepKey = typeof key === "number" ? CONVERSATION_KEYS[key - 1] : key;
  if (stepKey === "p1_carrera") {
    return [
      "Estudiante o egresado de Turismo y Hotelería",
      "Estudiante o egresado de Bar / Coctelería",
      "Guía oficial o estudiante de Guiado Turístico",
      "Trabajo en hotelería, restaurante o agencias de viajes",
      "Emprendedor en servicios turísticos o afines",
      "No tengo carrera previa / Aprendo por mi cuenta"
    ];
  }
  if (stepKey === "p2_etapa") {
    const text = typeof career === "string" ? career.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";
    if (/\b(?:no|sin|ninguna|nunca)\b.{0,30}\b(?:carrera|estudio|estudie|estudios)\b|\b(?:empiric[ao]|autodidacta|trabajo|negocio|experiencia\s+propia|por\s+mi\s+cuenta)\b/.test(text)) {
      return [
        "Aprendí con experiencia propia en el trabajo",
        "He llevado algunas capacitaciones o talleres cortos",
        "No he recibido capacitaciones previas",
        "Estoy empezando a aprender por mi cuenta"
      ];
    }
    if (/\b(?:cocteleria|bar|bartender|barismo|cocina|gastronomia|panaderia|reposteria|guia\s+de\s+turismo|guiado|tecnic[ao]|taller|auxiliar|chef)\b/.test(text)) {
      return [
        "Estoy comenzando mi formación (primeros módulos)",
        "Estoy a mitad de mi formación o curso práctico",
        "Estoy en los módulos finales (por terminar)",
        "Ya terminé mis estudios o capacitaciones",
        "Todavía no he comenzado"
      ];
    }
    return [
      "Estoy comenzando mis estudios (primeros ciclos)",
      "Estoy a mitad de mis estudios",
      "Estoy en los últimos ciclos (por terminar)",
      "Ya terminé mis estudios / Egresado",
      "Todavía no he comenzado"
    ];
  }
  if (stepKey === "p3_actividades") {
    return [
      "Atender y orientar a visitantes en servicios turísticos",
      "Gestionar recepción y reservas en hospedajes",
      "Promocionar servicios turísticos en medios digitales",
      "Guiar recorridos e interpretar patrimonio cultural",
      "Organizar viajes y diseñar itinerarios turísticos",
      "Preparar bebidas y cócteles o servicio gastronómico"
    ];
  }
  if (stepKey === "p4_aprender") {
    return [
      "Calidad de servicio y atención a visitantes",
      "Marketing turístico y comercio electrónico",
      "Recepción y gestión de reservas hoteleras",
      "Técnicas de guiado e interpretación del patrimonio",
      "Atención inclusiva y accesibilidad turística",
      "Técnicas de coctelería y servicio en barra"
    ];
  }
  if (stepKey === "p5_motivo") {
    return [
      "Para complementar mis estudios o formación actual",
      "Para prepararme para mis futuras prácticas o empleo",
      "Para actualizar o profundizar mis conocimientos",
      "Para emprender o brindar servicios independientes",
      "Para cumplir con un requisito de mis estudios o de mi trabajo",
      "Por curiosidad o superación personal"
    ];
  }
  if (stepKey === "p6_situacion") {
    return [
      "En una agencia de viajes o tour operador",
      "En un hotel, resort o establecimiento de hospedaje",
      "En un restaurante, bar o servicio gastronómico",
      "Como guía de turismo independiente con grupos",
      "En mi propio emprendimiento o negocio turístico",
      "En proyectos comunitarios o ecoturísticos locales"
    ];
  }
  if (stepKey === "p7_experiencia") {
    return [
      "Nunca he visto este tema antes",
      "Sé lo básico o he visto cosas sencillas",
      "Ya he practicado o trabajado un poco en esto",
      "Tengo bastante experiencia en el tema"
    ];
  }
  return [];
}
