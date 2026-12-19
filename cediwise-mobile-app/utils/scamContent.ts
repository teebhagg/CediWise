import AsyncStorage from "@react-native-async-storage/async-storage";

import { SCAM_CONTENT_VERSION, SCAM_LEVELS, SCAM_PASS_SCORE, type ScamLevel } from "@/constants/scamGame";
import { CALL_SIGNS, REPORT_LINES, type CallSign } from "@/constants/scamCalls";
import { supabase } from "@/utils/supabase";

export type ScamContent = {
  version: string;
  passScore: number;
  levels: ScamLevel[];
  callSigns: CallSign[];
  reportLines: ReportLine[];
};

export type ReportLine = (typeof REPORT_LINES)[number];

/** The copy compiled into the app. Used until, or unless, the server copy loads. */
export function bundledScamContent(): ScamContent {
  return {
    version: SCAM_CONTENT_VERSION,
    passScore: SCAM_PASS_SCORE,
    levels: SCAM_LEVELS,
    callSigns: [...CALL_SIGNS],
    reportLines: [...REPORT_LINES],
  };
}

const CACHE_KEY = "@cediwise_scam_content_v1";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Checks the shape the screens depend on. Anything malformed falls back to the bundled copy. */
function parseScamContent(raw: unknown): ScamContent | null {
  if (!isObject(raw)) return null;
  const { version, passScore, levels, callSigns, reportLines } = raw;
  if (typeof version !== "string" || version.length === 0) return null;
  if (typeof passScore !== "number" || passScore < 1) return null;
  if (!Array.isArray(levels) || levels.length === 0) return null;
  if (!Array.isArray(callSigns) || callSigns.length === 0) return null;
  if (!Array.isArray(reportLines) || reportLines.length === 0) return null;
  for (const level of levels) {
    if (!isObject(level) || !Array.isArray(level.scenarios) || level.scenarios.length === 0) return null;
    if (typeof level.id !== "number" || typeof level.name !== "string") return null;
  }
  return {
    version,
    passScore,
    levels: levels as ScamLevel[],
    callSigns: callSigns as CallSign[],
    reportLines: reportLines as ReportLine[],
  };
}

type ContentRow = { key: string; version: string; payload: unknown };

/** Builds the content from the three server rows, or returns null if any row is missing. */
function fromRows(rows: ContentRow[]): ScamContent | null {
  const byKey = new Map(rows.map((row) => [row.key, row]));
  const levelsRow = byKey.get("levels");
  const signsRow = byKey.get("call_signs");
  const linesRow = byKey.get("report_lines");
  if (!levelsRow || !signsRow || !linesRow) return null;
  // The three rows must come from one published copy. Mixed versions could pair
  // levels with signs from different releases, so treat that as not loadable.
  if (levelsRow.version !== signsRow.version || levelsRow.version !== linesRow.version) return null;
  const levelsPayload = isObject(levelsRow.payload) ? levelsRow.payload : {};
  const signsPayload = isObject(signsRow.payload) ? signsRow.payload : {};
  const linesPayload = isObject(linesRow.payload) ? linesRow.payload : {};
  return parseScamContent({
    version: levelsRow.version,
    passScore: levelsPayload.passScore,
    levels: levelsPayload.levels,
    callSigns: signsPayload.signs,
    reportLines: linesPayload.lines,
  });
}

async function readCache(): Promise<ScamContent | null> {
  try {
    return parseScamContent(JSON.parse((await AsyncStorage.getItem(CACHE_KEY)) ?? "null"));
  } catch {
    return null;
  }
}

/**
 * The newest saved content: the server copy when it can be read, else the last good
 * copy on this device, else the bundled copy. Never throws.
 */
export async function loadScamContent(): Promise<ScamContent> {
  const cached = await readCache();
  if (!supabase) return cached ?? bundledScamContent();
  try {
    const { data, error } = await supabase
      .from("scam_game_content")
      .select("key, version, payload");
    if (error || !data) return cached ?? bundledScamContent();
    const fresh = fromRows(data as ContentRow[]);
    if (!fresh) return cached ?? bundledScamContent();
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(fresh)).catch(() => {});
    return fresh;
  } catch {
    return cached ?? bundledScamContent();
  }
}
