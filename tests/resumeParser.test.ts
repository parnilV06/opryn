import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  MAX_RESUME_BYTES,
  RESUME_SIZE_ERROR,
  RESUME_TYPE_ERROR,
  detectResumeKind,
  extractResumeText,
  extractSkillsFromText,
  validateResumeFile,
} from '../src/domain/users/resumeParser.js';
import { buildDocx } from './helpers/docx.js';
import { buildPdf } from './helpers/pdf.js';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

test('extractResumeText reads a PDF buffer in memory', async () => {
  const pdf = buildPdf(['Asha Rao', 'Skills: React, Node.js, PostgreSQL']);
  const text = await extractResumeText(pdf, 'pdf');
  assert.match(text, /React/);
  assert.match(text, /Node\.js/);
});

test('extractResumeText reads a DOCX buffer in memory', async () => {
  const docx = buildDocx(['Asha Rao', 'React, TypeScript, Docker']);
  const text = await extractResumeText(docx, 'docx');
  assert.match(text, /React, TypeScript, Docker/);
});

test('resume parsing writes no temp files', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'opryn-resume-'));
  const previousTmpDir = process.env.TMPDIR;
  process.env.TMPDIR = directory;

  try {
    await extractResumeText(buildDocx(['React']), 'docx');
    const text = await extractResumeText(buildPdf(['React']), 'pdf');
    assert.match(text, /React/);
    assert.deepEqual(readdirSync(directory), []);
  } finally {
    if (previousTmpDir === undefined) {
      delete process.env.TMPDIR;
    } else {
      process.env.TMPDIR = previousTmpDir;
    }
    rmSync(directory, { recursive: true, force: true });
  }
});

test('detectResumeKind accepts only PDF and DOCX', () => {
  assert.equal(detectResumeKind('resume.pdf'), 'pdf');
  assert.equal(detectResumeKind('Resume.DOCX'), 'docx');
  assert.equal(detectResumeKind('resume.doc'), null);
  assert.equal(detectResumeKind('resume.txt'), null);
  assert.equal(detectResumeKind('resume'), null);
  assert.equal(detectResumeKind('resume', 'application/pdf'), 'pdf');
  assert.equal(detectResumeKind('resume', DOCX_MIME), 'docx');
  assert.equal(detectResumeKind(null, null), null);
});

test('validateResumeFile rejects wrong types and large files', () => {
  assert.deepEqual(validateResumeFile({ fileName: 'cv.docx', size: 1024 }), {
    ok: true,
    kind: 'docx',
  });
  assert.deepEqual(validateResumeFile({ fileName: 'cv.pdf', size: 1024 }), {
    ok: true,
    kind: 'pdf',
  });

  const wrongType = validateResumeFile({ fileName: 'cv.txt', size: 1024 });
  assert.equal(wrongType.ok, false);
  assert.equal(wrongType.ok === false ? wrongType.reason : '', RESUME_TYPE_ERROR);

  const tooLarge = validateResumeFile({ fileName: 'cv.pdf', size: MAX_RESUME_BYTES + 1 });
  assert.equal(tooLarge.ok, false);
  assert.equal(tooLarge.ok === false ? tooLarge.reason : '', RESUME_SIZE_ERROR);

  const noSize = validateResumeFile({ fileName: 'cv.pdf' });
  assert.equal(noSize.ok, false);
});

test('extractSkillsFromText keeps whole-token matches only', () => {
  assert.deepEqual(extractSkillsFromText('I am good at researching things'), []);
  assert.deepEqual(extractSkillsFromText('Research and development work'), []);
  assert.deepEqual(extractSkillsFromText('C programmer with Go and React'), ['c', 'go', 'react']);
  assert.deepEqual(extractSkillsFromText('Built with C# and .NET'), ['csharp', 'dotnet']);
  assert.deepEqual(extractSkillsFromText('JavaScript developer'), ['javascript']);
  assert.deepEqual(extractSkillsFromText('React Native and React'), ['reactnative', 'react']);
});

test('extractSkillsFromText deduplicates and caps the list at 15', () => {
  assert.deepEqual(
    extractSkillsFromText('Node.js, React, React.js, TypeScript'),
    ['nodejs', 'react', 'typescript'],
  );

  const text =
    'React, TypeScript, Node.js, Python, Django, Flask, PostgreSQL, Redis, Docker, ' +
    'Kubernetes, AWS, Go, Rust, Java, Spring, Kafka, GraphQL, Terraform, Jenkins, Figma';
  assert.equal(extractSkillsFromText(text).length, 15);
});
