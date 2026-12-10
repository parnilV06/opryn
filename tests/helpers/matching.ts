import type { Opportunity, User } from '@prisma/client';
import type { MatchPreferences } from '../../src/domain/matching/types.js';

/** Fixtures for the matching tests; every field can be overridden. */

const NOW = new Date('2026-12-10T10:00:00.000Z');
const HOUR_MS = 60 * 60 * 1000;

export function makeOpportunity(overrides: Partial<Opportunity> = {}): Opportunity {
  return {
    id: 'opp-0000-0000-0000-000000000001',
    source: 'GREENHOUSE',
    sourceJobId: 'job-1',
    dedupeHash: 'a'.repeat(64),
    applyUrl: 'https://boards.greenhouse.io/acme/jobs/1',
    title: 'Backend Engineer',
    companyName: 'Acme',
    companySlug: 'acme',
    opportunityType: 'FULL_TIME',
    roleCategory: 'BACKEND',
    experienceLevel: 'JUNIOR_1_3',
    workMode: 'ONSITE',
    locations: ['Bengaluru'],
    isIndiaEligible: true,
    skills: ['nodejs', 'postgresql', 'redis'],
    minYearsExp: 1,
    maxYearsExp: null,
    compensationText: null,
    postedAt: new Date(NOW.getTime() - 6 * HOUR_MS),
    discoveredAt: new Date(NOW.getTime() - 6 * HOUR_MS),
    lastVerifiedAt: NOW,
    expiresAt: null,
    isActive: true,
    ...overrides,
  };
}

export function makePreferences(overrides: Partial<MatchPreferences> = {}): MatchPreferences {
  return {
    experienceLevel: 'JUNIOR_1_3',
    opportunityTypes: ['FULL_TIME'],
    preferredRoles: ['BACKEND'],
    skills: ['nodejs', 'postgresql', 'redis'],
    workModes: ['ONSITE', 'HYBRID', 'REMOTE'],
    preferredCities: ['Bengaluru'],
    ...overrides,
  };
}

export function makeUser(id: string, overrides: Partial<User> = {}): User {
  return {
    id,
    telegramId: 1n,
    chatId: 1n,
    firstName: null,
    username: null,
    status: 'ACTIVE',
    onboardingStep: null,
    careerStage: 'EXPERIENCED',
    opportunityTypes: ['FULL_TIME'],
    preferredRoles: ['BACKEND'],
    skills: ['nodejs'],
    workModes: ['ONSITE'],
    preferredCities: ['Bengaluru'],
    experienceLevel: 'JUNIOR_1_3',
    digestHourIst: 9,
    createdAt: NOW,
    updatedAt: NOW,
    lastActiveAt: NOW,
    ...overrides,
  };
}

export const FIXTURE_NOW = NOW;
export const HOUR = HOUR_MS;
