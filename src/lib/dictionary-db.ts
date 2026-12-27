import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

export interface DictionaryEntry {
  id: number;
  bm_tonal: string;
  fr: string;
  en: string;
  nko: string;
  nko_status: 'attested' | 'transcoded' | 'none';
  pos: string;
  tier: number;
  source: string;
}

export interface DictionarySearchResult {
  query: string;
  detectedScript: 'nko' | 'latin';
  entries: DictionaryEntry[];
  hasMore: boolean;
  totalEstimate: number;
}

export interface DictionaryStats {
  total: number;
  attested: number;
  transcoded: number;
}

let dbInstance: DatabaseSync | null = null;
let statsCache: DictionaryStats | null = null;

function resolveDbPath(): string {
  const candidates = [
    process.env.DICTIONARY_DB_PATH,
    path.resolve(process.cwd(), 'data/dictionary.sqlite'),
    '/app/data/dictionary.sqlite',
  ].filter(Boolean) as string[];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
    const gz = `${p}.gz`;
    if (fs.existsSync(gz)) {
      const buf = zlib.gunzipSync(fs.readFileSync(gz));
      fs.writeFileSync(p, buf);
      return p;
    }
  }
  throw new Error('Base de données du dictionnaire introuvable.');
}

function getDb(): DatabaseSync {
  if (!dbInstance) {
    const dbPath = resolveDbPath();
    dbInstance = new DatabaseSync(dbPath, { readOnly: true });
  }
  return dbInstance;
}

export function getDictionaryStats(): DictionaryStats {
  if (statsCache) return statsCache;
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN nko_status = 'attested' THEN 1 ELSE 0 END) AS attested,
        SUM(CASE WHEN nko_status = 'transcoded' THEN 1 ELSE 0 END) AS transcoded
      FROM entries`
    )
    .get() as { total: number; attested: number; transcoded: number };
  statsCache = {
    total: Number(row?.total || 0),
    attested: Number(row?.attested || 0),
    transcoded: Number(row?.transcoded || 0),
  };
  return statsCache;
}

export function stripLatinAccents(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ɔ/g, 'o')
    .replace(/ɛ/g, 'e')
    .replace(/ɲ/g, 'ny')
    .replace(/ŋ/g, 'ng')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripNkoTones(text: string): string {
  return text
    .normalize('NFC')
    .replace(/[\u07EB-\u07F3]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNkoScript(text: string): boolean {
  return /[\u07C0-\u07FF]/.test(text);
}

function buildFtsQuery(tokens: string[], column?: string): string {
  const clean = tokens
    .map((t) => t.replace(/["'*^(){}[\]:]/g, '').trim())
    .filter((t) => t.length > 0);
  if (clean.length === 0) return '';
  return clean
    .map((t) => (column ? `${column}:"${t}"*` : `"${t}"*`))
    .join(' AND ');
}

export function searchDictionary(opts: {
  q: string;
  lang?: 'all' | 'fr' | 'bm' | 'nko';
  nkoFilter?: 'all' | 'attested' | 'has_nko';
  limit?: number;
  offset?: number;
}): DictionarySearchResult {
  const db = getDb();
  const rawQ = (opts.q || '').trim();
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  const nkoFilter = opts.nkoFilter ?? 'all';
  const detectedScript: 'nko' | 'latin' = isNkoScript(rawQ) ? 'nko' : 'latin';
  const lang = detectedScript === 'nko' ? 'nko' : opts.lang ?? 'all';

  const nkoClause =
    nkoFilter === 'attested'
      ? "AND e.nko_status = 'attested'"
      : nkoFilter === 'has_nko'
      ? "AND e.nko_status != 'none'"
      : '';

  if (!rawQ) {
    // Aperçu initial : mots courants Tier 1 (Bamadaba) avec français et N'Ko
    const rows = db
      .prepare(
        `SELECT id, bm_tonal, fr, en, nko, nko_status, pos, tier, source
         FROM entries e
         WHERE e.tier = 1 AND e.fr != '' AND length(e.bm_tonal) >= 2 ${nkoClause}
         ORDER BY e.id ASC
         LIMIT ? OFFSET ?`
      )
      .all(limit + 1, offset) as unknown as DictionaryEntry[];

    const hasMore = rows.length > limit;
    return {
      query: '',
      detectedScript: 'latin',
      entries: hasMore ? rows.slice(0, limit) : rows,
      hasMore,
      totalEstimate: getDictionaryStats().total,
    };
  }

  const normQ = detectedScript === 'nko' ? stripNkoTones(rawQ) : stripLatinAccents(rawQ);
  if (!normQ) {
    return { query: rawQ, detectedScript, entries: [], hasMore: false, totalEstimate: 0 };
  }

  const tokens = normQ.split(' ').filter(Boolean);
  const ftsColumn =
    lang === 'fr' ? 'fr_ascii' : lang === 'bm' ? 'bm_ascii' : lang === 'nko' ? 'nko_plain' : undefined;
  const ftsExpr = buildFtsQuery(tokens, ftsColumn);

  const prefixQ = `${normQ}%`;

  const sql = `
    WITH candidates AS (
      SELECT rowid AS id FROM entries_fts WHERE entries_fts MATCH @ftsExpr
      UNION
      SELECT id FROM entries WHERE bm_ascii = @normQ OR fr_first_ascii = @normQ OR nko_plain = @normQ
    )
    SELECT
      e.id, e.bm_tonal, e.fr, e.en, e.nko, e.nko_status, e.pos, e.tier, e.source,
      CASE
        WHEN e.bm_ascii = @normQ OR e.nko_plain = @normQ OR e.fr_first_ascii = @normQ THEN 0
        WHEN e.bm_ascii LIKE @prefixQ OR e.fr_first_ascii LIKE @prefixQ OR e.nko_plain LIKE @prefixQ THEN 1
        ELSE 2
      END AS match_rank
    FROM candidates c
    JOIN entries e ON e.id = c.id
    WHERE (e.fr != '' OR e.nko != '') ${nkoClause}
    ORDER BY
      match_rank ASC,
      CASE WHEN e.fr != '' AND e.nko != '' THEN 0 WHEN e.fr != '' THEN 1 ELSE 2 END ASC,
      e.tier ASC,
      CASE WHEN e.nko_status = 'attested' THEN 0 WHEN e.nko_status = 'transcoded' THEN 1 ELSE 2 END ASC,
      length(e.bm_tonal) ASC
    LIMIT @limitPlusOne OFFSET @offset
  `;

  try {
    const rows = db
      .prepare(sql)
      .all({
        ftsExpr,
        normQ,
        prefixQ,
        limitPlusOne: limit + 1,
        offset,
      }) as unknown as DictionaryEntry[];

    const hasMore = rows.length > limit;
    return {
      query: rawQ,
      detectedScript,
      entries: hasMore ? rows.slice(0, limit) : rows,
      hasMore,
      totalEstimate: rows.length,
    };
  } catch (err) {
    console.error('[dictionary-db] FTS error:', err);
    return { query: rawQ, detectedScript, entries: [], hasMore: false, totalEstimate: 0 };
  }
}
