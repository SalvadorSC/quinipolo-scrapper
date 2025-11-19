import { teamMap } from "../data/teamMap";

const TOP_CANDIDATES = 5;
const FEMALE_FLAG = /\bF$/i;
const PREFIX_PAIRS = new Set(["cn", "cd", "ce"]);
const PREFIX_SINGLE = new Set(["cn", "cd", "ce", "club", "cnb"]);
const ALIAS_INDEX = buildAliasIndex(teamMap);

export interface MatchCandidate {
  id: string;
  name: string;
  confidence: number;
}

export interface MatchResult extends MatchCandidate {
  suggestions: MatchCandidate[];
}

export interface MatchDiagnostics {
  best?: MatchResult;
  candidates: MatchCandidate[];
}

export function matchTeamName(
  input: string | undefined | null
): MatchResult | undefined {
  return getMatchDiagnostics(input)?.best;
}

export function getMatchDiagnostics(
  input: string | undefined | null
): MatchDiagnostics | undefined {
  if (!input) return undefined;
  const normalized = normalize(input);
  const inputGender = detectGender(input);

  const exactMatch = ALIAS_INDEX.get(normalized);
  if (exactMatch) {
    return {
      best: {
        id: exactMatch.id,
        name: exactMatch.name,
        confidence: 1,
        suggestions: [],
      },
      candidates: [
        {
          id: exactMatch.id,
          name: exactMatch.name,
          confidence: 1,
        },
      ],
    };
  }

  const candidates = buildCandidates(normalized, inputGender);
  if (candidates.length === 0) {
    return { candidates: [] };
  }

  const bestCandidate = candidates[0]!;
  const rest = candidates.slice(1);
  const bestResult: MatchResult = {
    ...bestCandidate,
    suggestions: rest.slice(0, TOP_CANDIDATES - 1),
  };
  return {
    best: bestResult,
    candidates,
  };
}

function buildAliasIndex(mapEntries: typeof teamMap) {
  const index = new Map<string, { id: string; name: string }>();
  for (const entry of mapEntries) {
    for (const alias of entry.aliases) {
      index.set(normalize(alias), { id: entry.id, name: entry.name });
    }
  }
  return index;
}

function buildCandidates(
  normalizedInput: string,
  inputGender: "F" | undefined
): MatchCandidate[] {
  return teamMap
    .map((entry) => {
      const candidateGender = detectGender(entry.name);
      if (
        (inputGender === "F" && candidateGender !== "F") ||
        (candidateGender === "F" && inputGender !== "F")
      ) {
        return undefined;
      }
      const confidence = bestAliasConfidence(entry, normalizedInput);
      if (confidence === 0) {
        return undefined;
      }
      return {
        id: entry.id,
        name: entry.name,
        confidence,
      };
    })
    .filter(
      (candidate): candidate is MatchCandidate =>
        Boolean(candidate && candidate.confidence > 0)
    )
    .sort((a, b) => b.confidence - a.confidence);
}

function bestAliasConfidence(entry: (typeof teamMap)[number], normalizedInput: string) {
  const aliasSet = new Set<string>();
  aliasSet.add(normalize(entry.name));
  for (const alias of entry.aliases ?? []) {
    if (alias) {
      aliasSet.add(normalize(alias));
    }
  }
  let best = 0;
  for (const alias of aliasSet) {
    best = Math.max(best, similarity(normalizedInput, alias));
    if (best === 1) {
      break;
    }
  }
  return best;
}

function normalize(value: string) {
  let normalized = value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");

  normalized = stripClubPrefixes(normalized);
  return normalized;
}

function similarity(a: string, b: string) {
  if (!a.length || !b.length) {
    return 0;
  }
  const distance = levenshtein(a, b);
  return 1 - distance / Math.max(a.length, b.length, 1);
}

function detectGender(value: string): "F" | undefined {
  const trimmed = value.trim();
  const parts = trimmed.split(/\s+/);
  const last = parts[parts.length - 1];
  if (last && last.length === 1 && FEMALE_FLAG.test(last)) {
    return "F";
  }
  return undefined;
}

function levenshtein(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const matrix: number[][] = Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );

  for (let i = 1; i < rows; i += 1) {
    const currentRow = matrix[i]!;
    const prevRow = matrix[i - 1]!;
    for (let j = 1; j < cols; j += 1) {
      if (a[i - 1] === b[j - 1]) {
        currentRow[j] = prevRow[j - 1]!;
      } else {
        const deletion = prevRow[j]!;
        const insertion = currentRow[j - 1]!;
        const substitution = prevRow[j - 1]!;
        currentRow[j] = 1 + Math.min(deletion, insertion, substitution);
      }
    }
  }

  return matrix[rows - 1]![cols - 1]!;
}

function stripClubPrefixes(value: string) {
  const tokens = value.split(" ");
  while (tokens.length > 1) {
    const first = tokens[0]!;
    const second = tokens[1];

    if (first === "c" && second && PREFIX_PAIRS.has(`c${second}`)) {
      tokens.shift();
      tokens.shift();
      continue;
    }

    if (PREFIX_SINGLE.has(first)) {
      tokens.shift();
      continue;
    }

    break;
  }

  return tokens.filter((token) => token !== "waterpolo").join(" ");
}

