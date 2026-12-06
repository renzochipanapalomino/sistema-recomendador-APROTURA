import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hasUsefulPreference } from "../../lib/orientacion-profile-quality.ts";

describe("hasUsefulPreference - Pruebas Unitarias (Práctica 08)", () => {
  describe("Valores no válidos o tipos incorrectos", () => {
    it("debe retornar false para null", () => {
      assert.strictEqual(hasUsefulPreference(null), false);
    });

    it("debe retornar false para undefined", () => {
      assert.strictEqual(hasUsefulPreference(undefined), false);
    });

    it("debe retornar false para números", () => {
      assert.strictEqual(hasUsefulPreference(12345), false);
    });

    it("debe retornar false para objetos o arreglos", () => {
      assert.strictEqual(hasUsefulPreference({}), false);
      assert.strictEqual(hasUsefulPreference([]), false);
    });
  });

  describe("Cadenas vacías o con solo espacios", () => {
    it("debe retornar false para cadena vacía", () => {
      assert.strictEqual(hasUsefulPreference(""), false);
    });

    it("debe retornar false para cadena con solo espacios en blanco", () => {
      assert.strictEqual(hasUsefulPreference("   "), false);
    });
  });

  describe("Respuestas evasivas directas y monosílabos", () => {
    it("debe retornar false para 'no'", () => {
      assert.strictEqual(hasUsefulPreference("no"), false);
    });

    it("debe retornar false para 'si'", () => {
      assert.strictEqual(hasUsefulPreference("si"), false);
    });

    it("debe retornar false para 'nada'", () => {
      assert.strictEqual(hasUsefulPreference("nada"), false);
    });

    it("debe retornar false para 'ninguna'", () => {
      assert.strictEqual(hasUsefulPreference("ninguna"), false);
    });

    it("debe retornar false para 'indeciso' o 'indecisa'", () => {
      assert.strictEqual(hasUsefulPreference("indeciso"), false);
      assert.strictEqual(hasUsefulPreference("indecisa"), false);
    });
  });

  describe("Incertidumbre y peticiones de orientación (needsInterestGuidance)", () => {
    it("debe retornar false para 'no se la verdad'", () => {
      assert.strictEqual(hasUsefulPreference("no se la verdad"), false);
    });

    it("debe retornar false para 'todavia no estoy seguro'", () => {
      assert.strictEqual(hasUsefulPreference("todavia no estoy seguro"), false);
    });

    it("debe retornar false para 'ayudame a elegir por favor'", () => {
      assert.strictEqual(hasUsefulPreference("ayudame a elegir por favor"), false);
    });

    it("debe retornar false para 'recomiendame algo'", () => {
      assert.strictEqual(hasUsefulPreference("recomiendame algo"), false);
    });
  });

  describe("Frases compuestas exclusivamente por palabras de relleno", () => {
    it("debe retornar false cuando todas las palabras son stop-words ('quiero aprender cosas para mejorar')", () => {
      assert.strictEqual(hasUsefulPreference("quiero aprender cosas para mejorar"), false);
    });
  });

  describe("Control de ruido y caracteres repetidos (anti-spam)", () => {
    it("debe retornar false ante repetición excesiva de caracteres ('aaaaaaa')", () => {
      assert.strictEqual(hasUsefulPreference("aaaaaaa"), false);
    });
  });

  describe("Casos de aceptación - Preferencias válidas y sustantivas", () => {
    it("debe retornar true para actividad técnica concreta ('cocteleria regional y bar')", () => {
      assert.strictEqual(hasUsefulPreference("cocteleria regional y bar"), true);
    });

    it("debe retornar true para especialidad turística ('guiado de alta montana')", () => {
      assert.strictEqual(hasUsefulPreference("guiado de alta montana"), true);
    });

    it("debe retornar true para área profesional ('marketing turistico digital')", () => {
      assert.strictEqual(hasUsefulPreference("marketing turistico digital"), true);
    });

    it("debe retornar true para frase en lenguaje natural con contenido útil ('quisiera aprender administracion de hoteles')", () => {
      assert.strictEqual(hasUsefulPreference("quisiera aprender administracion de hoteles"), true);
    });

    it("debe retornar true para intención laboral con área específica ('me gustaria trabajar en recepcion hotelera')", () => {
      assert.strictEqual(hasUsefulPreference("me gustaria trabajar en recepcion hotelera"), true);
    });

    it("debe retornar true para términos breves con contenido técnico ('bar')", () => {
      assert.strictEqual(hasUsefulPreference("bar"), true);
    });

    it("debe retornar true para término técnico individual ('sommelier')", () => {
      assert.strictEqual(hasUsefulPreference("sommelier"), true);
    });

    it("debe retornar true cuando incluye palabras no contempladas en stop-words ('quiero aprender cosas nuevas para mejorar')", () => {
      // 'nuevas' no está en la lista de stop-words, por lo que deja un residuo de 6 caracteres (>= 3)
      assert.strictEqual(hasUsefulPreference("quiero aprender cosas nuevas para mejorar"), true);
    });
  });
});
