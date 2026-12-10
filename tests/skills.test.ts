import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_USER_SKILLS,
  mergeSkills,
  mergeSkillsWithOverflow,
  parseSkillInput,
} from '../src/domain/users/skills.js';

test('parseSkillInput normalizes, deduplicates and drops empty entries', () => {
  assert.deepEqual(parseSkillInput('React, react, Node.js, '), ['react', 'nodejs']);
  assert.deepEqual(parseSkillInput('  TypeScript ,  React.js ,, '), ['typescript', 'react']);
  assert.deepEqual(parseSkillInput(''), []);
  assert.deepEqual(parseSkillInput('   '), []);
});

test('parseSkillInput keeps .NET as dotnet and C# as csharp', () => {
  assert.deepEqual(parseSkillInput('C#, .NET, ASP.NET, C++'), ['csharp', 'dotnet', 'cpp']);
  assert.deepEqual(parseSkillInput('.net core'), ['dotnet']);
});

test('parseSkillInput caps the list at 15 skills', () => {
  const input = [
    'React',
    'TypeScript',
    'Node.js',
    'Python',
    'Django',
    'Flask',
    'PostgreSQL',
    'Redis',
    'Docker',
    'Kubernetes',
    'AWS',
    'Go',
    'Rust',
    'Java',
    'Spring',
    'Kafka',
    'GraphQL',
    'Terraform',
    'Jenkins',
    'Figma',
  ].join(', ');

  const parsed = parseSkillInput(input);
  assert.equal(parsed.length, MAX_USER_SKILLS);
  assert.deepEqual(parsed.slice(0, 5), ['react', 'typescript', 'nodejs', 'python', 'django']);
});

test('mergeSkills adds new skills after current ones without duplicates', () => {
  assert.deepEqual(mergeSkills(['react'], ['React', 'nodejs']), ['react', 'nodejs']);
  assert.deepEqual(mergeSkills(['nodejs'], ['react']), ['nodejs', 'react']);
  assert.deepEqual(mergeSkills([], ['react']), ['react']);
});

test('mergeSkills respects the 15 skill cap', () => {
  const current = Array.from({ length: 14 }, (_, index) => `skill${index}`);
  const merged = mergeSkills(current, ['react', 'nodejs']);
  assert.equal(merged.length, MAX_USER_SKILLS);
  assert.equal(merged.at(-1), 'react');
});

test('mergeSkillsWithOverflow reports the skills the cap dropped', () => {
  const current = Array.from({ length: 14 }, (_, index) => `skill${index}`);
  const result = mergeSkillsWithOverflow(current, ['react', 'nodejs']);
  assert.equal(result.skills.length, MAX_USER_SKILLS);
  assert.deepEqual(result.dropped, ['nodejs']);
});
