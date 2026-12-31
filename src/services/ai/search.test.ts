import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/auth/roles";
import {
  buildGeminiBatchRequest,
  EMBEDDING_DIMENSIONS,
  formatPgVector,
  normalizeVector,
  parseGeminiEmbeddingsResponse,
} from "./search";

function makeVector(seed = 1, dims = EMBEDDING_DIMENSIONS): number[] {
  return Array.from({ length: dims }, (_, idx) => (idx === 0 ? seed : 0));
}

describe("Gemini embedding helpers", () => {
  it("builds batchEmbedContents requests with taskType and 768 dimensions", () => {
    const queryReq = buildGeminiBatchRequest(["  wireless audio  "], "query", "gemini-embedding-001");
    expect(queryReq.model).toBe("gemini-embedding-001");
    expect(queryReq.body.requests).toEqual([
      {
        model: "models/gemini-embedding-001",
        content: { parts: [{ text: "wireless audio" }] },
        taskType: "RETRIEVAL_QUERY",
        outputDimensionality: 768,
      },
    ]);

    const docReq = buildGeminiBatchRequest(["Pro Headphones (Audio)"], "document", "models/gemini-embedding-001");
    expect(docReq.model).toBe("gemini-embedding-001");
    expect(docReq.body.requests[0]?.taskType).toBe("RETRIEVAL_DOCUMENT");
  });

  it("rejects blank texts", () => {
    expect(() => buildGeminiBatchRequest(["   "], "query", "gemini-embedding-001")).toThrow();
  });

  it("L2-normalizes vectors and formats pgvector literals", () => {
    const vec = normalizeVector(makeVector(3));
    expect(vec).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(vec[0]).toBeCloseTo(1, 6);
    expect(vec[1]).toBe(0);

    const literal = formatPgVector(makeVector(5));
    expect(literal.startsWith("[1,0,0,")).toBe(true);
    expect(literal.endsWith("]")).toBe(true);
  });

  it("rejects wrong vector dimensions and zero-length vectors", () => {
    expect(() => normalizeVector([1, 2, 3])).toThrow(AppError);
    expect(() => normalizeVector(makeVector(0))).toThrow(AppError);
  });

  it("parses Gemini batchEmbedContents responses", () => {
    const parsed = parseGeminiEmbeddingsResponse(
      { embeddings: [{ values: makeVector(2) }, { values: makeVector(4) }] },
      2,
    );
    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.[0]).toBeCloseTo(1, 6);
    expect(parsed[1]?.[0]).toBeCloseTo(1, 6);
  });

  it("rejects invalid payloads and count mismatches", () => {
    expect(() => parseGeminiEmbeddingsResponse({ bad: true }, 1)).toThrow(AppError);
    expect(() => parseGeminiEmbeddingsResponse({ embeddings: [{ values: makeVector(1) }] }, 2)).toThrow(AppError);
  });
});
