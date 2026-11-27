import type { Packet } from "./claims";

export function readBill(text: string): Packet["lines"] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') { value += '"'; index++; }
      else quoted = !quoted;
    } else if (!quoted && (character === "," || character === "\n")) {
      row.push(value.trim());
      value = "";
      if (character === "\n") { rows.push(row); row = []; }
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error("An item in the CSV has an unmatched quote.");
  if (row.length || value) rows.push([...row, value.trim()]);
  const header = rows.shift()?.join(",").replace(/^\uFEFF/, "").toLowerCase();
  if (header !== "name,date,amount_paise") throw new Error("CSV headers must be name,date,amount_paise.");
  return rows.filter((fields) => fields.some(Boolean)).map(([name, date, amount, ...extra]) => {
    if (!name || !date || !amount || extra.length || !/^\d+$/.test(amount)) throw new Error("Each row needs a name, ISO service date, and amount in integer paise.");
    return { name, date, amount: Number(amount) };
  });
}