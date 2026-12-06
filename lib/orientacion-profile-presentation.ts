import { CONVERSATION_KEYS, type ConversationKey } from "@/lib/orientacion-conversation";

// Display only: never feed these values back into forms, persistence or embeddings.
const SPELLING: Record<string, string> = {
  turismo: "turismo", turimso: "turismo", turimo: "turismo", cocteleria: "coctelería",
  hoteleria: "hotelería", gastronomia: "gastronomía", pasteleria: "pastelería",
  atencion: "atención", preparacion: "preparación", administracion: "administración",
  gestion: "gestión", organizacion: "organización", organisacion: "organización",
  promocion: "promoción", capacitacion: "capacitación", recepcion: "recepción",
  tecnicas: "técnicas", cocteles: "cócteles", cosina: "cocina", resivir: "recibir",
  reserbas: "reservas", experensia: "experiencia", aprentender: "aprender",
};
const clean = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
export function formatProfileAnswer(key: ConversationKey, value: unknown) {
  let text = clean(value).replace(/^(?:hola|bueno|pues|la verdad)[,!. ]+/i, "").replace(/^yo\s+/i, "");
  if (!text) return "No especificado";
  if (key === "p1_carrera") {
    text = text.replace(/^(?:soy\s+)?estudiante de\s+/i, "Estudiante de ")
      .replace(/^(?:estoy estudiando|estudio)\s+/i, "Estudiante de ")
      .replace(/^soy\s+/i, "").replace(/^mi carrera es\s+/i, "")
      .replace(/^no tengo(?: ninguna| una)? carrera\b/i, "Sin carrera");
  } else if (key === "p3_actividades" || key === "p4_aprender") {
    text = text.replace(/^(?:a mi\s+)?me (?:gustaría|gustaria|gusta|gustan)\s+/i, "")
      .replace(/^(?:quiero|quisiera|deseo)\s+/i, "");
    if (key === "p4_aprender") text = text.replace(/^aprender(?: a)?\s+/i, "");
  } else if (key === "p2_etapa") {
    text = text.replace(/^estoy a mitad de mis estudios$/i, "Estudios en curso: etapa intermedia")
      .replace(/^estoy comenzando mis estudios$/i, "Inicio de estudios")
      .replace(/^estoy por terminar mis estudios$/i, "Etapa final de estudios")
      .replace(/^ya termin[eé] mis estudios$/i, "Estudios terminados")
      .replace(/^(?:voy en|estoy en|curso el)\s+/i, "")
      .replace(/^(?:solo|solamente) (?:tuve|tengo) experiencia$/i, "Aprendizaje por experiencia")
      .replace(/^todav[ií]a no he comenzado$/i, "Estudios no iniciados");
  } else if (key === "p5_motivo") {
    text = text.replace(/^(?:quiero|deseo|me gustaría) (?:llevar|tomar) un curso\s+/i, "");
  }
  text = text.replace(/\b[a-záéíóúüñ]+\b/gi, word => {
    const replacement = SPELLING[word.toLocaleLowerCase()];
    return replacement ? (word[0] === word[0].toLocaleUpperCase() ? replacement[0].toLocaleUpperCase() + replacement.slice(1) : replacement) : word;
  }).replace(/\b(mis|futuras|para) practicas\b/gi, "$1 prácticas").replace(/\s+([,.;:])/g, "$1").replace(/[.;, ]+$/, "");
  text = text.replace(/^(Estudiante de )(.)(.*)$/i, (_, prefix: string, first: string, rest: string) => prefix + first.toLocaleUpperCase() + rest);
  return text ? text[0].toLocaleUpperCase() + text.slice(1) : "No especificado";
}
export function presentStudentProfile(detail: Partial<Record<ConversationKey, unknown>>, classic: { carrera_especialidad?: string; nivel_academico?: string } = {}) {
  let career = clean(detail.p1_carrera || classic.carrera_especialidad);
  // Remove only literal fragments already assigned to other fields, not guessed data.
  for (const key of CONVERSATION_KEYS.slice(1)) {
    const quote = clean(detail[key]);
    const offset = quote.length >= 8 ? career.toLocaleLowerCase().indexOf(quote.toLocaleLowerCase()) : -1;
    if (offset > 0 && /(?:[.,;:]\s*|\s+(?:y|pero|además)\s+)$/.test(career.slice(0, offset))) career = career.slice(0, offset) + career.slice(offset + quote.length);
  }
  career = career.replace(/\b(?:y|pero)\s*(?=[.,;]|$)/gi, "").replace(/(?:[.;]\s*){2,}/g, ". ").replace(/[,;.]\s*$/, "");
  return Object.fromEntries(CONVERSATION_KEYS.map(key => [key, formatProfileAnswer(key, key === "p1_carrera" ? career : key === "p2_etapa" ? detail[key] || classic.nivel_academico : detail[key])])) as Record<ConversationKey, string>;
}
export function compactProfileText(text: string, limit = 150) {
  if (text.length <= limit) return text;
  const end = text.lastIndexOf(" ", limit);
  return text.slice(0, end > 0 ? end : limit).trimEnd() + "…";
}
