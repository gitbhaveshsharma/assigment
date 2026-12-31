import { createReadStream } from "node:fs";
import { parse } from "csv-parse";
import { csvColumns } from "./validation";

export async function* readCsv(path: string): AsyncGenerator<string[]> {
  const source = createReadStream(path);
  const parser = source.pipe(parse({ bom: true, relax_column_count: true }));
  source.on("error", (error) => parser.destroy(error));
  let headerRead = false;
  for await (const record of parser) {
    const row = parseRecord(record);
    if (!headerRead) {
      if (row.length !== csvColumns.length || row.some((value, index) => value.trim() !== csvColumns[index])) {
        throw new Error("CSV header does not match the expected columns");
      }
      headerRead = true;
    } else {
      yield row;
    }
  }
  if (!headerRead) throw new Error("CSV is empty");
}

function parseRecord(record: unknown): string[] {
  if (!Array.isArray(record)) throw new Error("Invalid CSV record");
  return record.map((value: unknown) => {
    if (typeof value !== "string") throw new Error("Invalid CSV field");
    return value;
  });
}
