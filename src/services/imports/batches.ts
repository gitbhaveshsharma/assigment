export type CsvRow = { rowNumber: number; values: string[] };

export async function* batchRows(rows: AsyncIterable<string[]>, size: number): AsyncGenerator<CsvRow[]> {
  if (!Number.isInteger(size) || size < 1) throw new Error("Batch size must be a positive integer");
  let batch: CsvRow[] = [];
  let rowNumber = 1;
  for await (const values of rows) {
    rowNumber += 1;
    batch.push({ rowNumber, values });
    if (batch.length === size) {
      yield batch;
      batch = [];
    }
  }
  if (batch.length > 0) yield batch;
}
