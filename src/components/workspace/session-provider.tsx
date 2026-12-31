"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Actor } from "@/lib/auth/roles";

const SessionContext = createContext<Actor | null>(null);

export function SessionProvider({ actor, children }: { actor: Actor | null; children: ReactNode }) {
  return <SessionContext.Provider value={actor}>{children}</SessionContext.Provider>;
}

export function useSessionActor(): Actor | null {
  return useContext(SessionContext);
}
