import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tasmi Fila",
  description: "Sistem pendataan dan sertifikasi Tasmi’ SDIT Fitrah Insani Langkapura.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
