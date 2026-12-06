import type { Metadata } from "next";
import OrientacionCursosClient from "./OrientacionCursosClient";

export const metadata: Metadata = {
  title: "Orientación de cursos",
  description:
    "Ficha anónima de orientación para futuras recomendaciones de cursos de capacitación en APROTURA.",
  alternates: {
    canonical: "https://www.aproturaarequipa.com/orientacion-cursos",
  },
  openGraph: {
    title: "Orientación de cursos | APROTURA Arequipa",
    description:
      "Registro anónimo para orientar la selección de cursos de capacitación de APROTURA.",
    url: "https://www.aproturaarequipa.com/orientacion-cursos",
    siteName: "APROTURA Arequipa",
    images: [
      {
        url: "/icon-512.png",
        width: 512,
        height: 512,
        alt: "Logo de APROTURA Arequipa",
      },
    ],
    locale: "es_PE",
    type: "website",
  },
};

import { notFound } from "next/navigation";

export default function OrientacionCursosPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }
  return <OrientacionCursosClient />;
}
