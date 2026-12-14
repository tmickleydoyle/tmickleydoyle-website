// The made-up database behind the playground at the bottom of the page.
// The page shows this schema, lib/farmstand-data.ts fills it with made-up rows
// in the visitor's browser, and the analyst in lib/agent.ts queries it.

export const FARMSTAND_TABLES = [
  { name: "growers", columns: "id, name, plot_number, joined_on" },
  { name: "products", columns: "id, name, category, price, grower_id" },
  { name: "customers", columns: "id, name, neighborhood, joined_on" },
  { name: "orders", columns: "id, customer_id, ordered_on" },
  { name: "order_items", columns: "order_id, product_id, quantity, unit_price" },
];

// The API refuses longer questions, and the input stops at the same length.
export const MAX_QUESTION_CHARS = 200;
