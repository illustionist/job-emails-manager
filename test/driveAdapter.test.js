// test/driveAdapter.test.js
const { makeDriveAdapter } = require('../src/DriveAdapter');
const { makeDriveMock } = require('./gasMocks');
const F = require('./fixtures');

function setup() {
  const drive = makeDriveMock({
    RESUME_PDF: { name: 'resume.pdf', mime: 'application/pdf', text: 'Java 8 years; AWS 5 years' },
    ID_PDF: { name: 'id.pdf', mime: 'application/pdf' },
  });
  return drive;
}

test('getResumeBlob returns the resume file blob', () => {
  const drive = setup();
  const adapter = makeDriveAdapter({ drive, config: F.config });
  expect(adapter.getResumeBlob().getName()).toBe('resume.pdf');
});

test('getIdBlob returns the id file blob', () => {
  const drive = setup();
  const adapter = makeDriveAdapter({ drive, config: F.config });
  expect(adapter.getIdBlob().getName()).toBe('id.pdf');
});

test('resolveAttachments maps keys to blobs (resume+id)', () => {
  const drive = setup();
  const adapter = makeDriveAdapter({ drive, config: F.config });
  const blobs = adapter.resolveAttachments(['resume', 'id']);
  expect(blobs).toHaveLength(2);
});

test('missing file throws a clear error so caller can hold', () => {
  const drive = makeDriveMock({});
  const adapter = makeDriveAdapter({ drive, config: F.config });
  expect(() => adapter.getResumeBlob()).toThrow(/resume/i);
});

test('refreshProfile parses resume text via claude into profile rows', async () => {
  const drive = setup();
  const claude = { parseResume: jest.fn().mockResolvedValue({ skills: [{ key: 'java', value: '8 years' }], summary: 'Senior' }) };
  const adapter = makeDriveAdapter({ drive, config: F.config, claude });
  const profile = await adapter.refreshProfile();
  expect(profile.find((p) => p.key === 'java').value).toBe('8 years');
  expect(claude.parseResume).toHaveBeenCalled();
});
