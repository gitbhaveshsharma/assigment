import { LocalPreview } from "@/components/imports/local-preview";

export default function ImportsPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Imports</h1>
      <p className="mt-2">Inspect CSV rows and validation results.</p>
      <LocalPreview />
    </>
  );
}
