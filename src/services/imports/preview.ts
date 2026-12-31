import { validateOrderRow, type ValidOrder } from "./validation";

export type Preview = {
  name: string;
  total: number;
  orders: ValidOrder[];
  rejected: { rowNumber: number; reasons: string[] }[];
};

export function createPreview(name: string, rows: string[][]): Preview {
  const orders: ValidOrder[] = [];
  const rejected: Preview["rejected"] = [];
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const result = validateOrderRow(row);
    const rowNumber = index + 2;
    if (!result.success) {
      rejected.push({ rowNumber, reasons: result.reasons });
    } else if (seen.has(result.order.orderId)) {
      rejected.push({ rowNumber, reasons: ["Duplicate order ID"] });
    } else {
      seen.add(result.order.orderId);
      orders.push(result.order);
    }
  });
  return { name, total: rows.length, orders, rejected };
}
