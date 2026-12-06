# Sistema recomendador de cursos — APROTURA Arequipa

Módulo de orientación y recomendación de cursos de capacitación (chat APROBOT con Gemini y búsqueda semántica RAG).
Este repositorio contiene solo el sistema recomendador, separado del sitio web de APROTURA.

## Estructura

| Ruta | Contenido |
|------|-----------|
| `app/orientacion-cursos/` | Interfaz del recomendador (chat y ficha de orientación) |
| `app/api/orientacion-chat/` | API del chat de orientación y recuperación de sesión |
| `app/api/orientacion-perfil-chat/` | API que valida las respuestas del perfil del estudiante |
| `app/api/perfiles-estudiantes/` | API que guarda perfiles y genera recomendaciones |
| `app/api/capacitaciones/` | API del catálogo de cursos que usa el recomendador |
| `lib/recommendations.ts` | Motor de recomendación |
| `lib/orientacion-rag.ts` | Búsqueda semántica (RAG) con embeddings de Gemini |
| `lib/orientacion-*.ts` | Conversación, alcance, guía de intereses y calidad del perfil |
| `lib/gemini-client.ts` | Cliente de Google Gemini |
| `lib/db.ts`, `lib/session.ts`, `lib/password.ts` | Conexión a PostgreSQL y sesión |
| `tests/` | Pruebas unitarias y de integración |

## Requisitos

- Node.js 20 o superior
- PostgreSQL
- Clave de API de Google Gemini

## Instalación

```bash
npm install
cp .env.example .env   # completar los valores
npm run dev
```

Abrir http://127.0.0.1:3000/orientacion-cursos

## Pruebas

```bash
npm test
```
