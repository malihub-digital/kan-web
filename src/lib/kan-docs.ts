import fs from 'node:fs/promises';
import path from 'node:path';
import { getKanRepoDir } from './kan-python';

export interface KanDocMeta {
  slug: string;
  file: string;
  title: string;
  summary: string;
  badge: string;
}

export const KAN_DOCS: KanDocMeta[] = [
  {
    slug: 'norme-bamanankan-nko',
    file: 'docs/norme-bamanankan-nko.md',
    title: "Écrire le bambara en N'Ko (Mali)",
    summary: "Règles de grammaire, marques verbales, pluriel -ߥߎ߬, consonnes et bonnes pratiques pour écrire le bambara du Mali en N'Ko.",
    badge: "N'Ko Mali",
  },
  {
    slug: 'synthese-orthographe-tonale',
    file: 'docs/synthese-orthographe-tonale.md',
    title: 'Écrire le bambara latin avec les tons',
    summary: "Guide d'écriture du bambara en alphabet latin : voyelles longues, nasalité et notation claire des tons.",
    badge: 'Bambara latin',
  },
  {
    slug: 'proposition-noms-propres-nko',
    file: 'docs/proposition-noms-propres-nko.md',
    title: "Écrire les noms propres en N'Ko",
    summary: "Conventions pour écrire les noms de villes, de personnes et d'institutions en N'Ko, avec marquage optionnel par apostrophes.",
    badge: 'Noms propres',
  },
  {
    slug: 'noms-propres-autres-langues',
    file: 'docs/noms-propres-autres-langues.md',
    title: "Les noms propres dans d'autres écritures",
    summary: "Comparaison internationale sur la façon d'écrire et de repérer les noms propres dans les écritures non latines.",
    badge: 'Référence',
  },
];

export async function readKanFile(relativePath: string): Promise<string> {
  const fullPath = path.join(getKanRepoDir(), relativePath);
  return fs.readFile(fullPath, 'utf8');
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderInline(text: string): string {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

/**
 * Convertisseur Markdown léger (titres, paragraphes, listes, tableaux, citations, code)
 * sans dépendance externe.
 */
export function simpleMarkdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inList = false;
  let inCode = false;
  let inTable = false;

  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };
  const closeTable = () => {
    if (inTable) {
      out.push('</tbody></table></div>');
      inTable = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      closeList();
      closeTable();
      if (!inCode) {
        inCode = true;
        out.push('<pre><code>');
      } else {
        inCode = false;
        out.push('</code></pre>');
      }
      continue;
    }
    if (inCode) {
      out.push(escapeHtml(line) + '\n');
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      closeTable();
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      closeList();
      closeTable();
      out.push('<hr />');
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeList();
      closeTable();
      const level = hMatch[1].length;
      out.push(`<h${level}>${renderInline(hMatch[2])}</h${level}>`);
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      closeList();
      closeTable();
      out.push(`<blockquote>${renderInline(trimmed.slice(2))}</blockquote>`);
      continue;
    }

    // Table
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      closeList();
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      if (cells.every((c) => /^:?-+:?$/.test(c))) {
        continue; // separator row
      }
      if (!inTable) {
        inTable = true;
        out.push('<div class="md-table-wrap"><table><thead><tr>');
        out.push(cells.map((c) => `<th>${renderInline(c)}</th>`).join(''));
        out.push('</tr></thead><tbody>');
      } else {
        out.push('<tr>' + cells.map((c) => `<td>${renderInline(c)}</td>`).join('') + '</tr>');
      }
      continue;
    } else {
      closeTable();
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      if (!inList) {
        inList = true;
        out.push('<ul>');
      }
      out.push(`<li>${renderInline(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
      continue;
    } else {
      closeList();
    }

    out.push(`<p>${renderInline(trimmed)}</p>`);
  }

  closeList();
  closeTable();
  if (inCode) out.push('</code></pre>');

  return out.join('\n');
}
