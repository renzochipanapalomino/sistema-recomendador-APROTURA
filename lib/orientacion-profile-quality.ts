const normalize = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
export function needsInterestGuidance(text: string) {
  const value = normalize(text).replace(/\b(?:nose|nse|ns|no c|noce)\b/g, "no se");
  const uncertainty = /\b(?:no (?:lo )?se|no estoy segur[oa]|no tengo(?: ni)? idea|ni idea|no tengo claro|no sabria|recomiendame|que me recomiendas|ayudame a elegir)\b/g;
  if (!uncertainty.test(value)) return false;
  uncertainty.lastIndex = 0;
  // Inspect what remains, rather than requiring an exact phrase. A concrete
  // answer such as "no sé inglés, pero quiero aprenderlo" goes to semantic validation.
  const remaining = value.replace(uncertainty, " ").replace(/\b(?:la verdad|sinceramente|todavia|aun|pues|creo|yo|mmm|eh|bueno|que|quiero|me|lo|la|el|de|en|ni|nada|algo|hacer|aprender|mejorar|elegir|actividades|actividad|cosas|cosa|realmente|por favor)\b/g, " ").replace(/\s+/g, "").trim();
  return !remaining;
}

export function hasUsefulPreference(value: unknown): boolean {
  if (typeof value !== "string" || needsInterestGuidance(value)) return false;
  const text = normalize(value);
  if (!text || /^(?:ningun[oa]?|nada|indecis[oa]|no|si|ok|nose|noce)$/.test(text)) return false;
  const detail = text.replace(/\b(?:para|por|quiero|quisiera|me|gustaria|aprender|mejorar|trabajar|trabajo|empleo|algo|todo|cosas|cosas nuevas|mas|mucho|un|una|curso|cursos|no|se|todavia|estoy|seguro|segura|la|verdad|en|el|mi|futuro)\b/g, " ").replace(/\s+/g, "");
  return detail.length >= 3 && !/(.)\1{4,}/.test(detail);
}
export function missingProfilePreferences(answers: Record<string, unknown>) {
  return (["p3_actividades", "p4_aprender"] as const).filter(key => !hasUsefulPreference(answers[key]));
}
export const INCOMPLETE_PROFILE_MESSAGE = "Aún necesitamos definir tus intereses y qué deseas aprender para darte recomendaciones personalizadas. Tus respuestas se conservan; puedes completarlas o consultar las capacitaciones disponibles.";
