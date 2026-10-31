jest.mock('../../factory/registry.js', () => {
  const { loadManifest, generateTools } = jest.requireActual('../../factory/generator.js');
  const { patches } = jest.requireActual('../../factory/patches.js');
  const manifest = loadManifest();
  return { manifest, generatedTools: generateTools(manifest, patches) };
});
jest.mock('../../executor/gws.js');
import { execute } from '../../executor/gws.js';
import { handleScratchpad } from '../../server/scratchpad/handler.js';
import { configurePolicies, draftOnlyEmail } from '../../factory/safety.js';

const mockExecute = execute as jest.MockedFunction<typeof execute>;

async function newScratchpad(): Promise<string> {
  const created = await handleScratchpad({ operation: 'create', content: 'Hi Grandma!' });
  return String(created.refs?.scratchpadId);
}

describe('scratchpad send and safety policies', () => {
  beforeAll(() => configurePolicies([draftOnlyEmail]));
  afterAll(() => configurePolicies([]));
  beforeEach(() => mockExecute.mockReset());

  it('blocks sending email under draft-only-email', async () => {
    const id = await newScratchpad();
    const result = await handleScratchpad({
      operation: 'send', scratchpadId: id, target: 'email',
      targetParams: { email: 'kid@test.com', to: 'someone@test.com', subject: 'Hi' },
    });
    expect(result.text).toContain('Blocked by safety policy');
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('still allows drafts', async () => {
    mockExecute.mockResolvedValue({ success: true, data: { id: 'draft1', message: { id: 'm1' } }, stderr: '' });
    const id = await newScratchpad();
    const result = await handleScratchpad({
      operation: 'send', scratchpadId: id, target: 'email_draft',
      targetParams: { email: 'kid@test.com', to: 'someone@test.com', subject: 'Hi' },
    });
    expect(result.text).not.toContain('Blocked');
    expect(mockExecute).toHaveBeenCalled();
  });
});
