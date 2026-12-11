import { randomUUID } from 'node:crypto';
import type { ExperienceLevel, OpportunityType, WorkMode } from '@prisma/client';
import { prisma } from '../../src/db/client.js';
import { buildDedupeHash } from '../../src/utils/hash.js';

/**
 * A small, self-owned catalog for the matching and Day-1 tests.
 *
 * These tests used to assert on the development seed rows. The production
 * database now carries only live ingested listings, so the tests create the
 * few rows they assert on and delete them again. Every row is keyed by
 * `TEST_ID_PREFIX`, so cleanup can never touch a live opportunity.
 */

const TEST_ID_PREFIX = 'test-catalog-';
const DAY_MS = 24 * 60 * 60 * 1000;

interface TestListing {
  key: string;
  title: string;
  companyName: string;
  opportunityType: OpportunityType;
  roleCategory: string;
  experienceLevel: ExperienceLevel;
  workMode: WorkMode;
  locations: string[];
  skills: string[];
  minYearsExp: number | null;
  maxYearsExp: number | null;
  postedDaysAgo: number;
}

/** Companies the tests name in their assertions. */
export const TEST_COMPANIES = {
  internLab: 'Opryn Test Labs',
  dataLab: 'Opryn Test Analytics',
  backendLab: 'Opryn Test Systems',
  cloudLab: 'Opryn Test Cloud',
} as const;

const LISTINGS: readonly TestListing[] = [
  {
    key: 'intern-frontend-remote',
    title: 'Frontend Engineering Intern',
    companyName: TEST_COMPANIES.internLab,
    opportunityType: 'INTERNSHIP',
    roleCategory: 'FRONTEND',
    experienceLevel: 'INTERN',
    workMode: 'REMOTE',
    locations: ['Remote'],
    skills: ['react', 'typescript'],
    minYearsExp: 0,
    maxYearsExp: 1,
    postedDaysAgo: 1,
  },
  {
    key: 'data-analyst-fresher',
    title: 'Data Analyst',
    companyName: TEST_COMPANIES.dataLab,
    opportunityType: 'FULL_TIME',
    roleCategory: 'DATA_AI',
    experienceLevel: 'FRESHER_0_1',
    workMode: 'HYBRID',
    locations: ['Bengaluru'],
    skills: ['python', 'sql'],
    minYearsExp: 0,
    maxYearsExp: 2,
    postedDaysAgo: 1,
  },
  {
    key: 'data-senior',
    title: 'Senior Data Scientist',
    companyName: TEST_COMPANIES.dataLab,
    opportunityType: 'FULL_TIME',
    roleCategory: 'DATA_AI',
    experienceLevel: 'MID_3_PLUS',
    workMode: 'HYBRID',
    locations: ['Bengaluru'],
    skills: ['python', 'sql'],
    minYearsExp: 5,
    maxYearsExp: null,
    postedDaysAgo: 1,
  },
  {
    key: 'backend-junior',
    title: 'Backend Engineer',
    companyName: TEST_COMPANIES.backendLab,
    opportunityType: 'FULL_TIME',
    roleCategory: 'BACKEND',
    experienceLevel: 'JUNIOR_1_3',
    workMode: 'HYBRID',
    locations: ['Bengaluru'],
    skills: ['nodejs', 'postgresql', 'redis', 'docker'],
    minYearsExp: 1,
    maxYearsExp: 3,
    postedDaysAgo: 1,
  },
  {
    key: 'backend-intern',
    title: 'Backend Development Intern',
    companyName: TEST_COMPANIES.backendLab,
    opportunityType: 'INTERNSHIP',
    roleCategory: 'BACKEND',
    experienceLevel: 'INTERN',
    workMode: 'ONSITE',
    locations: ['Bengaluru'],
    skills: ['nodejs'],
    minYearsExp: 0,
    maxYearsExp: 0,
    postedDaysAgo: 2,
  },
  {
    key: 'devops-remote',
    title: 'DevOps Engineer',
    companyName: TEST_COMPANIES.cloudLab,
    opportunityType: 'FULL_TIME',
    roleCategory: 'DEVOPS_CLOUD',
    experienceLevel: 'JUNIOR_1_3',
    workMode: 'REMOTE',
    locations: ['Remote'],
    skills: ['aws', 'kubernetes', 'terraform'],
    minYearsExp: 1,
    maxYearsExp: 3,
    postedDaysAgo: 1,
  },
  {
    key: 'mobile-contract',
    title: 'React Native Developer',
    companyName: TEST_COMPANIES.cloudLab,
    opportunityType: 'CONTRACT',
    roleCategory: 'MOBILE',
    experienceLevel: 'MID_3_PLUS',
    workMode: 'REMOTE',
    locations: ['Remote'],
    skills: ['react native'],
    minYearsExp: 3,
    maxYearsExp: null,
    postedDaysAgo: 2,
  },
];

/** Removes any fixture row left behind by an interrupted run. */
export async function removeTestCatalog(): Promise<void> {
  await prisma.opportunity.deleteMany({
    where: { sourceJobId: { startsWith: TEST_ID_PREFIX } },
  });
}

/** Inserts the fixture rows; safe to call more than once. */
export async function installTestCatalog(): Promise<void> {
  await removeTestCatalog();

  const now = Date.now();
  const suffix = randomUUID().slice(0, 8);

  for (const listing of LISTINGS) {
    const postedAt = new Date(now - listing.postedDaysAgo * DAY_MS);
    await prisma.opportunity.create({
      data: {
        dedupeHash: buildDedupeHash({
          companyName: listing.companyName,
          title: listing.title,
          primaryLocation: listing.locations[0] ?? null,
          workMode: listing.workMode,
        }),
        source: 'GREENHOUSE',
        sourceJobId: `${TEST_ID_PREFIX}${suffix}-${listing.key}`,
        applyUrl: `https://example.test/test-catalog/${listing.key}`,
        title: listing.title,
        companyName: listing.companyName,
        companySlug: `opryntest${listing.key.replace(/[^a-z0-9]/g, '')}`,
        opportunityType: listing.opportunityType,
        roleCategory: listing.roleCategory,
        experienceLevel: listing.experienceLevel,
        workMode: listing.workMode,
        locations: listing.locations,
        isIndiaEligible: true,
        skills: listing.skills,
        minYearsExp: listing.minYearsExp,
        maxYearsExp: listing.maxYearsExp,
        compensationText: null,
        postedAt,
        discoveredAt: postedAt,
        lastVerifiedAt: new Date(now),
        expiresAt: null,
        isActive: true,
      },
    });
  }
}
