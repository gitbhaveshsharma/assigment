import { z } from "zod";
import { readCsv } from "../src/services/imports/csv-reader";
import { validateOrderRow } from "../src/services/imports/validation";

async function main() {
  const path = z.string().min(1).parse(process.argv[2]);
  const seen = new Set<string>();
  const reasons = new Map<string, number>();
  let total = 0;
  let rejected = 0;
  for await (const row of readCsv(path)) {
    total += 1;
    const result = validateOrderRow(row);
    const errors = !result.success ? result.reasons : seen.has(result.order.orderId) ? ["Duplicate order ID"] : [];
    if (errors.length > 0) {
      rejected += 1;
      for (const reason of errors) reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
    } else if (result.success) {
      seen.add(result.order.orderId);
    }
  }
  console.log(JSON.stringify({ total, valid: total - rejected, rejected, reasons: Object.fromEntries(reasons) }, null, 2));
}

main().catch(() => {
  console.error("CSV inspection failed. Check the file path and format.");
  process.exitCode = 1;
});
