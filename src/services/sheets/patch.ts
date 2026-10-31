/**
 * Sheets patch — render sheet names and cell values instead of dropping
 * them as nested objects.
 */

import { formatUpdate } from '../docs/patch.js';
import type { ServicePatch, PatchContext } from '../../factory/types.js';
import type { HandlerResponse } from '../../server/formatting/markdown.js';

type Obj = Record<string, unknown>;

const MAX_ROWS = 500;

function sheetUrl(id: string): string {
  return `https://docs.google.com/spreadsheets/d/${id}/edit`;
}

function formatSpreadsheet(data: Obj): HandlerResponse {
  const id = String(data.spreadsheetId ?? '');
  const props = (data.properties ?? {}) as Obj;
  const sheets = ((data.sheets ?? []) as Obj[]).map(s => (s.properties ?? {}) as Obj);
  const lines = sheets.map(p => {
    const grid = (p.gridProperties ?? {}) as Obj;
    return `${p.title} | sheetId ${p.sheetId} | ${grid.rowCount ?? '?'} rows × ${grid.columnCount ?? '?'} columns`;
  });
  return {
    text: `## ${props.title ?? 'Spreadsheet'}\n\n**ID:** ${id}\n**Link:** ${data.spreadsheetUrl ?? sheetUrl(id)}\n\n` +
      `Sheets:\n${lines.join('\n')}`,
    refs: { spreadsheetId: id, sheets: sheets.map(p => ({ sheetId: p.sheetId, title: p.title })) },
  };
}

function formatValues(data: Obj): HandlerResponse {
  const rows = (data.values ?? []) as unknown[][];
  if (rows.length === 0) {
    return { text: `No values in ${data.range ?? 'the range'}.`, refs: { range: data.range, count: 0 } };
  }
  const shown = rows.slice(0, MAX_ROWS).map((row, i) => `${i + 1}: ${row.map(v => String(v)).join(' | ')}`);
  const more = rows.length > MAX_ROWS ? `\n… ${rows.length - MAX_ROWS} more rows; read a smaller range` : '';
  return {
    text: `## ${data.range ?? 'Values'}\n\nRows (numbered from the top of the range):\n${shown.join('\n')}${more}`,
    refs: { range: data.range, count: rows.length },
  };
}

export const sheetsPatch: ServicePatch = {
  formatDetail: (data: unknown, ctx: PatchContext) => {
    const obj = (data ?? {}) as Obj;
    return ctx.operation === 'get' ? formatSpreadsheet(obj) : formatValues(obj);
  },

  formatAction: (data: unknown, ctx: PatchContext) => {
    const obj = (data ?? {}) as Obj;
    const id = String(obj.spreadsheetId ?? ctx.params.spreadsheetId ?? '');
    if (ctx.operation === 'create') {
      const title = ((obj.properties ?? {}) as Obj).title ?? 'Untitled spreadsheet';
      const url = String(obj.spreadsheetUrl ?? sheetUrl(id));
      return { text: `Spreadsheet created: **${title}**\n\n**ID:** ${id}\n**Link:** ${url}`, refs: { spreadsheetId: id, url } };
    }
    if (ctx.operation === 'batchUpdate') return formatUpdate('Spreadsheet', id, sheetUrl(id), obj);
    const updated = obj.updatedRange ?? ((obj.updates ?? {}) as Obj).updatedRange;
    const cells = obj.updatedCells ?? ((obj.updates ?? {}) as Obj).updatedCells;
    return {
      text: `Spreadsheet updated.${updated ? `\n\n**Range:** ${updated}` : ''}${cells !== undefined ? `\n**Cells:** ${cells}` : ''}\n**Link:** ${sheetUrl(id)}`,
      refs: { spreadsheetId: id, updatedRange: updated, updatedCells: cells },
    };
  },
};
