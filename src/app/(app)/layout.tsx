"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Footer } from "@/components/Footer";
import { ProgressProvider } from "@/components/ProgressProvider";
import { TopNav } from "@/components/TopNav";
import { useUser } from "@/components/UserProvider";

/**
 * Área de anotação com altura fixa da tela (h-dvh): abas no topo, rodapé embaixo
 * e o conteúdo ocupando todo o resto. É isso que deixa a imagem do card crescer
 * até o máximo disponível sem gerar rolagem.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, ready } = useUser();
  const router = useRouter();

  useEffect(() => {
    if (ready && !user) router.replace("/");
  }, [ready, user, router]);

  if (!ready || !user) {
    return <div className="flex flex-1 items-center justify-center text-sm text-zinc-500">Carregando…</div>;
  }

  return (
    <ProgressProvider>
      <div className="flex h-dvh flex-col">
        <TopNav />
        <main className="mx-auto min-h-0 w-full max-w-6xl flex-1 overflow-y-auto px-3 py-3 sm:px-4">{children}</main>
        <Footer />
      </div>
    </ProgressProvider>
  );
}
