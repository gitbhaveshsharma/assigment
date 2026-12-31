import { index, integer, numeric, pgTable, text, uuid, date } from "drizzle-orm/pg-core";
import { imports } from "./imports";

export const orders = pgTable("orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: text("order_id").notNull().unique(),
  customerName: text("customer_name").notNull(),
  product: text("product").notNull(),
  category: text("category").notNull(),
  quantity: integer("quantity").notNull(),
  amount: numeric("amount", { precision: 14, scale: 2 }).notNull(),
  orderDate: date("order_date").notNull(),
  status: text("status").notNull(),
  importId: uuid("import_id").notNull().references(() => imports.id),
}, (table) => [
  index("orders_customer_idx").on(table.customerName),
  index("orders_product_idx").on(table.product),
  index("orders_category_idx").on(table.category),
  index("orders_quantity_idx").on(table.quantity),
  index("orders_amount_idx").on(table.amount),
  index("orders_date_idx").on(table.orderDate),
  index("orders_status_idx").on(table.status),
  index("orders_import_idx").on(table.importId),
]);
