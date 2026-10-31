import { loadManifest, generateHandler, generateSchema } from '../../factory/generator.js';
import { patches } from '../../factory/patches.js';

jest.mock('../../executor/gws.js');
import { execute } from '../../executor/gws.js';
const mockExecute = execute as jest.MockedFunction<typeof execute>;

const manifest = loadManifest();
const email = 'kid@test.com';

function respond(data: unknown) {
  mockExecute.mockResolvedValue({ success: true, data, stderr: '' });
}

function lastArgs(): string[] {
  return mockExecute.mock.calls[mockExecute.mock.calls.length - 1][0];
}

function flag(args: string[], name: string): unknown {
  return JSON.parse(args[args.indexOf(name) + 1]);
}

beforeEach(() => mockExecute.mockReset());

describe('request bodies', () => {
  it('sends a document title in the body', async () => {
    respond({ documentId: 'doc1', title: 'My story' });
    const result = await generateHandler(manifest.services.docs, patches.docs)(
      { operation: 'create', email, title: 'My story' });
    const args = lastArgs();
    expect(args.slice(0, 3)).toEqual(['docs', 'documents', 'create']);
    expect(flag(args, '--json')).toEqual({ title: 'My story' });
    expect(args).not.toContain('--params');
    expect(result.text).toContain('https://docs.google.com/document/d/doc1/edit');
  });

  it('nests a spreadsheet title under properties', async () => {
    respond({ spreadsheetId: 's1', properties: { title: 'Scores' }, spreadsheetUrl: 'https://sheet' });
    const result = await generateHandler(manifest.services.sheets, patches.sheets)(
      { operation: 'create', email, title: 'Scores' });
    expect(flag(lastArgs(), '--json')).toEqual({ properties: { title: 'Scores' } });
    expect(result.text).toContain('https://sheet');
  });

  it('splits query params and body for updateValues', async () => {
    respond({ updatedRange: 'Sheet1!A1:B2', updatedCells: 4 });
    const values = [['Name', 'Score'], ['Ada', 10]];
    const result = await generateHandler(manifest.services.sheets, patches.sheets)(
      { operation: 'updateValues', email, spreadsheetId: 's1', range: 'Sheet1!A1', rows: values });
    const args = lastArgs();
    expect(flag(args, '--params')).toEqual({ spreadsheetId: 's1', range: 'Sheet1!A1', valueInputOption: 'USER_ENTERED' });
    expect(flag(args, '--json')).toEqual({ values });
    expect(result.text).toContain('Sheet1!A1:B2');
  });

  it('accepts batchUpdate requests as a JSON string', async () => {
    respond({ presentationId: 'p1', replies: [{ createSlide: { objectId: 'slide2' } }] });
    const requests = [{ createSlide: { objectId: 'slide2' } }];
    const result = await generateHandler(manifest.services.slides, patches.slides)(
      { operation: 'batchUpdate', email, presentationId: 'p1', requests: JSON.stringify(requests) });
    const args = lastArgs();
    expect(args.slice(0, 3)).toEqual(['slides', 'presentations', 'batchUpdate']);
    expect(flag(args, '--params')).toEqual({ presentationId: 'p1' });
    expect(flag(args, '--json')).toEqual({ requests });
    expect(result.text).toContain('slide2');
  });

  it('rejects requests that are not an array', async () => {
    await expect(generateHandler(manifest.services.docs, patches.docs)(
      { operation: 'batchUpdate', email, documentId: 'd', requests: '{"insertText": {}}' })).rejects.toThrow('JSON array');
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('declares array params with item schemas', () => {
    const props = generateSchema(manifest.services.sheets).inputSchema.properties as Record<string, any>;
    expect(props.rows).toMatchObject({ type: 'array', items: { type: 'array' } });
    expect(props.requests).toMatchObject({ type: 'array', items: { type: 'object' } });
  });
});

describe('formatting', () => {
  it('renders document paragraphs with their indices', async () => {
    respond({
      documentId: 'doc1', title: 'Story',
      body: { content: [
        { endIndex: 1, sectionBreak: {} },
        { startIndex: 1, endIndex: 7, paragraph: { elements: [{ textRun: { content: 'Title\n' } }], paragraphStyle: { namedStyleType: 'HEADING_1' } } },
        { startIndex: 7, endIndex: 20, paragraph: { elements: [{ textRun: { content: 'Once upon a ' } }, { textRun: { content: 'time\n' } }] } },
      ] },
    });
    const result = await generateHandler(manifest.services.docs, patches.docs)({ operation: 'get', email, documentId: 'doc1' });
    expect(result.text).toContain('[1] (HEADING_1) Title');
    expect(result.text).toContain('[7] Once upon a time');
    expect(result.text).toContain('**End index:** 20');
  });

  it('renders cell values', async () => {
    respond({ range: 'Sheet1!A1:B2', values: [['Name', 'Score'], ['Ada', '10']] });
    const result = await generateHandler(manifest.services.sheets, patches.sheets)(
      { operation: 'read', email, spreadsheetId: 's1', range: 'Sheet1' });
    expect(result.text).toContain('1: Name | Score');
    expect(result.text).toContain('2: Ada | 10');
  });

  it('lists sheets', async () => {
    respond({ spreadsheetId: 's1', properties: { title: 'Scores' }, sheets: [{ properties: { sheetId: 0, title: 'Sheet1', gridProperties: { rowCount: 1000, columnCount: 26 } } }] });
    const result = await generateHandler(manifest.services.sheets, patches.sheets)({ operation: 'get', email, spreadsheetId: 's1' });
    expect(result.text).toContain('Sheet1 | sheetId 0 | 1000 rows × 26 columns');
  });

  it('lists slides with element ids and text', async () => {
    respond({
      presentationId: 'p1', title: 'Cats',
      slides: [{ objectId: 's1', pageElements: [
        { objectId: 't1', shape: { placeholder: { type: 'TITLE' }, text: { textElements: [{ textRun: { content: 'All about cats\n' } }] } } },
        { objectId: 'i1', image: {} },
      ] }],
    });
    const result = await generateHandler(manifest.services.slides, patches.slides)({ operation: 'get', email, presentationId: 'p1' });
    expect(result.text).toContain('Slide 1: s1');
    expect(result.text).toContain('t1 (placeholder TITLE): All about cats');
    expect(result.text).toContain('i1 (image)');
    expect(result.text).toContain('https://docs.google.com/presentation/d/p1/edit');
  });
});
