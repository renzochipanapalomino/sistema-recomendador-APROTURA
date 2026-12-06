import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Sistema recomendador de cursos | APROTURA",
    template: "%s | Sistema recomendador APROTURA",
  },
  description: "Sistema recomendador de cursos de capacitación de APROTURA Arequipa.",
  icons: { icon: "/favicon.ico" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
