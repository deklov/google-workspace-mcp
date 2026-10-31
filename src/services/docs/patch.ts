/**
 * Docs patch — render document text instead of the raw structure.
 *
 * - get: title, ID, link and every paragraph with its start index, so
 *   batchUpdate requests can address it
 * - create/batchUpdate: ID, link and the replies of the requests
 */

import type { ServicePatch, PatchContext } from '../../factory/types.js';
import type { HandlerResponse } from '../../server/formatting/markdown.js';

type Obj = Record<string, unknown>;

const MAX_TEXT = 60_000;

export function docUrl(id: string): string {
  return `https://docs.google.com/document/d/${id}/edit`;
}

function paragraphText(paragraph: Obj): string {
  const elements = (paragraph.elements ?? []) as Obj[];
  return elements.map(e => String((e.textRun as Obj | undefined)?.content ?? '')).join('');
}

function renderContent(content: Obj[], lines: string[], indent = ''): void {
  for (const element of content) {
    if (element.paragraph) {
      const paragraph = element.paragraph as Obj;
      const text = paragraphText(paragraph).replace(/\n$/, '');
      const style = String((paragraph.paragraphStyle as Obj | undefined)?.namedStyleType ?? '');
      const tag = style && style !== 'NORMAL_TEXT' ? ` (${style})` : '';
      const bullet = paragraph.bullet ? '• ' : '';
      lines.push(`${indent}[${element.startIndex ?? 0}]${tag} ${bullet}${text}`);
    } else if (element.table) {
      const rows = ((element.table as Obj).tableRows ?? []) as Obj[];
      lines.push(`${indent}[${element.startIndex ?? 0}] table, ${rows.length} rows:`);
      rows.forEach((row, r) => {
        ((row.tableCells ?? []) as Obj[]).forEach((cell, c) => {
          lines.push(`${indent}  row ${r + 1}, cell ${c + 1}:`);
          renderContent((cell.content ?? []) as Obj[], lines, `${indent}    `);
        });
      });
    } else if (element.sectionBreak && element.startIndex !== undefined) {
      lines.push(`${indent}[${element.startIndex}] section break`);
    }
  }
}

export function formatDocument(data: unknown): HandlerResponse {
  const doc = (data ?? {}) as Obj;
  const id = String(doc.documentId ?? '');
  const content = (((doc.body as Obj | undefined)?.content) ?? []) as Obj[];
  const lines: string[] = [];
  renderContent(content, lines);
  const end = Number(content[content.length - 1]?.endIndex ?? 1);
  let text = lines.join('\n');
  if (text.length > MAX_TEXT) text = `${text.slice(0, MAX_TEXT)}\n… (truncated)`;
  return {
    text: `## ${doc.title ?? 'Document'}\n\n**ID:** ${id}\n**Link:** ${docUrl(id)}\n` +
      `**End index:** ${end} (insert before ${end - 1} to add at the end)\n\n` +
      `Paragraphs as [start index] (style) text:\n\n${text}`,
    refs: { documentId: id, title: doc.title, endIndex: end },
  };
}

export function formatUpdate(kind: string, id: string, url: string, data: Obj): HandlerResponse {
  const replies = ((data.replies ?? []) as Obj[]).filter(r => Object.keys(r).length > 0);
  const parts = [`${kind} updated.`, `\n**ID:** ${id}`, `\n**Link:** ${url}`];
  if (replies.length > 0) parts.push(`\n**Replies:** ${JSON.stringify(replies).slice(0, 4000)}`);
  return { text: parts.join(''), refs: { id, url, replies } };
}

export const docsPatch: ServicePatch = {
  formatDetail: (data) => formatDocument(data),

  formatAction: (data: unknown, ctx: PatchContext) => {
    const obj = (data ?? {}) as Obj;
    const id = String(obj.documentId ?? ctx.params.documentId ?? '');
    if (ctx.operation === 'create') {
      return {
        text: `Document created: **${obj.title ?? 'Untitled document'}**\n\n**ID:** ${id}\n**Link:** ${docUrl(id)}`,
        refs: { documentId: id, url: docUrl(id) },
      };
    }
    return formatUpdate('Document', id, docUrl(id), obj);
  },
};
