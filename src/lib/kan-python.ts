import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export function getKanRepoDir(): string {
  return process.env.KAN_REPO_DIR || '/app/kan';
}

async function runPythonScript(scriptName: string, args: string[]): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const scriptPath = path.join(getKanRepoDir(), 'scripts', scriptName);
  try {
    const { stdout, stderr } = await execFileAsync('python3', [scriptPath, ...args], {
      timeout: 15000,
      maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    return { stdout: stdout.trim(), stderr: stderr.trim(), exitCode: 0 };
  } catch (err: any) {
    return {
      stdout: String(err?.stdout || '').trim(),
      stderr: String(err?.stderr || err?.message || '').trim(),
      exitCode: typeof err?.code === 'number' ? err.code : 1,
    };
  }
}

export async function latinToNko(text: string): Promise<string> {
  const res = await runPythonScript('latin_to_nko.py', ['--no-db', text]);
  if (res.exitCode !== 0 && !res.stdout) {
    console.error('[kan-python] latin_to_nko error:', res.stderr);
    throw new Error("Impossible de convertir le texte du bambara latin vers le N'Ko.");
  }
  return res.stdout;
}

export async function nkoToLatin(text: string): Promise<string> {
  const res = await runPythonScript('nko_to_latin.py', [text]);
  if (res.exitCode !== 0 && !res.stdout) {
    console.error('[kan-python] nko_to_latin error:', res.stderr);
    throw new Error("Impossible de convertir le texte du N'Ko vers le bambara latin.");
  }
  return res.stdout;
}

export interface CheckResult {
  ok: boolean;
  output: string;
}

function formatNkoCheckMessage(ok: boolean, rawOutput: string): string {
  if (ok) {
    return "Texte conforme aux règles N'Ko du Mali.";
  }
  const cleaned = rawOutput
    .split('\n')
    .map((line) =>
      line
        .replace(/^ERREUR\s*:\s*/i, '• ')
        .replace(/^AVERTISSEMENT\s*:\s*/i, '• ')
        .replace(/\bUnicode\s+NFC\b/gi, 'encodage des caractères')
        .replace(/\bNFC\b/g, 'encodage des caractères')
        .replace(/\bBiDi\b/gi, "sens d'écriture")
        .trim()
    )
    .filter(Boolean)
    .join('\n');

  return cleaned || "Certains points sont à vérifier dans le texte N'Ko.";
}

export async function checkNko(text: string): Promise<CheckResult> {
  const res = await runPythonScript('nko_check.py', [text]);
  const ok = res.exitCode === 0;
  return {
    ok,
    output: formatNkoCheckMessage(ok, res.stdout || res.stderr || ''),
  };
}

export async function checkBambara(text: string): Promise<CheckResult> {
  const res = await runPythonScript('bamadaba_check.py', ['normalize', text]);
  return {
    ok: res.exitCode === 0,
    output: res.stdout || res.stderr || 'OK',
  };
}

const promptCache = new Map<string, string>();

export async function loadPrompt(filename: string): Promise<string> {
  if (promptCache.has(filename)) {
    return promptCache.get(filename)!;
  }
  const fullPath = path.join(getKanRepoDir(), 'prompts', filename);
  const content = await fs.readFile(fullPath, 'utf8');
  promptCache.set(filename, content);
  return content;
}

export interface ProperNounEntry {
  french: string;
  bambara: string;
  nko: string;
  category: string;
}

let properNounsCache: ProperNounEntry[] | null = null;

export async function loadProperNouns(): Promise<ProperNounEntry[]> {
  if (properNounsCache) return properNounsCache;
  try {
    const tsvPath = path.join(getKanRepoDir(), 'data', 'noms_propres.tsv');
    const raw = await fs.readFile(tsvPath, 'utf8');
    const entries: ProperNounEntry[] = [];
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const cols = trimmed.split('\t');
      if (cols.length >= 3 && cols[0].toLowerCase() !== 'francais' && cols[0].toLowerCase() !== 'fr') {
        entries.push({
          french: cols[0].trim(),
          bambara: cols[1].trim(),
          nko: cols[2].trim(),
          category: (cols[3] || '').trim(),
        });
      }
    }
    properNounsCache = entries;
    return entries;
  } catch {
    return [];
  }
}

export async function matchProperNouns(text: string): Promise<ProperNounEntry[]> {
  const all = await loadProperNouns();
  const lower = text.toLowerCase();
  const matched: ProperNounEntry[] = [];
  for (const entry of all) {
    if (entry.french.length >= 3 && lower.includes(entry.french.toLowerCase())) {
      matched.push(entry);
    } else if (entry.bambara.length >= 3 && lower.includes(entry.bambara.toLowerCase())) {
      matched.push(entry);
    } else if (entry.nko.length >= 2 && text.includes(entry.nko)) {
      matched.push(entry);
    }
    if (matched.length >= 12) break;
  }
  return matched;
}
