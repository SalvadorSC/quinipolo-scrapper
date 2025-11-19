import axios from "axios";
import { Agent as HttpsAgent } from "node:https";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const OUTPUT = resolve(process.cwd(), "src/data/teamMap.ts");
const TEAM_ENDPOINT =
  process.env.TEAM_ENDPOINT_URL ??
  "https://quinipolo.onrender.com/api/teams/waterpolo";
const HTTPS_AGENT =
  process.env.ALLOW_INSECURE_SSL === "true"
    ? new HttpsAgent({ rejectUnauthorized: false })
    : undefined;

function deburr(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

function normalizeWhitespace(value) {
  return value.replace(/\s+/g, " ").trim();
}

function stripPunctuation(value) {
  return value.replace(/[.'’\-–—]/g, " ");
}

function removeClubPrefixes(value) {
  return value.replace(
    /\b(c\.n\.|c\.d\.|c\.e\.|c\.|club|cn|ce|cd|u\.e\.|ue|a\.r\.)\b/gi,
    ""
  );
}

function buildAliases(name) {
  const aliases = new Set();
  const normalized = normalizeWhitespace(name);
  aliases.add(normalized);

  const deburred = normalizeWhitespace(deburr(normalized));
  aliases.add(deburred);

  const punctuationStripped = normalizeWhitespace(stripPunctuation(deburred));
  aliases.add(punctuationStripped);

  const prefixStripped = normalizeWhitespace(
    removeClubPrefixes(punctuationStripped)
  );
  aliases.add(prefixStripped);

  aliases.add(prefixStripped.replace(/\s+/g, ""));

  return Array.from(aliases).filter(Boolean);
}

function toAliasArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map((alias) => normalizeWhitespace(String(alias)))
      .filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/[,;|]/g)
      .map((alias) => normalizeWhitespace(alias))
      .filter(Boolean);
  }
  return [];
}

async function fetchTeams() {
  const { data } = await axios.get(TEAM_ENDPOINT, {
    headers: { Accept: "application/json" },
    timeout: 10_000,
    httpsAgent: HTTPS_AGENT,
  });
  if (!Array.isArray(data)) {
    throw new Error("Unexpected response shape: expected an array");
  }
  return data;
}

async function main() {
  const rows = await fetchTeams();
  const records = rows
    .map((row) => {
      const { id, name, sport } = row;
      const aliasField =
        row.aliases ?? row.alias ?? row.alias_list ?? row.aliases_raw;
      if (!id || !name || !sport) {
        return undefined;
      }
      const aliasSet = new Set([
        ...buildAliases(name),
        ...toAliasArray(aliasField),
      ]);
      return {
        id: String(id),
        name: String(name),
        sport: String(sport),
        aliases: Array.from(aliasSet),
      };
    })
    .filter(Boolean);

  const file = `export interface TeamMapEntry {
  id: string;
  name: string;
  sport: string;
  aliases: string[];
}

export const teamMap: TeamMapEntry[] = ${JSON.stringify(records, null, 2)};\n`;

  writeFileSync(OUTPUT, file);
  console.info(`Generated ${records.length} team entries -> ${OUTPUT}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
