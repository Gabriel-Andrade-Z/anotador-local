"use client";

import { SwipeDeck } from "@/components/SwipeDeck";
import { useUser } from "@/components/UserProvider";

export default function ClassificarPage() {
  const { user } = useUser();
  // key={user}: ao trocar de usuário a pilha é recriada do zero.
  return user ? <SwipeDeck key={user} user={user} /> : null;
}
