"use client";

import { presentStudentProfile, compactProfileText } from "@/lib/orientacion-profile-presentation";
import { CONVERSATION_KEYS, isClearProfileQuestion, remainingProfileQuestions, fallbackProfileQuestion, groundedProfileAnswers, getContextualOptions, type ConversationKey } from "@/lib/orientacion-conversation";
import { hasUsefulPreference, missingProfilePreferences, INCOMPLETE_PROFILE_MESSAGE, needsInterestGuidance } from "@/lib/orientacion-profile-quality";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const emptyForm = {
  carrera_especialidad: "",
  nivel_academico: "",
  intereses: "",
  objetivos_aprendizaje: "",
  consentimiento: false,
};

export type RespuestasDetalleState = {
  p1_carrera?: string;
  p2_etapa?: string;
  p3_actividades?: string;
  p4_aprender?: string;
  p5_motivo?: string;
  p6_situacion?: string;
  p7_experiencia?: string;
};

const emptyRespuestasDetalle: RespuestasDetalleState = {
  p1_carrera: "",
  p2_etapa: "",
  p3_actividades: "",
  p4_aprender: "",
  p5_motivo: "",
  p6_situacion: "",
  p7_experiencia: "",
};

function syncClassicFromDetalle(detalle: RespuestasDetalleState) {
  const carrera = (detalle.p1_carrera || "").trim();
  const etapa = (detalle.p2_etapa || "").trim();
  const intereses = [detalle.p3_actividades, detalle.p7_experiencia]
    .map((s) => (s || "").trim())
    .filter(Boolean)
    .join(". ");
  const objetivos = [detalle.p4_aprender, detalle.p5_motivo, detalle.p6_situacion]
    .map((s) => (s || "").trim())
    .filter(Boolean)
    .join(". ");

  return {
    carrera_especialidad: carrera,
    nivel_academico: etapa,
    intereses,
    objetivos_aprendizaje: objetivos,
  };
}

function syncDetalleFromClassic(profile: {
  carrera_especialidad?: string;
  nivel_academico?: string;
  intereses?: string;
  objetivos_aprendizaje?: string;
  respuestas_detalle?: RespuestasDetalleState;
}): RespuestasDetalleState {
  const detalle: RespuestasDetalleState =
    profile.respuestas_detalle && Object.keys(profile.respuestas_detalle).length > 0
      ? { ...profile.respuestas_detalle }
      : {};

  if (!detalle.p1_carrera && profile.carrera_especialidad) {
    detalle.p1_carrera = profile.carrera_especialidad;
  }
  if (!detalle.p2_etapa && profile.nivel_academico) {
    detalle.p2_etapa = profile.nivel_academico;
  }
  if (!detalle.p3_actividades && profile.intereses) {
    detalle.p3_actividades = profile.intereses;
  }
  if (!detalle.p4_aprender && profile.objetivos_aprendizaje) {
    detalle.p4_aprender = profile.objetivos_aprendizaje;
  }
  return detalle;
}

function hasConcreteLearningInterest(aprender?: string, actividades?: string): boolean {
  if (!aprender) return false;
  const norm = aprender.toLowerCase().trim();
  const undecidedTerms = [
    "todavia no lo se",
    "todavía no lo sé",
    "no lo se",
    "no lo sé",
    "no se",
    "no sé",
    "indeciso",
    "ninguno",
    "nada",
    "todavia no estoy seguro",
    "todavía no estoy seguro",
    "no estoy seguro",
  ];
  if (undecidedTerms.some((term) => norm === term || norm.startsWith(term))) {
    return false;
  }
  return norm.length >= 4;
}

const CHAT_QUESTIONS = CONVERSATION_KEYS.map(key => fallbackProfileQuestion(key));
const CHAT_OPTIONS: Record<number, string[]> = {
  "2": [
    "Estoy comenzando mis estudios",
    "Estoy a mitad de mis estudios",
    "Estoy por terminar mis estudios",
    "Ya terminé mis estudios",
    "Todavía no he comenzado"
  ],
  "5": [
    "Para complementar mis estudios o formación actual",
    "Para prepararme para mis futuras prácticas o empleo",
    "Para actualizar o profundizar mis conocimientos",
    "Para emprender o brindar servicios independientes",
    "Para cumplir con un requisito de mis estudios o de mi trabajo",
    "Por curiosidad o superación personal"
  ],
  "7": [
    "Nunca he visto este tema antes",
    "Sé lo básico o he visto cosas sencillas",
    "Ya he practicado o trabajado un poco en esto",
    "Tengo bastante experiencia en el tema"
  ]
};

const LISTA_CARRERAS = [
  "Turismo y Hotelería",
  "Guía Oficial de Turismo",
  "Administración Turística y Hotelera",
  "Gastronomía y Arte Culinario",
  "Ecoturismo y Gestión Ambiental",
  "Administración de Negocios / Empresas",
  "Marketing y Medios Digitales",
  "Ciencias de la Comunicación",
  "Gestión Cultural y Patrimonio",
  "Arqueología",
  "Historia",
  "Antropología",
  "Contabilidad y Finanzas",
  "Derecho",
  "Ingeniería Comercial",
  "Ingeniería Industrial",
  "Ingeniería de Sistemas / Informática",
  "Educación / Pedagogía",
  "Psicología Organizacional",
  "Arquitectura y Urbanismo",
  "Diseño Gráfico y Multimedia",
  "Relaciones Públicas y Organización de Eventos",
  "Idiomas, Traducción e Interpretación",
  "Comercio Exterior y Negocios Internacionales",
  "Bartender y Mixología",
  "Panadería y Pastelería",
  "Servicios de Restaurante y Bar",
  "Secretariado Ejecutivo / Asistencia de Gerencia",
  "Transporte y Agencias de Viajes",
  "Enfermería y Primeros Auxilios",
  "Biología y Ecología",
  "Agronomía y Agroindustria",
  "Economía",
  "Sociología",
  "Artes Escénicas y Música",
  "Trabajo Social",
];

const suggestedQuestions = [
  "¿Por qué se recomienda esta capacitación?",
  "¿Cuál se relaciona mejor con mis objetivos?",
  "Compara estas capacitaciones",
  "¿Qué requisitos tiene?",
  "¿Cuál es la modalidad y el horario?",
];

const INITIAL_GREETING_TEXT =
  "¡Hola! Soy APROBOT, tu asistente de orientación de capacitaciones en APROTURA. Te haré preguntas breves y guiadas para conocer tu perfil y recomendarte las capacitaciones ideales para ti.\n\n¿Cuál es tu formación u ocupación actual?";

const initialHomeMessages: ChatMessage[] = [
  {
    role: "assistant",
    content: "",
    fullText: INITIAL_GREETING_TEXT,
    isTyping: true,
  },
];

type FormState = typeof emptyForm;
type MainView = "inicio" | "perfil" | "recomendaciones" | "catalogo";

type AffinityValue = number | string | null;

type Recommendation = {
  id: string;
  titulo: string;
  slug: string;
  tipo: string;
  descripcion: string;
  modalidad: string;
  fecha_inicio: string | null;
  horario: string | null;
  dirigido_a: string | null;
  precio: string | number | null;
  es_de_pago: boolean;
  razon: string;
  similitud?: AffinityValue;
  similarity?: AffinityValue;
  score?: AffinityValue;
  porcentaje?: AffinityValue;
};

const subscribeToClientSnapshot = () => () => {};

const ORIENTATION_STORAGE_KEY = "aprotura-orientacion-v1";
const ANONYMOUS_CODE_KEY = "aprotura-anonymous-code-v1";

