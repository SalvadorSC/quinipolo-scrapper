import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const INPUT = resolve(
  process.argv[2] ?? `${process.cwd()}/data/teams.csv`
);
const OUTPUT = resolve(
  process.argv[3] ?? `${process.cwd()}/src/data/teamMap.ts`
);

type CsvRow = {
  id: string;
  name: string;
  sport: string;
  created_at: string;
};

function parseCsv(): CsvRow[] {
  const raw = readFileSync(INPUT, "utf8");
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const [header, ...rows] = lines;
  if (!header) {
    throw new Error("CSV file is empty.");
  }
  const headers = header.split(",");
  if (headers.length < 4) {
    throw new Error("Unexpected CSV header shape.");
  }
  return rows.map((line) => {
    const parts = line.split(",");
    const [id, name, sport, created_at] = parts;
    if (!id || !name || !sport) {
      throw new Error(`Invalid CSV row: ${line}`);
    }
    return {
      id: id.trim(),
      name: name.trim(),
      sport: sport.trim(),
      created_at: created_at?.trim() ?? "",
    };
  });
}

function deburr(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function stripPunctuation(value: string) {
  return value.replace(/[.'’\-–—]/g, " ");
}

function removeClubPrefixes(value: string) {
  return value.replace(
    /\b(c\.n\.|c\.d\.|c\.e\.|c\.|club|cn|ce|cd|u\.e\.|ue|a\.r\.)\b/gi,
    ""
  );
}

function buildAliases(name: string) {
  const aliases = new Set<string>();
  const normalized = normalizeWhitespace(name);
  aliases.add(normalized);

  const deburred = normalizeWhitespace(deburr(normalized));
  aliases.add(deburred);

  const punctuationStripped = normalizeWhitespace(
    stripPunctuation(deburred)
  );
  aliases.add(punctuationStripped);

  const prefixStripped = normalizeWhitespace(
    removeClubPrefixes(punctuationStripped)
  );
  aliases.add(prefixStripped);

  aliases.add(prefixStripped.replace(/\s+/g, ""));

  return Array.from(aliases).filter(Boolean);
}

function main() {
  const rows = parseCsv();
  const records = rows.map(({ id, name, sport }) => ({
    id,
    name,
    sport,
    aliases: buildAliases(name),
  }));

  const file = `export interface TeamMapEntry {
  id: string;
  name: string;
  sport: string;
  aliases: string[];
}

export const teamMap: TeamMapEntry[] = ${JSON.stringify(records, null, 2)};\n`;

  writeFileSync(OUTPUT, file);
  console.info(
    `Generated ${records.length} team entries from ${INPUT} -> ${OUTPUT}`
  );
}

main();

