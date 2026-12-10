import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ANY_INDIA_CITY,
  normalizeCities,
  normalizeCity,
  normalizeRoleCategory,
  normalizeSkill,
  normalizeSkills,
  REMOTE_CITY,
  ROLE_CATEGORIES,
} from '../src/config/taxonomy.js';

test('role categories match the V1 canonical list', () => {
  assert.deepEqual([...ROLE_CATEGORIES], [
    'FRONTEND',
    'BACKEND',
    'FULLSTACK',
    'MOBILE',
    'DATA_AI',
    'DEVOPS_CLOUD',
    'QA_SECURITY',
    'DESIGN_PRODUCT',
  ]);
});

test('normalizeRoleCategory maps onboarding labels and enum keys', () => {
  assert.equal(normalizeRoleCategory('Frontend'), 'FRONTEND');
  assert.equal(normalizeRoleCategory('Full Stack'), 'FULLSTACK');
  assert.equal(normalizeRoleCategory('FULLSTACK'), 'FULLSTACK');
  assert.equal(normalizeRoleCategory('Data / AI'), 'DATA_AI');
  assert.equal(normalizeRoleCategory('DevOps / Cloud'), 'DEVOPS_CLOUD');
  assert.equal(normalizeRoleCategory('QA / Security'), 'QA_SECURITY');
  assert.equal(normalizeRoleCategory('UI/UX & Product'), 'DESIGN_PRODUCT');
  assert.equal(normalizeRoleCategory('nonsense'), null);
  assert.equal(normalizeRoleCategory('   '), null);
  assert.equal(normalizeRoleCategory(null), null);
});

test('normalizeSkill maps aliases to canonical lowercase tags', () => {
  assert.equal(normalizeSkill('Node.js'), 'nodejs');
  assert.equal(normalizeSkill('nodejs'), 'nodejs');
  assert.equal(normalizeSkill('  NODE JS  '), 'nodejs');
  assert.equal(normalizeSkill('React.js'), 'react');
  assert.equal(normalizeSkill('React'), 'react');
  assert.equal(normalizeSkill('TypeScript'), 'typescript');
  assert.equal(normalizeSkill('Postgres'), 'postgresql');
  assert.equal(normalizeSkill('C++'), 'cpp');
  assert.equal(normalizeSkill('cpp'), 'cpp');
  assert.equal(normalizeSkill('K8s'), 'kubernetes');
});

test('normalizeSkill keeps .NET and C# as separate tags', () => {
  assert.equal(normalizeSkill('C#'), 'csharp');
  assert.equal(normalizeSkill('csharp'), 'csharp');
  assert.equal(normalizeSkill('.NET'), 'dotnet');
  assert.equal(normalizeSkill('.net'), 'dotnet');
  assert.equal(normalizeSkill('ASP.NET'), 'dotnet');
  assert.equal(normalizeSkill('.NET Core'), 'dotnet');
  assert.equal(normalizeSkill('C++'), 'cpp');
});

test('normalizeSkill drops parenthetical qualifiers before the lookup', () => {
  assert.equal(normalizeSkill('C++ (Advanced)'), 'cpp');
  assert.equal(normalizeSkill('Java (Intermediate)'), 'java');
  assert.equal(normalizeSkill('Python (Basic)'), 'python');
  assert.equal(normalizeSkill('Prisma ORM (Object-Relational Mapping)'), 'prisma');
  assert.equal(normalizeSkill('React (advanced)'), 'react');
  assert.equal(normalizeSkill('(Advanced)'), null);
});

test('normalizeSkill keeps unknown skills as cleaned tags', () => {
  assert.equal(normalizeSkill('Elixir'), 'elixir');
  assert.equal(normalizeSkill('  Phoenix   Framework '), 'phoenixframework');
  assert.equal(normalizeSkill(''), null);
  assert.equal(normalizeSkill('   '), null);
  assert.equal(normalizeSkill(null), null);
});

test('normalizeSkills trims, splits, lowercases and deduplicates', () => {
  assert.deepEqual(normalizeSkills('React, react, Node.js, '), ['react', 'nodejs']);
  assert.deepEqual(normalizeSkills(['React.js', 'REACT', 'TypeScript', '']), ['react', 'typescript']);
  assert.deepEqual(normalizeSkills(''), []);
  assert.deepEqual(normalizeSkills(null), []);
});

test('normalizeCity maps Indian city aliases', () => {
  assert.equal(normalizeCity('Bangalore'), 'Bengaluru');
  assert.equal(normalizeCity('BLR'), 'Bengaluru');
  assert.equal(normalizeCity('  bengaluru '), 'Bengaluru');
  assert.equal(normalizeCity('Gurgaon'), 'Gurugram');
  assert.equal(normalizeCity('Bombay'), 'Mumbai');
  assert.equal(normalizeCity('Madras'), 'Chennai');
  assert.equal(normalizeCity('New Delhi'), 'Delhi');
  assert.equal(normalizeCity('Trivandrum'), 'Thiruvananthapuram');
});

test('normalizeCity handles remote and India-wide sentinels', () => {
  assert.equal(normalizeCity('Remote'), REMOTE_CITY);
  assert.equal(normalizeCity('work from home'), REMOTE_CITY);
  assert.equal(normalizeCity('any india city'), ANY_INDIA_CITY);
  assert.equal(normalizeCity(null), null);
});

test('normalizeCity title-cases unknown cities so they stay comparable', () => {
  assert.equal(normalizeCity('  bhilai '), 'Bhilai');
});

test('normalizeCities removes duplicates after alias mapping', () => {
  assert.deepEqual(normalizeCities(['Bangalore', 'Bengaluru', 'BLR', 'Remote']), [
    'Bengaluru',
    REMOTE_CITY,
  ]);
  assert.deepEqual(normalizeCities('Bangalore, blr, Pune'), ['Bengaluru', 'Pune']);
});
