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
    title: "Écrire le bambara du Mali en N'Ko",
    summary: "Proposition ouverte pour écrire le N'Ko selon l'usage courant du Mali : grammaire, pronoms, pluriel en -ߥߎ߬ et vocabulaire naturel.",
    badge: "N'Ko Mali",
  },
  {
    slug: 'synthese-orthographe-tonale',
    file: 'docs/synthese-orthographe-tonale.md',
    title: 'Écrire le bambara latin avec les tons',
    summary: "Proposition simple pour noter les tons du bambara en alphabet latin, lever les ambiguïtés et faciliter la lecture.",
    badge: 'Bambara latin',
  },
  {
    slug: 'proposition-noms-propres-nko',
    file: 'docs/proposition-noms-propres-nko.md',
    title: "Marquer les noms propres en N'Ko",
    summary: "Proposition facultative pour distinguer les noms de personnes, de villes et de pays en N'Ko avec des guillemets simples droits.",
    badge: 'Noms propres',
  },
  {
    slug: 'noms-propres-autres-langues',
    file: 'docs/noms-propres-autres-langues.md',
    title: 'Les noms propres sans majuscules',
    summary: "Tour d'horizon de la manière dont l'arabe, le chinois, le japonais ou le coréen repèrent les noms propres sans majuscules.",
    badge: 'Comparaison',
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

function isMostlyNko(text: string): boolean {
  const nko = (text.match(/[\u07C0-\u07FF]/g) || []).length;
  const latin = (text.match(/[A-Za-zÀ-ÿ]/g) || []).length;
  return nko >= 4 && nko > latin;
}

function renderInline(text: string): string {
  const codeSlots: string[] = [];
  const withPlaceholders = text.replace(/`([^`]+)`/g, (_m, code) => {
    const idx = codeSlots.length;
    codeSlots.push(`<code>${escapeHtml(code)}</code>`);
    return `@@CODE${idx}@@`;
  });

  const formatted = escapeHtml(withPlaceholders)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');

  return formatted.replace(/@@CODE(\d+)@@/g, (_m, i) => codeSlots[Number(i)] || '');
}

/**
 * Convertisseur Markdown léger (titres, paragraphes, listes, tableaux, citations, code, N'Ko RTL)
 * sans dépendance externe.
 */
export function simpleMarkdownToHtml(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  let inList = false;
  let inCode = false;
  let inTable = false;
  let inQuote = false;
  let quoteLines: string[] = [];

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
  const closeQuote = () => {
    if (inQuote) {
      const paragraphs = quoteLines
        .join('\n')
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p) => `<p>${renderInline(p.replace(/\n/g, ' '))}</p>`)
        .join('');
      out.push(`<blockquote>${paragraphs}</blockquote>`);
      inQuote = false;
      quoteLines = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.trim().startsWith('```')) {
      closeList();
      closeTable();
      closeQuote();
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

    // Ignorer les balises <br> isolées
    if (/^<br\s*\/?>$/i.test(trimmed)) {
      continue;
    }

    if (!trimmed) {
      closeList();
      closeTable();
      closeQuote();
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      closeList();
      closeTable();
      closeQuote();
      out.push('<hr />');
      continue;
    }

    // Blockquote (groupé)
    if (trimmed === '>' || trimmed.startsWith('> ')) {
      closeList();
      closeTable();
      inQuote = true;
      quoteLines.push(trimmed === '>' ? '' : trimmed.slice(2));
      continue;
    } else {
      closeQuote();
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeList();
      closeTable();
      const level = hMatch[1].length;
      const content = hMatch[2];
      const nkoAttr = isMostlyNko(content) ? ' dir="rtl" class="font-nko"' : '';
      out.push(`<h${level}${nkoAttr}>${renderInline(content)}</h${level}>`);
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
        continue;
      }
      if (!inTable) {
        inTable = true;
        out.push('<div class="md-table-wrap"><table><thead><tr>');
        out.push(cells.map((c) => `<th>${renderInline(c)}</th>`).join(''));
        out.push('</tr></thead><tbody>');
      } else {
        out.push(
          '<tr>' +
            cells
              .map((c) => {
                const attr = isMostlyNko(c) ? ' dir="rtl" class="font-nko"' : '';
                return `<td${attr}>${renderInline(c)}</td>`;
              })
              .join('') +
            '</tr>'
        );
      }
      continue;
    } else {
      closeTable();
    }

    // Unordered list (inclut les sous-puces indentées)
    if (/^[-*]\s+/.test(trimmed)) {
      if (!inList) {
        inList = true;
        out.push('<ul>');
      }
      const itemText = trimmed.replace(/^[-*]\s+/, '');
      out.push(`<li>${renderInline(itemText)}</li>`);
      continue;
    } else if (inList && /^\s{2,}/.test(line)) {
      // Ligne de continuation indentée dans le dernier <li>
      const last = out.pop() || '<li></li>';
      const nkoSpan = isMostlyNko(trimmed)
        ? `<span dir="rtl" class="font-nko" style="display:block;">${renderInline(trimmed)}</span>`
        : `<span style="display:block;margin-top:0.2rem;">${renderInline(trimmed)}</span>`;
      out.push(last.replace(/<\/li>$/, `${nkoSpan}</li>`));
      continue;
    } else {
      closeList();
    }

    const nkoAttr = isMostlyNko(trimmed) ? ' dir="rtl" class="font-nko"' : '';
    out.push(`<p${nkoAttr}>${renderInline(trimmed)}</p>`);
  }

  closeList();
  closeTable();
  closeQuote();
  if (inCode) out.push('</code></pre>');

  return out.join('\n');
}
