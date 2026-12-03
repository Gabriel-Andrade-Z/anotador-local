"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { userLabel } from "@/lib/users";
import { useUser } from "./UserProvider";

const TABS = [
  { href: "/classificar", label: "Classificar" },
  { href: "/guia", label: "Revisar/Guia" },
];

export function TopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, clearUser } = useUser();

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800 bg-zinc-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 sm:px-4">
        <nav className="flex">
          {TABS.map((tab) => {
            const active = pathname.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium sm:px-4 transition ${
                  active ? "border-amber-400 text-zinc-50" : "border-transparent text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-3 text-xs text-zinc-400">
          {user && (
            <span className="whitespace-nowrap">
              <span className="hidden sm:inline">Anotando como </span>
              <strong className="text-zinc-100">{userLabel(user)}</strong>
            </span>
          )}
          <button
            onClick={() => {
              clearUser();
              router.push("/");
            }}
            className="rounded-md border border-zinc-700 px-2 py-1 hover:bg-zinc-800"
          >
            Trocar
          </button>
        </div>
      </div>
    </header>
  );
}
