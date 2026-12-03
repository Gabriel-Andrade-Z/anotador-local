"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Só aparece quando ACCESS_CODE está definido no .env.local. */
export default function AcessoPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    setError(null);
    const res = await fetch("/api/access", {
      method: "POST",
      headers: { "Content-Type": "application/json", "ngrok-skip-browser-warning": "1" },
      body: JSON.stringify({ code }),
    });
    setSending(false);
    if (res.ok) router.replace("/");
    else setError("Código incorreto.");
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <form onSubmit={submit} className="w-full max-w-xs space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
        <div>
          <h1 className="text-lg font-semibold text-zinc-50">Código de acesso</h1>
          <p className="text-sm text-zinc-400">Peça o código para quem está rodando o servidor.</p>
        </div>
        <input
          type="password"
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-amber-400"
        />
        {error && <p className="text-sm text-rose-400">{error}</p>}
        <button
          disabled={sending || !code}
          className="w-full rounded-lg bg-amber-400 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-300 disabled:opacity-50"
        >
          Entrar
        </button>
      </form>
    </main>
  );
}
