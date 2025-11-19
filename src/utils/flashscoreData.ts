const DATA_REGEX = /data:\s*`([^`]+)`/g;

export interface FlashscoreEvent {
  id: string;
  home: string;
  away: string;
  timestamp: number;
  stage?: string | undefined;
}

function parseEventChunk(chunk: string): FlashscoreEvent | null {
  if (!chunk.includes('AA÷')) return null;

  const fields = chunk.split('¬');
  const map: Record<string, string> = {};

  for (const field of fields) {
    const [key, ...rest] = field.split('÷');
    if (!key || rest.length === 0) continue;
    map[key] = rest.join('÷');
  }

  const id = map['AA'];
  const home = map['AE'] || map['FH'];
  const away = map['AF'] || map['FK'];
  const ts = map['AD'] ? Number(map['AD']) * 1000 : undefined;

  if (!id || !home || !away || !ts || Number.isNaN(ts)) {
    return null;
  }

  return {
    id,
    home,
    away,
    timestamp: ts,
    stage: map['ER'] ?? undefined,
  };
}

export function extractFlashscoreEvents(html: string): FlashscoreEvent[] {
  const events: FlashscoreEvent[] = [];
  const seen = new Set<string>();
  const blocks = [...html.matchAll(DATA_REGEX)];

  for (const match of blocks) {
    const block = match[1];
    if (!block) continue;
    const chunks = block.split('¬~').filter(Boolean);

    for (const chunk of chunks) {
      const event = parseEventChunk(chunk);
      if (!event || seen.has(event.id)) continue;
      seen.add(event.id);
      events.push(event);
    }
  }

  return events;
}

