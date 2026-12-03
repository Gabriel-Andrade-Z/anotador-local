"use client";

import { useRouter } from "next/navigation";
import { useUser } from "@/components/UserProvider";
import { USERS, type UserId } from "@/lib/users";

/** Tela inicial: escolher quem está anotando (salvo no localStorage deste navegador). */
export default function SelecionarUsuario() {
  const { user, ready, selectUser } = useUser();
  const router = useRouter();

  function choose(id: UserId) {
    selectUser(id);
    router.push("/classificar");
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-6 text-center">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-50">Anotador de Defeitos</h1>
          <p className="mt-1 text-sm text-zinc-400">Quem está anotando neste navegador?</p>
        </div>

        <div className="space-y-3">
          {USERS.map((u) => {
            const current = ready && user === u.id;
            return (
              <button
                key={u.id}
                onClick={() => choose(u.id)}
                className={`flex w-full items-center gap-4 border px-5 py-4 text-left transition hover:border-amber-400 hover:bg-zinc-900 ${
                  current ? "border-amber-400 bg-zinc-900" : "border-zinc-800"
                }`}
              >
                <span className="flex h-10 w-10 items-center justify-center bg-zinc-800 text-lg font-bold text-amber-400">
                  {u.label[0]}
                </span>
                <span className="flex-1 text-lg font-medium text-zinc-100">{u.label}</span>
                {current && <span className="text-xs text-amber-400">continuar →</span>}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-zinc-500">
          Cada pessoa usa sempre o próprio nome. Os votos são independentes.
        </p>
      </div>
    </main>
  );
}
