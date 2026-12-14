// Made-up rows for farmstand.db. Every visitor gets the same shop, and its
// order history always ends today, so "last week" has something to find.

import { FARMSTAND_TABLES } from "@/lib/farmstand";

const GROWERS = [
  "Marisol Ortega",
  "Hank Brevik",
  "Tessa Okafor",
  "June Whitlock",
  "Deshawn Pruitt",
  "Ines Calloway",
  "Walt Sorensen",
  "Priya Raman",
];

const NEIGHBORHOODS = ["Fall Creek", "Northside", "South Hill", "Belle Sherman", "West End", "Downtown"];

// name, category, price, months (1-12) when it is in season
const PRODUCTS: [string, string, number, number[]][] = [
  ["Tomatoes", "vegetables", 4.5, [7, 8, 9]],
  ["Kale", "vegetables", 3, [4, 5, 6, 9, 10, 11]],
  ["Carrots", "vegetables", 3.5, [6, 7, 8, 9, 10, 11]],
  ["Zucchini", "vegetables", 2.5, [6, 7, 8]],
  ["Sweet peppers", "vegetables", 4, [7, 8, 9]],
  ["Cucumbers", "vegetables", 2, [6, 7, 8]],
  ["Lettuce", "vegetables", 3, [4, 5, 6, 9, 10]],
  ["Garlic", "vegetables", 1.5, [7, 8, 9, 10, 11, 12]],
  ["Winter squash", "vegetables", 5, [9, 10, 11, 12]],
  ["Potatoes", "vegetables", 4, [8, 9, 10, 11, 12, 1]],
  ["Strawberries", "fruit", 6, [6, 7]],
  ["Blueberries", "fruit", 7, [7, 8]],
  ["Apples", "fruit", 5, [9, 10, 11, 12]],
  ["Peaches", "fruit", 6.5, [7, 8]],
  ["Raspberries", "fruit", 6.5, [7, 8, 9]],
  ["Basil", "herbs", 2.5, [6, 7, 8, 9]],
  ["Cilantro", "herbs", 2, [5, 6, 9, 10]],
  ["Mint", "herbs", 2, [5, 6, 7, 8, 9]],
  ["Dill", "herbs", 2, [6, 7, 8]],
  ["Sunflowers", "flowers", 8, [7, 8, 9]],
  ["Zinnias", "flowers", 7, [7, 8, 9]],
  ["Honey", "pantry", 12, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  ["Eggs", "pantry", 6, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]],
  ["Strawberry jam", "pantry", 9, [1, 2, 3, 10, 11, 12]],
];

const FIRST_NAMES = [
  "Ada", "Ben", "Carmen", "Dev", "Elena", "Felix", "Grace", "Hugo", "Imani", "Jonah",
  "Keiko", "Luis", "Maya", "Noor", "Owen", "Paloma", "Quinn", "Rosa", "Sam", "Tariq",
];
const LAST_NAMES = [
  "Abbott", "Bianchi", "Castillo", "Dunne", "Eze", "Fischer", "Greer", "Haddad", "Ito", "Jensen",
  "Kowalski", "Lindqvist", "Mbeki", "Navarro", "Oduya", "Park", "Quigley", "Rossi", "Silva", "Tanaka",
];

const CUSTOMER_COUNT = 120;
const DAYS_OF_HISTORY = 420;
const DAY_MS = 86_400_000;

// A small seeded generator (mulberry32), so the "random" shop is identical on
// every device.
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Value = string | number;

const isoDate = (date: Date) => date.toISOString().slice(0, 10);
const literal = (value: Value) =>
  typeof value === "number" ? String(value) : `'${value.replace(/'/g, "''")}'`;

/** One SQL script that creates the tables and fills them. */
export function farmstandSetupSql(today = new Date()): string {
  const random = seeded(20260614);
  const pick = <T,>(items: T[]) => items[Math.floor(random() * items.length)];
  const daysAgo = (days: number) => isoDate(new Date(today.getTime() - days * DAY_MS));

  const growers: Value[][] = GROWERS.map((name, i) => [
    i + 1,
    name,
    101 + i * 3,
    daysAgo(DAYS_OF_HISTORY + Math.floor(random() * 1500)),
  ]);
  const products: Value[][] = PRODUCTS.map(([name, category, price], i) => [
    i + 1,
    name,
    category,
    price,
    1 + ((i * 3) % GROWERS.length),
  ]);

  const orders: Value[][] = [];
  const orderItems: Value[][] = [];
  const firstOrderOn = new Map<number, string>();
  for (let back = DAYS_OF_HISTORY; back >= 0; back--) {
    const day = new Date(today.getTime() - back * DAY_MS);
    const month = day.getUTCMonth() + 1;
    const weekday = day.getUTCDay();
    // The stand is busy on Saturdays, steady on Wednesdays, nearly shut otherwise,
    // and busiest of all in high summer.
    const marketDay = weekday === 6 ? 1 : weekday === 3 ? 0.45 : 0.04;
    const season = 0.35 + 0.65 * Math.max(0, Math.sin(((month - 4) / 12) * 2 * Math.PI));
    const ordersToday = Math.round(marketDay * season * 34 * (0.8 + random() * 0.4));

    for (let n = 0; n < ordersToday; n++) {
      const orderId = orders.length + 1;
      // A few regulars come far more often than everyone else.
      const customerId = 1 + Math.floor(CUSTOMER_COUNT * random() ** 1.5);
      orders.push([orderId, customerId, isoDate(day)]);
      if (!firstOrderOn.has(customerId)) firstOrderOn.set(customerId, isoDate(day));

      const basket = new Set<number>();
      const lines = 1 + Math.floor(random() * 4);
      for (let line = 0; line < lines; line++) {
        // Try a few times for something in season, so summer looks like summer.
        let product = Math.floor(random() * PRODUCTS.length);
        for (let tries = 0; tries < 3 && !PRODUCTS[product][3].includes(month); tries++) {
          product = Math.floor(random() * PRODUCTS.length);
        }
        if (basket.has(product)) continue;
        basket.add(product);
        orderItems.push([orderId, product + 1, 1 + Math.floor(random() * 3), PRODUCTS[product][2]]);
      }
    }
  }

  // Shuffle every first-and-last pairing so no two customers share a name.
  const names = FIRST_NAMES.flatMap((first) => LAST_NAMES.map((last) => `${first} ${last}`));
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }

  // Customers join on the day of their first order.
  const customers: Value[][] = [];
  for (let id = 1; id <= CUSTOMER_COUNT; id++) {
    customers.push([
      id,
      names[id],
      pick(NEIGHBORHOODS),
      firstOrderOn.get(id) ?? daysAgo(Math.floor(random() * DAYS_OF_HISTORY)),
    ]);
  }

  const rows: Record<string, Value[][]> = { growers, products, customers, orders, order_items: orderItems };
  const statements = ["BEGIN"];
  for (const table of FARMSTAND_TABLES) {
    statements.push(`CREATE TABLE ${table.name} (${table.columns})`);
    const data = rows[table.name];
    for (let i = 0; i < data.length; i += 400) {
      const values = data.slice(i, i + 400).map((row) => `(${row.map(literal).join(",")})`);
      statements.push(`INSERT INTO ${table.name} VALUES ${values.join(",")}`);
    }
  }
  statements.push("COMMIT");
  return statements.join(";\n");
}
