import { AiWorkspace } from "@/components/ai/ai-workspace";

export default function AiPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">AI workspace</h1>
      <p className="mt-2">Explore orders with questions, tables and charts.</p>
      <AiWorkspace />
    </>
  );
}
