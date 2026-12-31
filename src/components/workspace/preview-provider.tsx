"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import type { Preview } from "@/services/imports/preview";

type PreviewContextValue = {
  preview: Preview | null;
  setPreview: (preview: Preview | null) => void;
};

const PreviewContext = createContext<PreviewContextValue | undefined>(undefined);

export function PreviewProvider({ children }: { children: ReactNode }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  return <PreviewContext.Provider value={{ preview, setPreview }}>{children}</PreviewContext.Provider>;
}

export function usePreview() {
  const context = useContext(PreviewContext);
  if (!context) throw new Error("Preview provider is required");
  return context;
}
