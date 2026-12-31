import type { ReactNode } from "react";
import { Workspace } from "@/components/workspace/workspace";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <Workspace>{children}</Workspace>;
}
