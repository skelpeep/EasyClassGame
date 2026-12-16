export const GAME_DATA_START = '/* === GAME_DATA_START === */';
export const GAME_DATA_END = '/* === GAME_DATA_END === */';

const BLOCK_REGEX =
  /\/\*\s*===\s*GAME_DATA_START\s*===\s*\*\/([\s\S]*?)\/\*\s*===\s*GAME_DATA_END\s*===\s*\*\//;

export interface ExtractedGameData {
  data: Record<string, unknown>;
  assignmentPrefix: string;
}

export function extractGameData(html: string): ExtractedGameData | null {
  const match = html.match(BLOCK_REGEX);
  if (!match) return null;

  const inner = match[1].trim();
  const assignMatch = inner.match(/^((?:window\.GAME_DATA|const\s+GAME_DATA|let\s+GAME_DATA|var\s+GAME_DATA)\s*=\s*)([\s\S]*?);?\s*$/);
  if (!assignMatch) return null;

  const assignmentPrefix = assignMatch[1];
  const jsonText = assignMatch[2].trim();

  try {
    const parsed = JSON.parse(jsonText);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return {
        data: parsed as Record<string, unknown>,
        assignmentPrefix,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function replaceGameData(
  html: string,
  newData: Record<string, unknown>,
): string | null {
  const extracted = extractGameData(html);
  if (!extracted) return null;

  const serialized = JSON.stringify(newData, null, 2);
  const replacement = `${GAME_DATA_START}\n${extracted.assignmentPrefix}${serialized};\n${GAME_DATA_END}`;
  return html.replace(BLOCK_REGEX, () => replacement);
}
