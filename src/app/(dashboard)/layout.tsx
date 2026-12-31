import type { ReactNode } from "react";
import { Workspace } from "@/components/workspace/workspace";
import { PreviewProvider } from "@/components/workspace/preview-provider";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <PreviewProvider><Workspace>{children}</Workspace></PreviewProvider>;
}
