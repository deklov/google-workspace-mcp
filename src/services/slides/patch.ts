/**
 * Slides patch — list each slide's elements with their object IDs and
 * text, which batchUpdate requests need.
 */

import { formatUpdate } from '../docs/patch.js';
import type { ServicePatch, PatchContext } from '../../factory/types.js';
import type { HandlerResponse } from '../../server/formatting/markdown.js';

type Obj = Record<string, unknown>;

function slidesUrl(id: string): string {
  return `https://docs.google.com/presentation/d/${id}/edit`;
}

function shapeText(shape: Obj): string {
  const elements = (((shape.text as Obj | undefined)?.textElements) ?? []) as Obj[];
  return elements.map(e => String((e.textRun as Obj | undefined)?.content ?? '')).join('').trim();
}

function describeElement(element: Obj): string {
  const id = String(element.objectId ?? '');
  if (element.shape) {
    const shape = element.shape as Obj;
    const placeholder = (shape.placeholder as Obj | undefined)?.type;
    const kind = placeholder ? `placeholder ${placeholder}` : `shape ${shape.shapeType ?? ''}`.trim();
    const text = shapeText(shape);
    return `  ${id} (${kind})${text ? `: ${text.replace(/\n/g, ' / ')}` : ''}`;
  }
  if (element.image) return `  ${id} (image)`;
  if (element.table) {
    const table = element.table as Obj;
    return `  ${id} (table ${table.rows}×${table.columns})`;
  }
  if (element.elementGroup) return `  ${id} (group)`;
  if (element.line) return `  ${id} (line)`;
  if (element.video) return `  ${id} (video)`;
  return `  ${id}`;
}

function formatPresentation(data: Obj): HandlerResponse {
  const id = String(data.presentationId ?? '');
  const slides = (data.slides ?? []) as Obj[];
  const lines: string[] = [];
  slides.forEach((slide, i) => {
    lines.push(`Slide ${i + 1}: ${slide.objectId}`);
    for (const element of (slide.pageElements ?? []) as Obj[]) lines.push(describeElement(element));
  });
  return {
    text: `## ${data.title ?? 'Presentation'}\n\n**ID:** ${id}\n**Link:** ${slidesUrl(id)}\n\n` +
      `${slides.length} slides (object IDs, then each element's object ID, kind and text):\n\n${lines.join('\n')}`,
    refs: { presentationId: id, slideIds: slides.map(s => s.objectId) },
  };
}

export const slidesPatch: ServicePatch = {
  formatDetail: (data: unknown) => formatPresentation((data ?? {}) as Obj),

  formatAction: (data: unknown, ctx: PatchContext) => {
    const obj = (data ?? {}) as Obj;
    const id = String(obj.presentationId ?? ctx.params.presentationId ?? '');
    if (ctx.operation === 'create') {
      const presentation = formatPresentation(obj);
      return { text: `Presentation created.\n\n${presentation.text}`, refs: presentation.refs };
    }
    return formatUpdate('Presentation', id, slidesUrl(id), obj);
  },
};
