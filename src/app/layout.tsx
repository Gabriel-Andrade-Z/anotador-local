import type { Metadata } from "next";
import { UserProvider } from "@/components/UserProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Anotador de Defeitos",
  description: "Classificação binária rápida de imagens (com defeito / sem defeito)",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <UserProvider>{children}</UserProvider>
      </body>
    </html>
  );
}
