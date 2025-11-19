import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const INPUT = resolve(process.cwd(), "data/teams.csv");
const OUTPUT_CSV = INPUT;
const OUTPUT_TSV = resolve(process.cwd(), "data/teams.tsv");

function parseCsv(raw) {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const [header, ...rows] = lines;
  if (!header) throw new Error("CSV missing header");
  return {
    header,
    rows: rows.map((row) => {
      const [id, name, sport, created_at] = row.split(",");
      return { id, name, sport, created_at, raw: row };
    }),
  };
}

function serialize(rows, delimiter) {
  return rows
    .map((row) =>
      row
        .map((value) => (value ?? "").trim())
        .map((value) =>
          value.includes(delimiter)
            ? `"${value.replaceAll('"', '""')}"`
            : value
        )
        .join(delimiter)
    )
    .join("\n")
    .concat("\n");
}

function main() {
  const { header, rows } = parseCsv(readFileSync(INPUT, "utf8"));
  const filtered = rows.filter(
    (row) => row.sport?.trim().toLowerCase() === "waterpolo"
  );

  filtered.sort((a, b) =>
    (a.name ?? "").localeCompare(b.name ?? "", "es", {
      sensitivity: "base",
    })
  );

  const structured = [
    header.split(","),
    ...filtered.map(({ id, name, sport, created_at }) => [
      id,
      name,
      sport,
      created_at,
    ]),
  ];

  writeFileSync(OUTPUT_CSV, serialize(structured, ","), "utf8");
  writeFileSync(OUTPUT_TSV, serialize(structured, "\t"), "utf8");
  console.info(
    `Filtered teams -> kept ${filtered.length}/${rows.length} (waterpolo only)\n` +
      `• CSV: ${OUTPUT_CSV}\n` +
      `• TSV: ${OUTPUT_TSV}`
  );
}

main();