function generateAnonymousCode(): string {
  const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  if (typeof window !== "undefined" && window.crypto && window.crypto.getRandomValues) {
    const bytes = new Uint8Array(8);
    window.crypto.getRandomValues(bytes);
    for (let i = 0; i < 8; i++) {
      code += chars[bytes[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 8; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `AP-${code}`;
}

type StoredOrientation = {
  version: 1;
  profile: FormState;
  respuestasDetalle?: RespuestasDetalleState;
  currentQuestionStep?: number;
  perfilId: string;
  codigoParticipante: string;
  codigoRecuperacion?: string;
  sessionId: string;
  token?: string;
  recommendations: Recommendation[];
  recommendationMessage: string;
  visibleRecommendationIndex: number;
  selectedCourseId: string | null;
  mainView: MainView;
  homeMessages: ChatMessage[];
};

function readStoredOrientation(): StoredOrientation | null {
  try {
    const raw = window.localStorage.getItem(ORIENTATION_STORAGE_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<StoredOrientation>;
    if (
      stored.version !== 1 ||
      typeof stored.perfilId !== "string" || !stored.perfilId ||
      !stored.profile ||
      typeof stored.profile.carrera_especialidad !== "string" ||
      typeof stored.profile.nivel_academico !== "string" ||
      typeof stored.profile.intereses !== "string" ||
      typeof stored.profile.objetivos_aprendizaje !== "string" ||
      !Array.isArray(stored.recommendations)
    ) return null;
    return stored as StoredOrientation;
  } catch {
    return null;
  }
}

type ChatMessage = {
  role: "assistant" | "user";
  content: string;
  fullText?: string;
  isTyping?: boolean;
  sources?: Array<{ titulo: string; slug: string }>;
};

type CatalogCourse = {
  id: string;
  titulo: string;
  slug: string;
  tipo: string;
  descripcion: string;
  programa_especializacion?: string | null;
  imagen_portada?: string | null;
  fecha_inicio?: string | null;
  fecha_fin?: string | null;
  horario?: string | null;
  modalidad: string;
  lugar?: string | null;
  es_de_pago: boolean;
  precio?: string | number | null;
  vacantes?: number | null;
  estado: string;
};

function Icon({ name }: { name: "plus" | "profile" | "list" | "bookmark" | "grid" | "trash" | "menu" | "send" | "close" | "edit" | "check" | "copy" | "chevron-down" }) {
  if (name === "send") {
    return (
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="m3 3 3 9-3 9 19-9Z" />
        <path d="M6 12h16" />
      </svg>
    );
  }

  const paths = {
    plus: "M12 5v14M5 12h14",
    profile: "M20 21a8 8 0 0 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
    list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
    bookmark: "M6 4h12v17l-6-4-6 4V4Z",
    grid: "M4 4h7v7H4V4ZM13 4h7v7h-7V4ZM4 13h7v7H4v-7ZM13 13h7v7h-7v-7Z",
    trash: "M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3",
    menu: "M4 7h16M4 12h16M4 17h16",
    close: "M6 6l12 12M18 6 6 18",
    edit: "M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z",
    check: "M20 6 9 17l-5-5",
    copy: "M9 9h11v11H9V9ZM4 4h11v11H4V4Z",
    "chevron-down": "M6 9l6 6 6-6",
  };
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name as keyof typeof paths]} />
    </svg>
  );
}

function getRecommendationReason(recommendation: Recommendation): string {
  return (recommendation.razon || "").trim() || "La explicación personalizada no está disponible en este momento. Puedes consultar la información oficial de esta capacitación.";
}

// Safe, local rendering for the simple formatting used in explanations (no HTML).
function formatExplanationInline(text: string) {
  return text.split(/(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_)/g).map((part, index) => {
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) return <em key={index}>{part.slice(1, -1)}</em>;
    return part.startsWith("`") && part.endsWith("`") ? part.slice(1, -1) : part;
  });
}
function renderRecommendationExplanation(text: string) {
  const blocks: Array<{ kind: "paragraph" | "ul" | "ol" | "heading"; lines: string[] }> = [];
  const lines = text.replace(/\r\n?/g, "\n").replace(/[^\S\n]+(?=[•●▪]\s)/g, "\n").split("\n");
  let separated = true;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || /^```/.test(trimmed)) { separated = true; continue; }
    const unordered = trimmed.match(/^(?:[-+*•●▪])\s+(.+)$/);
    const ordered = trimmed.match(/^\d+[.)]\s+(.+)$/);
    const heading = trimmed.match(/^#{1,6}\s+(.+)$/);
    const kind = unordered ? "ul" : ordered ? "ol" : heading ? "heading" : "paragraph";
    const content = (unordered?.[1] || ordered?.[1] || heading?.[1] || trimmed).replace(/^>\s?/, "");
    const previous = blocks.at(-1);
    if (!separated && previous?.kind === kind && kind !== "heading") previous.lines.push(content);
    else blocks.push({ kind, lines: [content] });
    separated = false;
  }
  return blocks.map((block, index) => {
    if (block.kind === "ul" || block.kind === "ol") {
      const List = block.kind;
      return <List className="recommendation-reason-list recommendation-reason-text" key={index}>{block.lines.map((line, item) => <li key={item}>{formatExplanationInline(line)}</li>)}</List>;
    }
    return <p className="recommendation-reason-text" key={index}>{block.kind === "heading" ? <strong>{formatExplanationInline(block.lines.join(" "))}</strong> : formatExplanationInline(block.lines.join(" "))}</p>;
  });
}

function briefDescription(description: string): string {
  const text = description
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
  const sentenceEnd = text.search(/[.!?](?=\s|$)/);
  return sentenceEnd >= 0 ? text.slice(0, sentenceEnd + 1) : text;
}

function label(value: string, labels: Record<string, string>) {
  return labels[value] || value;
}

function formatDate(value?: string | null) {
  if (!value) return "Sin fecha definida";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sin fecha definida";
  return new Intl.DateTimeFormat("es-PE", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "America/Lima",
  }).format(date);
}

function priceText(recommendation: Recommendation) {
  if (!recommendation.es_de_pago) return "Gratuito";
  return recommendation.precio == null || recommendation.precio === ""
    ? "Por confirmar"
    : `S/ ${recommendation.precio}`;
}

function getAffinityPercent(item: Recommendation, index?: number, seed?: string): number | null {
  const raw =
    item?.similitud ??
    item?.similarity ??
    item?.score ??
    item?.porcentaje;

  const num = typeof raw === "string" ? parseFloat(raw) : typeof raw === "number" ? raw : NaN;
  if (!Number.isNaN(num) && Number.isFinite(num)) {
    // Si viene en escala 0.0 - 1.0 (ej. 0.85789 de similitud coseno), se convierte a porcentaje con dos decimales (85.79%)
    const percent = num <= 1 ? num * 100 : num;
    return Math.min(100, Math.max(0, Math.round(percent * 100) / 100));
  }

  // Si no se encuentra la similitud real, no se devuelven porcentajes inventados
  return null;
}

function getAffinityDisplay(item?: Recommendation | null): string {
  if (!item) return "No disponible";
  const percent = getAffinityPercent(item);
  return percent !== null ? `${percent.toFixed(2)}%` : "No disponible";
}

function affinityLabel(index: number, percent?: number | null) {
  // Como todas las recomendaciones superan el umbral mínimo de 0.82 (82%),
  // todas corresponden a alta afinidad o muy alta afinidad según su similitud real.
  if (typeof percent === "number" && !Number.isNaN(percent)) {
    if (percent >= 90) return "Muy alta afinidad";
    if (percent >= 82) return "Alta afinidad";
    return "Afinidad compatible";
  }
  return "No disponible";
}

function cleanMarkdown(text: string) {
  return text
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1");
}

function TypingIndicator({
  label = "está escribiendo",
  showSpinner = false,
}: {
  label?: string;
  showSpinner?: boolean;
}) {
  const [dotCount, setDotCount] = useState<number>(1);

  useEffect(() => {
    const timer = setInterval(() => {
      setDotCount((prev) => (prev % 3) + 1);
    }, 500);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="typewriter-typing-indicator" aria-live="polite">
      {showSpinner && <span className="typing-spinner" aria-hidden="true" />}
      <span className="typing-label">{label}</span>
      <span className="typewriter-dots-text" aria-hidden="true">
        <span className={`dot-char ${dotCount >= 1 ? "is-visible" : ""}`}>.</span>
        <span className={`dot-char ${dotCount >= 2 ? "is-visible" : ""}`}>.</span>
        <span className={`dot-char ${dotCount >= 3 ? "is-visible" : ""}`}>.</span>
      </span>
    </div>
  );
}

// Presentation only: emphasize questions without changing the underlying message.
function formatAssistantQuestions(text: string) {
  return text.split(/(\n[ \t]*\n+|¿[^¿?]*(?:\?|$))/g).map((part, index) =>
    /^\n[ \t]*\n+$/.test(part) ? <span key={index} style={{ display: "block", height: "0.4em", lineHeight: 0, whiteSpace: "normal" }}>{part}</span> : part.startsWith("¿") ? <span key={index} style={{ fontWeight: 700 }}>{part}</span> : part
  );
}

function TypewriterMessage({
  id,
  text,
  minSpeedMs = 8,
  maxSpeedMs = 14,
  speedMs,
  indicatorDurationMs = 400,
  label = "está escribiendo",
  onScroll,
  animatedIdsSet,
  onComplete,
  className,
}: {
  id: string;
  text: string;
  minSpeedMs?: number;
  maxSpeedMs?: number;
  speedMs?: number;
  indicatorDurationMs?: number;
  label?: string;
  onScroll?: () => void;
  animatedIdsSet: Set<string>;
  onComplete?: () => void;
  className?: string;
}) {
  const isAlreadyDone = animatedIdsSet.has(id);
  const [phase, setPhase] = useState<"indicator" | "typing" | "done">(() => {
    if (isAlreadyDone) return "done";
    if (indicatorDurationMs <= 0) return "typing";
    return "indicator";
  });
  const [charCount, setCharCount] = useState<number>(
    isAlreadyDone ? text.length : 0
  );

  const onScrollRef = useRef(onScroll);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onScrollRef.current = onScroll;
    onCompleteRef.current = onComplete;
  }, [onScroll, onComplete]);

  useEffect(() => {
    if (isAlreadyDone) {
      return;
    }

    let isMounted = true;
    let timer: NodeJS.Timeout | null = null;
    let indicatorTimer: NodeJS.Timeout | null = null;

    const scheduleNextChar = (currentIdx: number) => {
      if (!isMounted) return;

      if (currentIdx >= text.length) {
        animatedIdsSet.add(id);
        setPhase("done");
        onCompleteRef.current?.();
        onScrollRef.current?.();
        return;
      }

      const nextIdx = currentIdx + 1;
      setCharCount(nextIdx);
      if (nextIdx % 4 === 0 || nextIdx === text.length) {
        onScrollRef.current?.();
      }

      const lastChar = text[currentIdx];
      // Velocidad fluida y rápida de 8 a 14 milisegundos por carácter (o speedMs si fue especificado)
      const min = speedMs || minSpeedMs;
      const max = speedMs || maxSpeedMs;
      const range = Math.max(1, max - min + 1);
      let delay = Math.floor(Math.random() * range) + min;

      // Breves pausas naturales después de signos de puntuación
      if (lastChar === "." || lastChar === "?" || lastChar === "!") {
        delay += 60;
      } else if (lastChar === "," || lastChar === ";" || lastChar === ":") {
        delay += 30;
      }

      timer = setTimeout(() => {
        scheduleNextChar(nextIdx);
      }, delay);
    };

    const startTyping = () => {
      if (!isMounted) return;
      setPhase("typing");
      onScrollRef.current?.();
      scheduleNextChar(0);
    };

    if (indicatorDurationMs > 0) {
      indicatorTimer = setTimeout(() => {
        startTyping();
      }, indicatorDurationMs);
    } else {
      startTyping();
    }

    return () => {
      isMounted = false;
      if (indicatorTimer) clearTimeout(indicatorTimer);
      if (timer) clearTimeout(timer);
    };
  }, [id, text, minSpeedMs, maxSpeedMs, speedMs, indicatorDurationMs, isAlreadyDone, animatedIdsSet]);

  if (phase === "indicator") {
    return <TypingIndicator label={label} />;
  }

  if (phase === "typing") {
    return (
      <p className={className || "typewriter-text"}>
        {formatAssistantQuestions(text.slice(0, charCount))}
        <span className="typewriter-cursor" aria-hidden="true">|</span>
      </p>
    );
  }

  return <p className={className || "typewriter-text"}>{formatAssistantQuestions(text)}</p>;
}

function AssistantSourcesSection({ sources }: { sources: Array<{ titulo: string; slug: string }> }) {
  const [showAll, setShowAll] = useState(false);
  const visibleSources = showAll ? sources : sources.slice(0, 3);

  return (
    <details className="qa-sources-collapsible">
      <summary className="qa-sources-summary">
        <span className="summary-title-text">Fuentes consultadas ({sources.length})</span>
        <span className="summary-icon">
          <Icon name="chevron-down" />
        </span>
      </summary>
      <div className="qa-sources-cards-list">
        {visibleSources.map((source) => (
          <div key={source.slug} className="source-card-item">
            <h4 className="source-card-title">{source.titulo}</h4>
            <span className="source-card-subtitle">Información de la capacitación</span>
            <Link className="source-card-link" href={`/cursos/${source.slug}`}>
              <span>Ver detalle</span>
            </Link>
          </div>
        ))}
        {sources.length > 3 && (
          <button
            type="button"
            className="source-toggle-more-btn"
            onClick={(e) => {
              e.preventDefault();
              setShowAll((prev) => !prev);
            }}
          >
            <span>{showAll ? "Ver menos fuentes" : `Ver todas las fuentes (${sources.length})`}</span>
          </button>
        )}
      </div>
    </details>
  );
}

export default function OrientacionCursosClient() {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [profileSummary, setProfileSummary] = useState<FormState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [perfilId, setPerfilId] = useState("");
  const [codigoParticipante, setCodigoParticipante] = useState("");
  const [codigoRecuperacion, setCodigoRecuperacion] = useState("");
  const [recoveryCodeCopied, setRecoveryCodeCopied] = useState(false);
  const [recoverModalOpen, setRecoverModalOpen] = useState(false);
  const [recoverInputCode, setRecoverInputCode] = useState("");
  const [recoverLoading, setRecoverLoading] = useState(false);
  const [recoverError, setRecoverError] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [orientationToken, setOrientationToken] = useState("");
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [visibleRecommendationIndex, setVisibleRecommendationIndex] = useState(0);
  const [recommendationMessage, setRecommendationMessage] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [consultationMessages, setConsultationMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");
  const [selectedCourse, setSelectedCourse] = useState<Recommendation | null>(null);
  const [consultationOpen, setConsultationOpen] = useState(false);
  const [mainView, setMainView] = useState<MainView>("inicio");
  const [storageReady, setStorageReady] = useState(false);
  const mounted = useSyncExternalStore(subscribeToClientSnapshot, () => true, () => false);
  const pathname = usePathname();
  const router = useRouter();
  const isCatalogoActive = pathname === "/capacitaciones" || pathname === "/cursos" || mainView === "catalogo";

  useEffect(() => {
    if (recommendations.length > 0) {
      recommendations.forEach((item) => {
        if (item.slug) {
          try {
            router.prefetch(`/capacitaciones/${item.slug}`);
          } catch {
            // Safe prefetch fallback
          }
        }
      });
    }
  }, [recommendations, router]);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [catalogCourses, setCatalogCourses] = useState<CatalogCourse[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [catalogArea, setCatalogArea] = useState("todas");
  const [homeMessages, setHomeMessages] = useState<ChatMessage[]>(initialHomeMessages);
  const [homeInput, setHomeInput] = useState("");
  const [profileIncomplete, setProfileIncomplete] = useState(false);
  const [orientationFinished, setOrientationFinished] = useState(false);
  const [animatedIdsSet] = useState(() => new Set<string>());
  const [editingField, setEditingField] = useState<"carrera" | "nivel" | "intereses" | "objetivos" | null>(null);
  const [currentQuestionStep, setCurrentQuestionStep] = useState<number>(1);
  const [questionTexts, setQuestionTexts] = useState<Partial<Record<ConversationKey, string>>>({});
  const [useStageOptions, setUseStageOptions] = useState(false);
  const [stepCustomOptions, setStepCustomOptions] = useState<Partial<Record<ConversationKey, string[]>>>({});
  const [showHelpCard, setShowHelpCard] = useState(false);
  const [loadingGuidance, setLoadingGuidance] = useState(false);
  const [interestGuidance, setInterestGuidance] = useState<{ areas: string[]; selected: string[] } | null>(null);
  const isFixedCardQuestion = [2, 5, 7].includes(currentQuestionStep);
  const isFreeTextQuestion = [1, 3, 4, 6].includes(currentQuestionStep);
  const isHelpCardVisible = isFixedCardQuestion || showHelpCard || Boolean(interestGuidance);
  const usesOptions = isHelpCardVisible;
  const [respuestasDetalle, setRespuestasDetalle] = useState<RespuestasDetalleState>(emptyRespuestasDetalle);
  const activeQuestionText = questionTexts[CONVERSATION_KEYS[currentQuestionStep - 1]] || (currentQuestionStep === 2 ? fallbackProfileQuestion("p2_etapa", respuestasDetalle) : CHAT_QUESTIONS[currentQuestionStep - 1]);
  const [careerSearchQuery, setCareerSearchQuery] = useState("");
  const [customCareer, setCustomCareer] = useState("");
  const [showCustomCareerInput, setShowCustomCareerInput] = useState(false);
  const [customMotivo, setCustomMotivo] = useState("");
  const [showCustomMotivoInput, setShowCustomMotivoInput] = useState(false);
  const [currentFreeText, setCurrentFreeText] = useState("");
  const [chatSelection, setChatSelection] = useState("");
  const [selectionFreeText, setSelectionFreeText] = useState("");
  const chatAnswerLock = useRef(false);
  const [pendingCareer, setPendingCareer] = useState<string | undefined>();
  const [pendingCareerKind, setPendingCareerKind] = useState<string | undefined>();
  const guidanceResponseRef = useRef("");
  const retryAnswerRef = useRef<{ key: keyof RespuestasDetalleState; answer: string } | null>(null);
  const chatCardRef = useRef<HTMLDivElement | null>(null);

  const handleOpenHelpCard = async () => {
    if (submitting || loadingGuidance) return;
    const activeKey = CONVERSATION_KEYS[currentQuestionStep - 1];
    if (!activeKey) return;

    if (activeKey === "p3_actividades" || activeKey === "p4_aprender") {
      setLoadingGuidance(true);
      try {
        const response = await fetch("/api/orientacion-perfil-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: "no sé",
            validationOnly: true,
            questionKey: activeKey,
            activeQuestionText,
            respuestasDetalle,
            history: homeMessages.slice(-20).map(m => ({ role: m.role, content: m.fullText || m.content }))
          })
        });
        const result = await response.json();
        if (Array.isArray(result.data?.guidanceAreas) && result.data.guidanceAreas.length) {
          setInterestGuidance({
            areas: [...new Set<string>(result.data.guidanceAreas.filter((a: unknown): a is string => typeof a === "string" && hasUsefulPreference(a)))],
            selected: []
          });
        } else {
          const fallback = getContextualOptions(activeKey, respuestasDetalle.p1_carrera);
          setInterestGuidance({ areas: fallback, selected: [] });
        }
      } catch {
        const fallback = getContextualOptions(activeKey, respuestasDetalle.p1_carrera);
        setInterestGuidance({ areas: fallback, selected: [] });
      } finally {
        setLoadingGuidance(false);
        setShowHelpCard(true);
      }
    } else {
      setShowHelpCard(true);
    }
  };

  useEffect(() => {
    const viewport = window.visualViewport;
    const update = () => chatCardRef.current?.style.setProperty("--aprobot-viewport-height", (viewport?.height || window.innerHeight) + "px");
    update();
    viewport?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    return () => { viewport?.removeEventListener("resize", update); window.removeEventListener("resize", update); };
  }, [mainView]);
  const [selectionQuestionStep, setSelectionQuestionStep] = useState(currentQuestionStep);
  if (selectionQuestionStep !== currentQuestionStep) {
    setSelectionQuestionStep(currentQuestionStep);
    setChatSelection("");
    setSelectionFreeText("");
    setShowHelpCard(false);
    setInterestGuidance(null);
  }
  const [editingDetalleField, setEditingDetalleField] = useState<keyof RespuestasDetalleState | null>(null);
  const [editValue, setEditValue] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [editSuccessMsg, setEditSuccessMsg] = useState("");
  const [editErrorMsg, setEditErrorMsg] = useState("");
  const [anonymousCode, setAnonymousCode] = useState("");
  const [anonymousCodeCopied, setAnonymousCodeCopied] = useState(false);
  const [showAllSuggestions, setShowAllSuggestions] = useState(false);
  const homeChatEndRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const profileCompleted = Boolean(perfilId && profileSummary && !missingProfilePreferences(respuestasDetalle).length);
  const displayProfile = useMemo(() => presentStudentProfile(respuestasDetalle, profileSummary || form), [respuestasDetalle, profileSummary, form]);
  const [chatPanelWidth, setChatPanelWidth] = useState<number>(380);
  const [isResizingChat, setIsResizingChat] = useState<boolean>(false);
  const resizeStartXRef = useRef<number>(0);
  const resizeStartWidthRef = useRef<number>(380);
  const recommendationsWrapperRef = useRef<HTMLDivElement | null>(null);

  const handleResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    resizeStartXRef.current = e.clientX;
    resizeStartWidthRef.current = chatPanelWidth;
    setIsResizingChat(true);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = resizeStartXRef.current - moveEvent.clientX;
      const minWidth = 360;
      const maxPercentWidth = Math.floor(window.innerWidth * 0.65);
      const wrapperWidth = recommendationsWrapperRef.current?.clientWidth || window.innerWidth;
      const maxAvailableInWrapper = Math.max(minWidth, wrapperWidth - 340);
      const maxWidth = Math.min(maxPercentWidth, maxAvailableInWrapper);

      const calculatedWidth = Math.min(maxWidth, Math.max(minWidth, resizeStartWidthRef.current + deltaX));
      setChatPanelWidth(calculatedWidth);
    };

    const onMouseUp = () => {
      setIsResizingChat(false);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
  };

  useEffect(() => {
    const handleWindowResize = () => {
      setChatPanelWidth((currentWidth) => {
        const minWidth = 360;
        const maxPercentWidth = Math.floor(window.innerWidth * 0.65);
        const wrapperWidth = recommendationsWrapperRef.current?.clientWidth || window.innerWidth;
        const maxAvailableInWrapper = Math.max(minWidth, wrapperWidth - 340);
        const maxWidth = Math.min(maxPercentWidth, maxAvailableInWrapper);
        if (currentWidth > maxWidth) return maxWidth;
        if (currentWidth < minWidth) return minWidth;
        return currentWidth;
      });
    };
    window.addEventListener("resize", handleWindowResize);
    return () => window.removeEventListener("resize", handleWindowResize);
  }, []);

  useEffect(() => {
    const el = chatTextareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const maxHeight = 130; // Aproximadamente 5 líneas de texto
    const nextHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${Math.max(nextHeight, 42)}px`;
    el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [chatInput]);

  useEffect(() => {
    const stored = readStoredOrientation();
    queueMicrotask(async () => {
      if (stored) {
        setForm(stored.profile);
        setProfileSummary(stored.profile);
        const detalle = stored.respuestasDetalle || syncDetalleFromClassic(stored.profile);
        setRespuestasDetalle(detalle);
        if (typeof stored.currentQuestionStep === "number") {
          setCurrentQuestionStep(stored.currentQuestionStep);
        }
        setPerfilId(stored.perfilId);
        setCodigoParticipante(stored.codigoParticipante || "");
        if (stored.codigoRecuperacion) setCodigoRecuperacion(stored.codigoRecuperacion);
        setSessionId(stored.sessionId || "");
        if (stored.token) setOrientationToken(stored.token);
        setRecommendations(stored.recommendations);
        setRecommendationMessage(stored.recommendationMessage || "");
        setVisibleRecommendationIndex(Math.min(Math.max(stored.visibleRecommendationIndex || 0, 0), Math.max(stored.recommendations.length - 1, 0)));
        setSelectedCourse(stored.recommendations.find((course) => course.id === stored.selectedCourseId) || null);

        let restoredMessages = Array.isArray(stored.homeMessages) && stored.homeMessages.length > 0
          ? stored.homeMessages
          : [{ role: "assistant" as const, content: "Tu perfil académico está registrado. Puedes revisar tus recomendaciones personalizadas." }];

        // Sincronización segura de mensajes de consulta desde PostgreSQL sin sobreescribir la conversación de orientación
        if (stored.sessionId && stored.token) {
          try {
            const res = await fetch(`/api/orientacion-chat?sessionId=${stored.sessionId}`, {
              headers: { "x-orientation-token": stored.token },
            });
            const chatRes = await res.json();
            if (res.ok && chatRes.success && Array.isArray(chatRes.data?.messages) && chatRes.data.messages.length > 0) {
              const serverMessages: ChatMessage[] = chatRes.data.messages.map((m: { role: "user" | "assistant"; content: string }) => ({
                role: m.role,
                content: m.content,
                fullText: m.content,
              }));
              setChatMessages(serverMessages);
              const profileEndIdx = serverMessages.findIndex((m) =>
                m.role === "assistant" && m.content.includes("Ya tengo toda la información de tu perfil")
              );
              if (profileEndIdx !== -1 && profileEndIdx < serverMessages.length - 1) {
                setConsultationMessages(serverMessages.slice(profileEndIdx + 1));
              } else {
                setConsultationMessages([]);
              }
              // Si no había mensajes de orientación guardados en caché local, usar los del servidor
              if (!Array.isArray(stored.homeMessages) || stored.homeMessages.length === 0) {
                restoredMessages = profileEndIdx !== -1 ? serverMessages.slice(0, profileEndIdx + 1) : serverMessages;
              }
              if (chatRes.token) setOrientationToken(chatRes.token);
            } else if (chatRes.expired) {
              // Si la sesión expiró por 24 horas de inactividad, notificar y reiniciar
              try { window.localStorage.removeItem(ORIENTATION_STORAGE_KEY); } catch {}
              setForm(emptyForm);
              setRespuestasDetalle(emptyRespuestasDetalle);
              setCurrentQuestionStep(1);
              setProfileSummary(null);
              setPerfilId("");
              setSessionId("");
              setOrientationToken("");
              setHomeMessages(initialHomeMessages);
              setMainView("inicio");
              setStorageReady(true);
              return;
            }
          } catch {
            // Continuar con caché local si hay caída de red
          }
        }

        restoredMessages.forEach((message, index) => {
          const textToType = message.fullText || message.content;
          animatedIdsSet.add(`home-msg-${index}-${textToType.slice(0, 24)}`);
        });
        setHomeMessages(restoredMessages);
        setMainView(["inicio", "perfil", "recomendaciones", "catalogo"].includes(stored.mainView)
          ? stored.mainView
          : "recomendaciones");
      }
      setStorageReady(true);
    });
  }, [animatedIdsSet]);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const storedCode = window.localStorage.getItem(ANONYMOUS_CODE_KEY);
        if (storedCode && /^AP-[A-Z0-9]{8}$/i.test(storedCode)) {
          setAnonymousCode(storedCode);
          return;
        }
        const newCode = generateAnonymousCode();
        window.localStorage.setItem(ANONYMOUS_CODE_KEY, newCode);
        setAnonymousCode(newCode);
      } catch {
        setAnonymousCode(generateAnonymousCode());
      }
    });
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    try {
      if (!profileCompleted || !profileSummary) {
        window.localStorage.removeItem(ORIENTATION_STORAGE_KEY);
        return;
      }
      const stored: StoredOrientation = {
        version: 1,
        profile: profileSummary,
        respuestasDetalle,
        currentQuestionStep,
        perfilId,
        codigoParticipante,
        codigoRecuperacion,
        sessionId,
        token: orientationToken,
        recommendations,
        recommendationMessage,
        visibleRecommendationIndex,
        selectedCourseId: selectedCourse?.id || null,
        mainView,
        homeMessages,
      };
      window.localStorage.setItem(ORIENTATION_STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // La sesión actual sigue funcionando si el navegador bloquea el almacenamiento.
    }
  }, [storageReady, profileCompleted, profileSummary, respuestasDetalle, currentQuestionStep, perfilId, codigoParticipante, codigoRecuperacion, sessionId, orientationToken, recommendations, recommendationMessage, visibleRecommendationIndex, selectedCourse, mainView, homeMessages]);

  const filteredCareers = useMemo(() => {
    const q = careerSearchQuery.toLowerCase().trim();
    if (!q) return LISTA_CARRERAS;
    return LISTA_CARRERAS.filter((c) => c.toLowerCase().includes(q));
  }, [careerSearchQuery]);

  const totalQuestionSteps = useMemo(() => {
    if (
      respuestasDetalle.p4_aprender &&
      !hasConcreteLearningInterest(respuestasDetalle.p4_aprender, respuestasDetalle.p3_actividades)
    ) {
      return 6;
    }
    return 7;
  }, [respuestasDetalle.p4_aprender, respuestasDetalle.p3_actividades]);

  const currentStep = useMemo(() => {
    if (!form.carrera_especialidad) return 0;
    if (!form.nivel_academico) return 1;
    if (!form.intereses) return 2;
    if (!form.objetivos_aprendizaje) return 3;
    return 4;
  }, [form]);

  const orientationProgress = useMemo(() => {
    if (profileCompleted) return 100;
    const answeredCount = [
      respuestasDetalle.p1_carrera,
      respuestasDetalle.p2_etapa,
      hasUsefulPreference(respuestasDetalle.p3_actividades) ? respuestasDetalle.p3_actividades : "",
      hasUsefulPreference(respuestasDetalle.p4_aprender) ? respuestasDetalle.p4_aprender : "",
      respuestasDetalle.p5_motivo,
      respuestasDetalle.p6_situacion,
      respuestasDetalle.p7_experiencia,
    ].filter((value) => Boolean(value && value.trim().length > 0)).length;

    return Math.min(missingProfilePreferences(respuestasDetalle).length ? 99 : 100, Math.round((answeredCount / totalQuestionSteps) * 100));
  }, [respuestasDetalle, profileCompleted, totalQuestionSteps]);

  const progressCircumference = 2 * Math.PI * 44;
  const progressOffset = progressCircumference * (1 - orientationProgress / 100);

  const progressColor = useMemo(() => {
    if (orientationProgress >= 100) return "#16a34a"; // Verde (Completado - 100%)
    if (orientationProgress >= 75) return "#eab308";  // Amarillo (75%)
    if (orientationProgress >= 50) return "#f97316";  // Naranja (50%)
    return "#dc2626";                                 // Rojo (25% o menos)
  }, [orientationProgress]);

  const filteredCatalogCourses = useMemo(() => {
    return catalogCourses.filter((course) => {
      if (catalogArea !== "todas") {
        const text = `${course.titulo} ${course.descripcion || ""}`.toLowerCase();
        if (catalogArea === "marketing" && !text.includes("marketing") && !text.includes("digital")) return false;
        if (catalogArea === "turismo" && !text.includes("turismo") && !text.includes("hospitalidad") && !text.includes("turista") && !text.includes("servicio")) return false;
        if (catalogArea === "operaciones" && !text.includes("operación") && !text.includes("operacion") && !text.includes("agencia") && !text.includes("paquete") && !text.includes("viaje")) return false;
        if (catalogArea === "tendencias" && !text.includes("tendencia") && !text.includes("innovación") && !text.includes("innovacion") && !text.includes("experiencia")) return false;
      }
      return true;
    });
  }, [catalogCourses, catalogArea]);

  const composerPlaceholder = useMemo(() => {
    if (submitting) return "Analizando información con APROBOT...";
    if (currentStep === 0) return "Escribe tu área de formación o especialidad...";
    if (currentStep === 1) return "Escribe tu nivel de formación (ej. Estudiante, Egresado)...";
    if (currentStep === 2) return "Escribe los temas o áreas que deseas fortalecer...";
    if (currentStep === 3) return "Describe tus objetivos con la capacitación...";
    return "Escribe tu mensaje...";
  }, [submitting, currentStep]);

  useEffect(() => {
    if (consultationOpen && (consultationMessages.length > 0 || chatLoading)) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [consultationMessages, chatLoading, consultationOpen]);

  useEffect(() => {
    if (mainView === "inicio") {
      const panel = document.querySelector(".conversation-panel");
      if (panel) {
        panel.scrollTop = panel.scrollHeight;
      }
      setTimeout(() => {
        homeChatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
      }, 50);
    } else {
      const panel = document.querySelector(".conversation-panel");
      if (panel) panel.scrollTop = 0;
      window.scrollTo(0, 0);
    }
  }, [mainView]);

  useEffect(() => {
    if (consultationOpen && mainView === "recomendaciones") {
      document.getElementById("consultation-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
      document.getElementById("consultation-input")?.focus({ preventScroll: true });
    }
  }, [consultationOpen, mainView]);

  useEffect(() => {
    if (mainView === "inicio") {
      homeChatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [homeMessages, submitting, currentQuestionStep, mainView]);

  useEffect(() => {
    let active = true;
    if (catalogCourses.length === 0) {
      fetch("/api/capacitaciones")
        .then((res) => res.json())
        .then((data) => {
          if (!active) return;
          if (data.success && Array.isArray(data.data)) {
            setCatalogCourses(data.data);
          } else {
            setCatalogError(data.error || "No se pudieron cargar las capacitaciones disponibles.");
          }
        })
        .catch(() => {
          if (active) {
            setCatalogError("Error de conexión al cargar las capacitaciones.");
          }
        })
        .finally(() => {
          if (active) {
            setCatalogLoading(false);
          }
        });
    }
    return () => {
      active = false;
    };
  }, [catalogCourses.length]);

  const registerProfile = async (
    profile: FormState,
    detalle?: RespuestasDetalleState
  ) => {
    const activeDetalle = detalle || respuestasDetalle;
    const response = await fetch("/api/perfiles-estudiantes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...profile,
        consentimiento: true,
        respuestas_detalle: activeDetalle,
        codigoAnonimo: anonymousCode,
      }),
    });
    const data = await response.json();

    const profileKeys = ["p1_carrera", "p2_etapa", "p3_actividades", "p4_aprender", "p5_motivo", "p6_situacion", "p7_experiencia"];
    if (profileKeys.includes(data.invalidQuestion)) {
      setCurrentQuestionStep(profileKeys.indexOf(data.invalidQuestion) + 1);
      setRespuestasDetalle(prev => ({ ...prev, [data.invalidQuestion]: "" }));
      setHomeMessages(prev => [...prev, { role: "assistant", content: data.error }]);
      return;
    }
    if (data.orientationFinalized === true) {
      setOrientationFinished(true);
      setHomeMessages(prev => [...prev, { role: "assistant", content: data.assistantMessage || data.error }]);
      return;
    }
    if (!response.ok) {
      throw new Error(data.error || "No se pudo registrar la ficha.");
    }

    const nextRecommendations = Array.isArray(data.recommendations?.recommendations)
      ? data.recommendations.recommendations
      : [];
    setProfileSummary(profile);
    setRespuestasDetalle(activeDetalle);
    setPerfilId(data.data?.id || "");
    setCodigoParticipante(data.data?.codigo_participante || "");
    const savedCode = data.codigo_recuperacion || data.data?.codigo_recuperacion || anonymousCode;
    setCodigoRecuperacion(savedCode);
    if (savedCode) {
      setAnonymousCode(savedCode);
      try { window.localStorage.setItem(ANONYMOUS_CODE_KEY, savedCode); } catch {}
    }
    setSessionId(data.recommendations?.sessionId || "");
    if (data.token) setOrientationToken(data.token);
    setRecommendations(nextRecommendations);
    setVisibleRecommendationIndex(0);
    setRecommendationMessage(data.recommendations?.message || "");
    setChatMessages([]);
    setSelectedCourse(null);
    setConsultationOpen(false);
    setMainView("recomendaciones");
  };

  const finishAndRegister = async (
    profileToSave: FormState,
    detalleToSave: RespuestasDetalleState
  ) => {
    if (missingProfilePreferences(detalleToSave).length) {
      setProfileIncomplete(true);
      setSubmitting(false);
      setHomeMessages(prev => [...prev.filter(message => !(message.role === "assistant" && ((message.fullText || message.content).includes("Estoy analizando las capacitaciones") || (message.fullText || message.content).toLocaleLowerCase().includes("estoy buscando las capacitaciones")))), { role: "assistant", content: INCOMPLETE_PROFILE_MESSAGE, fullText: INCOMPLETE_PROFILE_MESSAGE, isTyping: false }]);
      return;
    }
    setSubmitting(true);
    try {
      await registerProfile(profileToSave, detalleToSave);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al registrar el perfil";
      setHomeMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Hubo un inconveniente al procesar tus respuestas (${msg}). Por favor intenta nuevamente.`,
          fullText: `Hubo un inconveniente al procesar tus respuestas (${msg}). Por favor intenta nuevamente.`,
          isTyping: false,
        },
      ]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAnswerQuestion = async (
    key: keyof RespuestasDetalleState,
    answerText: string,
    guidedAreas?: string[]
  ) => {
    if (submitting || orientationFinished) return;
    const cleanAnswer = answerText.trim();
    if (!cleanAnswer) return;

    let acceptedAnswer = cleanAnswer;
    let conversationPlan: { inferredAnswers?: unknown; nextQuestionKey?: unknown; nextQuestion?: unknown; useOptions?: unknown; options?: unknown } | null = null;
    const userMsg: ChatMessage = { role: "user", content: cleanAnswer };
    const isRetry = retryAnswerRef.current?.key === key && retryAnswerRef.current?.answer === cleanAnswer;
    const newHistory = isRetry ? homeMessages : [...homeMessages, userMsg];
    retryAnswerRef.current = null;
    setHomeMessages(newHistory);
    setCurrentFreeText("");
    setSelectionFreeText("");

    {
      setSubmitting(true);
      try {
        if (guidedAreas === undefined) guidanceResponseRef.current = cleanAnswer;
        const response = await fetch("/api/orientacion-perfil-chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: cleanAnswer, profile: key === "p1_carrera" ? {} : form, validationOnly: true, questionKey: key, activeQuestionText, pendingCareerKind: key === "p1_carrera" ? pendingCareerKind : undefined, respuestasDetalle: { ...respuestasDetalle, guidanceResponse: guidanceResponseRef.current }, guidedAreas, history: homeMessages.slice(-20).map(message => ({ role: message.role, content: message.fullText || message.content })), pendingCareer: key === "p1_carrera" ? pendingCareer : undefined }) });
        const result = await response.json();
        if (!response.ok) throw new Error("No se pudo verificar la orientación. Intenta nuevamente.");
        if (Array.isArray(result.data?.guidanceAreas)) {
          if (key === "p3_actividades" || key === "p4_aprender") {
            setInterestGuidance({ areas: [...new Set<string>(result.data.guidanceAreas.filter((area: unknown): area is string => typeof area === "string" && hasUsefulPreference(area)))], selected: [] });
          } else {
            setStepCustomOptions(prev => ({ ...prev, [key]: result.data.guidanceAreas }));
          }
          setShowHelpCard(true);
          return;
        }
        if (result.data?.assistantMessage) {
          if (key === "p1_carrera") {
            setPendingCareer(result.data.pendingCareer || (result.data.orientationFinalized ? undefined : pendingCareer));
            setPendingCareerKind(result.data.pendingCareerKind || pendingCareerKind);
          }
          if (result.data.profilePending === true) setProfileIncomplete(true);
          if (typeof result.data.assistantMessage === "string" && result.data.assistantMessage.includes("¿") && !result.data.orientationFinalized) setQuestionTexts(prev => ({ ...prev, [key]: result.data.assistantMessage }));
          setHomeMessages(prev => [...prev, { role: "assistant", content: result.data.assistantMessage }]);
          setOrientationFinished(result.data.orientationFinalized === true);
          setCurrentFreeText("");
          return;
        }
        if (result.data?.validationApproved !== true || result.data?.compatible !== true || result.data?.orientationFinalized !== false) {
          throw new Error("Validación incompleta: no avanzar sin aprobación explícita del servidor");
        }
        conversationPlan = result.data;
        if (key === "p1_carrera") { setPendingCareer(undefined); setPendingCareerKind(undefined); }
        acceptedAnswer = typeof result.data.normalizedAnswer === "string" ? result.data.normalizedAnswer : cleanAnswer;
        // Never commit an unresolved interest, even if an unexpected API response approves it.
        if ((key === "p3_actividades" || key === "p4_aprender") && !hasUsefulPreference(acceptedAnswer)) {
          setInterestGuidance(prev => prev || { areas: [], selected: [] });
          setShowHelpCard(true);
          return;
        }
        setInterestGuidance(null);
        setShowHelpCard(false);
      } catch {
        retryAnswerRef.current = { key, answer: cleanAnswer };
        if (["p2_etapa", "p5_motivo", "p7_experiencia"].includes(key)) { setSelectionFreeText(cleanAnswer); setChatSelection(""); }
        else setCurrentFreeText(cleanAnswer);
        setHomeMessages(prev => [...prev, { role: "assistant", content: "No se pudo verificar la orientación. Intenta nuevamente." }]);
        return;
      } finally { setSubmitting(false); }
    }

    const currentAnswers = { ...respuestasDetalle, [key]: acceptedAnswer };
    const rawInferences = conversationPlan?.inferredAnswers && typeof conversationPlan.inferredAnswers === "object"
      ? Object.fromEntries(Object.entries(conversationPlan.inferredAnswers).map(([field, quote]) => [field, { quote, valid: true }])) : {};
    const evidence = [acceptedAnswer, ...Object.values(respuestasDetalle).filter((value): value is string => typeof value === "string"), ...homeMessages.filter(message => message.role === "user").map(message => message.content)];
    const inferredAnswers = groundedProfileAnswers(rawInferences, currentAnswers, evidence);
    const nextDetalle: RespuestasDetalleState = { ...currentAnswers, ...inferredAnswers };
    setRespuestasDetalle(nextDetalle);
    const updatedForm: FormState = { ...form, ...syncClassicFromDetalle(nextDetalle) };
    setForm(updatedForm);
    setCurrentFreeText("");
    setSelectionFreeText("");
    setChatSelection("");
    setShowHelpCard(false);
    setInterestGuidance(null);
    const nextKey = remainingProfileQuestions(nextDetalle)[0];
    if (nextKey) {
      const proposed = conversationPlan?.nextQuestion;
      const question = conversationPlan?.nextQuestionKey === nextKey && isClearProfileQuestion(proposed) ? proposed : fallbackProfileQuestion(nextKey, nextDetalle);
      setQuestionTexts(prev => ({ ...prev, [nextKey]: question }));
      if (Array.isArray(conversationPlan?.options) && conversationPlan.options.length >= 3) {
        setStepCustomOptions(prev => ({ ...prev, [nextKey]: (conversationPlan?.options as unknown[]).filter((opt): opt is string => typeof opt === "string") }));
      }
      setUseStageOptions(nextKey === "p2_etapa");
      setCurrentQuestionStep(CONVERSATION_KEYS.indexOf(nextKey) + 1);
      setHomeMessages([...newHistory, { role: "assistant", content: "", fullText: question, isTyping: true }]);
      return;
    }
    setHomeMessages([...newHistory, { role: "assistant", content: "", fullText: "Estoy analizando las capacitaciones de APROTURA más adecuadas para ti...", isTyping: true }]);
    await finishAndRegister(updatedForm, nextDetalle);
  };

  const handlePreviousQuestion = () => {
    if (currentQuestionStep <= 1 || submitting) return;
    const prevStep = currentQuestionStep - 1;
    setCurrentQuestionStep(prevStep);

    if (prevStep === 3) {
      setCurrentFreeText(respuestasDetalle.p3_actividades || "");
    } else if (prevStep === 4) {
      setCurrentFreeText(respuestasDetalle.p4_aprender || "");
    } else if (prevStep === 6) {
      setCurrentFreeText(respuestasDetalle.p6_situacion || "");
    }
  };

  const startEditingDetalle = (
    field: keyof RespuestasDetalleState,
    initialVal: string
  ) => {
    setEditingDetalleField(field);
    const cleanInitial =
      initialVal === "No especificado" ||
      initialVal === "No especificado en perfil anterior" ||
      initialVal === "No se requirió o no especificado" ||
      initialVal.startsWith("No requerida")
        ? ""
        : initialVal;
    setEditValue(cleanInitial);
    setEditErrorMsg("");
    setEditSuccessMsg("");
  };

  const cancelEditingDetalle = () => {
    setEditingDetalleField(null);
    setEditValue("");
    setEditErrorMsg("");
  };

  const handleSaveDetalleField = async (field: keyof RespuestasDetalleState) => {
    if (savingEdit) return;
    const val = editValue.trim();
    if (!val) {
      setEditErrorMsg("El campo no puede quedar vacío.");
      return;
    }

    const currentDetalle: RespuestasDetalleState = {
      ...respuestasDetalle,
      [field]: val,
    };
    const classicSync = syncClassicFromDetalle(currentDetalle);
    const updatedProfile: FormState = {
      ...form,
      ...classicSync,
      consentimiento: true,
    };

    setSavingEdit(true);
    setEditErrorMsg("");
    setEditSuccessMsg("");

    try {
      const response = await fetch("/api/perfiles-estudiantes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: perfilId,
          codigo_participante: codigoParticipante,
          fieldKey: field,
          fieldValue: val,
          respuestas_detalle: currentDetalle,
          ...classicSync,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "No se pudo actualizar el campo.");
      }

      setRespuestasDetalle(currentDetalle);
      setForm(updatedProfile);
      setProfileSummary(updatedProfile);
      if (data.data?.id) setPerfilId(data.data.id);
      if (data.data?.codigo_participante) setCodigoParticipante(data.data.codigo_participante);

      const nextRecs = Array.isArray(data.recommendations?.recommendations)
        ? data.recommendations.recommendations
        : [];
      setRecommendations(nextRecs);
      setSessionId(data.recommendations?.sessionId || "");
      if (data.token) setOrientationToken(data.token);
      setRecommendationMessage(data.recommendations?.message || "");
      setVisibleRecommendationIndex(0);
      setChatMessages([]);
      setSelectedCourse(null);
      setConsultationOpen(false);

      setEditingDetalleField(null);
      setEditSuccessMsg("Respuesta actualizada y recomendaciones recalculadas automáticamente.");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error al guardar los cambios";
      setEditErrorMsg(message);
    } finally {
      setSavingEdit(false);
    }
  };

  const startEditing = (field: "carrera" | "nivel" | "intereses" | "objetivos", initialVal: string) => {
    setEditingField(field);
    setEditValue(initialVal);
    setEditErrorMsg("");
    setEditSuccessMsg("");
  };

  const cancelEditing = () => {
    setEditingField(null);
    setEditValue("");
    setEditErrorMsg("");
  };

  const handleSaveField = async (field: "carrera" | "nivel" | "intereses" | "objetivos") => {
    if (savingEdit) return;
    const val = editValue.trim();
    if (!val) {
      setEditErrorMsg("El campo no puede quedar vacío");
      return;
    }

    const currentProfile: FormState = {
      carrera_especialidad: profileSummary?.carrera_especialidad || form.carrera_especialidad,
      nivel_academico: profileSummary?.nivel_academico || form.nivel_academico,
      intereses: profileSummary?.intereses || form.intereses,
      objetivos_aprendizaje: profileSummary?.objetivos_aprendizaje || form.objetivos_aprendizaje,
      consentimiento: true,
    };

    if (field === "carrera") currentProfile.carrera_especialidad = val;
    if (field === "nivel") currentProfile.nivel_academico = val;
    if (field === "intereses") currentProfile.intereses = val;
    if (field === "objetivos") currentProfile.objetivos_aprendizaje = val;

    setSavingEdit(true);
    setEditErrorMsg("");
    setEditSuccessMsg("");

    try {
      const response = await fetch("/api/perfiles-estudiantes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: perfilId,
          codigo_participante: codigoParticipante,
          ...currentProfile,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "No se pudo actualizar el campo.");
      }

      setForm(currentProfile);
      setProfileSummary(currentProfile);
      if (data.data?.id) setPerfilId(data.data.id);
      if (data.data?.codigo_participante) setCodigoParticipante(data.data.codigo_participante);

      const nextRecs = Array.isArray(data.recommendations?.recommendations)
        ? data.recommendations.recommendations
        : [];
      setRecommendations(nextRecs);
      setSessionId(data.recommendations?.sessionId || "");
      if (data.token) setOrientationToken(data.token);
      setRecommendationMessage(data.recommendations?.message || "");
      setVisibleRecommendationIndex(0);
      setChatMessages([]);
      setSelectedCourse(null);
      setConsultationOpen(false);

      setEditingField(null);
      setEditSuccessMsg("Campo corregido y recomendaciones recalculadas automáticamente.");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error al guardar los cambios";
      setEditErrorMsg(message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleHomeSubmit = async (event?: React.SyntheticEvent) => {
    event?.preventDefault();
    if (profileCompleted) {
      setMainView("recomendaciones");
      return;
    }
    const text = homeInput.trim();
    if (!text || submitting) return;

    setHomeInput("");
    const userMsg: ChatMessage = { role: "user", content: text };
    const updatedMessages = [...homeMessages, userMsg];
    setHomeMessages(updatedMessages);
    setSubmitting(true);

    try {
      const response = await fetch("/api/orientacion-perfil-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          profile: form,
          history: updatedMessages,
          codigoAnonimo: anonymousCode,
          sessionId,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "No se pudo continuar la orientación.");
      }

      if (data.data?.sessionId) setSessionId(data.data.sessionId);
      if (data.data?.perfilId) setPerfilId(data.data.perfilId);
      if (data.data?.codigoParticipante) setCodigoParticipante(data.data.codigoParticipante);
      if (data.data?.codigoRecuperacion) {
        setCodigoRecuperacion(data.data.codigoRecuperacion);
        setAnonymousCode(data.data.codigoRecuperacion);
        try { window.localStorage.setItem(ANONYMOUS_CODE_KEY, data.data.codigoRecuperacion); } catch {}
      }
      if (data.token) setOrientationToken(data.token);

      const nextProfile: FormState = {
        carrera_especialidad: data.data?.profile?.carrera_especialidad || form.carrera_especialidad,
        nivel_academico: data.data?.profile?.nivel_academico || form.nivel_academico,
        intereses: data.data?.profile?.intereses || form.intereses,
        objetivos_aprendizaje: data.data?.profile?.objetivos_aprendizaje || form.objetivos_aprendizaje,
        consentimiento: data.data?.readyToRegister === true,
      };
      const assistantMessage = data.data?.assistantMessage || "Continúa completando tu perfil.";
      setForm(nextProfile);
      setHomeMessages([
        ...updatedMessages,
        {
          role: "assistant",
          content: "",
          fullText: assistantMessage,
          isTyping: true,
        },
      ]);

      if (data.data?.readyToRegister === true && data.data?.compatible !== false) {
        await registerProfile(nextProfile);
      }
    } catch {
      let helpfulFallback = "No logré entender tu carrera o área de formación, ¿podrías indicarla de otra forma? Por ejemplo: Turismo y Hotelería.";
      if (form.carrera_especialidad && !form.nivel_academico) {
        helpfulFallback = "¿Cuál es tu nivel académico actual? Por ejemplo: Estudiante, Egresado o Profesional.";
      } else if (form.carrera_especialidad && form.nivel_academico && !form.intereses) {
        helpfulFallback = "¿Qué temas o áreas te gustaría aprender o fortalecer? Por ejemplo: Atención al turista, gestión de servicios turísticos o marketing turístico.";
      } else if (form.carrera_especialidad && form.nivel_academico && form.intereses && !form.objetivos_aprendizaje) {
        helpfulFallback = "¿Qué objetivos deseas lograr con esta capacitación? Por ejemplo: Adquirir nuevos conocimientos para mejorar mi desempeño laboral.";
      }
      setHomeMessages([
        ...updatedMessages,
        {
          role: "assistant",
          content: "",
          fullText: helpfulFallback,
          isTyping: true,
        },
      ]);
    } finally {
      setSubmitting(false);
    }
  };

  const handleChatSubmit = async (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const message = chatInput.trim();
    if (!message || !sessionId || chatLoading) return;

    setChatInput("");
    setChatError("");
    setChatLoading(true);
    const userMessageItem: ChatMessage = { role: "user", content: message };
    setConsultationMessages((current) => [...current, userMessageItem]);
    setChatMessages((current) => [...current, userMessageItem]);

    try {
      const response = await fetch("/api/orientacion-chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(orientationToken ? { Authorization: `Bearer ${orientationToken}` } : {}),
        },
        body: JSON.stringify({ sessionId, message, token: orientationToken }),
      });
      const data = await response.json();
      if (!response.ok) {
        setChatError(data.error || "No se pudo preparar la respuesta.");
        return;
      }
      if (data.token) {
        setOrientationToken(data.token);
      }
      const replyText = cleanMarkdown(data.data?.message || "");
      const assistantMessageItem: ChatMessage = {
        role: "assistant",
        content: replyText,
        fullText: replyText,
        sources: Array.isArray(data.data?.sources) ? data.data.sources : [],
        isTyping: false,
      };
      setConsultationMessages((current) => [...current, assistantMessageItem]);
      setChatMessages((current) => [...current, assistantMessageItem]);
    } catch {
      setChatError("Error de conexión al consultar el chatbot.");
    } finally {
      setChatLoading(false);
    }
  };

  const handleChatKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!chatLoading && chatInput.trim()) {
        handleChatSubmit();
      }
    }
  };

  const resetAll = () => {
    setInterestGuidance(null);
    guidanceResponseRef.current = "";
    retryAnswerRef.current = null;
    setPendingCareer(undefined);
    setPendingCareerKind(undefined);
    setQuestionTexts({});
    setStepCustomOptions({});
    setUseStageOptions(false);
    setProfileIncomplete(false);
    setOrientationFinished(false);
    try {
      window.localStorage.removeItem(ORIENTATION_STORAGE_KEY);
    } catch {
      // La sesión en memoria también se limpia cuando el almacenamiento no está disponible.
    }
    setForm(emptyForm);
    setRespuestasDetalle(emptyRespuestasDetalle);
    setCurrentQuestionStep(1);
    setCurrentFreeText("");
    setCareerSearchQuery("");
    setShowCustomCareerInput(false);
    setCustomCareer("");
    setShowCustomMotivoInput(false);
    setCustomMotivo("");
    setEditingDetalleField(null);
    setProfileSummary(null);
    setPerfilId("");
    setEditingField(null);
    setEditValue("");
    setSavingEdit(false);
    setEditSuccessMsg("");
    setEditErrorMsg("");
    animatedIdsSet.clear();
    setHomeMessages(initialHomeMessages);
    setHomeInput("");
    setSubmitting(false);
    setCodigoParticipante("");
    setSessionId("");
    setOrientationToken("");
    const freshCode = generateAnonymousCode();
    setAnonymousCode(freshCode);
    setCodigoRecuperacion(freshCode);
    try {
      window.localStorage.setItem(ANONYMOUS_CODE_KEY, freshCode);
    } catch {}
    setRecommendations([]);
    setVisibleRecommendationIndex(0);
    setRecommendationMessage("");
    setChatMessages([]);
    setConsultationMessages([]);
    setChatInput("");
    setChatLoading(false);
    setChatError("");
    setSelectedCourse(null);
    setConsultationOpen(false);
    setMainView("inicio");
    setProfileOpen(false);
    setMobileMenuOpen(false);
  };

  const modifyProfile = () => {
    if (profileSummary) setForm(profileSummary);
    setConsultationOpen(false);
    setMainView("perfil");
    setProfileOpen(false);
  };

  const askSuggested = (question: string) => {
    setChatInput(question);
    setConsultationOpen(true);
    setMainView("recomendaciones");
    setTimeout(() => {
      document.getElementById("consultation-input")?.focus();
    }, 100);
  };

  const askAboutCourse = (course: Recommendation) => {
    setChatInput(`Explícame por qué me recomiendas ${course.titulo}`);
    setConsultationOpen(true);
    setMainView("recomendaciones");
    setTimeout(() => {
      document.getElementById("consultation-input")?.focus();
    }, 100);
  };

  const selectCourse = (course: Recommendation) => {
    setSelectedCourse(course);
    setMainView("recomendaciones");
  };

  const copyAnonymousCode = async () => {
    const codeToCopy = anonymousCode || codigoRecuperacion;
    if (!codeToCopy) return;
    try {
      await navigator.clipboard.writeText(codeToCopy);
      setAnonymousCodeCopied(true);
      window.setTimeout(() => setAnonymousCodeCopied(false), 1800);
    } catch {
      setAnonymousCodeCopied(false);
    }
  };

  const handleRecoverSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoverInputCode.trim() || recoverLoading) return;
    setRecoverLoading(true);
    setRecoverError("");
    try {
      const res = await fetch("/api/orientacion-chat/recuperar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codigoRecuperacion: recoverInputCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setRecoverError(data.error || "No se pudo recuperar la sesión con el código ingresado.");
        return;
      }
      const { token, perfilId: pId, sessionId: sId, codigoParticipante: cPart, codigoRecuperacion: cRec, profile: pProfile, recommendations: pRecs, messages } = data.data;
      setPerfilId(pId);
      setCodigoParticipante(cPart);
      if (cRec) {
        setCodigoRecuperacion(cRec);
        setAnonymousCode(cRec);
        try { window.localStorage.setItem(ANONYMOUS_CODE_KEY, cRec); } catch {}
      }
      setSessionId(sId);
      setOrientationToken(data.token || token);

      const restoredDetalle = pProfile?.respuestas_detalle && Object.keys(pProfile.respuestas_detalle).length > 0
        ? pProfile.respuestas_detalle
        : syncDetalleFromClassic(pProfile || {});
      setRespuestasDetalle(restoredDetalle);

      const restoredForm: FormState = {
        carrera_especialidad: pProfile?.carrera_especialidad || "",
        nivel_academico: pProfile?.nivel_academico || "",
        intereses: pProfile?.intereses || "",
        objetivos_aprendizaje: pProfile?.objetivos_aprendizaje || "",
        consentimiento: Boolean(pProfile?.consentimiento),
      };
      setForm(restoredForm);

      const hasRecommendations = Array.isArray(pRecs) && pRecs.length > 0;
      const isFullProfile = Boolean(
        restoredForm.carrera_especialidad &&
        restoredForm.nivel_academico &&
        restoredForm.intereses &&
        restoredForm.objetivos_aprendizaje &&
        hasRecommendations
      );

      if (hasRecommendations) {
        setRecommendations(pRecs);
      }

      if (Array.isArray(messages) && messages.length > 0) {
        const formatted: ChatMessage[] = messages.map((m: { role: "user" | "assistant"; content: string }) => ({
          role: m.role,
          content: m.content,
          fullText: m.content,
        }));
        setChatMessages(formatted);
        const profileEndIdx = formatted.findIndex((m) =>
          m.role === "assistant" && (
            m.content.includes("Ya tengo toda la información de tu perfil") ||
            m.content.includes("Hemos completado el registro de tu perfil") ||
            m.content.includes("analizando las capacitaciones") ||
            m.content.includes("buscando las capacitaciones")
          )
        );

        // Si hay una sesión contaminada o mezclada con más de 18 mensajes o múltiples repeticiones
        const userMessages = formatted.filter(m => m.role === "user");
        const isHistoryContaminated = formatted.length > 20 && userMessages.length > 10;

        if (profileEndIdx !== -1) {
          const orientationSlice = formatted.slice(0, profileEndIdx + 1);
          setHomeMessages(orientationSlice);
          setConsultationMessages(formatted.slice(profileEndIdx + 1));
        } else if (!isHistoryContaminated) {
          setHomeMessages(formatted);
          setConsultationMessages([]);
        } else {
          // Historial previo mezclado que no puede reconstruirse con seguridad
          setHomeMessages([
            {
              role: "assistant",
              content: "Tu perfil académico y recomendaciones fueron recuperados exitosamente. El historial de chat previo contenía múltiples conversaciones anteriores mezcladas en el servidor, por lo que tus respuestas oficiales se conservan íntegras en tu perfil.",
              fullText: "Tu perfil académico y recomendaciones fueron recuperados exitosamente. El historial de chat previo contenía múltiples conversaciones anteriores mezcladas en el servidor, por lo que tus respuestas oficiales se conservan íntegras en tu perfil.",
            }
          ]);
          setConsultationMessages(formatted);
        }
      }

      setRecoverModalOpen(false);
      setRecoverInputCode("");

      if (isFullProfile) {
        setProfileSummary(restoredForm);
        setMainView("recomendaciones");
      } else {
        setProfileSummary(null);
        setMainView("inicio");
      }
    } catch {
      setRecoverError("Error de conexión al intentar recuperar la sesión.");
    } finally {
      setRecoverLoading(false);
    }
  };

  const sidebar = (
    <aside className="orientation-sidebar" aria-label="Navegación del portal">
      <div className="sidebar-nav-header">
        <span className="sidebar-nav-title">Navegación</span>
      </div>
      <nav className="side-nav">
        <button type="button" className={mainView === "inicio" ? "active" : ""} onClick={() => setMainView("inicio")}>
          <Icon name="grid" />
          <span>Inicio</span>
        </button>
        <button type="button" className={mainView === "perfil" ? "active" : ""} onClick={() => setMainView("perfil")}>
          <Icon name="profile" />
          <span>Perfil del estudiante</span>
        </button>
        <button type="button" className={mainView === "recomendaciones" ? "active" : ""} onClick={() => setMainView("recomendaciones")}>
          <Icon name="list" />
          <span>Recomendaciones</span>
        </button>
        <button type="button" className={mainView === "catalogo" ? "active" : ""} onClick={() => setMainView("catalogo")}>
          <Icon name="bookmark" />
          <span>Capacitaciones disponibles</span>
        </button>
      </nav>
      <div className="anonymous-user-card">
        <div className="anonymous-user-icon"><Icon name="profile" /></div>
        <div className="anonymous-user-info">
          <span>Usuario anónimo</span>
          <strong>{anonymousCode || codigoRecuperacion || "AP-K7M29R4P"}</strong>
        </div>
        <button
          type="button"
          className="anonymous-copy-btn"
          onClick={copyAnonymousCode}
          aria-label={anonymousCodeCopied ? "Código de estudiante copiado" : "Copiar código de estudiante"}
          title={`Copiar código de estudiante (${anonymousCode || codigoRecuperacion || "AP-K7M29R4P"})`}
        >
          <Icon name={anonymousCodeCopied ? "check" : "copy"} />
          <span>{anonymousCodeCopied ? "Copiado" : "Copiar"}</span>
        </button>
      </div>
    </aside>
  );

  if (!storageReady) {
    return (
      <main role="status" aria-live="polite" style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f8fafc", color: "#475569", fontFamily: "inherit" }}>
        Cargando orientación académica...
      </main>
    );
  }

  return (
    <main className="orientation-app">
      <header className="orientation-header">
        <div className="brand-area">
          <button className="mobile-menu-button" type="button" onClick={() => setMobileMenuOpen(true)} aria-label="Abrir menú">
            <Icon name="menu" />
          </button>
          <div className="brand-avatar-box">
            <Image
              src={mainView === "recomendaciones" ? "/logo.png" : "/aprobot_avatar_chatbot.png"}
              alt={mainView === "recomendaciones" ? "APROTURA" : "APROBOT"}
              width={40}
              height={40}
              priority
            />
          </div>
          <div className="brand-title">
            <strong>APROTURA</strong>
            <span>Portal de Capacitaciones</span>
          </div>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="header-pill-btn"
            onClick={() => setRecoverModalOpen(true)}
            title="Recuperar orientación académica guardada previamente"
          >
            Recuperar sesión
          </button>
          <button
            type="button"
            className={`header-pill-btn ${profileOpen ? "active" : ""}`}
            onClick={() => setProfileOpen(true)}
            title="Conocer cómo funciona la orientación académica"
          >
            ¿Cómo funciona?
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="mobile-drawer" role="dialog" aria-modal="true">
          <div className="drawer-panel">
            <button className="drawer-close" type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Cerrar menú">
              <Icon name="close" />
            </button>
            {sidebar}
          </div>
        </div>
      )}

      <div className="orientation-shell">
        {sidebar}
        <section className="conversation-panel">
          {mainView === "inicio" && (
            <div className="chat-home-layout">
              <div className="chat-home-card aprobot-conversation" ref={chatCardRef}>
                <div className="chat-home-header">
                  <div className="chat-home-title-group">
                    <div className="chat-header-avatar-group">
                      <div className="chat-header-avatar">
                        <Image
                          src="/aprobot_avatar_chatbot.png"
                          alt="APROBOT"
                          width={54}
                          height={54}
                          priority
                        />
                      </div>
                      <div>
                        <span className="aprobot-label">APROBOT</span>
                        <h1>Asistente de orientación académica</h1>
                      </div>
                    </div>
                  </div>
                  {(homeMessages.length > 1 || form.carrera_especialidad) && (
                    <button
                      className="secondary-action compact restart-conversation-btn"
                      type="button"
                      onClick={resetAll}
                    >
                      Reiniciar conversación
                    </button>
                  )}
                </div>

                <div className="home-conversation-stream" aria-label="Conversación con APROBOT">
                  {homeMessages.map((msg, index) => {
                    const textToType = msg.fullText || msg.content;
                    const msgId = `home-msg-${index}-${textToType.slice(0, 24)}`;
                    const isLatestAssistant = index === homeMessages.length - 1 && msg.role === "assistant";
                    const showHelpPrompt = isFreeTextQuestion && isLatestAssistant && !profileCompleted && !profileIncomplete && !orientationFinished && !submitting && !isHelpCardVisible;
                    return (
                      <div className={`message-row ${msg.role}`} key={`home-msg-${index}`}>
                        {msg.role === "assistant" && (
                          <div className="bot-avatar">
                            <Image src="/aprobot_avatar_chatbot.png" alt="APROBOT" width={40} height={40} />
                          </div>
                        )}
                        <div className="message-bubble">
                          {msg.role === "assistant" && !textToType.includes("¿") && <strong>APROBOT</strong>}
                          {msg.role === "assistant" ? (
                            <TypewriterMessage
                              id={msgId}
                              text={textToType}
                              minSpeedMs={8}
                              maxSpeedMs={14}
                              indicatorDurationMs={index === 0 ? 400 : 0}
                              label="está escribiendo"
                              animatedIdsSet={animatedIdsSet}
                              onScroll={() => homeChatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" })}
                            />
                          ) : (
                            <p>{msg.content}</p>
                          )}
                          {showHelpPrompt && (
                            <div className="aprobot-help-prompt">
                              <span className="aprobot-help-text">¿Necesitas ayuda para responder?</span>
                              <button
                                type="button"
                                className="aprobot-help-btn"
                                onClick={handleOpenHelpCard}
                                disabled={submitting || loadingGuidance}
                              >
                                {loadingGuidance ? "Cargando opciones…" : "Ver opciones"}
                              </button>
                              <button
                                type="button"
                                className="aprobot-help-btn secondary"
                                onClick={() => {
                                  setShowHelpCard(false);
                                  setInterestGuidance(null);
                                  chatTextareaRef.current?.focus();
                                }}
                              >
                                Prefiero escribir
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {submitting && (
                    <div className="message-row assistant">
                      <div className="bot-avatar">
                        <Image src="/aprobot_avatar_chatbot.png" alt="APROBOT" width={40} height={40} />
                      </div>
                      <div className="message-bubble">
                        <strong>APROBOT</strong>
                        <TypingIndicator label="Analizando" />
                      </div>
                    </div>
                  )}

                  {!profileCompleted && !profileIncomplete && !orientationFinished && !submitting && !isHelpCardVisible && !homeMessages.some(message => message.role === "assistant" && (message.fullText || message.content || "").toLocaleLowerCase().includes(activeQuestionText.toLocaleLowerCase())) && (
                    <div className="message-row assistant">
                      <div className="message-bubble">
                        <p>{formatAssistantQuestions(activeQuestionText)}</p>
                        {isFreeTextQuestion && (
                          <div className="aprobot-help-prompt">
                            <span className="aprobot-help-text">¿Necesitas ayuda para responder?</span>
                            <button
                              type="button"
                              className="aprobot-help-btn"
                              onClick={handleOpenHelpCard}
                              disabled={submitting || loadingGuidance}
                            >
                              {loadingGuidance ? "Cargando opciones…" : "Ver opciones"}
                            </button>
                            <button
                              type="button"
                              className="aprobot-help-btn secondary"
                              onClick={() => {
                                setShowHelpCard(false);
                                setInterestGuidance(null);
                                chatTextareaRef.current?.focus();
                              }}
                            >
                              Prefiero escribir
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  {!profileCompleted && !profileIncomplete && !orientationFinished && !submitting && isHelpCardVisible && interestGuidance && (
                    <fieldset className="aprobot-selection" aria-label={currentQuestionStep === 3 ? "Actividades sugeridas" : "Aprendizajes sugeridos"}>
                      <legend className="aprobot-selection-label">{currentQuestionStep === 3 ? "Actividades disponibles" : "Aprendizajes disponibles"}</legend>
                      <p style={{ margin: "0 0 6px", fontSize: 13 }}>{interestGuidance.areas.length ? "Puedes elegir una o varias opciones, o escribir tu propia respuesta." : "No encontré opciones relacionadas para esta ayuda. Puedes escribir tu propia respuesta en la barra de mensajes."}</p>
                      <div className="aprobot-option-list">
                        {interestGuidance.areas.map(area => <label className="aprobot-radio-option" key={area}><input type="checkbox" checked={interestGuidance.selected.includes(area)} onChange={event => setInterestGuidance(prev => prev && ({ ...prev, selected: event.target.checked ? [...prev.selected, area] : prev.selected.filter(value => value !== area) }))} /><span>{area}</span></label>)}
                      </div>
                      <input id="aprobot-custom-response" form="aprobot-response-form" className="aprobot-custom-answer" aria-label="O escribe tu propia respuesta" placeholder="O escribe tu propia respuesta" value={selectionFreeText} onChange={(event) => { setSelectionFreeText(event.target.value); }} />
                      <div className="aprobot-selection-actions">
                        <button type="button" className="aprobot-selection-cancel" onClick={() => { setShowHelpCard(false); setInterestGuidance(null); }}>Ocultar opciones</button>
                        <button type="submit" form="aprobot-response-form" disabled={submitting || (!selectionFreeText.trim() && !interestGuidance.selected.some(area => hasUsefulPreference(area)))}>Continuar</button>
                      </div>
                    </fieldset>
                  )}
                  {!profileCompleted && !profileIncomplete && !orientationFinished && !submitting && isHelpCardVisible && !interestGuidance && (() => {
                    const activeKey = CONVERSATION_KEYS[currentQuestionStep - 1];
                    const optionsToRender = (activeKey && stepCustomOptions[activeKey]?.length)
                      ? stepCustomOptions[activeKey]!
                      : (activeKey ? getContextualOptions(activeKey, respuestasDetalle.p1_carrera) : (CHAT_OPTIONS[currentQuestionStep] || []));
                    return (
                      <fieldset className="aprobot-selection" disabled={submitting}>
                        <legend className="aprobot-selection-label">Selecciona una respuesta</legend>
                        <div className="aprobot-option-list">
                          {optionsToRender.map((option) => (
                            <label className="aprobot-radio-option" key={option}>
                              <input type="radio" name="aprobot-answer" value={option} checked={chatSelection === option} onChange={() => { setChatSelection(option); setSelectionFreeText(""); }} />
                              <span>{option}</span>
                            </label>
                          ))}
                        </div>
                        {currentQuestionStep === 5 && <label className="aprobot-radio-option"><input type="radio" name="aprobot-answer" checked={chatSelection === "__other"} onChange={() => { setChatSelection("__other"); document.getElementById("aprobot-custom-response")?.focus(); }} /><span>Otro motivo</span></label>}
                        <input id="aprobot-custom-response" form="aprobot-response-form" className="aprobot-custom-answer" aria-label="O escribe tu propia respuesta" placeholder="O escribe tu propia respuesta" value={selectionFreeText} onChange={(event) => { setSelectionFreeText(event.target.value); setChatSelection(""); }} />
                        <div className="aprobot-selection-actions">
                          {!isFixedCardQuestion && (
                            <button type="button" className="aprobot-selection-cancel" onClick={() => { setShowHelpCard(false); }}>Ocultar opciones</button>
                          )}
                          <button type="submit" form="aprobot-response-form" disabled={submitting || (!selectionFreeText.trim() && (!chatSelection || chatSelection === "__other"))}>Continuar</button>
                        </div>
                      </fieldset>
                    );
                  })()}
                  <div ref={homeChatEndRef} />
                </div>

                {orientationFinished ? (
                  <div className="home-profile-complete" role="status"><p>Orientación finalizada</p><button type="button" className="secondary-action compact" onClick={resetAll}>Iniciar nueva orientación</button></div>
                ) : profileIncomplete ? (
                  <div className="home-profile-complete" role="status">
                    <p>Perfil pendiente de completar</p>
                    <button type="button" className="secondary-action compact" onClick={() => setMainView("catalogo")}>Ver capacitaciones disponibles</button>
                    <button type="button" className="primary-action compact" onClick={() => {
                      const key = remainingProfileQuestions(respuestasDetalle)[0] || "p3_actividades";
                      setCurrentQuestionStep(CONVERSATION_KEYS.indexOf(key) + 1);
                      setProfileIncomplete(false);
                      setInterestGuidance(null);
                    }}>Continuar orientación</button>
                  </div>
                ) : profileCompleted ? (
                  <div className="home-profile-complete" role="status">
                    <p>Tu perfil académico ya está registrado. Tus recomendaciones están disponibles.</p>
                    <button className="primary-action compact" type="button" onClick={() => setMainView("recomendaciones")}>Ver recomendaciones</button>
                  </div>
                ) : (
                  <form id="aprobot-response-form" className="aprobot-chat-composer" onSubmit={async (event) => {
                    event.preventDefault();
                    if (submitting || chatAnswerLock.current) return;
                    const typedText = currentFreeText.trim();
                    const isFromTextarea = Boolean(typedText);

                    if (isFromTextarea && needsInterestGuidance(typedText)) {
                      setCurrentFreeText("");
                      await handleOpenHelpCard();
                      return;
                    }

                    const isCustom = Boolean(selectionFreeText.trim());
                    const answer = isFromTextarea
                      ? typedText
                      : (isCustom
                          ? selectionFreeText.trim()
                          : (interestGuidance
                              ? interestGuidance.selected.filter(hasUsefulPreference).join(", ")
                              : (chatSelection === "__other" ? "" : chatSelection)));

                    if (!answer.trim()) return;
                    if (interestGuidance && !isFromTextarea && !isCustom && !interestGuidance.selected.some(area => hasUsefulPreference(area))) return;

                    chatAnswerLock.current = true;
                    try {
                      const keys: Array<keyof RespuestasDetalleState> = ["p1_carrera", "p2_etapa", "p3_actividades", "p4_aprender", "p5_motivo", "p6_situacion", "p7_experiencia"];
                      await handleAnswerQuestion(keys[currentQuestionStep - 1], answer.trim(), (!isFromTextarea && !isCustom && interestGuidance) ? interestGuidance.selected.filter(hasUsefulPreference) : undefined);
                    } finally { chatAnswerLock.current = false; }
                  }}>
                    <div className="aprobot-message-bar">
                      <textarea ref={chatTextareaRef} aria-label="Mensaje para APROBOT" placeholder="Escribe tu respuesta…" value={currentFreeText} onChange={(event) => { setCurrentFreeText(event.target.value); }} disabled={submitting} rows={1} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
                      <button type="submit" aria-label="Enviar respuesta" disabled={submitting || !currentFreeText.trim()}><Icon name="send" /></button>
                    </div>
                  </form>
                )}
              </div>

              <aside className="orientation-progress-column" aria-label="Avance de la orientación">
                <section className="orientation-progress-card">
                  <h2>Avance de orientación</h2>
                  <div
                    className="orientation-progress-summary"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={orientationProgress}
                    aria-label={`${orientationProgress}% de la orientación completada`}
                  >
                    <div className="orientation-progress-ring">
                      <svg viewBox="0 0 100 100" aria-hidden="true">
                        <circle className="progress-ring-track" cx="50" cy="50" r="44" />
                        <circle
                          className="progress-ring-value"
                          cx="50"
                          cy="50"
                          r="44"
                          stroke={progressColor}
                          strokeDasharray={progressCircumference}
                          strokeDashoffset={progressOffset}
                          style={{ transition: "stroke 0.5s ease, stroke-dashoffset 0.65s ease" }}
                        />
                      </svg>
                      <strong>{orientationProgress}%</strong>
                    </div>
                    <div className="orientation-progress-copy">
                      <strong>{orientationProgress === 100 ? "Orientación completa" : "Avance en curso"}</strong>
                      <span>
                        {orientationProgress === 100
                          ? "Ya contamos con la información necesaria para seleccionar opciones adecuadas."
                          : "Cada respuesta relevante mejora la selección de capacitaciones."}
                      </span>
                    </div>
                  </div>
                </section>

                <section className="orientation-tips-card">
                  <h2>Para recomendaciones más precisas</h2>
                  <ul>
                    <li><span>1</span><p><strong>Sé específico</strong>Indica el tema que quieres fortalecer.</p></li>
                    <li><span>2</span><p><strong>Cuenta tu experiencia</strong>Menciona lo que ya conoces o practicas.</p></li>
                    <li><span>3</span><p><strong>Describe tu meta</strong>Explica cómo aplicarás lo aprendido.</p></li>
                  </ul>
                </section>
              </aside>
            </div>
          )}

          {mainView === "perfil" && (
            <div className="profile-layout">
              {profileSummary || (form.carrera_especialidad && form.nivel_academico && form.intereses && form.objetivos_aprendizaje) ? (
                <div className="profile-card">
                  <div className="profile-card-header">
                    <h2>Perfil del estudiante</h2>
                    <p>Información académica registrada durante la sesión de orientación con APROBOT.</p>
                  </div>
                  <div className="profile-card-body">
                    {editSuccessMsg && (
                      <div className="profile-feedback-alert success">
                        <Icon name="check" />
                        <span>{editSuccessMsg}</span>
                      </div>
                    )}
                    {editErrorMsg && (
                      <div className="profile-feedback-alert error">
                        <span>{editErrorMsg}</span>
                      </div>
                    )}

                    <div className="profile-details-grid">
                      {/* P1: Carrera */}
                      <div className="profile-detail-item">
                        <div className="detail-header-row">
                          <span className="detail-label">1. Formación u ocupación</span>
                          {editingDetalleField !== "p1_carrera" && (
                            <button
                              type="button"
                              className="detail-edit-btn"
                              onClick={() => startEditingDetalle("p1_carrera", respuestasDetalle.p1_carrera || profileSummary?.carrera_especialidad || form.carrera_especialidad || "")}
                              title="Editar carrera"
                              aria-label="Editar carrera"
                            >
                              <Icon name="edit" />
                              <span>Editar</span>
                            </button>
                          )}
                        </div>
                        {editingDetalleField === "p1_carrera" ? (
                          <div className="inline-edit-box">
                            <input
                              type="text"
                              className="inline-edit-input"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              disabled={savingEdit}
                              placeholder="Ej. Turismo y Hotelería"
                              autoFocus
                            />
                            <div className="inline-edit-actions">
                              <button
                                type="button"
                                className="inline-save-btn"
                                onClick={() => handleSaveDetalleField("p1_carrera")}
                                disabled={savingEdit || !editValue.trim()}
                              >
                                {savingEdit ? (
                                  <span>Guardando...</span>
                                ) : (
                                  <>
                                    <Icon name="check" />
                                    <span>Guardar</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="inline-cancel-btn"
                                onClick={cancelEditingDetalle}
                                disabled={savingEdit}
                              >
                                <Icon name="close" />
                                <span>Cancelar</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="detail-value" title={displayProfile.p1_carrera} aria-label={displayProfile.p1_carrera}>{compactProfileText(displayProfile.p1_carrera, 240)}</p>
                        )}
                      </div>

                      {/* P2: Etapa */}
                      <div className="profile-detail-item">
                        <div className="detail-header-row">
                          <span className="detail-label">2. Etapa académica o formación previa</span>
                          {editingDetalleField !== "p2_etapa" && (
                            <button
                              type="button"
                              className="detail-edit-btn"
                              onClick={() => startEditingDetalle("p2_etapa", respuestasDetalle.p2_etapa || profileSummary?.nivel_academico || form.nivel_academico || "")}
                              title="Editar etapa"
                              aria-label="Editar etapa"
                            >
                              <Icon name="edit" />
                              <span>Editar</span>
                            </button>
                          )}
                        </div>
                        {editingDetalleField === "p2_etapa" ? (
                          <div className="inline-edit-box">
                            <select
                              className="inline-edit-input"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              disabled={savingEdit}
                              autoFocus
                            >
                              <option value="">Selecciona tu etapa...</option>
                              <option value="Estoy comenzando mis estudios">Estoy comenzando mis estudios</option>
                              <option value="Estoy a mitad de mis estudios">Estoy a mitad de mis estudios</option>
                              <option value="Estoy por terminar mis estudios">Estoy por terminar mis estudios</option>
                              <option value="Ya terminé mis estudios">Ya terminé mis estudios</option>
                              <option value="Todavía no he comenzado">Todavía no he comenzado</option>
                            </select>
                            <div className="inline-edit-actions">
                              <button
                                type="button"
                                className="inline-save-btn"
                                onClick={() => handleSaveDetalleField("p2_etapa")}
                                disabled={savingEdit || !editValue.trim()}
                              >
                                {savingEdit ? (
                                  <span>Guardando...</span>
                                ) : (
                                  <>
                                    <Icon name="check" />
                                    <span>Guardar</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="inline-cancel-btn"
                                onClick={cancelEditingDetalle}
                                disabled={savingEdit}
                              >
                                <Icon name="close" />
                                <span>Cancelar</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="detail-value" title={displayProfile.p2_etapa} aria-label={displayProfile.p2_etapa}>{compactProfileText(displayProfile.p2_etapa, 240)}</p>
                        )}
                      </div>

                      {/* P3: Actividades */}
                      <div className="profile-detail-item full-width">
                        <div className="detail-header-row">
                          <span className="detail-label">3. Actividades de interés</span>
                          {editingDetalleField !== "p3_actividades" && (
                            <button
                              type="button"
                              className="detail-edit-btn"
                              onClick={() => startEditingDetalle("p3_actividades", respuestasDetalle.p3_actividades || profileSummary?.intereses || form.intereses || "")}
                              title="Editar actividades"
                              aria-label="Editar actividades"
                            >
                              <Icon name="edit" />
                              <span>Editar</span>
                            </button>
                          )}
                        </div>
                        {editingDetalleField === "p3_actividades" ? (
                          <div className="inline-edit-box">
                            <textarea
                              className="inline-edit-input"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              disabled={savingEdit}
                              rows={2}
                              placeholder="Ej. Me gusta ayudar a las personas, conocer lugares nuevos y organizar actividades"
                              autoFocus
                            />
                            <div className="inline-edit-actions">
                              <button
                                type="button"
                                className="inline-save-btn"
                                onClick={() => handleSaveDetalleField("p3_actividades")}
                                disabled={savingEdit || !editValue.trim()}
                              >
                                {savingEdit ? (
                                  <span>Guardando...</span>
                                ) : (
                                  <>
                                    <Icon name="check" />
                                    <span>Guardar</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="inline-cancel-btn"
                                onClick={cancelEditingDetalle}
                                disabled={savingEdit}
                              >
                                <Icon name="close" />
                                <span>Cancelar</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="detail-value" title={displayProfile.p3_actividades} aria-label={displayProfile.p3_actividades}>{compactProfileText(displayProfile.p3_actividades, 240)}</p>
                        )}
                      </div>

                      {/* P4: Aprendizajes deseados */}
                      <div className="profile-detail-item full-width">
                        <div className="detail-header-row">
                          <span className="detail-label">4. Habilidades o conocimientos deseados</span>
                          {editingDetalleField !== "p4_aprender" && (
                            <button
                              type="button"
                              className="detail-edit-btn"
                              onClick={() => startEditingDetalle("p4_aprender", respuestasDetalle.p4_aprender || profileSummary?.objetivos_aprendizaje || form.objetivos_aprendizaje || "")}
                              title="Editar aprendizajes deseados"
                              aria-label="Editar aprendizajes deseados"
                            >
                              <Icon name="edit" />
                              <span>Editar</span>
                            </button>
                          )}
                        </div>
                        {editingDetalleField === "p4_aprender" ? (
                          <div className="inline-edit-box">
                            <textarea
                              className="inline-edit-input"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              disabled={savingEdit}
                              rows={2}
                              placeholder="Ej. Quiero aprender a atender mejor a los turistas"
                              autoFocus
                            />
                            <div className="inline-edit-actions">
                              <button
                                type="button"
                                className="inline-save-btn"
                                onClick={() => handleSaveDetalleField("p4_aprender")}
                                disabled={savingEdit || !editValue.trim()}
                              >
                                {savingEdit ? (
                                  <span>Guardando...</span>
                                ) : (
                                  <>
                                    <Icon name="check" />
                                    <span>Guardar</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="inline-cancel-btn"
                                onClick={cancelEditingDetalle}
                                disabled={savingEdit}
                              >
                                <Icon name="close" />
                                <span>Cancelar</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="detail-value" title={displayProfile.p4_aprender} aria-label={displayProfile.p4_aprender}>{compactProfileText(displayProfile.p4_aprender, 240)}</p>
                        )}
                      </div>

                      {/* P5: Motivo */}
                      <div className="profile-detail-item">
                        <div className="detail-header-row">
                          <span className="detail-label">5. Objetivo de capacitación</span>
                          {editingDetalleField !== "p5_motivo" && (
                            <button
                              type="button"
                              className="detail-edit-btn"
                              onClick={() => startEditingDetalle("p5_motivo", respuestasDetalle.p5_motivo || "")}
                              title="Editar motivo"
                              aria-label="Editar motivo"
                            >
                              <Icon name="edit" />
                              <span>Editar</span>
                            </button>
                          )}
                        </div>
                        {editingDetalleField === "p5_motivo" ? (
                          <div className="inline-edit-box">
                            <input
                              type="text"
                              className="inline-edit-input"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              disabled={savingEdit}
                              placeholder="Ej. Para ascender en mi trabajo actual o conseguir empleo"
                              autoFocus
                            />
                            <div className="inline-edit-actions">
                              <button
                                type="button"
                                className="inline-save-btn"
                                onClick={() => handleSaveDetalleField("p5_motivo")}
                                disabled={savingEdit || !editValue.trim()}
                              >
                                {savingEdit ? (
                                  <span>Guardando...</span>
                                ) : (
                                  <>
                                    <Icon name="check" />
                                    <span>Guardar</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="inline-cancel-btn"
                                onClick={cancelEditingDetalle}
                                disabled={savingEdit}
                              >
                                <Icon name="close" />
                                <span>Cancelar</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="detail-value" title={displayProfile.p5_motivo} aria-label={displayProfile.p5_motivo}>{compactProfileText(displayProfile.p5_motivo, 240)}</p>
                        )}
                      </div>

                      {/* P6: Situaciones */}
                      <div className="profile-detail-item">
                        <div className="detail-header-row">
                          <span className="detail-label">6. Aplicación de lo aprendido</span>
                          {editingDetalleField !== "p6_situacion" && (
                            <button
                              type="button"
                              className="detail-edit-btn"
                              onClick={() => startEditingDetalle("p6_situacion", respuestasDetalle.p6_situacion || "")}
                              title="Editar situaciones de uso"
                              aria-label="Editar situaciones de uso"
                            >
                              <Icon name="edit" />
                              <span>Editar</span>
                            </button>
                          )}
                        </div>
                        {editingDetalleField === "p6_situacion" ? (
                          <div className="inline-edit-box">
                            <textarea
                              className="inline-edit-input"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              disabled={savingEdit}
                              rows={2}
                              placeholder="Ej. Cuando atienda a los clientes en un hotel o cuando organice un viaje"
                              autoFocus
                            />
                            <div className="inline-edit-actions">
                              <button
                                type="button"
                                className="inline-save-btn"
                                onClick={() => handleSaveDetalleField("p6_situacion")}
                                disabled={savingEdit || !editValue.trim()}
                              >
                                {savingEdit ? (
                                  <span>Guardando...</span>
                                ) : (
                                  <>
                                    <Icon name="check" />
                                    <span>Guardar</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="inline-cancel-btn"
                                onClick={cancelEditingDetalle}
                                disabled={savingEdit}
                              >
                                <Icon name="close" />
                                <span>Cancelar</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="detail-value" title={displayProfile.p6_situacion} aria-label={displayProfile.p6_situacion}>{compactProfileText(displayProfile.p6_situacion, 240)}</p>
                        )}
                      </div>

                      {/* P7: Experiencia previa */}
                      <div className="profile-detail-item full-width">
                        <div className="detail-header-row">
                          <span className="detail-label">7. Experiencia previa relacionada</span>
                          {editingDetalleField !== "p7_experiencia" && (
                            <button
                              type="button"
                              className="detail-edit-btn"
                              onClick={() => startEditingDetalle("p7_experiencia", respuestasDetalle.p7_experiencia || "")}
                              title="Editar experiencia previa"
                              aria-label="Editar experiencia previa"
                            >
                              <Icon name="edit" />
                              <span>Editar</span>
                            </button>
                          )}
                        </div>
                        {editingDetalleField === "p7_experiencia" ? (
                          <div className="inline-edit-box">
                            <select
                              className="inline-edit-input"
                              value={editValue}
                              onChange={(e) => setEditValue(e.target.value)}
                              disabled={savingEdit}
                              autoFocus
                            >
                              <option value="">Selecciona tu nivel de experiencia...</option>
                              <option value="Nunca he visto este tema antes">Nunca he visto este tema antes</option>
                              <option value="Sé lo básico o he visto cosas sencillas">Sé lo básico o he visto cosas sencillas</option>
                              <option value="Ya he practicado o trabajado un poco en esto">Ya he practicado o trabajado un poco en esto</option>
                              <option value="Tengo bastante experiencia en el tema">Tengo bastante experiencia en el tema</option>
                            </select>
                            <div className="inline-edit-actions">
                              <button
                                type="button"
                                className="inline-save-btn"
                                onClick={() => handleSaveDetalleField("p7_experiencia")}
                                disabled={savingEdit || !editValue.trim()}
                              >
                                {savingEdit ? (
                                  <span>Guardando...</span>
                                ) : (
                                  <>
                                    <Icon name="check" />
                                    <span>Guardar</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="inline-cancel-btn"
                                onClick={cancelEditingDetalle}
                                disabled={savingEdit}
                              >
                                <Icon name="close" />
                                <span>Cancelar</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="detail-value" title={displayProfile.p7_experiencia} aria-label={displayProfile.p7_experiencia}>{compactProfileText(displayProfile.p7_experiencia, 240)}</p>
                        )}
                      </div>
                    </div>

                    <div className="profile-actions-bar">
                      {recommendations.length > 0 ? (
                        <button
                          className="primary-action compact"
                          type="button"
                          onClick={() => setMainView("recomendaciones")}
                        >
                          Ver mis recomendaciones
                        </button>
                      ) : (
                        <button
                          className="primary-action compact"
                          type="button"
                          onClick={() => setMainView("inicio")}
                        >
                          Ir al chat con APROBOT
                        </button>
                      )}
                      <button
                        className="outline-action compact"
                        type="button"
                        onClick={resetAll}
                      >
                        Reiniciar orientación
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="profile-card profile-empty-card">
                  <div className="profile-card-header">
                    <h2>Perfil del estudiante</h2>
                    <p>Orientación académica personalizada de APROTURA.</p>
                  </div>
                  <div className="profile-card-body">
                    <div className="profile-empty-content">
                      <p>Aún no has completado tu perfil académico.</p>
                      <span>Inicia una conversación con APROBOT en la sección <strong>Inicio</strong> para contarnos sobre tu carrera, intereses y objetivos, y recibir recomendaciones personalizadas de capacitaciones.</span>
                      <button
                        className="primary-action compact"
                        type="button"
                        onClick={() => setMainView("inicio")}
                        style={{ marginTop: "1rem" }}
                      >
                        Conversar con APROBOT
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {mainView === "catalogo" && (
            <div className="catalog-view">
              <div className="catalog-header-card">
                <div className="catalog-header-content">
                  <h2>Catálogo de capacitaciones</h2>
                  <p>Consulta las capacitaciones registradas en APROTURA y revisa la información disponible de cada programa.</p>
                </div>
                <div className="catalog-area-filter">
                  <label htmlFor="filter-area" className="catalog-filter-label">Área temática</label>
                  <select
                    id="filter-area"
                    className="catalog-filter-select"
                    value={catalogArea}
                    onChange={(e) => setCatalogArea(e.target.value)}
                  >
                    <option value="todas">Todas las áreas</option>
                    <option value="turismo">Turismo y Hospitalidad</option>
                    <option value="marketing">Marketing Digital</option>
                    <option value="operaciones">Operaciones y Viajes</option>
                    <option value="tendencias">Tendencias e Innovación</option>
                  </select>
                </div>
              </div>

              {catalogLoading && (
                <div className="loading-box">
                  <div className="loading-spinner" />
                  <span>Cargando capacitaciones registradas...</span>
                </div>
              )}

              {catalogError && <p className="error-text">{catalogError}</p>}

              {!catalogLoading && !catalogError && filteredCatalogCourses.length === 0 && (
                <div className="catalog-empty-card">
                  <p>No se encontraron capacitaciones registradas con los criterios seleccionados.</p>
                </div>
              )}

              {!catalogLoading && filteredCatalogCourses.length > 0 && (
                <div className="catalog-cards-grid">
                  {filteredCatalogCourses.map((course) => (
                    <article className="academic-catalog-card" key={course.id}>
                      <div className="catalog-card-visual">
                        {course.imagen_portada ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={course.imagen_portada} alt={course.titulo} loading="lazy" />
                        ) : (
                          <div className="catalog-card-placeholder">
                            <span>APROTURA</span>
                          </div>
                        )}
                      </div>
                      <div className="catalog-card-body">
                        <span className="catalog-card-type">
                          {course.tipo === "seminario" ? "Seminario" : "Curso"}
                        </span>
                        <h3 className="catalog-card-title">{course.titulo}</h3>
                        {course.descripcion && (
                          <p className="catalog-card-desc">{course.descripcion}</p>
                        )}
                        <div className="catalog-card-meta-list">
                          <div className="catalog-meta-row">
                            <span className="catalog-meta-label">Modalidad:</span>
                            <span className="catalog-meta-val">
                              {label(course.modalidad, { presencial: "Presencial", virtual: "Virtual", hibrida: "Híbrida" }) || "Virtual"}
                            </span>
                          </div>
                          <div className="catalog-meta-row">
                            <span className="catalog-meta-label">Fecha de inicio:</span>
                            <span className="catalog-meta-val">{formatDate(course.fecha_inicio)}</span>
                          </div>
                          <div className="catalog-meta-row">
                            <span className="catalog-meta-label">Vacantes:</span>
                            <span className="catalog-meta-val">
                              {course.vacantes !== null && course.vacantes !== undefined ? course.vacantes : "30"}
                            </span>
                          </div>
                          <div className="catalog-meta-row">
                            <span className="catalog-meta-label">Precio:</span>
                            <span className="catalog-meta-val">
                              {course.es_de_pago ? (course.precio ? `S/ ${course.precio}` : "De pago") : "Gratuito"}
                            </span>
                          </div>
                        </div>
                        <div className="catalog-card-footer">
                          <Link href={`/capacitaciones/${course.slug}`} prefetch={true} className="catalog-card-action-btn">
                            Ver detalle
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {mainView === "recomendaciones" && (
            profileCompleted ? (
              <div
                ref={recommendationsWrapperRef}
                className={`dashboard-recommendations-wrapper ${consultationOpen ? "has-chat-open" : ""} ${isResizingChat ? "is-resizing" : ""}`}
                style={{
                  ...(consultationOpen
                    ? ({ "--chat-panel-width": `${chatPanelWidth}px` } as React.CSSProperties)
                    : {}),
                }}
              >
                <div className="recommendations-main-panel">
                  {/* 1. SECCIÓN SUPERIOR DIVIDIDA: PERFIL ANALIZADO Y MOTOR DE RECOMENDACIÓN */}
                  <div className="dashboard-top-split-grid">
                    {/* TARJETA IZQUIERDA: PERFIL ANALIZADO */}
                    <div className="top-split-card analyzed-profile-card">
                      <div className="split-card-header">
                        <span className="split-badge-tag">PERFIL ANALIZADO</span>
                        <button
                          type="button"
                          className="split-edit-btn"
                          onClick={() => setMainView("perfil")}
                        >
                          Editar perfil
                        </button>
                      </div>

                      <div className="profile-details-table">
                        {([
                          ["Formación:", displayProfile.p1_carrera],
                          ["Actividades:", displayProfile.p3_actividades],
                          ["Aprendizaje:", displayProfile.p4_aprender],
                          ["Objetivo:", displayProfile.p5_motivo],
                        ] as const).map(([label, value]) => (
                          <div className="profile-detail-row" key={label}>
                            <span className="p-label">{label}</span>
                            <span className="p-val" title={value} aria-label={value}>{compactProfileText(value)}</span>
                          </div>
                        ))}
                      </div>

                      <div className="match-score-block">
                        <div className="match-score-header">
                          <span className="match-score-title">ÍNDICE DE COINCIDENCIA</span>
                        </div>
                        <div className="match-score-bar-container">
                          <div className="match-score-bar-track">
                            <div
                              className="match-score-bar-fill"
                              style={{
                                width: `${(recommendations.length > 0 ? getAffinityPercent(recommendations[visibleRecommendationIndex] || recommendations[0]) : null) ?? 0}%`,
                              }}
                            >
                              <span className="match-score-tooltip-badge">
                                {recommendations.length > 0
                                  ? getAffinityDisplay(recommendations[visibleRecommendationIndex] || recommendations[0])
                                  : "No disponible"}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* TARJETA DERECHA: MOTOR DE RECOMENDACIÓN ACADÉMICA */}
                    <div className="top-split-card recommendation-engine-card">
                      <div className="split-card-header">
                        <span className="split-badge-tag">MOTOR DE RECOMENDACIÓN ACADÉMICA</span>
                      </div>
                      <h2 className="recommendation-engine-title">Capacitaciones sugeridas para su perfil</h2>
                      <p className="recommendation-engine-desc">
                        Seleccione una categoría de afinidad para explorar programas formativos alineados con sus competencias actuales y metas profesionales.
                      </p>

                      <div className="affinity-overview" aria-label="Selector de opciones de recomendación">
                        {recommendations.slice(0, 3).map((item, index) => {
                          const percent = getAffinityPercent(item);
                          const radius = 19;
                          const circumference = 2 * Math.PI * radius;
                          const offset = percent !== null ? circumference * (1 - percent / 100) : circumference;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              className={`affinity-option ${visibleRecommendationIndex === index ? "active" : ""}`}
                              onClick={() => setVisibleRecommendationIndex(index)}
                              aria-current={visibleRecommendationIndex === index ? "true" : undefined}
                            >
                              <div className="affinity-mini-gauge" aria-hidden="true">
                                <svg viewBox="0 0 48 48" width="74" height="74">
                                  <circle className="gauge-track" cx="24" cy="24" r={radius} />
                                  <circle
                                    className="gauge-value"
                                    cx="24"
                                    cy="24"
                                    r={radius}
                                    strokeDasharray={circumference}
                                    strokeDashoffset={offset}
                                  />
                                </svg>
                                <span
                                  className="gauge-text"
                                  style={percent === null ? { fontSize: "0.62rem", lineHeight: 1.1, textAlign: "center", padding: "0 2px" } : undefined}
                                >
                                  {getAffinityDisplay(item)}
                                </span>
                              </div>
                              <div className="affinity-option-text">
                                <span className="affinity-pill-line1">OPCIÓN {index + 1}</span>
                                <span className="affinity-pill-line2">{affinityLabel(index, percent)}</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="recommendations-content-area">
                    {recommendations.length > 0 ? (
                      <div className="recommendations-container">
                        {recommendations.slice(visibleRecommendationIndex, visibleRecommendationIndex + 1).map((recommendation) => (
                          <article className="course-recommendation-card" key={recommendation.id}>
                            <div className="recommendation-main-grid">
                              <section className="recommendation-course-info" aria-labelledby="recommendation-course-heading">
                                <div className="recommendation-section-heading">
                                  <h2 id="recommendation-course-heading">Información de la capacitación</h2>
                                  {recommendations.length > 1 && (
                                    <span className="course-option-counter">
                                      {visibleRecommendationIndex + 1} de {recommendations.length}
                                    </span>
                                  )}
                                </div>
                                <h3 className="course-name-title">{recommendation.titulo}</h3>
                                <p className="course-short-desc">
                                  {recommendation.descripcion
                                    ? briefDescription(recommendation.descripcion)
                                    : "Consulta el detalle para conocer el contenido de esta capacitación."}
                                </p>
                                <dl className="course-summary-grid">
                                  <div className="summary-cell">
                                    <dt className="summary-label">Modalidad</dt>
                                    <dd className="summary-value">{label(recommendation.modalidad, { presencial: "Presencial", virtual: "Virtual", hibrida: "Híbrida" }) || "Por confirmar"}</dd>
                                  </div>
                                  <div className="summary-cell">
                                    <dt className="summary-label">Fecha de inicio</dt>
                                    <dd className="summary-value">{formatDate(recommendation.fecha_inicio)}</dd>
                                  </div>
                                  <div className="summary-cell">
                                    <dt className="summary-label">Horario</dt>
                                    <dd className="summary-value">{recommendation.horario || "Por confirmar"}</dd>
                                  </div>
                                  <div className="summary-cell">
                                    <dt className="summary-label">Inversión</dt>
                                    <dd className="summary-value">{priceText(recommendation)}</dd>
                                  </div>
                                 </dl>
                                <div className="section-action-footer">
                                  <Link className="btn-action-outline-detail" href={`/capacitaciones/${recommendation.slug}`} prefetch={true} onMouseEnter={() => { try { router.prefetch(`/capacitaciones/${recommendation.slug}`); } catch {} }} onTouchStart={() => { try { router.prefetch(`/capacitaciones/${recommendation.slug}`); } catch {} }}>
                                    Ver detalle
                                  </Link>
                                </div>
                              </section>
                              <section className="recommendation-explanation" aria-labelledby="recommendation-reason-heading">
                                <h2 id="recommendation-reason-heading">¿Por qué se recomienda?</h2>
                                <div className="recommendation-explanation-copy">
                                  {renderRecommendationExplanation(getRecommendationReason(recommendation))}
                                </div>
                                <div className="section-action-footer">
                                  <button className="btn-action-outline-assistant" type="button" onClick={() => askAboutCourse(recommendation)}>
                                    Consultar con el asistente
                                  </button>
                                </div>
                              </section>
                            </div>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <div className="no-recommendations-box">
                        <p>{recommendationMessage || "Por el momento no encontramos una capacitación suficientemente relacionada con tu perfil, intereses y objetivos."}</p>
                        <div className="no-recommendations-actions">
                          <button className="btn-dashboard-outline" type="button" onClick={modifyProfile}>Modificar mi perfil</button>
                          <button className="btn-dashboard-secondary" type="button" onClick={() => setMainView("catalogo")}>Ver todas las capacitaciones</button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {consultationOpen && (
                  <aside className="assistant-split-chat-panel" id="consultation-panel">
                    <div
                      className={`chat-panel-resize-handle ${isResizingChat ? "active" : ""}`}
                      onMouseDown={handleResizeStart}
                      title="Arrastrar para redimensionar el panel"
                      aria-label="Arrastrar para cambiar el ancho del chat"
                    />
                    <div className="assistant-consultation-section">
                      <div className="consultation-section-header">
                        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "0.5rem", width: "100%" }}>
                          <div>
                            <h2 className="consultation-section-title">Consultas y orientación sobre las capacitaciones</h2>
                          </div>
                          <button
                            type="button"
                            className="chat-panel-close-btn"
                            onClick={() => setConsultationOpen(false)}
                            title="Cerrar consulta"
                            aria-label="Cerrar consulta"
                          >
                            <Icon name="close" />
                          </button>
                        </div>
                      </div>

                      {/* Único contenedor desplazable de la conversación */}
                      <div className="consultation-qa-history">
                        {/* Sugerencias de consulta: al inicio del flujo de conversación */}
                        {suggestedQuestions.length > 0 && (
                          <div className="consultation-suggestions-bar">
                            <span className="suggestions-prompt-label">Sugerencias de consulta</span>
                            <div className="suggestions-chips-group">
                              {(showAllSuggestions ? suggestedQuestions : suggestedQuestions.slice(0, 3)).map((question) => (
                                <button
                                  key={question}
                                  type="button"
                                  className="suggestion-query-btn"
                                  onClick={() => askSuggested(question)}
                                >
                                  {question}
                                </button>
                              ))}
                            </div>
                            {suggestedQuestions.length > 3 && (
                              <button
                                type="button"
                                className="toggle-suggestions-btn"
                                onClick={() => setShowAllSuggestions((prev) => !prev)}
                              >
                                <span>{showAllSuggestions ? "Ver menos preguntas" : "Ver más preguntas"}</span>
                                <span className={`toggle-icon ${showAllSuggestions ? "expanded" : ""}`}>
                                  <Icon name="chevron-down" />
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        {consultationMessages.map((message, index) => (
                          <div className={`qa-message-row ${message.role}`} key={`${message.role}-${index}`}>
                            <div className="qa-bubble">
                              <p className="qa-text">{message.role === "assistant" ? formatAssistantQuestions(cleanMarkdown(message.fullText || message.content)) : cleanMarkdown(message.fullText || message.content)}</p>
                              {message.role === "assistant" && message.sources && message.sources.length > 0 && (
                                <AssistantSourcesSection sources={message.sources} />
                              )}
                            </div>
                          </div>
                        ))}
                        {chatLoading && (
                          <div className="qa-message-row assistant">
                            <div className="qa-bubble loading">
                              <TypingIndicator label="Preparando respuesta" showSpinner={true} />
                            </div>
                          </div>
                        )}
                        <div ref={chatEndRef} />
                      </div>
                      {chatError && <p className="error-text">{chatError}</p>}

                      {/* Campo de entrada para escribir consultas */}
                      <form className="dashboard-composer-form" onSubmit={handleChatSubmit}>
                        <div className="composer-input-row">
                          <textarea
                            ref={chatTextareaRef}
                            id="consultation-input"
                            rows={1}
                            value={chatInput}
                            onChange={(event) => setChatInput(event.target.value)}
                            onKeyDown={handleChatKeyDown}
                            disabled={chatLoading}
                            maxLength={700}
                            placeholder="Escribe tu consulta sobre las capacitaciones..."
                            className="dashboard-composer-input"
                          />
                          {chatInput && (
                            <button
                              className="composer-btn-clear"
                              type="button"
                              onClick={() => {
                                setChatInput("");
                                chatTextareaRef.current?.focus();
                              }}
                              title="Limpiar consulta"
                              aria-label="Limpiar consulta"
                            >
                              <Icon name="close" />
                            </button>
                          )}
                          <button
                            className="composer-btn-submit"
                            type="submit"
                            disabled={chatLoading || !chatInput.trim()}
                            aria-label="Enviar consulta"
                            title="Enviar consulta"
                          >
                            <Icon name="send" />
                          </button>
                        </div>
                        <span className="composer-footer-info">
                          Respuestas institucionales basadas en el catálogo oficial de capacitaciones de APROTURA.
                        </span>
                      </form>
                    </div>
                  </aside>
                )}
              </div>
            ) : (
              <div className="recommendations-empty-view">
                <h1>Recomendaciones para ti</h1>
                <p>Completa tu perfil académico para recibir una capacitación sugerida según tus intereses y objetivos.</p>
                <button className="rec-btn-primary" type="button" onClick={() => setMainView("perfil")}>
                  Completar perfil académico
                </button>
              </div>
            )
          )}
        </section>
      </div>

      {mounted && profileOpen && createPortal(
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="how-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProfileOpen(false);
          }}
        >
          <div className="profile-modal how-modal">
            <button
              className="drawer-close"
              type="button"
              onClick={() => setProfileOpen(false)}
              aria-label="Cerrar ventana"
            >
              <Icon name="close" />
            </button>

            <div className="how-modal-header">
              <h2 id="how-modal-title" className="how-modal-title">¿Cómo funciona APROBOT?</h2>
              <p className="how-modal-subtitle">
                Te ayudamos a encontrar capacitaciones adecuadas según tu perfil académico.
              </p>
            </div>

            <div className="how-modal-steps">
              <div className="how-step-card">
                <span className="how-step-number">PASO 01</span>
                <h3 className="how-step-title">Completa tu perfil académico</h3>
                <p className="how-step-desc">
                  Registra tu especialidad, nivel académico, intereses y objetivos de aprendizaje.
                </p>
              </div>

              <div className="how-step-card">
                <span className="how-step-number">PASO 02</span>
                <h3 className="how-step-title">Analizamos tu perfil académico</h3>
                <p className="how-step-desc">
                  El sistema compara tus características con las capacitaciones disponibles para identificar las opciones más relacionadas.
                </p>
              </div>

              <div className="how-step-card">
                <span className="how-step-number">PASO 03</span>
                <h3 className="how-step-title">Recibe recomendaciones personalizadas</h3>
                <p className="how-step-desc">
                  Obtén capacitaciones sugeridas junto con una explicación de por qué fueron recomendadas según tu perfil.
                </p>
              </div>
            </div>

            <div className="how-modal-footer">
              <button
                type="button"
                className="how-modal-btn"
                onClick={() => setProfileOpen(false)}
              >
                Entendido
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      <style>{`
        body:has(.orientation-app) > header,
        body:has(.orientation-app) #main-footer {
          display: none !important;
        }
        .typewriter-typing-indicator {
          display: inline-flex;
          align-items: center;
          color: #64748b;
          font-size: 0.88rem;
          font-style: italic;
          line-height: 1.5;
          margin: 0;
          padding: 0;
          user-select: none;
        }
        .typing-spinner {
          width: 12px;
          height: 12px;
          border: 2px solid #cbd5e1;
          border-top-color: #4b5563;
          border-radius: 50%;
          display: inline-block;
          animation: spin-indicator 0.75s linear infinite;
          margin-right: 7px;
          flex-shrink: 0;
        }
        @keyframes spin-indicator {
          to { transform: rotate(360deg); }
        }
        .typewriter-typing-indicator .typing-label {
          font-style: italic;
          color: inherit;
        }
        .typewriter-dots-text {
          display: inline-flex;
          align-items: baseline;
          font-style: normal;
          letter-spacing: 0.5px;
          margin-left: 1px;
        }
        .typewriter-dots-text .dot-char {
          display: inline-block;
          opacity: 0;
          transition: opacity 120ms ease-in-out;
          color: inherit;
          font-weight: 700;
          width: 0.35em;
          text-align: center;
        }
        .typewriter-dots-text .dot-char.is-visible {
          opacity: 1;
        }
        .typewriter-text {
          margin: 0;
          line-height: 1.55;
          white-space: pre-wrap;
          word-break: break-word;
        }
        .typewriter-cursor {
          display: inline-block;
          font-weight: 300;
          color: var(--crimson-dark, #7a1010);
          margin-left: 2px;
          animation: typewriter-cursor-blink 0.75s infinite ease-in-out;
          user-select: none;
        }
        @keyframes typewriter-cursor-blink {
          0%, 100% {
            opacity: 1;
          }
          50% {
            opacity: 0;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .typewriter-cursor,
          .typewriter-dots .dot {
            animation: none !important;
          }
        }
        .orientation-app {
          min-height: 100vh;
          background: #f8f8f8;
          color: #17191c;
          scroll-behavior: smooth;
          padding-top: 70px;
        }
        .orientation-header {
          height: 70px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
          padding: 0 1.4rem;
          background: #fff;
          border-bottom: 1px solid #e6e9ee;
          box-shadow: 0 4px 18px rgba(22, 31, 44, 0.05);
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          width: 100%;
          z-index: 1000;
        }
        .brand-area,
        .header-actions,
        .card-actions,
        .recommendation-actions {
          display: flex;
          align-items: center;
          gap: 0.75rem;
        }
        .brand-avatar-box {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          border: 1.5px solid #e2e5ea;
          background: #fff;
          overflow: hidden;
          flex-shrink: 0;
          display: grid;
          place-items: center;
        }
        .brand-avatar-box img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          border-radius: 50%;
          display: block;
        }
        .brand-title {
          display: grid;
          gap: 0.05rem;
          border-left: 1px solid #e6e9ee;
          padding-left: 0.75rem;
        }
        .brand-title strong {
          font-size: 1rem;
          color: var(--crimson-dark);
          letter-spacing: 0.02em;
        }
        .brand-title span {
          color: #171717;
          font-size: 0.74rem;
          font-weight: 800;
          line-height: 1.25;
        }
        .header-actions a,
        .header-actions button,
        .header-pill-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          font-family: var(--font-body);
          font-size: 0.86rem;
          font-weight: 700;
          line-height: 1;
          text-decoration: none;
          padding: 0.52rem 1.2rem;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 9999px;
          cursor: pointer;
          white-space: nowrap;
          box-shadow: 0 2px 8px rgba(122, 16, 16, 0.22);
          transition: background 0.18s ease, transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
        }
        .header-actions a:hover,
        .header-actions button:hover,
        .header-pill-btn:hover {
          background: #630c0c;
          color: #ffffff;
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(122, 16, 16, 0.35);
          border-color: rgba(255, 255, 255, 0.25);
        }
        .header-actions a:active,
        .header-actions button:active,
        .header-pill-btn:active {
          background: #540808;
          transform: translateY(0);
          box-shadow: 0 1px 4px rgba(122, 16, 16, 0.2);
        }
        .header-actions a.active,
        .header-actions button.active,
        .header-pill-btn.active {
          background: #630c0c;
          box-shadow: 0 0 0 2px rgba(122, 16, 16, 0.25), 0 3px 10px rgba(122, 16, 16, 0.35);
          border-color: rgba(255, 255, 255, 0.45);
        }
        .header-actions a:focus-visible,
        .header-actions button:focus-visible,
        .header-pill-btn:focus-visible {
          outline: 2px solid var(--crimson, #9e1b1b);
          outline-offset: 2px;
        }
        .orientation-shell {
          display: flex;
          min-height: calc(100vh - 70px);
        }
        .sidebar-nav-header {
          padding: 0 0.5rem 0.35rem;
        }
        .sidebar-nav-title {
          font-size: 0.68rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: #222222;
        }
        .orientation-sidebar {
          position: fixed;
          top: 70px;
          left: 0;
          bottom: 0;
          width: 248px;
          background: #ffffff;
          border-right: 1px solid #e2e8f0;
          padding: 1.25rem 0.85rem;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          gap: 0.75rem;
          z-index: 90;
          overflow: hidden;
        }
        .side-nav {
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
        }
        .side-nav button,
        .side-nav a {
          width: 100%;
          display: flex;
          align-items: center;
          gap: 0.75rem;
          border: 1px solid transparent;
          background: transparent;
          color: #000000;
          padding: 0.68rem 0.85rem;
          border-radius: 9px;
          font: inherit;
          font-size: 0.88rem;
          font-weight: 700;
          cursor: pointer;
          text-align: left;
          transition: all 0.15s ease;
        }
        .side-nav button:hover,
        .side-nav a:hover {
          background: #f3f4f6;
          color: #000000;
          border-color: #e1e4e8;
        }
        .side-nav button.active {
          background: #eceff2;
          border-color: #d5d9df;
          color: #000000;
          font-weight: 800;
          box-shadow: 0 3px 9px rgba(15, 23, 42, 0.08);
        }
        .side-nav svg {
          width: 22px;
          height: 22px;
          min-width: 22px;
          stroke-width: 2.5;
          color: #000000;
          transition: color 0.18s ease, background 0.18s ease, transform 0.18s ease;
        }
        .side-nav button.active svg {
          width: 30px;
          height: 30px;
          min-width: 30px;
          padding: 5px;
          border-radius: 7px;
          background: #202124;
          color: #ffffff;
          transform: scale(1.02);
        }
        .anonymous-user-card {
          margin-top: auto;
          display: grid;
          grid-template-columns: 38px minmax(0, 1fr);
          gap: 0.7rem;
          align-items: center;
          padding: 0.9rem;
          background: #e5e7eb;
          border: 1px solid #c9cdd3;
          border-radius: 10px;
          box-shadow: 0 6px 18px rgba(158, 27, 27, 0.1);
        }
        .anonymous-user-icon {
          width: 38px;
          height: 38px;
          display: grid;
          place-items: center;
          border: 1px solid #000000;
          border-radius: 50%;
          color: #ffffff;
          background: #000000;
        }
        .anonymous-user-info {
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 0.1rem;
        }
        .anonymous-user-info span {
          color: #222222;
          font-size: 0.68rem;
        }
        .anonymous-user-info strong {
          color: #6d0f16;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 0.92rem;
          letter-spacing: 0.06em;
        }
        .anonymous-copy-btn {
          grid-column: 1 / -1;
          min-height: 34px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 0.45rem;
          border: 1px solid #6d0f16;
          border-radius: 7px;
          background: #6d0f16;
          color: #ffffff;
          font: inherit;
          font-size: 0.72rem;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
        }
        .anonymous-copy-btn:hover {
          background: #4f0a10;
          border-color: #4f0a10;
          transform: translateY(-1px);
        }
        .anonymous-copy-btn:focus-visible {
          outline: 2px solid #8a711e;
          outline-offset: 2px;
        }
        .conversation-panel {
          margin-left: 248px;
          width: calc(100% - 248px);
          min-width: 0;
          padding: 1.55rem;
          display: flex;
          flex-direction: column;
          min-height: calc(100vh - 70px);
        }
        .chat-home-layout {
          width: 100%;
          display: grid;
          grid-template-columns: minmax(0, 1fr) 300px;
          gap: 1rem;
          align-items: stretch;
          flex: 1;
        }
        .chat-home-card {
          width: 100%;
          background: #fff;
          border: 1px solid #e2e5ea;
          border-radius: 10px;
          box-shadow: 0 2px 12px rgba(22, 31, 44, 0.05);
          display: flex;
          flex-direction: column;
          flex: 1;
          overflow: hidden;
          min-width: 0;
        }
        .orientation-progress-column {
          display: flex;
          flex-direction: column;
          gap: 1rem;
          min-width: 0;
        }
        .orientation-progress-card,
        .orientation-tips-card {
          background: #ffffff;
          border: 1px solid #e7e7e7;
          border-radius: 14px;
          box-shadow: 0 8px 24px rgba(22, 31, 44, 0.055);
          padding: 1.35rem;
          transition: border-color 0.2s ease, box-shadow 0.2s ease;
        }
        .orientation-progress-card:hover,
        .orientation-tips-card:hover {
          border-color: #d8d8d8;
          box-shadow: 0 12px 30px rgba(22, 31, 44, 0.08);
        }
        .orientation-progress-card h2,
        .orientation-tips-card h2 {
          margin: 0 0 1rem;
          color: #111111;
          font-size: 1rem;
          line-height: 1.3;
          font-weight: 700;
        }
        .orientation-progress-summary {
          display: grid;
          grid-template-columns: 112px minmax(0, 1fr);
          gap: 1rem;
          align-items: center;
        }
        .orientation-progress-ring {
          position: relative;
          width: 112px;
          height: 112px;
          display: grid;
          place-items: center;
        }
        .orientation-progress-ring svg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          transform: rotate(-90deg);
          overflow: visible;
        }
        .orientation-progress-ring circle {
          fill: none;
          stroke-width: 7;
        }
        .progress-ring-track {
          stroke: #eceff3;
        }
        .progress-ring-value {
          stroke-linecap: round;
          transition: stroke 0.5s ease, stroke-dashoffset 0.65s ease;
        }
        .orientation-progress-ring > strong {
          position: relative;
          z-index: 1;
          color: #111111;
          font-size: 1.35rem;
          font-weight: 700;
        }
        .orientation-progress-copy {
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
          min-width: 0;
        }
        .orientation-progress-copy strong {
          color: #111111;
          font-size: 0.9rem;
          font-weight: 700;
        }
        .orientation-progress-copy span {
          color: #555555;
          font-size: 0.75rem;
          line-height: 1.5;
        }
        .orientation-tips-card {
          flex: 1;
        }
        .orientation-tips-card ul {
          list-style: none;
          margin: 0;
          padding: 0;
          display: flex;
          flex-direction: column;
          gap: 0;
        }
        .orientation-tips-card li {
          position: relative;
          display: grid;
          grid-template-columns: 24px minmax(0, 1fr);
          gap: 0.85rem;
          align-items: start;
          padding: 0.5rem 0 1.25rem;
          cursor: pointer;
          transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .orientation-tips-card li:last-child {
          padding-bottom: 0.25rem;
        }
        .orientation-tips-card li:not(:last-child)::after {
          content: "";
          position: absolute;
          left: 8px;
          top: 32px;
          bottom: 4px;
          width: 1.5px;
          background: #e2e8f0;
          transition: background-color 0.25s ease;
        }
        .orientation-tips-card li:hover {
          transform: translateX(4px);
        }
        .orientation-tips-card li:hover:not(:last-child)::after {
          background-color: #cbd5e1;
        }
        .orientation-tips-card li > span {
          display: block;
          color: #7a1010;
          font-size: 1.05rem;
          font-weight: 700;
          line-height: 1.2;
          text-align: center;
          transition: color 0.25s ease, transform 0.25s ease;
        }
        .orientation-tips-card li:hover > span {
          color: #991b1b;
          transform: scale(1.1);
        }
        .orientation-tips-card p {
          margin: 0;
          color: #555555;
          font-size: 0.78rem;
          line-height: 1.45;
        }
        .orientation-tips-card p strong {
          display: block;
          margin-bottom: 0.15rem;
          color: #111111;
          font-size: 0.85rem;
          font-weight: 700;
          transition: color 0.25s ease;
        }
        .orientation-tips-card li:hover p strong {
          color: #7a1010;
        }
        .chat-home-header {
          padding: 1.25rem 1.75rem;
          border-bottom: 1px solid #edf0f3;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
        }
        .chat-home-title-group {
          display: grid;
          gap: 0.15rem;
        }
        .chat-header-avatar-group {
          display: flex;
          align-items: center;
          gap: 1rem;
        }
        .chat-header-avatar {
          width: 52px;
          height: 52px;
          border-radius: 50%;
          border: 1.5px solid #e2e5ea;
          background: #fff;
          overflow: hidden;
          flex-shrink: 0;
          display: grid;
          place-items: center;
        }
        .chat-header-avatar img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          border-radius: 50%;
          display: block;
        }
        .aprobot-label {
          color: var(--crimson);
          font-size: 0.76rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }
        .chat-home-header h1 {
          margin: 0;
          font-size: 1.25rem;
          color: #1a1d21;
          font-weight: 800;
          letter-spacing: -0.01em;
        }
        .home-conversation-stream {
          flex: 1;
          padding: 1.5rem 1.75rem;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 1rem;
          min-height: 420px;
          max-height: calc(100vh - 290px);
          background: #fafbfc;
        }
        .guided-question-container {
          padding: 1.25rem 1.75rem;
          background: #ffffff;
          border-top: 1px solid #edf0f3;
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }
        .guided-question-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          flex-wrap: wrap;
        }
        .guided-question-badge {
          display: inline-flex;
          align-items: center;
          gap: 0.45rem;
          background: #fdf2f2;
          color: #7a1010;
          border: 1px solid #fecaca;
          border-radius: 9999px;
          padding: 0.3rem 0.85rem;
          font-size: 0.8rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .q-badge-dot {
          font-size: 0.65rem;
          color: #7a1010;
        }
        .guided-back-btn {
          background: #f8fafc;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          padding: 0.4rem 0.85rem;
          font-size: 0.82rem;
          color: #475569;
          font-weight: 600;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          transition: all 0.15s ease;
        }
        .guided-back-btn:hover:not(:disabled) {
          background: #f1f5f9;
          color: #0f172a;
          border-color: #94a3b8;
        }
        .guided-question-step-content {
          display: flex;
          flex-direction: column;
          gap: 0.85rem;
        }
        .guided-question-title-box {
          display: flex;
          flex-direction: column;
          gap: 0.3rem;
        }
        .guided-question-title {
          font-size: 1.1rem;
          font-weight: 700;
          color: #1e293b;
          margin: 0;
          line-height: 1.35;
        }
        .guided-question-subtitle {
          font-size: 0.88rem;
          color: #64748b;
          margin: 0;
        }
        .career-search-wrapper {
          position: relative;
          display: flex;
          align-items: center;
          width: 100%;
        }
        .career-search-input {
          width: 100%;
          border: 1.5px solid #cbd5e1;
          border-radius: 10px;
          padding: 0.7rem 2.4rem 0.7rem 1rem;
          font-size: 0.94rem;
          outline: none;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
          background: #ffffff;
        }
        .career-search-input:focus {
          border-color: #7a1010;
          box-shadow: 0 0 0 3px rgba(122, 16, 16, 0.12);
        }
        .career-clear-btn {
          position: absolute;
          right: 0.75rem;
          background: #e2e8f0;
          border: none;
          border-radius: 50%;
          width: 22px;
          height: 22px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 0.75rem;
          color: #475569;
          cursor: pointer;
        }
        .career-options-list {
          display: flex;
          flex-wrap: wrap;
          gap: 0.5rem;
          max-height: 170px;
          overflow-y: auto;
          padding: 0.3rem 0.1rem;
        }
        .career-option-btn {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 20px;
          padding: 0.45rem 0.95rem;
          font-size: 0.86rem;
          font-weight: 500;
          color: #1e293b;
          cursor: pointer;
          transition: all 0.15s ease;
          text-align: left;
        }
        .career-option-btn:hover:not(:disabled) {
          background: #fdf2f2;
          border-color: #7a1010;
          color: #7a1010;
          transform: translateY(-1px);
        }
        .career-no-results {
          font-size: 0.88rem;
          color: #94a3b8;
          font-style: italic;
          margin: 0.3rem 0;
        }
        .career-special-options {
          display: flex;
          flex-wrap: wrap;
          gap: 0.65rem;
          align-items: center;
          padding-top: 0.6rem;
          border-top: 1px dashed #e2e8f0;
        }
        .career-special-btn {
          border-radius: 8px;
          padding: 0.55rem 1rem;
          font-size: 0.88rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .career-special-btn.secondary {
          background: #f1f5f9;
          border: 1px solid #cbd5e1;
          color: #334155;
        }
        .career-special-btn.secondary:hover {
          background: #e2e8f0;
          color: #0f172a;
        }
        .career-special-btn.neutral {
          background: #ffffff;
          border: 1px solid #94a3b8;
          color: #475569;
        }
        .career-special-btn.neutral:hover {
          background: #f8fafc;
          border-color: #64748b;
          color: #1e293b;
        }
        .custom-input-box {
          display: flex;
          gap: 0.5rem;
          align-items: center;
          flex: 1;
          flex-wrap: wrap;
        }
        .custom-career-input {
          flex: 1;
          min-width: 220px;
          border: 1.5px solid #cbd5e1;
          border-radius: 8px;
          padding: 0.5rem 0.85rem;
          font-size: 0.9rem;
          outline: none;
        }
        .custom-career-input:focus {
          border-color: #7a1010;
        }
        .custom-confirm-btn {
          background: #7a1010;
          color: #ffffff;
          border: none;
          border-radius: 8px;
          padding: 0.5rem 1rem;
          font-size: 0.86rem;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.15s ease;
        }
        .custom-confirm-btn:hover:not(:disabled) {
          background: #5c0c0c;
        }
        .custom-cancel-btn {
          background: transparent;
          color: #64748b;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          padding: 0.5rem 0.85rem;
          font-size: 0.86rem;
          cursor: pointer;
        }
        .single-choice-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
          gap: 0.65rem;
        }
        .choice-list-group {
          display: flex;
          flex-direction: column;
          gap: 0.55rem;
        }
        .choice-card-btn {
          background: #ffffff;
          border: 1.5px solid #cbd5e1;
          border-radius: 10px;
          padding: 0.8rem 1.1rem;
          font-size: 0.93rem;
          color: #1e293b;
          text-align: left;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.6rem;
          transition: all 0.15s ease;
        }
        .choice-card-btn:hover:not(:disabled) {
          border-color: #7a1010;
          background: #fdf2f2;
          color: #7a1010;
          transform: translateY(-1px);
          box-shadow: 0 3px 10px rgba(122, 16, 16, 0.09);
        }
        .choice-card-btn.recommended {
          border-color: #7a1010;
          background: #fff8f8;
        }
        .choice-card-btn.secondary {
          background: #f8fafc;
          border-style: dashed;
        }
        .choice-card-btn.neutral {
          background: #f1f5f9;
          color: #475569;
        }
        .choice-chip-suggested {
          background: #7a1010;
          color: #ffffff;
          font-size: 0.72rem;
          font-weight: 700;
          border-radius: 4px;
          padding: 0.2rem 0.5rem;
          letter-spacing: 0.03em;
        }
        .free-text-question-box {
          display: flex;
          flex-direction: column;
          gap: 0.6rem;
        }
        .guided-textarea {
          width: 100%;
          border: 1.5px solid #cbd5e1;
          border-radius: 10px;
          padding: 0.85rem;
          font-size: 0.95rem;
          font-family: inherit;
          resize: vertical;
          outline: none;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .guided-textarea:focus {
          border-color: #7a1010;
          box-shadow: 0 0 0 3px rgba(122, 16, 16, 0.12);
        }
        .guided-hint {
          font-size: 0.84rem;
          color: #64748b;
          margin: 0;
          line-height: 1.45;
        }
        .guided-hint strong {
          color: #334155;
        }
        .guided-actions-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          flex-wrap: wrap;
          padding-top: 0.4rem;
        }
        .guided-undecided-chip {
          background: #f8fafc;
          border: 1.5px dashed #94a3b8;
          border-radius: 20px;
          padding: 0.45rem 1rem;
          font-size: 0.84rem;
          font-weight: 500;
          color: #475569;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .guided-undecided-chip:hover:not(:disabled) {
          background: #f1f5f9;
          border-color: #64748b;
          color: #0f172a;
        }
        .guided-next-btn {
          background: #7a1010;
          color: #ffffff;
          border: none;
          border-radius: 8px;
          padding: 0.6rem 1.4rem;
          font-size: 0.92rem;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 0.45rem;
          transition: background 0.15s ease, transform 0.15s ease;
        }
        .guided-next-btn:hover:not(:disabled) {
          background: #5c0c0c;
          transform: translateY(-1px);
        }
        .guided-next-btn:disabled {
          background: #e2e8f0;
          color: #94a3b8;
          cursor: not-allowed;
          transform: none;
        }
        .home-composer-form {
          padding: 1.15rem 1.5rem;
          background: #ffffff;
          border-top: 1px solid #edf0f3;
          display: flex;
          align-items: center;
          gap: 1rem;
        }
        .home-input-container {
          flex: 1;
          display: flex;
          align-items: center;
          min-height: 58px;
          height: 58px;
          background: #ffffff;
          border: 1.5px solid #d8dce3;
          border-radius: 14px;
          padding: 0.35rem 1.25rem;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
          transition: border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
        }
        .home-input-container:focus-within {
          border-color: var(--crimson);
          box-shadow: 0 0 0 3px rgba(123, 17, 19, 0.1);
        }
        .home-input-container.disabled {
          background: #f8fafc;
          border-color: #e2e8f0;
        }
        .home-composer-input {
          flex: 1;
          width: 100%;
          min-height: 44px;
          border: none;
          outline: none;
          background: transparent;
          font-family: var(--font-body);
          font-size: 0.95rem;
          color: #1a1d21;
          padding: 0;
        }
        .home-composer-input::placeholder {
          color: #94a3b8;
        }
        .home-composer-input:disabled {
          cursor: not-allowed;
          color: #64748b;
        }
        .home-send-btn {
          flex: 0 0 195px;
          width: 195px;
          min-width: 180px;
          max-width: 220px;
          height: 58px;
          min-height: 58px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 0.85rem;
          border: none;
          border-radius: 9999px;
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          font-family: var(--font-body);
          font-size: 1.12rem;
          font-weight: 700;
          letter-spacing: -0.01em;
          cursor: pointer;
          box-shadow: 0 4px 14px rgba(122, 16, 16, 0.35);
          transition: background 0.15s ease, transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
        }
        .home-send-btn span {
          display: inline-block;
          line-height: 1;
        }
        .home-send-btn svg {
          width: 22px;
          height: 22px;
          stroke-width: 2.4;
          transition: transform 0.15s ease;
        }
        .home-send-btn:hover:not(:disabled) {
          background: #630c0c;
          transform: translateY(-1px);
          box-shadow: 0 6px 18px rgba(122, 16, 16, 0.42);
        }
        .home-send-btn:hover:not(:disabled) svg {
          transform: translateX(3px);
        }
        .home-send-btn:active:not(:disabled) {
          transform: translateY(0);
          box-shadow: 0 2px 8px rgba(122, 16, 16, 0.3);
        }
        .home-send-btn:disabled {
          background: #e2e8f0;
          color: #94a3b8;
          cursor: not-allowed;
          box-shadow: none;
          opacity: 0.85;
          transform: none;
        }
        .home-send-btn:disabled svg {
          stroke: #94a3b8;
        }
        .loading-row {
          display: flex;
          align-items: center;
          gap: 0.6rem;
          margin-top: 0.35rem;
          color: #4f5b6b;
          font-size: 0.88rem;
          font-weight: 700;
        }
        .eyebrow {
          color: var(--crimson);
          font-size: 0.76rem;
          font-weight: 900;
          letter-spacing: 0.05em;
          text-transform: uppercase;
        }
        .profile-layout {
          width: 100%;
          display: block;
          scroll-margin-top: 88px;
        }
        .profile-card {
          width: 100%;
          background: #ffffff;
          border: 1px solid #e5e7eb;
          border-radius: 14px;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.04);
          overflow: hidden;
        }
        .profile-card-header {
          padding: 1.5rem 2rem 1.3rem;
          border-bottom: 1px solid #f0f0f0;
          background: #ffffff;
        }
        .profile-card-header h2 {
          margin: 0 0 0.3rem;
          color: #7a1010;
          font-size: 1.45rem;
          font-weight: 800;
          letter-spacing: -0.01em;
        }
        .profile-card-header p {
          margin: 0;
          color: #595959;
          font-size: 0.92rem;
          line-height: 1.55;
        }
        .profile-card-body {
          padding: 1.5rem 2rem 2rem;
          display: grid;
          gap: 1.25rem;
        }
        .profile-details-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 1.25rem;
        }
        .profile-detail-item {
          background: #fcfcfc;
          border: 1px solid #e8eaed;
          border-radius: 10px;
          padding: 1.15rem 1.35rem;
          display: flex;
          flex-direction: column;
          gap: 0.4rem;
          position: relative;
          transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease, background 0.2s ease;
        }
        .profile-detail-item:hover {
          background: #ffffff;
          transform: translateY(-2px);
          box-shadow: 0 4px 14px rgba(15, 23, 42, 0.06);
          border-color: #cbd5e1;
        }
        .profile-detail-item.full-width {
          grid-column: 1 / -1;
        }
        .detail-header-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          margin-bottom: 0.25rem;
        }
        .detail-label {
          color: #7a1010;
          font-size: 0.76rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .detail-edit-btn {
          background: #ffffff;
          border: 1px solid #e5d6a3;
          color: #7a1010;
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          font-size: 0.75rem;
          font-weight: 700;
          cursor: pointer;
          padding: 0.28rem 0.7rem;
          border-radius: 20px;
          transition: all 0.2s ease;
        }
        .detail-edit-btn:hover {
          color: #7a1010;
          background: #e5d6a3;
          border-color: #e5d6a3;
        }
        .detail-edit-btn svg {
          width: 13px;
          height: 13px;
        }
        .detail-value {
          margin: 0;
          color: #262626;
          font-size: 0.95rem;
          font-weight: 600;
          line-height: 1.55;
        }
        .inline-edit-box {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          margin-top: 0.2rem;
        }
        .inline-edit-input {
          width: 100%;
          border: 1.5px solid #d1d5db;
          border-radius: 6px;
          padding: 0.5rem 0.75rem;
          font-size: 0.92rem;
          font-family: var(--font-body);
          color: #262626;
          outline: none;
          background: #ffffff;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .inline-edit-input:focus {
          border-color: #d9c581;
          box-shadow: 0 0 0 3px rgba(229, 214, 163, 0.45);
        }
        .inline-edit-input:disabled {
          background: #f5f5f5;
          cursor: not-allowed;
        }
        .inline-edit-actions {
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }
        .inline-save-btn {
          background: #7a1010;
          color: #ffffff;
          border: none;
          border-radius: 6px;
          padding: 0.4rem 0.75rem;
          font-size: 0.78rem;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          cursor: pointer;
          transition: background 0.15s ease, opacity 0.15s ease;
        }
        .inline-save-btn:hover:not(:disabled) {
          background: #630c0c;
        }
        .inline-save-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .inline-save-btn svg {
          width: 14px;
          height: 14px;
        }
        .inline-cancel-btn {
          background: #ffffff;
          color: #595959;
          border: 1px solid #e5e7eb;
          border-radius: 6px;
          padding: 0.4rem 0.75rem;
          font-size: 0.78rem;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .inline-cancel-btn:hover:not(:disabled) {
          background: #f5f5f5;
          color: #262626;
          border-color: #d1d5db;
        }
        .inline-cancel-btn svg {
          width: 14px;
          height: 14px;
        }
        .profile-feedback-alert {
          padding: 0.75rem 1rem;
          border-radius: 8px;
          font-size: 0.88rem;
          font-weight: 600;
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }
        .profile-feedback-alert.success {
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          color: #166534;
        }
        .profile-feedback-alert.error {
          background: #fef2f2;
          border: 1px solid #fecaca;
          color: #991b1b;
        }
        .profile-actions-bar {
          display: flex;
          align-items: center;
          gap: 0.85rem;
          margin-top: 0.75rem;
          flex-wrap: wrap;
        }
        .profile-actions-bar .primary-action {
          background: #7a1010;
          color: #ffffff;
          border: none;
          transition: all 0.2s ease;
        }
        .profile-actions-bar .primary-action:hover {
          background: #630c0c;
        }
        .profile-actions-bar .outline-action {
          background: #ffffff;
          color: #7a1010;
          border: 1px solid #e5d6a3;
          transition: all 0.2s ease;
        }
        .profile-actions-bar .outline-action:hover {
          background: #e5d6a3;
          color: #7a1010;
          border-color: #e5d6a3;
        }
        .profile-empty-content {
          text-align: center;
          padding: 2.5rem 1.5rem;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.5rem;
          max-width: 540px;
          margin: 0 auto;
        }
        .profile-empty-content p {
          color: #7a1010;
          font-size: 1.15rem;
          font-weight: 800;
          margin: 0;
        }
        .profile-empty-content span {
          color: #595959;
          font-size: 0.92rem;
          line-height: 1.6;
        }
        .profile-empty-content strong {
          color: #7a1010;
        }
        .selected-card {
          width: 100%;
          background: #fff;
          border: 1px solid #e6e9ee;
          border-radius: 14px;
          box-shadow: 0 16px 36px rgba(22, 31, 44, 0.06);
          padding: clamp(1.1rem, 3vw, 1.75rem);
          display: grid;
          gap: 1.1rem;
        }
        .form-section-title {
          border-bottom: 1px solid #e6e9ee;
          padding-bottom: 1rem;
        }
        .form-section-title span {
          display: block;
          color: #17191c;
          font-size: clamp(1.35rem, 3vw, 1.9rem);
          font-weight: 900;
          margin-bottom: 0.25rem;
          letter-spacing: 0;
        }
        .form-section-title p {
          margin: 0;
          color: #647184;
          max-width: 720px;
          font-size: 0.95rem;
          line-height: 1.55;
        }
        .form-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 1.15rem;
        }
        .orientation-field {
          display: grid;
          gap: 0.5rem;
        }
        .orientation-field > span {
          color: #1a1d21;
          font-size: 0.88rem;
          font-weight: 700;
        }
        .orientation-field input,
        .orientation-field textarea {
          width: 100%;
          border: 1.5px solid #d8dce3;
          border-radius: 8px;
          padding: 0.82rem 0.95rem;
          color: #1a1d21;
          background: #fafbfc;
          font-family: var(--font-body);
          font-size: 0.92rem;
          outline: none;
          transition: border-color 0.15s ease;
        }
        .orientation-field input::placeholder,
        .orientation-field textarea::placeholder {
          color: #9ca3af;
        }
        .orientation-field textarea {
          resize: vertical;
          line-height: 1.6;
        }
        .orientation-field input:focus,
        .orientation-field textarea:focus {
          border-color: var(--crimson);
          background: #fff;
        }
        .profile-submit-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          margin-top: 0.35rem;
          min-height: 50px;
          background: var(--crimson);
          color: #fff;
          border: 0;
          border-radius: 8px;
          font: inherit;
          font-size: 0.98rem;
          font-weight: 800;
          cursor: pointer;
          transition: background 0.15s ease;
        }
        .profile-submit-btn:hover {
          background: var(--crimson-dark);
        }
        .profile-submit-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .loading-box {
          display: flex;
          align-items: center;
          gap: 0.7rem;
          border: 1px solid #e2e5ea;
          background: #fafbfc;
          color: #1a1d21;
          border-radius: 8px;
          padding: 0.85rem 1rem;
          font-size: 0.88rem;
          font-weight: 700;
        }
        .loading-spinner {
          width: 18px;
          height: 18px;
          border: 2.5px solid rgba(158, 27, 27, 0.15);
          border-top-color: var(--crimson);
          border-radius: 50%;
          animation: spin 0.7s linear infinite;
          flex-shrink: 0;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        .consent-row {
          display: flex;
          align-items: flex-start;
          gap: 0.65rem;
          color: #4f5b6b;
          font-size: 0.85rem;
          line-height: 1.55;
        }
        .consent-row input {
          margin-top: 0.2rem;
          accent-color: var(--crimson);
        }
        .privacy-note {
          color: #647184;
          font-size: 0.82rem;
          margin: 0;
        }
        .primary-action,
        .secondary-action,
        .outline-action {
          border-radius: 9px;
          border: 0;
          min-height: 42px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 0.5rem;
          padding: 0.72rem 1rem;
          font: inherit;
          font-size: 0.86rem;
          font-weight: 900;
          cursor: pointer;
          text-decoration: none;
        }
        .primary-action {
          background: var(--crimson);
          color: #fff;
        }
        .primary-action:hover {
          background: var(--crimson-dark);
        }
        .primary-action:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }
        .primary-action.compact {
          min-height: 38px;
          padding: 0.58rem 0.85rem;
        }
        .secondary-action {
          background: #f1f4f8;
          color: #2f3b4a;
        }
        .restart-conversation-btn {
          background: #e5d6a4;
          color: #222222;
          box-shadow: 0 3px 10px rgba(113, 91, 24, 0.12);
          transition: background 0.18s ease, transform 0.18s ease, box-shadow 0.18s ease;
        }
        .restart-conversation-btn:hover {
          background: #d9c581;
          transform: translateY(-1px);
          box-shadow: 0 5px 14px rgba(113, 91, 24, 0.18);
        }
        .outline-action {
          background: #fff;
          color: var(--crimson);
          border: 1px solid rgba(158, 27, 27, 0.45);
        }
        .outline-action.full {
          width: 100%;
        }
        .loading-box {
          border: 1px solid rgba(201, 149, 42, 0.34);
          background: rgba(201, 149, 42, 0.1);
          color: #17191c;
          border-radius: 14px;
          padding: 0.85rem 1rem;
          font-size: 0.88rem;
          font-weight: 900;
        }
        .error-text {
          color: var(--crimson);
          font-size: 0.86rem;
          font-weight: 900;
          margin: 0;
        }
        .tabs {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          margin-bottom: 1rem;
        }
        .results-header {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 1rem;
          background: #fff;
          border: 1px solid #e6e9ee;
          border-radius: 10px;
          padding: 1rem 1.1rem;
          margin-bottom: 1rem;
          box-shadow: 0 10px 24px rgba(22, 31, 44, 0.045);
        }
        .results-header h1 {
          margin: 0.35rem 0 0.35rem;
          color: #17191c;
          font-size: clamp(1.55rem, 3vw, 2.15rem);
          letter-spacing: 0;
        }
        .results-header p {
          margin: 0;
          color: #4f5b6b;
          line-height: 1.55;
        }
        .case-code {
          display: inline-flex;
          width: fit-content;
          margin-top: 0.75rem;
          border: 1px solid #e6e9ee;
          border-radius: 8px;
          background: #fafafa;
          color: #647184;
          padding: 0.35rem 0.6rem;
          font-size: 0.76rem;
          font-weight: 900;
        }
        .results-actions {
          display: flex;
          align-items: center;
          gap: 0.55rem;
          flex: 0 0 auto;
        }
        .tabs button {
          border: 1px solid #dfe4ea;
          background: #fff;
          color: #394452;
          border-radius: 9px;
          padding: 0.62rem 1rem;
          font: inherit;
          font-size: 0.88rem;
          font-weight: 900;
          cursor: pointer;
        }
        .tabs button.active {
          background: var(--crimson-dark);
          border-color: var(--crimson-dark);
          color: #fff;
        }
        .chat-view {
          flex: 1;
          padding-bottom: 132px;
          background: #fff;
          border: 1px solid #e6e9ee;
          border-radius: 10px;
          padding: 1rem 1rem 118px;
        }
        .recommendations-container {
          display: flex;
          flex-direction: column;
          gap: 1.25rem;
          width: 100%;
        }
        .recommendations-header-card {
          width: 100%;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 1.5rem 1.75rem;
        }
        .recommendations-header-card h2 {
          margin: 0 0 0.35rem;
          color: #0f172a;
          font-size: 1.35rem;
          font-weight: 700;
          letter-spacing: -0.01em;
        }
        .recommendations-header-desc {
          margin: 0;
          color: #475569;
          font-size: 0.94rem;
          line-height: 1.55;
        }
        .rec-dashboard-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 1.25rem;
          width: 100%;
          align-items: stretch;
        }
        .rec-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 1.5rem 1.6rem;
          display: flex;
          flex-direction: column;
          gap: 0.85rem;
        }
        .rec-card-title {
          font-size: 1.15rem;
          font-weight: 700;
          color: #0f172a;
          margin: 0;
          line-height: 1.35;
          padding-bottom: 0.75rem;
          border-bottom: 1px solid #f1f5f9;
        }
        .rec-profile-table {
          display: flex;
          flex-direction: column;
        }
        .rec-profile-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding: 0.65rem 0;
          border-bottom: 1px solid #f1f5f9;
          font-size: 0.88rem;
        }
        .rec-profile-row:last-child {
          border-bottom: none;
        }
        .rec-profile-name {
          color: #475569;
          font-weight: 500;
        }
        .rec-val-neutral {
          color: #1e293b;
          font-weight: 600;
          text-align: right;
        }
        .rec-val-status {
          color: var(--crimson-dark, #7a1010);
          font-weight: 700;
          text-align: right;
        }
        .rec-val-filled {
          color: #0f172a;
          font-weight: 600;
          text-align: right;
        }
        .rec-actions-bar {
          display: flex;
          align-items: center;
          padding-top: 0.5rem;
        }
        .rec-btn-primary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          font-family: var(--font-body);
          font-size: 0.92rem;
          font-weight: 600;
          height: 44px;
          padding: 0 1.85rem;
          border: none;
          border-radius: 6px;
          cursor: pointer;
          transition: background 0.15s ease;
        }
        .rec-btn-primary:hover {
          background: #630c0c;
        }
        .rec-btn-primary:active {
          background: #540808;
        }
        .rec-btn-secondary {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: #ffffff;
          color: #334155;
          font-family: var(--font-body);
          font-size: 0.9rem;
          font-weight: 600;
          height: 42px;
          padding: 0 1.25rem;
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          cursor: pointer;
          transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
        }
        .rec-btn-secondary:hover {
          background: #f8fafc;
          border-color: #94a3b8;
          color: #0f172a;
        }
        .catalog-view {
          display: flex;
          flex-direction: column;
          gap: 1.25rem;
          width: 100%;
        }
        .catalog-header-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 1.5rem 1.75rem;
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 1.5rem;
          flex-wrap: wrap;
        }
        .catalog-header-content {
          flex: 1 1 320px;
        }
        .catalog-header-card h2 {
          margin: 0 0 0.35rem;
          color: #0f172a;
          font-size: 1.35rem;
          font-weight: 700;
          letter-spacing: -0.01em;
        }
        .catalog-header-card p {
          margin: 0;
          color: #475569;
          font-size: 0.94rem;
          line-height: 1.55;
        }
        .catalog-area-filter {
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
          min-width: 240px;
          flex: 0 0 auto;
        }
        .catalog-filter-label {
          font-size: 0.75rem;
          font-weight: 600;
          color: #64748b;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .catalog-filter-select {
          height: 38px;
          padding: 0 0.85rem;
          border: 1px solid #cbd5e1;
          border-radius: 6px;
          font-size: 0.88rem;
          color: #1e293b;
          background: #ffffff;
          font-family: var(--font-body);
          cursor: pointer;
          transition: border-color 0.15s ease;
        }
        .catalog-filter-select:focus {
          border-color: var(--crimson-dark, #7a1010);
          outline: none;
        }
        .catalog-cards-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
          gap: 1.25rem;
          width: 100%;
        }
        .academic-catalog-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          transition: border-color 0.15s ease;
        }
        .academic-catalog-card:hover {
          border-color: #cbd5e1;
        }
        .catalog-card-visual {
          height: 175px;
          width: 100%;
          position: relative;
          background: #f8fafc;
          border-bottom: 1px solid #f1f5f9;
          overflow: hidden;
        }
        .catalog-card-visual img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }
        .catalog-card-placeholder {
          width: 100%;
          height: 100%;
          display: grid;
          place-items: center;
          background: #f8fafc;
          color: #94a3b8;
          font-weight: 700;
          font-size: 0.88rem;
          letter-spacing: 0.08em;
          text-transform: uppercase;
        }
        .catalog-card-body {
          padding: 1.25rem 1.35rem 1.25rem;
          display: flex;
          flex-direction: column;
          flex: 1;
          gap: 0.65rem;
        }
        .catalog-card-type {
          font-size: 0.8rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--crimson-dark, #7a1010);
        }
        .catalog-card-title {
          font-size: 1.1rem;
          font-weight: 700;
          color: #0f172a;
          line-height: 1.35;
          margin: 0;
        }
        .catalog-card-desc {
          font-size: 0.88rem;
          color: #475569;
          line-height: 1.5;
          margin: 0;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
        }
        .catalog-card-meta-list {
          display: flex;
          flex-direction: column;
          gap: 0.45rem;
          padding: 0.75rem 0;
          margin-top: auto;
          border-top: 1px solid #f1f5f9;
        }
        .catalog-meta-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 0.88rem;
        }
        .catalog-meta-label {
          color: #64748b;
          font-weight: 500;
        }
        .catalog-meta-val {
          color: #1e293b;
          font-weight: 600;
          text-align: right;
        }
        .catalog-card-footer {
          padding-top: 0.35rem;
        }
        .catalog-card-action-btn {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          height: 40px;
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          font-family: var(--font-body);
          font-size: 0.9rem;
          font-weight: 600;
          border-radius: 6px;
          text-decoration: none;
          transition: background 0.15s ease;
        }
        .catalog-card-action-btn:hover {
          background: #630c0c;
        }
        .catalog-empty-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 2.5rem 1.5rem;
          text-align: center;
          color: #64748b;
          font-size: 0.92rem;
        }
        .results-header {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 1rem;
          background: #fff;
          border: 1px solid #e2e5ea;
          border-radius: 10px;
          padding: 1.25rem 1.5rem;
          margin-bottom: 1rem;
          box-shadow: 0 2px 10px rgba(22, 31, 44, 0.04);
        }
        .results-header h1 {
          margin: 0.25rem 0 0.25rem;
          color: #1a1d21;
          font-size: clamp(1.4rem, 2.5vw, 1.85rem);
          font-weight: 800;
          letter-spacing: -0.01em;
        }
        .results-header p {
          margin: 0;
          color: #5f6b7a;
          line-height: 1.55;
          font-size: 0.9rem;
        }
        .case-code {
          display: inline-flex;
          width: fit-content;
          margin-top: 0.65rem;
          border: 1px solid #e2e5ea;
          border-radius: 6px;
          background: #fafbfc;
          color: #5f6b7a;
          padding: 0.3rem 0.6rem;
          font-size: 0.76rem;
          font-weight: 700;
        }
        .results-actions {
          display: flex;
          align-items: center;
          gap: 0.55rem;
          flex: 0 0 auto;
        }
        .tabs {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          margin-bottom: 1rem;
        }
        .tabs button {
          border: 1px solid #dfe4ea;
          background: #fff;
          color: #394452;
          border-radius: 8px;
          padding: 0.62rem 1rem;
          font: inherit;
          font-size: 0.88rem;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.15s ease, border-color 0.15s ease;
        }
        .tabs button.active {
          background: var(--crimson-dark);
          border-color: var(--crimson-dark);
          color: #fff;
        }
        .chat-view {
          flex: 1;
          padding-bottom: 132px;
          background: #fff;
          border: 1px solid #e2e5ea;
          border-radius: 10px;
          padding: 1.25rem 1.25rem 118px;
        }
        .messages {
          display: grid;
          gap: 1rem;
        }
        .message-row {
          display: flex;
          gap: 0.65rem;
          align-items: flex-start;
        }
        .message-row.user {
          justify-content: flex-end;
        }
        .message-bubble {
          max-width: 75%;
          background: #fff;
          border: 1px solid #e6e9ee;
          border-radius: 10px;
          padding: 0.9rem 1rem;
          box-shadow: 0 8px 18px rgba(22, 31, 44, 0.04);
          color: #17191c;
        }
        .message-row.user .message-bubble {
          background: var(--crimson-dark);
          color: #fff;
          border-color: var(--crimson-dark);
        }
        .message-bubble strong {
          display: block;
          color: var(--crimson-dark);
          font-size: 0.85rem;
          margin-bottom: 0.35rem;
        }
        .message-bubble p {
          margin: 0;
          color: inherit;
          white-space: pre-wrap;
          line-height: 1.65;
        }
        .typing {
          font-weight: 700;
          color: #4f5b6b;
        }
        .bot-avatar {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          border: 1.5px solid #e2e5ea;
          background: #fff;
          display: grid;
          place-items: center;
          flex: 0 0 auto;
          overflow: hidden;
        }
        .bot-avatar img {
          width: 28px;
          height: 28px;
          object-fit: contain;
          display: block;
        }
        /* DASHBOARD RECOMMENDATIONS */
        .dashboard-recommendations-wrapper {
          display: flex;
          flex-direction: column;
          gap: 1.5rem;
          width: 100%;
        }
        .dashboard-header-block {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 1.5rem;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 1.5rem 1.75rem;
        }
        .dashboard-header-text {
          flex: 1 1 320px;
        }
        .dashboard-main-title {
          margin: 0 0 0.35rem;
          color: #171717;
          font-size: 1.35rem;
          font-weight: 700;
          letter-spacing: -0.01em;
        }
        .dashboard-main-desc {
          margin: 0;
          color: #171717;
          font-size: 0.94rem;
          line-height: 1.55;
        }
        .dashboard-header-buttons {
          display: flex;
          align-items: center;
          gap: 0.65rem;
          flex-shrink: 0;
          flex-wrap: wrap;
        }
        .dashboard-session-code {
          font-size: 0.78rem;
          font-weight: 600;
          color: #171717;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          padding: 0.4rem 0.75rem;
          border-radius: 6px;
        }
        .btn-dashboard-outline {
          border: 1px solid #cbd5e1;
          background: #ffffff;
          color: #171717;
          border-radius: 6px;
          padding: 0.45rem 0.9rem;
          font: inherit;
          font-size: 0.82rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .btn-dashboard-outline:hover {
          background: #f8fafc;
          border-color: #94a3b8;
          color: #171717;
        }
        .btn-dashboard-subtle {
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          color: #171717;
          border-radius: 6px;
          padding: 0.45rem 0.9rem;
          font: inherit;
          font-size: 0.82rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .btn-dashboard-subtle:hover {
          background: #f1f5f9;
          color: #171717;
        }

        /* 2. BLOQUE B: PERFIL ANALIZADO */
        .profile-analyzed-panel {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          padding: 1.15rem 1.4rem;
          display: flex;
          flex-direction: column;
          gap: 0.85rem;
          box-shadow: 0 2px 10px rgba(15, 23, 42, 0.03);
        }
        .profile-panel-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding-bottom: 0.65rem;
          border-bottom: 1px solid #f1f5f9;
        }
        .profile-panel-title {
          font-size: 0.95rem;
          font-weight: 800;
          color: #171717;
          letter-spacing: -0.01em;
          margin: 0;
        }
        .profile-panel-edit-btn {
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          color: #171717;
          font: inherit;
          font-size: 0.78rem;
          font-weight: 700;
          cursor: pointer;
          border-radius: 6px;
          padding: 0.3rem 0.7rem;
          transition: all 0.15s ease;
        }
        .profile-panel-edit-btn:hover {
          background: #ffffff;
          color: var(--crimson-dark, #7a1010);
          border-color: #7a1010;
        }
        .profile-panel-body {
          display: flex;
          align-items: center;
          gap: 1.35rem;
        }
        .profile-panel-avatar-box {
          width: 74px;
          height: 74px;
          border-radius: 10px;
          border: 1px solid #e2e8f0;
          background: #f8fafc;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          flex-shrink: 0;
        }
        .profile-data-stacked {
          display: flex;
          flex-direction: column;
          gap: 0.45rem;
          flex: 1;
          min-width: 0;
        }
        .profile-data-row {
          display: flex;
          align-items: baseline;
          gap: 0.75rem;
          border-bottom: 1px solid #f1f5f9;
          padding-bottom: 0.35rem;
        }
        .profile-data-row:last-child {
          border-bottom: none;
          padding-bottom: 0;
        }
        .profile-data-row .profile-data-label {
          font-size: 0.73rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #171717;
          min-width: 78px;
          flex-shrink: 0;
        }
        .profile-data-row .profile-data-value {
          font-size: 0.9rem;
          font-weight: 600;
          color: #171717;
          line-height: 1.4;
          overflow-wrap: anywhere;
        }

        /* TABS */
        .dashboard-nav-tabs {
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }
        .dashboard-tab-btn {
          border: 1px solid #e2e8f0;
          background: #ffffff;
          color: #171717;
          border-radius: 6px;
          padding: 0.55rem 1rem;
          font: inherit;
          font-size: 0.85rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .dashboard-tab-btn:hover {
          background: #f8fafc;
          color: #171717;
        }
        .dashboard-tab-btn.active {
          background: #171717;
          border-color: #171717;
          color: #ffffff;
        }

        /* BLOQUE C: PANEL PRINCIPAL DE RECOMENDACIÓN */
        .recommendations-content-area {
          display: flex;
          flex-direction: column;
          gap: 1.5rem;
        }
        .dashboard-results-section {
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }
        .results-section-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          padding-bottom: 0.5rem;
          border-bottom: 1px solid #e2e8f0;
        }
        .results-section-heading {
          margin: 0;
          font-size: 1.05rem;
          font-weight: 700;
          color: #171717;
          letter-spacing: -0.01em;
        }
        .results-section-caption {
          font-size: 0.82rem;
          color: #171717;
          font-weight: 500;
        }
        .recommendations-container {
          display: flex;
          flex-direction: column;
          gap: 1.25rem;
        }
        .course-recommendation-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
        }
        .card-inner-body {
          padding: 1.5rem 1.75rem 1.25rem;
          display: flex;
          flex-direction: column;
          gap: 1.25rem;
        }
        .card-top-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.75rem;
          flex-wrap: wrap;
        }
        .card-top-tags {
          display: flex;
          align-items: center;
          gap: 0.5rem;
          flex-wrap: wrap;
        }
        .course-type-tag {
          display: inline-flex;
          align-items: center;
          background: #f8fafc;
          color: var(--crimson-dark, #7a1010);
          border: 1px solid #cbd5e1;
          border-radius: 4px;
          padding: 0.25rem 0.65rem;
          font-size: 0.74rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }
        .affinity-indicator-tag {
          display: inline-flex;
          align-items: center;
          background: #ffffff;
          color: #171717;
          border: 1px solid #cbd5e1;
          border-radius: 4px;
          padding: 0.25rem 0.65rem;
          font-size: 0.74rem;
          font-weight: 600;
        }
        .course-option-counter {
          font-size: 0.78rem;
          font-weight: 600;
          color: #171717;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          padding: 0.25rem 0.6rem;
          border-radius: 4px;
        }
        .course-name-title {
          margin: 0;
          color: #171717;
          font-size: 1.4rem;
          font-weight: 800;
          line-height: 1.3;
          letter-spacing: -0.01em;
        }
        .course-short-desc {
          margin: 0;
          color: #171717;
          font-size: 0.92rem;
          line-height: 1.55;
          word-break: normal;
          overflow-wrap: break-word;
        }

        /* INFORMACIÓN CLAVE: 4 COLUMNAS */
        .course-summary-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 0.75rem;
        }
        .summary-cell {
          display: flex;
          flex-direction: column;
          gap: 0.25rem;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 6px;
          padding: 0.65rem 0.85rem;
        }
        .summary-label {
          font-size: 0.68rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #171717;
        }
        .summary-value {
          font-size: 0.88rem;
          font-weight: 600;
          color: #171717;
          line-height: 1.35;
          word-break: normal;
          overflow-wrap: break-word;
        }
        .summary-value.summary-price {
          color: var(--crimson-dark, #7a1010);
          font-weight: 700;
        }

        /* COINCIDENCIA CON EL PERFIL */
        .compatibility-gauge-block {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 0.85rem 1.15rem;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        .compatibility-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 0.5rem;
        }
        .compatibility-title {
          font-size: 0.8rem;
          font-weight: 700;
          color: #171717;
          letter-spacing: 0.01em;
        }
        .compatibility-score {
          font-size: 0.82rem;
          font-weight: 700;
          color: var(--crimson-dark, #7a1010);
        }
        .compatibility-track {
          width: 100%;
          height: 7px;
          background: #e2e8f0;
          border-radius: 999px;
          overflow: hidden;
        }
        .compatibility-fill {
          height: 100%;
          background: var(--crimson-dark, #7a1010);
          border-radius: 999px;
          transition: width 0.3s ease;
        }

        /* 5.4 DOS COLUMNAS: DIRIGIDO A + ¿POR QUÉ SE RECOMIENDA? */
        .card-detail-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 1rem;
        }
        .detail-grid-block {
          display: flex;
          flex-direction: column;
          gap: 0.65rem;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 1rem 1.15rem;
        }
        .detail-block-title {
          font-size: 0.8rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #171717;
          padding-bottom: 0.45rem;
          border-bottom: 1px solid #f1f5f9;
        }
        .detail-bullet-list {
          margin: 0;
          padding-left: 1.15rem;
          list-style-type: disc;
          display: flex;
          flex-direction: column;
          gap: 0.4rem;
        }
        .detail-bullet-list li {
          font-size: 0.85rem;
          color: #171717;
          line-height: 1.5;
        }
        .detail-bullet-list li::marker {
          color: #94a3b8;
          font-size: 0.8em;
        }
        .detail-fallback-text {
          margin: 0;
          font-size: 0.85rem;
          color: #171717;
          line-height: 1.5;
        }
        .recommendation-explanation-copy { display: grid; gap: 0.75rem; }
        .recommendation-explanation-copy strong { font-weight: 700; color: var(--crimson-dark, #7A1010); }
        .recommendation-explanation-copy .recommendation-reason-list { margin: 0; padding-left: 1.4rem; }
        .recommendation-explanation-copy ul.recommendation-reason-list { list-style-type: disc; }
        .recommendation-explanation-copy ol.recommendation-reason-list { list-style-type: decimal; }
        .recommendation-reason-list li + li { margin-top: 0.4rem; }
        .recommendation-reason-list li::marker { color: var(--crimson-dark, #7A1010); }
        .recommendation-reason-text {
          margin: 0;
          color: #171717;
          font-size: 0.86rem;
          line-height: 1.6;
        }

        /* 6. BOTONES DE ACCIÓN */
        .card-actions-panel {
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
          padding: 1.25rem 1.75rem 1.35rem;
          background: #ffffff;
          border-top: 1px solid #f1f5f9;
        }
        .btn-select-course-primary {
          width: 100%;
          border: none;
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          font-weight: 700;
          font-size: 0.95rem;
          padding: 0.75rem 1.25rem;
          border-radius: 6px;
          cursor: pointer;
          letter-spacing: 0.01em;
          transition: background 0.15s ease;
          text-align: center;
        }
        .btn-select-course-primary:hover {
          background: #5d0c0c;
        }
        .secondary-buttons-row {
          display: flex;
          align-items: center;
          gap: 0.65rem;
          flex-wrap: wrap;
        }
        .btn-action-secondary {
          flex: 1 1 auto;
          min-height: 38px;
          background: #ffffff;
          border: 1px solid #cbd5e1;
          color: #171717;
          border-radius: 6px;
          padding: 0.5rem 0.95rem;
          font-size: 0.84rem;
          font-weight: 600;
          cursor: pointer;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          text-align: center;
          transition: all 0.15s ease;
        }
        .btn-action-secondary:hover {
          background: #f8fafc;
          border-color: #94a3b8;
          color: #171717;
        }

        /* BLOQUE D: ASISTENTE INSTITUCIONAL / CONSULTAS */
        .assistant-consultation-section {
          background: transparent;
          border: none;
          padding: 1.15rem 1.25rem;
          display: flex;
          flex-direction: column;
          gap: 0.85rem;
          height: 100%;
          overflow: hidden;
          box-sizing: border-box;
        }
        .consultation-section-header {
          display: flex;
          flex-direction: column;
          gap: 0.25rem;
          padding-bottom: 0.65rem;
          border-bottom: 1px solid #f1f5f9;
          flex-shrink: 0;
        }
        .consultation-section-title {
          font-size: 1.05rem;
          font-weight: 800;
          color: #111111;
          margin: 0;
          line-height: 1.3;
        }
        .chat-panel-subtitle {
          font-size: 0.76rem;
          color: #171717;
          font-weight: 500;
          display: block;
          margin-top: 0.1rem;
        }
        .chat-panel-course-badge {
          margin-top: 0.35rem;
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 6px;
          padding: 0.2rem 0.55rem;
          max-width: 100%;
        }
        .course-badge-label {
          font-size: 0.68rem;
          font-weight: 700;
          color: #171717;
          text-transform: uppercase;
          flex-shrink: 0;
        }
        .course-badge-title {
          font-size: 0.76rem;
          font-weight: 700;
          color: #111111;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .consultation-note {
          font-size: 0.88rem;
          color: #171717;
          margin: 0;
          line-height: 1.5;
        }
        .consultation-suggestions-bar {
          display: flex;
          flex-direction: column;
          gap: 0.45rem;
          flex-shrink: 0;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          padding: 0.85rem 0.95rem;
          margin-bottom: 0.5rem;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
        }
        .suggestions-prompt-label {
          font-size: 0.72rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: #000000;
        }
        .suggestions-chips-group {
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
          width: 100%;
          overflow: visible;
          max-height: none;
        }
        .suggestion-query-btn {
          width: 100%;
          border: 1px solid #e2e8f0;
          background: #ffffff;
          color: #171717;
          font-size: 0.8rem;
          font-weight: 500;
          border-radius: 6px;
          padding: 0.45rem 0.75rem;
          cursor: pointer;
          transition: background 0.18s ease, border-color 0.18s ease, color 0.18s ease, transform 0.12s ease;
          text-align: left;
          line-height: 1.35;
          display: flex;
          align-items: center;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03);
        }
        .suggestion-query-btn:hover {
          background: #f3f4f6;
          border-color: #9ca3af;
          color: #111111;
          transform: translateX(2px);
        }
        .suggestion-query-btn:active {
          transform: translateX(0);
          background: #e5e7eb;
        }
        .toggle-suggestions-btn {
          background: transparent;
          border: none;
          color: #111111;
          font-size: 0.76rem;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 0.35rem;
          padding: 0.2rem 0;
          margin-top: 0.1rem;
          transition: color 0.15s ease;
          align-self: flex-start;
        }
        .toggle-suggestions-btn:hover {
          color: #4b5563;
          text-decoration: underline;
        }
        .toggle-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          transition: transform 0.2s ease;
        }
        .toggle-icon.expanded {
          transform: rotate(180deg);
        }
        .consultation-qa-history {
          display: flex;
          flex-direction: column;
          gap: 0.85rem;
          padding: 0.75rem 0.35rem;
          border-top: 1px solid #e5e7eb;
          flex: 1 1 auto;
          overflow-y: auto;
          min-height: 0;
        }
        .consultation-qa-history::-webkit-scrollbar {
          width: 5px;
        }
        .consultation-qa-history::-webkit-scrollbar-track {
          background: transparent;
        }
        .consultation-qa-history::-webkit-scrollbar-thumb {
          background: #d1d5db;
          border-radius: 4px;
        }
        .consultation-qa-history::-webkit-scrollbar-thumb:hover {
          background: #9ca3af;
        }
        .qa-empty-placeholder {
          display: flex;
          align-items: center;
          justify-content: center;
          height: 100%;
          min-height: 120px;
          padding: 1.5rem 1rem;
          text-align: center;
          color: #6b7280;
          font-size: 0.84rem;
          line-height: 1.5;
        }
        .qa-empty-placeholder p {
          margin: 0;
        }
        .qa-message-row {
          display: flex;
          flex-direction: column;
          width: 100%;
        }
        .qa-message-row.user {
          align-items: flex-end;
        }
        .qa-message-row.assistant {
          align-items: flex-start;
        }
        .qa-bubble {
          max-width: 84%;
          border-radius: 12px;
          padding: 0.75rem 0.95rem;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
        }
        .qa-message-row.user .qa-bubble {
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          border: 1px solid var(--crimson-dark, #7a1010);
          border-bottom-right-radius: 2px;
          margin-left: auto;
        }
        .qa-message-row.user .qa-author {
          color: #9ca3af;
          text-align: right;
        }
        .qa-message-row.user .qa-text {
          color: #ffffff;
        }
        .qa-message-row.assistant .qa-bubble {
          background: #f3f4f6;
          color: #111111;
          border: 1px solid #e5e7eb;
          border-bottom-left-radius: 2px;
          margin-right: auto;
        }
        .qa-message-row.assistant .qa-author {
          color: #4b5563;
        }
        .qa-author {
          display: block;
          font-size: 0.7rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          margin-bottom: 0.25rem;
        }
        .qa-text {
          font-size: 0.88rem;
          margin: 0;
          line-height: 1.55;
          word-break: break-word;
          overflow-wrap: break-word;
          white-space: pre-wrap;
          color: inherit;
        }
        .qa-sources-collapsible {
          margin-top: 0.6rem;
          border-top: 1px solid #e5e7eb;
          padding-top: 0.45rem;
          width: 100%;
        }
        .qa-sources-summary {
          font-size: 0.78rem;
          font-weight: 700;
          color: #111111;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: space-between;
          user-select: none;
          padding: 0.2rem 0;
          list-style: none;
        }
        .qa-sources-summary::-webkit-details-marker {
          display: none;
        }
        .qa-sources-summary .summary-title-text {
          font-size: 0.78rem;
          font-weight: 700;
          color: #4b5563;
        }
        .qa-sources-summary .summary-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: #6b7280;
          transition: transform 0.2s ease;
        }
        .qa-sources-collapsible[open] .qa-sources-summary .summary-icon {
          transform: rotate(180deg);
        }
        .qa-sources-cards-list {
          margin-top: 0.5rem;
          display: flex;
          flex-direction: column;
          gap: 0.45rem;
          width: 100%;
        }
        .source-card-item {
          background: #ffffff;
          border: 1px solid #e5e7eb;
          border-radius: 8px;
          padding: 0.6rem 0.8rem;
          display: flex;
          flex-direction: column;
          gap: 0.18rem;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.03);
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
        }
        .source-card-item:hover {
          border-color: #d1d5db;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.05);
        }
        .source-card-title {
          margin: 0;
          font-size: 0.82rem;
          font-weight: 700;
          color: #111111;
          line-height: 1.35;
          word-break: break-word;
        }
        .source-card-subtitle {
          font-size: 0.73rem;
          color: #6b7280;
          font-weight: 500;
          display: block;
        }
        .source-card-link {
          display: inline-flex;
          align-items: center;
          margin-top: 0.2rem;
          font-size: 0.78rem;
          font-weight: 700;
          color: #111111;
          text-decoration: underline;
          transition: color 0.15s ease;
        }
        .source-card-link:hover {
          color: #4b5563;
        }
        .source-toggle-more-btn {
          background: transparent;
          border: none;
          color: #111111;
          font-size: 0.76rem;
          font-weight: 700;
          cursor: pointer;
          padding: 0.25rem 0;
          text-align: left;
          transition: color 0.15s ease;
          align-self: flex-start;
        }
        .source-toggle-more-btn:hover {
          color: #4b5563;
          text-decoration: underline;
        }
        .dashboard-composer-form {
          display: flex;
          flex-direction: column;
          gap: 0.45rem;
          flex-shrink: 0;
          margin-top: auto;
          padding-top: 0.65rem;
          border-top: 1px solid #f1f5f9;
          background: #ffffff;
        }
        .composer-input-row {
          display: flex;
          align-items: flex-end;
          gap: 0.65rem;
          width: 100%;
        }
        .dashboard-composer-input {
          flex: 1;
          min-height: 42px;
          max-height: 130px;
          padding: 0.58rem 0.95rem;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          font-size: 0.9rem;
          line-height: 1.45;
          color: #171717;
          background: #ffffff;
          font-family: inherit;
          transition: border-color 0.15s ease, box-shadow 0.15s ease;
          resize: none;
          overflow-y: hidden;
          word-break: break-word;
          overflow-wrap: break-word;
          white-space: pre-wrap;
          box-sizing: border-box;
        }
        .dashboard-composer-input:focus {
          border-color: var(--crimson-dark, #7a1010);
          outline: none;
          box-shadow: 0 0 0 3px rgba(122, 16, 16, 0.12);
        }
        .dashboard-composer-input::placeholder {
          color: #94a3b8;
        }
        .dashboard-composer-input::-webkit-scrollbar {
          width: 5px;
        }
        .dashboard-composer-input::-webkit-scrollbar-track {
          background: transparent;
        }
        .dashboard-composer-input::-webkit-scrollbar-thumb {
          background: #cbd5e1;
          border-radius: 4px;
        }
        .dashboard-composer-input::-webkit-scrollbar-thumb:hover {
          background: #94a3b8;
        }
        .composer-btn-clear {
          border: none;
          background: transparent;
          color: #94a3b8;
          width: 28px;
          height: 28px;
          border-radius: 4px;
          display: grid;
          place-items: center;
          cursor: pointer;
          align-self: flex-end;
          margin-bottom: 7px;
          flex-shrink: 0;
        }
        .composer-btn-clear:hover {
          background: #f1f5f9;
          color: #171717;
        }
        .composer-btn-submit {
          width: 42px;
          min-width: 42px;
          height: 42px;
          padding: 0;
          border: none;
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          border-radius: 8px;
          cursor: pointer;
          flex-shrink: 0;
          transition: background 0.15s ease, opacity 0.15s ease;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          align-self: flex-end;
        }
        .composer-btn-submit:hover:not(:disabled) {
          background: #5d0c0c;
        }
        .composer-btn-submit:disabled {
          opacity: 0.45;
          cursor: not-allowed;
          background: #9ca3af;
        }
        .composer-footer-info {
          font-size: 0.76rem;
          color: #000000;
          line-height: 1.4;
        }
        .no-recommendations-box {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          padding: 2rem;
          text-align: center;
          color: #171717;
          font-size: 0.92rem;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 1rem;
        }
        .no-recommendations-actions {
          display: flex;
          align-items: center;
          gap: 0.65rem;
        }
        .btn-dashboard-secondary {
          background: var(--crimson);
          color: #ffffff;
          border: none;
          border-radius: 6px;
          padding: 0.55rem 1rem;
          font-size: 0.84rem;
          font-weight: 600;
          text-decoration: none;
        }

        /* SELECTED DECISION CARD */
        .selected-decision-panel {
          width: 100%;
        }
        .selected-decision-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 12px;
          padding: 1.65rem;
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }
        .decision-badge {
          display: inline-flex;
          align-items: center;
          background: #f1f5f9;
          color: #334155;
          border: 1px solid #e2e8f0;
          border-radius: 4px;
          padding: 0.22rem 0.65rem;
          font-size: 0.72rem;
          font-weight: 700;
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }
        .decision-course-title {
          margin: 0;
          font-size: 1.5rem;
          font-weight: 800;
          color: #0f172a;
        }
        .decision-course-reason {
          margin: 0;
          font-size: 0.92rem;
          color: #475569;
          line-height: 1.6;
        }
        .decision-meta-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 0.65rem;
        }
        .meta-block {
          background: #f8fafc;
          border: 1px solid #eef2f6;
          border-radius: 8px;
          padding: 0.75rem 0.95rem;
          display: flex;
          flex-direction: column;
          gap: 0.2rem;
        }
        .meta-title {
          font-size: 0.68rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #64748b;
        }
        .meta-text {
          font-size: 0.9rem;
          font-weight: 700;
          color: #1e293b;
        }
        .meta-text.meta-price {
          color: var(--crimson-dark);
          font-weight: 800;
        }
        .decision-actions-row {
          display: flex;
          align-items: center;
          gap: 0.65rem;
          flex-wrap: wrap;
          padding-top: 0.5rem;
          border-top: 1px solid #f1f5f9;
        }
        .btn-decision-primary {
          background: var(--crimson);
          color: #ffffff;
          padding: 0.65rem 1.15rem;
          border-radius: 8px;
          font-size: 0.86rem;
          font-weight: 700;
          text-decoration: none;
          transition: background 0.15s ease;
        }
        .btn-decision-primary:hover {
          background: var(--crimson-dark);
        }
        .btn-decision-outline {
          background: #ffffff;
          border: 1px solid #d1d5db;
          color: #374151;
          padding: 0.65rem 1.15rem;
          border-radius: 8px;
          font: inherit;
          font-size: 0.86rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .btn-decision-outline:hover {
          background: #f9fafb;
          border-color: #9ca3af;
        }
        .btn-decision-secondary {
          background: #0f172a;
          color: #ffffff;
          border: none;
          padding: 0.65rem 1.15rem;
          border-radius: 8px;
          font: inherit;
          font-size: 0.86rem;
          font-weight: 700;
          cursor: pointer;
          transition: background 0.15s ease;
        }
        .btn-decision-secondary:hover {
          background: #1e293b;
        }
        .selected-card dl,
        .profile-summary {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 0.55rem;
          margin: 0.85rem 0 0;
        }
        .selected-card dl div,
        .profile-summary div {
          border: 1px solid #edf0f3;
          border-radius: 8px;
          background: #fff;
          padding: 0.62rem 0.7rem;
        }
        .selected-card dt,
        .profile-summary dt {
          color: #6b7280;
          font-size: 0.7rem;
          font-weight: 700;
          text-transform: uppercase;
        }
        .selected-card dd,
        .profile-summary dd {
          color: #1a1d21;
          font-size: 0.84rem;
          font-weight: 700;
          margin: 0.15rem 0 0;
        }
        .no-results,
        .empty-state,
        .selected-view {
          background: #fff;
          border: 1px solid #e6e9ee;
          border-radius: 16px;
          padding: 1.2rem;
          color: #394452;
          font-weight: 800;
        }
        .mobile-menu-button,
        .drawer-close {
          border: 0;
          border-radius: 999px;
          display: grid;
          place-items: center;
          cursor: pointer;
        }
        .selected-card {
          width: 100%;
        }
        .selected-card h2 {
          margin: 0.2rem 0;
          font-size: 1.6rem;
        }
        .profile-modal,
        .how-modal {
          width: min(94vw, 720px);
          background: #ffffff;
          border-radius: 14px;
          border: 1px solid #e2e8f0;
          box-shadow: 0 24px 50px rgba(15, 23, 42, 0.28);
          padding: 2rem 2rem 1.85rem;
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 1.4rem;
          z-index: 100001;
          margin: auto;
        }
        .modal-backdrop,
        .profile-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          width: 100vw;
          height: 100vh;
          background: rgba(15, 23, 42, 0.65);
          backdrop-filter: blur(4px);
          -webkit-backdrop-filter: blur(4px);
          z-index: 99999;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 1.25rem;
          box-sizing: border-box;
        }
        .recovery-modal-card {
          width: min(92vw, 460px);
          background: #ffffff;
          border-radius: 16px;
          border: 1px solid #e2e8f0;
          box-shadow: 0 25px 50px -12px rgba(15, 23, 42, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.03);
          padding: 1.75rem 1.85rem;
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 1.25rem;
          z-index: 100001;
          margin: auto;
          animation: recovery-modal-appear 0.22s cubic-bezier(0.16, 1, 0.3, 1);
        }
        @keyframes recovery-modal-appear {
          from {
            opacity: 0;
            transform: scale(0.96) translateY(8px);
          }
          to {
            opacity: 1;
            transform: scale(1) translateY(0);
          }
        }
        .recovery-modal-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 1rem;
          padding-bottom: 1rem;
          border-bottom: 1px solid #f1f5f9;
        }
        .recovery-header-text h2 {
          margin: 0 0 0.25rem;
          color: var(--crimson-dark, #7a1010);
          font-size: 1.25rem;
          font-weight: 800;
          letter-spacing: -0.01em;
          line-height: 1.3;
        }
        .recovery-header-text p {
          margin: 0;
          color: #64748b;
          font-size: 0.82rem;
          line-height: 1.4;
        }
        .recovery-modal-close {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          color: #64748b;
          width: 34px;
          height: 34px;
          border-radius: 50%;
          display: grid;
          place-items: center;
          cursor: pointer;
          flex-shrink: 0;
          transition: all 0.18s ease;
        }
        .recovery-modal-close:hover {
          background: var(--crimson-dark, #7a1010);
          border-color: var(--crimson-dark, #7a1010);
          color: #ffffff;
          transform: rotate(90deg);
        }
        .recovery-modal-body {
          display: flex;
          flex-direction: column;
          gap: 1.2rem;
        }
        .recovery-input-group {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        .recovery-input-label {
          font-size: 0.8rem;
          font-weight: 700;
          color: #334155;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .recovery-code-input {
          width: 100%;
          height: 48px;
          border: 1.5px solid #cbd5e1;
          border-radius: 10px;
          padding: 0 1rem;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 1.15rem;
          font-weight: 700;
          letter-spacing: 0.12em;
          text-align: center;
          color: var(--crimson-dark, #7a1010);
          background: #f8fafc;
          text-transform: uppercase;
          outline: none;
          box-sizing: border-box;
          transition: all 0.18s ease;
        }
        .recovery-code-input:focus {
          background: #ffffff;
          border-color: var(--crimson-dark, #7a1010);
          box-shadow: 0 0 0 3px rgba(122, 16, 16, 0.12);
        }
        .recovery-input-hint {
          font-size: 0.76rem;
          color: #64748b;
          line-height: 1.4;
        }
        .recovery-error-alert {
          padding: 0.75rem 1rem;
          border-radius: 8px;
          background: #fef2f2;
          border: 1px solid #fecaca;
          color: #991b1b;
          font-size: 0.85rem;
          font-weight: 600;
        }
        .recovery-modal-actions {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 0.75rem;
          padding-top: 0.5rem;
        }
        .recovery-btn-cancel {
          height: 42px;
          padding: 0 1.25rem;
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          color: #475569;
          border-radius: 8px;
          font-family: var(--font-body);
          font-size: 0.88rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.18s ease;
        }
        .recovery-btn-cancel:hover:not(:disabled) {
          background: #e2e8f0;
          color: #1e293b;
        }
        .recovery-btn-submit {
          height: 42px;
          padding: 0 1.5rem;
          border: 1px solid var(--crimson-dark, #7a1010);
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          border-radius: 8px;
          font-family: var(--font-body);
          font-size: 0.88rem;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 2px 8px rgba(122, 16, 16, 0.25);
          transition: all 0.18s ease;
        }
        .recovery-btn-submit:hover:not(:disabled) {
          background: #630c0c;
          border-color: #630c0c;
          box-shadow: 0 4px 12px rgba(122, 16, 16, 0.35);
          transform: translateY(-1px);
        }
        .recovery-btn-submit:disabled {
          opacity: 0.6;
          cursor: not-allowed;
          box-shadow: none;
        }
        .mobile-drawer {
          position: fixed;
          inset: 0;
          background: rgba(17, 24, 39, 0.38);
          z-index: 60;
          display: grid;
          place-items: center;
        }
        .drawer-panel {
          position: absolute;
          left: 0;
          top: 0;
          bottom: 0;
          width: min(86vw, 320px);
          background: #fff;
        }
        .drawer-panel .orientation-sidebar {
          display: flex;
          min-height: 100vh;
          padding-top: 3.4rem;
          position: static;
        }
        .drawer-close {
          position: absolute;
          top: 1rem;
          right: 1rem;
          width: 32px;
          height: 32px;
          border-radius: 6px;
          background: transparent;
          color: #64748b;
          border: none;
          cursor: pointer;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: background 0.15s ease, color 0.15s ease;
        }
        .drawer-close:hover {
          background: #f1f5f9;
          color: #0f172a;
        }
        .how-modal-header {
          text-align: center;
          padding: 0 1rem;
        }
        .how-modal-title {
          font-size: 1.35rem;
          font-weight: 800;
          color: var(--crimson-dark, #7a1010);
          margin: 0 0 0.35rem 0;
          letter-spacing: -0.01em;
          line-height: 1.3;
        }
        .how-modal-subtitle {
          font-size: 0.92rem;
          color: #475569;
          margin: 0;
          line-height: 1.5;
        }
        .how-modal-steps {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 1.15rem;
        }
        .how-step-card {
          background: #ffffff;
          border: 1px solid #e5e7eb;
          border-radius: 8px;
          padding: 1.35rem 1.15rem;
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
        }
        .how-step-number {
          display: block;
          font-size: 0.8rem;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: var(--crimson-dark, #7a1010);
          margin-bottom: 0.15rem;
        }
        .how-step-title {
          font-size: 1.02rem;
          font-weight: 700;
          color: #0f172a;
          margin: 0;
          line-height: 1.35;
        }
        .how-step-desc {
          font-size: 0.86rem;
          color: #475569;
          line-height: 1.55;
          margin: 0;
        }
        .how-modal-footer {
          display: flex;
          justify-content: center;
          margin-top: 0.25rem;
        }
        .how-modal-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          font-family: var(--font-body);
          font-size: 0.94rem;
          font-weight: 700;
          min-width: 160px;
          height: 44px;
          padding: 0 2rem;
          border: none;
          border-radius: 9999px;
          cursor: pointer;
          box-shadow: 0 2px 6px rgba(122, 16, 16, 0.2);
          transition: background 0.15s ease, box-shadow 0.15s ease;
        }
        .how-modal-btn:hover {
          background: #630c0c;
          box-shadow: 0 3px 8px rgba(122, 16, 16, 0.28);
        }
        .how-modal-btn:active {
          background: #540808;
        }
        .mobile-menu-button {
          width: 38px;
          height: 38px;
          color: #17191c;
          background: #f1f4f8;
          display: none;
        }
        @media (max-width: 900px) {
          .orientation-header {
            padding: 0 0.9rem;
          }
          .brand-area img {
            width: 132px;
          }
          .brand-area strong {
            font-size: 0.85rem;
          }
          .header-actions a,
          .header-actions button,
          .header-actions .header-pill-btn {
            display: none;
          }
          .profile-modal,
          .how-modal {
            padding: 1.6rem 1.15rem;
            gap: 1.25rem;
          }
          .how-modal-steps {
            grid-template-columns: 1fr;
            gap: 0.85rem;
          }
          .how-modal-title {
            font-size: 1.35rem;
          }
          .how-modal-btn {
            width: 100%;
          }
          .mobile-menu-button {
            display: grid;
          }
          .orientation-shell {
            grid-template-columns: 1fr;
          }
          .orientation-shell > .orientation-sidebar {
            display: none;
          }
          .conversation-panel {
            margin-left: 0;
            width: 100%;
            padding: 1rem;
          }
          .mobile-drawer {
            z-index: 1001;
          }
          .chat-home-layout {
            grid-template-columns: 1fr;
          }
          .orientation-progress-column {
            display: grid;
            grid-template-columns: 1fr 1fr;
          }
          .chat-home-card {
            padding: 1rem;
          }
          .chat-home-header {
            display: grid;
            align-items: stretch;
          }
          .profile-layout,
          .dashboard-header-block,
          .rec-dashboard-grid,
          .recommendations-overview-grid {
            grid-template-columns: 1fr;
          }
          .rec-preview-grid {
            grid-template-columns: 1fr;
          }
          .dashboard-header-block {
            flex-direction: column;
            align-items: stretch;
            gap: 0.85rem;
          }
          .dashboard-header-buttons {
            flex-wrap: wrap;
          }
          .profile-panel-grid {
            grid-template-columns: 1fr;
            gap: 0.75rem;
          }
          .steps-container {
            grid-template-columns: 1fr;
            gap: 0.85rem;
          }
          .guide-action-area {
            justify-content: stretch;
          }
          .guide-btn {
            width: 100%;
          }
          .profile-layout {
            gap: 1rem;
          }
          .form-grid,
          .profile-details-grid,
          .selected-card dl,
          .profile-summary {
            grid-template-columns: 1fr;
          }
          .course-summary-grid,
          .course-info-grid {
            grid-template-columns: repeat(2, 1fr);
          }
          .card-detail-grid {
            grid-template-columns: 1fr;
          }
          .secondary-buttons-row {
            flex-direction: column;
          }
          .btn-action-secondary {
            width: 100%;
          }
          .decision-meta-grid {
            grid-template-columns: 1fr;
          }
          .decision-actions-row {
            flex-direction: column;
            align-items: stretch;
          }
          .btn-decision-primary,
          .btn-decision-outline,
          .btn-decision-secondary {
            width: 100%;
            text-align: center;
          }
          .primary-action,
          .secondary-action,
          .outline-action {
            width: 100%;
          }
          .message-bubble {
            max-width: 82%;
          }
        }
        @media (max-width: 560px) {
          .orientation-header {
            height: 64px;
          }
          .orientation-shell,
          .orientation-sidebar,
          .conversation-panel {
            min-height: calc(100vh - 64px);
          }
          .brand-avatar-box {
            width: 36px;
            height: 36px;
          }
          .brand-title span {
            display: none;
          }
          .header-actions span {
            font-size: 0.7rem;
            padding: 0.3rem 0.5rem;
          }
          .chat-home-header h1 {
            font-size: 1.15rem;
          }
          .orientation-progress-column {
            grid-template-columns: 1fr;
          }
          .orientation-progress-summary {
            grid-template-columns: 96px minmax(0, 1fr);
          }
          .orientation-progress-ring {
            width: 96px;
            height: 96px;
          }
          .profile-card-header,
          .profile-card-body,
          .guide-header,
          .guide-body,
          .catalog-header-card,
          .chat-home-header,
          .home-composer-form {
            padding-left: 1rem;
            padding-right: 1rem;
            padding-bottom: 1rem;
            gap: 0.65rem;
          }
          .home-input-container {
            min-height: 50px;
            height: 50px;
            padding: 0.25rem 0.85rem;
            border-radius: 12px;
          }
          .home-composer-input {
            min-height: 38px;
            font-size: 0.9rem;
          }
          .home-send-btn {
            flex: 0 0 auto;
            width: auto;
            min-width: 120px;
            max-width: 150px;
            height: 50px;
            min-height: 50px;
            padding: 0 1.15rem;
            font-size: 0.98rem;
            gap: 0.55rem;
            border-radius: 9999px;
            background: var(--crimson-dark, #7a1010);
          }
          .home-send-btn svg {
            width: 19px;
            height: 19px;
          }
          .home-conversation-stream {
            padding-left: 1rem;
            padding-right: 1rem;
            min-height: 340px;
          }
          .profile-card-header h2,
          .guide-header h2,
          .catalog-header-card h2 {
            font-size: 1.25rem;
          }
          .catalog-header-card {
            padding: 1.15rem 1rem;
            flex-direction: column;
            align-items: stretch;
            gap: 1rem;
          }
          .catalog-header-content {
            flex: 0 0 auto;
            width: 100%;
          }
          .catalog-area-filter {
            width: 100%;
            min-width: 0;
            flex: 0 0 auto;
          }
          .catalog-cards-grid {
            grid-template-columns: 1fr;
          }
          .message-bubble {
            max-width: 88%;
          }
          .chat-header-avatar {
            width: 44px;
            height: 44px;
          }
          .bot-avatar {
            width: 36px;
            height: 36px;
          }
          .chat-view {
            padding-bottom: 150px;
          }
          .course-summary-grid,
          .course-info-grid {
            grid-template-columns: 1fr;
          }
          .profile-panel-grid {
            grid-template-columns: 1fr;
            gap: 0.75rem;
          }
          .composer-input-row {
            flex-direction: row;
            align-items: flex-end;
            gap: 0.45rem;
          }
          .dashboard-composer-input {
            width: 100%;
            min-height: 42px;
          }
          .composer-btn-submit {
            width: 42px;
            min-width: 42px;
            height: 42px;
            flex-shrink: 0;
            padding: 0;
          }
          .card-inner-body {
            padding: 1.15rem 1rem;
          }
          .card-actions-panel {
            padding: 0.85rem 1rem 1rem;
          }
          .profile-analyzed-panel {
            padding: 1rem;
          }
          .assistant-consultation-section {
            padding: 1rem;
          }
        }
        /* Vista académica de recomendaciones */
        .dashboard-recommendations-wrapper {
          gap: 1.25rem;
          color: #171717;
        }
        .dashboard-header-block {
          display: block;
          padding: 0 0 0.25rem;
          background: transparent;
          border: 0;
          border-radius: 0;
        }
        .dashboard-main-title {
          font-size: clamp(1.55rem, 2.4vw, 2rem);
          line-height: 1.2;
          margin-bottom: 0.4rem;
        }
        .dashboard-main-desc { font-size: 0.95rem; }
        .profile-analyzed-panel {
          display: flex;
          flex-direction: column;
          gap: 0.95rem;
          padding: 1rem 1.2rem 1.1rem;
          border-color: #dce1e7;
        }
        .profile-panel-heading {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
        }
        .profile-panel-title {
          margin: 0;
          color: #171717;
          font-size: 0.98rem;
          font-weight: 700;
          line-height: 1.3;
        }
        .profile-panel-row {
          display: grid;
          grid-template-columns: 96px minmax(140px, 0.75fr) minmax(190px, 1fr) minmax(240px, 1.25fr);
          align-items: stretch;
          min-width: 0;
          border-top: 1px solid #edf0f3;
          padding-top: 0.9rem;
        }
        .profile-panel-icon {
          width: 82px;
          height: 82px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          align-self: center;
          color: var(--crimson-dark, #7a1010);
          background: #fff;
          border: 1px solid #dce1e7;
          border-radius: 50%;
          overflow: hidden;
        }
        .profile-panel-icon img {
          width: 100%;
          height: 100%;
          display: block;
          object-fit: cover;
        }
        .profile-panel-header {
          padding: 0 0 0.65rem;
          margin-bottom: 0.8rem;
          border-color: #e7eaee;
        }
        .profile-panel-edit-btn {
          background: transparent;
          border: 0;
          color: var(--crimson-dark, #7a1010);
          padding: 0.25rem 0;
        }
        .profile-panel-edit-btn:hover {
          color: #5d0c0c;
          border: 0;
          text-decoration: underline;
        }
        .profile-panel-row .profile-data-column {
          display: flex;
          flex-direction: column;
          justify-content: center;
          min-width: 0;
          border-left: 1px solid #e7eaee;
          padding: 0.1rem 1.1rem;
        }
        .profile-data-label { font-size: 0.68rem; }
        .dashboard-top-split-grid {
          display: grid;
          grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
          gap: 1.25rem;
          width: 100%;
          margin-bottom: 1.1rem;
        }
        @media (max-width: 960px) {
          .dashboard-top-split-grid {
            grid-template-columns: 1fr;
          }
        }
        .top-split-card {
          background: #ffffff;
          border: 1px solid #dce1e7;
          border-radius: 12px;
          padding: 1.25rem 1.4rem;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.03);
        }
        .split-card-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 0.9rem;
        }
        .split-badge-tag {
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          font-size: 0.72rem;
          font-weight: 700;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          padding: 0.35rem 0.75rem;
          border-radius: 4px;
        }
        .split-edit-btn {
          background: transparent;
          border: none;
          color: var(--crimson-dark, #7a1010);
          font-size: 0.8rem;
          font-weight: 600;
          cursor: pointer;
          text-decoration: underline;
          padding: 0;
        }
        .split-edit-btn:hover {
          color: #580a0a;
        }
        .profile-details-table {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 0.75rem 0.9rem;
          margin-bottom: 0.9rem;
        }
        .profile-detail-row {
          display: grid;
          grid-template-columns: 130px 1fr;
          align-items: baseline;
          font-size: 0.8rem;
          line-height: 1.35;
        }
        .p-label {
          color: #171717;
          font-weight: 600;
        }
        .p-val {
          color: #171717;
          font-weight: 500;
          word-break: break-word;
        }
        .match-score-block {
          display: flex;
          flex-direction: column;
          gap: 0.65rem;
          background: #ffffff;
          border: 1px solid #dce1e7;
          border-radius: 10px;
          padding: 0.85rem 1rem 0.95rem;
          margin-top: 0.2rem;
        }
        .match-score-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .match-score-title {
          font-size: 0.78rem;
          font-weight: 800;
          letter-spacing: 0.05em;
          color: #171717;
          text-transform: uppercase;
        }
        .match-score-bar-container {
          position: relative;
          width: 100%;
          padding-top: 1.1rem;
        }
        .match-score-bar-track {
          position: relative;
          width: 100%;
          height: 22px;
          background: #e2e8f0;
          border-radius: 9999px;
          overflow: visible;
          box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.1);
        }
        .match-score-bar-fill {
          position: relative;
          height: 100%;
          background: linear-gradient(90deg, #7a1010 0%, #a31c1c 100%);
          border-radius: 9999px;
          transition: width 0.65s cubic-bezier(0.4, 0, 0.2, 1);
        }
        .match-score-tooltip-badge {
          position: absolute;
          right: -20px;
          top: -36px;
          background: #E5D6A4;
          color: #7a1010;
          font-size: 0.92rem;
          font-weight: 900;
          padding: 0.3rem 0.75rem;
          border-radius: 8px;
          box-shadow: 0 3px 10px rgba(122, 16, 16, 0.25);
          white-space: nowrap;
          z-index: 10;
          letter-spacing: 0.02em;
        }
        .match-score-tooltip-badge::after {
          content: "";
          position: absolute;
          bottom: -5px;
          left: 50%;
          transform: translateX(-50%);
          border-width: 5px 5px 0;
          border-style: solid;
          border-color: #E5D6A4 transparent transparent;
        }
        .recommendation-engine-title {
          font-size: 1.2rem;
          font-weight: 800;
          color: #171717;
          margin-bottom: 0.4rem;
          line-height: 1.25;
        }
        .recommendation-engine-desc {
          font-size: 0.82rem;
          color: #171717;
          margin-bottom: 1.1rem;
          line-height: 1.45;
        }
        .recommendations-content-area { gap: 1rem; }
        .recommendations-container { gap: 0.9rem; }
        .recommendations-carousel-topbar {
          display: flex;
          align-items: center;
          width: 100%;
        }
        .affinity-overview {
          display: flex;
          align-items: center;
          gap: 0.85rem;
          width: 100%;
          flex-wrap: wrap;
        }
        .affinity-option {
          display: inline-flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 0.45rem;
          min-width: 140px;
          flex: 1 1 0;
          box-sizing: border-box;
          background: #ffffff;
          color: var(--crimson-dark, #7a1010);
          border: 1.5px solid var(--crimson-dark, #7a1010);
          border-radius: 20px;
          padding: 0.85rem 1rem;
          font-family: var(--font-body);
          cursor: pointer;
          white-space: nowrap;
          box-shadow: 0 2px 8px rgba(122, 16, 16, 0.14);
          transition: background 0.18s ease, transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease, color 0.18s ease;
        }
        .affinity-mini-gauge {
          position: relative;
          width: 74px;
          height: 74px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          margin-bottom: 0.35rem;
        }
        .affinity-mini-gauge svg {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          transform: rotate(-90deg);
          overflow: visible;
        }
        .affinity-mini-gauge circle {
          fill: none;
          stroke-width: 3.5;
        }
        .gauge-track {
          stroke: #e2e8f0;
        }
        .affinity-option.active .gauge-track {
          stroke: rgba(255, 255, 255, 0.25);
        }
        .gauge-value {
          stroke: #E5D6A4;
          stroke-linecap: round;
          transition: stroke-dashoffset 0.65s ease;
        }
        .gauge-text {
          position: relative;
          z-index: 1;
          font-size: 0.88rem;
          font-weight: 800;
          line-height: 1;
          letter-spacing: 0.02em;
          font-variant-numeric: tabular-nums;
          white-space: nowrap;
          color: #7a1010;
          text-align: center;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }
        .affinity-option.active .gauge-text {
          color: #E5D6A4;
        }
        .affinity-option-text {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
        }
        .affinity-option .affinity-pill-line1 {
          font-size: 0.82rem;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          line-height: 1.2;
          color: inherit;
        }
        .affinity-option .affinity-pill-line2 {
          font-size: 0.74rem;
          font-weight: 600;
          line-height: 1.2;
          color: inherit;
          opacity: 0.88;
        }
        .affinity-option:hover {
          background: #fff5f5;
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(122, 16, 16, 0.22);
          border-color: #630c0c;
        }
        .affinity-option:active {
          transform: translateY(0);
          box-shadow: 0 1px 4px rgba(122, 16, 16, 0.15);
        }
        .affinity-option.active {
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          border-color: var(--crimson-dark, #7a1010);
          box-shadow: 0 3px 10px rgba(122, 16, 16, 0.35), 0 0 0 2px rgba(122, 16, 16, 0.2);
        }
        .affinity-option.active:hover {
          background: #630c0c;
          border-color: #630c0c;
          box-shadow: 0 4px 14px rgba(122, 16, 16, 0.42);
        }
        .affinity-option.active .affinity-pill-line2 {
          opacity: 0.95;
          color: rgba(255, 255, 255, 0.95);
        }
        .course-recommendation-card {
          border-color: #dce1e7;
          border-radius: 8px;
          box-shadow: none;
        }
        .recommendation-main-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.12fr) minmax(0, 0.88fr);
        }
        .recommendation-course-info,
        .recommendation-explanation {
          min-width: 0;
          padding: 1.7rem 1.8rem 1.9rem;
        }
        .recommendation-course-info {
          border-right: 1px solid #e7eaee;
        }
        .recommendation-section-heading {
          display: flex;
          justify-content: space-between;
          align-items: baseline;
          gap: 1rem;
          margin-bottom: 1.1rem;
        }
        .recommendation-section-heading h2,
        .recommendation-explanation h2 {
          margin: 0;
          color: #171717;
          font-size: 0.78rem;
          font-weight: 700;
          letter-spacing: 0.055em;
          text-transform: uppercase;
        }
        .course-option-counter {
          background: transparent;
          border: 0;
          padding: 0;
          white-space: nowrap;
        }
        .course-name-title {
          font-size: clamp(1.2rem, 1.8vw, 1.55rem);
          font-weight: 700;
          line-height: 1.3;
          margin-bottom: 0.65rem;
        }
        .course-short-desc {
          color: #171717;
          font-size: 0.92rem;
          line-height: 1.65;
          margin-bottom: 1.4rem;
        }
        .course-summary-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 0;
          margin: 0;
          border-top: 1px solid #e7eaee;
        }
        .summary-cell {
          display: flex;
          flex-direction: column;
          gap: 0.32rem;
          min-width: 0;
          padding: 0.85rem 0.7rem 0.85rem 0;
          background: transparent;
          border: 0;
          border-bottom: 1px solid #e7eaee;
          border-radius: 0;
        }
        .summary-cell:nth-child(even) { padding-left: 0.7rem; }
        .summary-cell-full { grid-column: 1 / -1; border-bottom: 0; }
        .summary-label { color: #171717; font-size: 0.71rem; }
        .summary-value {
          margin: 0;
          color: #171717;
          font-size: 0.9rem;
          font-weight: 600;
        }
        .summary-affinity { color: var(--crimson-dark, #7a1010); }
        .recommendation-explanation h2 { margin-bottom: 1.15rem; }
        .recommendation-reason-text {
          color: #171717;
          font-size: 1rem;
          line-height: 1.75;
          max-width: 43ch;
        }
        .section-action-footer {
          margin-top: 1.5rem;
          display: flex;
          align-items: center;
        }
        .btn-action-outline-detail,
        .btn-action-outline-assistant {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: #ffffff;
          color: var(--crimson-dark, #7a1010);
          border: 1.5px solid var(--crimson-dark, #7a1010);
          border-radius: 8px;
          padding: 0.55rem 1.25rem;
          font-size: 0.85rem;
          font-weight: 700;
          text-decoration: none;
          cursor: pointer;
          transition: background 0.18s ease, color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;
          box-shadow: 0 1px 4px rgba(122, 16, 16, 0.12);
        }
        .btn-action-outline-detail:hover,
        .btn-action-outline-assistant:hover {
          background: var(--crimson-dark, #7a1010);
          color: #ffffff;
          box-shadow: 0 4px 12px rgba(122, 16, 16, 0.25);
          transform: translateY(-1px);
        }
        .dashboard-recommendations-wrapper {
          display: grid;
          grid-template-columns: 1fr;
          gap: 1.25rem;
          width: 100%;
          align-items: start;
        }
        .dashboard-recommendations-wrapper.has-chat-open {
          grid-template-columns: minmax(0, 1fr) var(--chat-panel-width, 380px);
        }
        .dashboard-recommendations-wrapper.is-resizing {
          user-select: none;
        }
        .dashboard-recommendations-wrapper.is-resizing * {
          user-select: none !important;
        }
        @media (max-width: 1024px) {
          .dashboard-recommendations-wrapper.has-chat-open {
            grid-template-columns: 1fr !important;
          }
        }
        .dashboard-top-split-grid {
          display: grid;
          grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
          gap: 1.25rem;
          width: 100%;
          margin-bottom: 1.1rem;
        }
        @media (max-width: 960px) {
          .dashboard-top-split-grid {
            grid-template-columns: 1fr;
          }
        }
        .recommendations-main-panel {
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 1.1rem;
          width: 100%;
        }
        .assistant-split-chat-panel {
          background: #ffffff;
          border: 1px solid #dce1e7;
          border-radius: 12px;
          padding: 0;
          display: flex;
          flex-direction: column;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.08);
          position: sticky;
          top: 80px;
          height: calc(100vh - 100px);
          max-height: 850px;
          min-height: 520px;
          overflow: visible;
        }
        .chat-panel-resize-handle {
          position: absolute;
          top: 0;
          bottom: 0;
          left: -6px;
          width: 12px;
          cursor: col-resize;
          z-index: 30;
          display: flex;
          align-items: center;
          justify-content: center;
          touch-action: none;
          user-select: none;
        }
        .chat-panel-resize-handle::before {
          content: "";
          position: absolute;
          top: 0;
          bottom: 0;
          left: 5px;
          width: 2px;
          background: transparent;
          transition: background 0.15s ease;
        }
        .chat-panel-resize-handle:hover::before,
        .chat-panel-resize-handle.active::before {
          background: var(--crimson-dark, #7a1010);
        }
        .chat-panel-resize-handle::after {
          content: "";
          width: 4px;
          height: 36px;
          border-radius: 4px;
          background: #cbd5e1;
          opacity: 0.8;
          transition: background 0.15s ease, opacity 0.15s ease, height 0.15s ease;
        }
        .chat-panel-resize-handle:hover::after,
        .chat-panel-resize-handle.active::after {
          background: var(--crimson-dark, #7a1010);
          opacity: 1;
          height: 52px;
        }
        @media (max-width: 1024px) {
          .chat-panel-resize-handle {
            display: none !important;
          }
          .assistant-split-chat-panel {
            position: relative;
            top: 0;
            height: auto;
            max-height: none;
            min-height: auto;
            overflow: hidden;
          }
        }
        .chat-panel-header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          padding-bottom: 0.85rem;
          border-bottom: 1px solid #e2e8f0;
        }
        .chat-panel-title {
          font-size: 1.15rem;
          font-weight: 800;
          color: var(--crimson-dark, #7a1010);
          margin: 0 0 0.2rem;
        }
        .chat-panel-subtitle {
          font-size: 0.78rem;
          color: #171717;
          margin: 0;
        }
        .chat-panel-close-btn {
          background: #f1f5f9;
          border: 0;
          color: #171717;
          width: 32px;
          height: 32px;
          border-radius: 50%;
          display: grid;
          place-items: center;
          cursor: pointer;
          transition: all 0.18s ease;
          flex-shrink: 0;
        }
        .chat-panel-close-btn:hover {
          background: #111111;
          color: #ffffff;
        }
        .assistant-consultation-section {
          box-shadow: none;
          border: none;
          background: transparent;
          padding: 1.25rem 1.35rem;
          display: flex;
          flex-direction: column;
          gap: 1rem;
          height: 100%;
          overflow: hidden;
        }
        .recommendations-empty-view {
          padding: 2rem;
          background: #fff;
          border: 1px solid #dce1e7;
          border-radius: 8px;
        }
        .recommendations-empty-view h1 {
          margin: 0 0 0.7rem;
          color: #171717;
          font-size: 1.6rem;
        }
        .recommendations-empty-view p { color: #171717; margin: 0 0 1.4rem; }
        .home-profile-complete {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 1rem;
          padding: 1rem 1.25rem;
          border-top: 1px solid #e2e8f0;
          background: #fff;
        }
        .home-profile-complete p { margin: 0; color: #344254; font-size: 0.9rem; }
        @media (max-width: 1100px) {
          .profile-panel-row {
            grid-template-columns: 92px minmax(130px, 0.8fr) minmax(170px, 1fr) minmax(210px, 1.15fr);
          }
        }
        @media (max-width: 900px) {
          .recommendation-main-grid { grid-template-columns: 1fr; }
          .recommendation-course-info { border-right: 0; border-bottom: 1px solid #e7eaee; }
          .card-actions-panel { flex-wrap: wrap; }
          .profile-panel-row {
            grid-template-columns: 90px 1fr;
          }
          .profile-panel-row .profile-data-column {
            min-height: 74px;
          }
          .profile-panel-row .profile-data-column:nth-child(3) {
            border-left: 0;
            border-top: 1px solid #e7eaee;
            grid-column: 1 / -1;
            margin-top: 0.85rem;
            padding-top: 0.85rem;
          }
          .profile-panel-row .profile-data-column:nth-child(4) {
            border-top: 1px solid #e7eaee;
            grid-column: 1 / -1;
            padding-top: 0.85rem;
          }
          .recommendations-carousel-topbar {
            display: block;
          }
          .affinity-overview {
            grid-column: auto;
            grid-row: auto;
          }
        }
        @media (max-width: 600px) {
          .home-profile-complete { align-items: stretch; flex-direction: column; }
          .profile-panel-heading {
            align-items: flex-start;
            flex-direction: column;
            gap: 0.45rem;
          }
          .profile-panel-row {
            grid-template-columns: 1fr;
            gap: 0;
          }
          .profile-panel-icon {
            margin-bottom: 0.85rem;
          }
          .profile-panel-row .profile-data-column {
            border-left: 0;
            border-top: 1px solid #e7eaee;
            min-height: auto;
            margin-top: 0;
            padding: 0.85rem 0 0;
          }
          .profile-panel-row .profile-data-column:nth-child(3),
          .profile-panel-row .profile-data-column:nth-child(4) {
            grid-column: auto;
            margin-top: 0;
          }
          .recommendations-carousel-topbar {
            display: flex;
            width: 100%;
          }
          .affinity-overview {
            flex-direction: column;
            gap: 0.65rem;
            width: 100%;
          }
          .affinity-option {
            width: 100%;
            min-width: 0;
            padding: 0.65rem 1.25rem;
          }
          .recommendation-course-info,
          .recommendation-explanation { padding: 1.25rem; }
          .card-actions-panel { padding: 1rem 1.25rem; }
          .btn-select-course-primary { width: 100%; }
          .secondary-buttons-row { width: 100%; }
          .btn-action-secondary { flex: 1 1 100%; }
        }

        /* Conversation UI only: leave navigation, profile and recommendations unchanged. */
        .aprobot-conversation { display:flex; flex-direction:column; height:calc(100dvh - 122px); min-height:540px; overflow:hidden; background:#fff; box-shadow:none; }
        .aprobot-conversation .chat-home-header { padding:16px 22px; background:#fff; flex-shrink:0; }
        .aprobot-conversation .chat-home-header h1 { font-size:1.05rem; }
        .aprobot-conversation .chat-header-avatar { width:38px; height:38px; }
        .aprobot-conversation .aprobot-label { color:#444; background:none; }
        .aprobot-conversation .home-conversation-stream { flex:1; min-height:0; overflow-y:auto; padding:24px; background:#fff; display:flex; flex-direction:column; gap:22px; }
        .aprobot-conversation .message-row { flex-shrink:0; }
        .aprobot-conversation .message-bubble { background:#fff; border:0; box-shadow:none; color:#262626; max-width:90%; padding:8px 12px; }
        .aprobot-conversation .message-bubble strong { color:#444; }
        .aprobot-conversation .message-row.user .message-bubble { background:#f1f1f1; color:#222; border:0; border-radius:18px; }
        .aprobot-conversation .message-row.user { justify-content:flex-end; }
        .aprobot-conversation .restart-conversation-btn { background:#fff; color:#555; border:1px solid #ddd; box-shadow:none; }
        .aprobot-help-prompt { display:inline-flex; align-items:center; flex-wrap:wrap; gap:8px; margin-top:8px; padding-top:6px; border-top:1px dashed #e2e2e2; font-size:12.5px; width:100%; }
        .aprobot-help-text { color:#555; font-size:12px; }
        .aprobot-help-btn { background:#fbfbfb; border:1px solid #dcdcdc; border-radius:6px; padding:3px 10px; font-size:12px; font-weight:600; color:var(--crimson-dark, #7a1010); cursor:pointer; transition:all .15s ease; }
        .aprobot-help-btn:hover:not(:disabled) { background:#f0f0f0; border-color:#bbb; }
        .aprobot-help-btn:disabled { opacity:.55; cursor:default; }
        .aprobot-help-btn.secondary { background:#fff; border-color:#dcdcdc; color:#555; }
        .aprobot-help-btn.secondary:hover:not(:disabled) { background:#f5f5f5; color:#222; border-color:#bbb; }
        .aprobot-selection-cancel { border:1px solid #ddd; background:#fff; color:#555; padding:7px 12px; border-radius:8px; font:inherit; font-size:13px; cursor:pointer; margin-right:8px; }
        .aprobot-selection-cancel:hover { background:#f5f5f5; color:#222; }
        .aprobot-chat-composer { flex-shrink:0; padding:10px 20px 16px; background:#fff; border-top:1px solid #eee; }
        .aprobot-composer-meta { display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:8px; color:#777; font-size:12px; }
        .aprobot-composer-meta button { border:0; background:none; color:#555; font:inherit; cursor:pointer; }
        .aprobot-selection { margin:0 0 8px; min-width:0; padding:10px 12px; border:1px solid #ddd; border-radius:12px; background:#fff; max-height: min(38dvh, 310px); overflow:auto; }
        .aprobot-selection legend { padding:0 5px; color:#555; font-size:12px; }
        .aprobot-career-search,.aprobot-custom-answer { width:100%; padding:9px 10px; border:1px solid #ddd; border-radius:8px; font:inherit; font-size:13px; background:#fff; color:#222; margin-bottom:6px; }
        .aprobot-option-list { display:flex; flex-direction:column; max-height:180px; overflow:auto; }
        .aprobot-radio-option { display:flex; align-items:flex-start; gap:10px; padding:7px 4px; color:#333; font-size:13px; line-height:1.4; cursor:pointer; }
        .aprobot-radio-option input { margin-top:3px; accent-color:#444; flex-shrink:0; }
        .aprobot-custom-options { border-top:1px solid #eee; margin-top:4px; padding-top:4px; }
        .aprobot-selection-actions { display:flex; justify-content:flex-end; margin-top:6px; }
        .aprobot-selection-actions button { border:1px solid #ccc; background:#f5f5f5; color:#222; padding:7px 14px; border-radius:8px; font:inherit; font-size:13px; cursor:pointer; }
        .aprobot-selection-actions button:disabled { opacity:.45; cursor:default; }
        .aprobot-message-bar { display:flex; align-items:flex-end; gap:8px; padding:8px 10px; border:1px solid #d5d5d5; border-radius:16px; background:#fff; }
        .aprobot-message-bar textarea { min-width:0; flex:1; resize:none; max-height:110px; min-height:36px; padding:8px 2px; border:0; outline:none; font:inherit; font-size:14px; line-height:1.5; color:#222; background:transparent; }
        .aprobot-message-bar button { width:34px; height:34px; display:grid; place-items:center; border:0; border-radius:50%; background:#333; color:white; cursor:pointer; flex-shrink:0; }
        .aprobot-message-bar button:disabled { background:#eee; color:#aaa; cursor:default; }
        .aprobot-no-results { font-size:12px; color:#777; }
        @media(max-width:900px) { .aprobot-conversation { padding:0; min-height:500px; height:calc(100dvh - 105px); } }
        @media(max-width:560px) { .aprobot-conversation .chat-home-header { padding:12px; } .aprobot-conversation .chat-home-header h1 { font-size:.9rem; } .aprobot-conversation .home-conversation-stream { padding:14px; } .aprobot-chat-composer { padding:8px 10px 12px; } .aprobot-selection { max-height:36dvh; } .aprobot-option-list { max-height:125px; } .aprobot-conversation .restart-conversation-btn { font-size:10px; padding:6px; } }

        /* One natural page flow for messages, answers and response controls. */
        .aprobot-conversation { height:auto; min-height:calc(100dvh - 122px); overflow:visible; }
        .aprobot-conversation .home-conversation-stream { flex:none; height:auto; max-height:none; min-height:0; overflow:visible; padding-bottom:8px; }
        .aprobot-conversation .aprobot-chat-composer { margin-top:auto; padding-top:0; border-top:0; }
        .aprobot-conversation .aprobot-selection { max-height:none; overflow:visible; margin:0; padding:0 12px 12px; border:0; border-radius:0; }
        .aprobot-conversation .aprobot-option-list { max-height:none; overflow:visible; }
        .aprobot-selection-label { position:absolute; width:1px; height:1px; padding:0; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
        @media(max-width:900px) { .aprobot-conversation { height:auto; min-height:calc(100dvh - 105px); } }

        /* A single scroll area includes messages and options; the main composer stays visible. */
        .aprobot-conversation { height:calc(var(--aprobot-viewport-height, 100dvh) - 122px); min-height:0; overflow:hidden; }
        .aprobot-conversation .home-conversation-stream { flex:1; min-height:0; height:auto; max-height:none; overflow-y:auto; overflow-x:hidden; overscroll-behavior:contain; padding-bottom:14px; }
        .aprobot-conversation .aprobot-chat-composer { flex:0 0 auto; margin:0; padding-top:8px; padding-bottom:max(12px, env(safe-area-inset-bottom)); border-top:1px solid #eee; }
        .aprobot-conversation .aprobot-selection { flex-shrink:0; width:100%; min-width:0; max-height:none; overflow:visible; margin:0; padding:12px; border:1px solid #e2e2e2; border-radius:12px; background:#fff; }
        .aprobot-conversation .aprobot-option-list { max-height:none; overflow:visible; }
        .aprobot-conversation .aprobot-radio-option input { accent-color:var(--crimson-dark, #7a1010); }
        .aprobot-conversation .aprobot-radio-option:has(input:checked) { color:var(--crimson-dark, #7a1010); }
        .aprobot-conversation .aprobot-custom-answer { margin:10px 0 0; min-width:0; }
        .aprobot-conversation .aprobot-custom-answer:focus { outline:2px solid #a68a3e; outline-offset:1px; }
        .aprobot-conversation .aprobot-selection-actions button:not(:disabled), .aprobot-conversation .aprobot-message-bar button:not(:disabled) { background:var(--crimson-dark, #7a1010); color:#fff; border-color:var(--crimson-dark, #7a1010); }
        @media(max-width:900px) { .aprobot-conversation { height:calc(var(--aprobot-viewport-height, 100dvh) - 105px); min-height:0; } }
        @media(max-width:560px) { .aprobot-conversation .aprobot-selection { max-height:none; } .aprobot-conversation .aprobot-option-list { max-height:none; } .aprobot-conversation .aprobot-message-bar textarea { font-size:16px; } }

        /* APROTURA palette, scoped to the assistant interface. */
        .orientation-app { --crimson:#7A1010; --crimson-dark:#7A1010; --gold:#E5D6A3; color:#262626; background:#F5F5F5; }
        .orientation-app .orientation-header, .orientation-app .orientation-sidebar, .orientation-app .chat-home-card, .orientation-app .orientation-progress-card, .orientation-app .orientation-tips-card { background:#FFFFFF; }
        .orientation-app .side-nav button, .orientation-app .orientation-progress-copy strong, .orientation-app .orientation-progress-copy span, .orientation-app .orientation-tips-card p, .orientation-app .message-bubble { color:#262626; }
        .orientation-app .side-nav button.active { background:#E5D6A3; color:#7A1010; border-color:#E5D6A3; }
        .orientation-app .side-nav button svg, .orientation-app .side-nav button.active svg { color:#7A1010; background:transparent; }
        .orientation-app .side-nav button:hover { background:#F5F5F5; color:#7A1010; }
        .orientation-app .header-pill-btn, .orientation-app .header-actions button, .orientation-app .anonymous-copy-btn, .orientation-app .primary-action, .orientation-app .send-button { background:#7A1010; border-color:#7A1010; color:#FFFFFF; }
        .orientation-app .anonymous-user-icon { background:#7A1010; color:#FFFFFF; }
        .orientation-app .anonymous-user-card { background:transparent; border-color:transparent; box-shadow:none; }
        .orientation-app .orientation-progress-ring .progress-ring-track { stroke:#E5D6A3; }
        .orientation-app .orientation-progress-ring .progress-ring-value { stroke:#7A1010; }
        .orientation-app .orientation-progress-ring > strong, .orientation-app .orientation-progress-card h2, .orientation-app .orientation-tips-card h2 { color:#262626; }
        .orientation-app .orientation-tips-card li > span { color:#7A1010; }
        .orientation-app .aprobot-conversation .aprobot-label, .orientation-app .aprobot-conversation .message-bubble strong { color:#7A1010; }
        .orientation-app .aprobot-conversation .message-row.user .message-bubble { background:#F5F5F5; color:#262626; }
        .orientation-app .aprobot-radio-option:has(input:checked) { background:#E5D6A3; color:#7A1010; border-radius:6px; }
        .orientation-app .aprobot-radio-option input { accent-color:#7A1010; }
        .orientation-app .aprobot-conversation .aprobot-custom-answer:focus, .orientation-app .aprobot-message-bar:focus-within { outline:2px solid #E5D6A3; outline-offset:1px; }
        .orientation-app .aprobot-conversation .restart-conversation-btn, .orientation-app .home-profile-complete .secondary-action { background:#E5D6A3; color:#262626; border-color:#E5D6A3; }

        .aprobot-conversation .home-conversation-stream { gap:8px; padding-top:12px; padding-bottom:10px; }
        .aprobot-conversation .message-row { margin:0; }
        .aprobot-conversation .message-bubble { padding-top:4px; padding-bottom:4px; }
        .aprobot-conversation .message-bubble strong { margin-bottom:2px; }
        .aprobot-conversation .message-bubble p { margin:0; line-height:1.45; }
        .aprobot-conversation .aprobot-selection { padding:8px 10px; }
        .aprobot-conversation .aprobot-radio-option { padding-top:4px; padding-bottom:4px; }
        .aprobot-conversation .aprobot-selection-actions { margin-top:4px; }
        .orientation-app .aprobot-conversation .aprobot-custom-answer,
        .orientation-app .aprobot-conversation .aprobot-custom-answer:focus,
        .orientation-app .aprobot-conversation .aprobot-custom-answer:focus-visible { margin-top:6px; border:1px solid #000; border-radius:8px; outline:none; box-shadow:none; }
      `}</style>
      {mounted && recoverModalOpen && createPortal(
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRecoverModalOpen(false);
          }}
        >
          <div className="recovery-modal-card">
            <div className="recovery-modal-header">
              <div className="recovery-header-text">
                <h2>Recuperar orientación previa</h2>
                <p>Restaura tu orientación guardada desde este u otro dispositivo</p>
              </div>
              <button
                type="button"
                className="recovery-modal-close"
                onClick={() => setRecoverModalOpen(false)}
                aria-label="Cerrar modal"
              >
                <Icon name="close" />
              </button>
            </div>

            <form onSubmit={handleRecoverSession} className="recovery-modal-body">
              <div className="recovery-input-group">
                <label htmlFor="recovery-code-input" className="recovery-input-label">
                  Código de estudiante (ejemplo: AP-K7M29R4P)
                </label>
                <input
                  id="recovery-code-input"
                  type="text"
                  className="recovery-code-input"
                  placeholder="AP-K7M29R4P"
                  value={recoverInputCode}
                  onChange={(e) => setRecoverInputCode(e.target.value)}
                  disabled={recoverLoading}
                  maxLength={11}
                  autoFocus
                />
                <span className="recovery-input-hint">
                  Ingresa tu código de 8 caracteres alfanuméricos (ejemplo: AP-K7M29R4P). Lo encuentras en la tarjeta &quot;Usuario anónimo&quot; del menú lateral.
                </span>
              </div>

              {recoverError && (
                <div className="recovery-error-alert" role="alert">
                  <span>{recoverError}</span>
                </div>
              )}

              <div className="recovery-modal-actions">
                <button
                  type="button"
                  className="recovery-btn-cancel"
                  onClick={() => setRecoverModalOpen(false)}
                  disabled={recoverLoading}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="recovery-btn-submit"
                  disabled={recoverLoading || !recoverInputCode.trim()}
                >
                  {recoverLoading ? "Restaurando..." : "Recuperar orientación"}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </main>
  );
}
