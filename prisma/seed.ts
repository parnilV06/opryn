import { PrismaClient, type ExperienceLevel, type OpportunityType, type WorkMode } from '@prisma/client';
import 'dotenv/config';
import { normalizeCities, normalizeRoleCategory, normalizeSkills, type RoleCategory } from '../src/config/taxonomy.js';
import { buildDedupeHash } from '../src/utils/hash.js';

/**
 * Idempotent development seed (Chunk 1.3).
 *
 * 18 realistic Indian tech/product listings across every V1 role category,
 * opportunity type, experience level and work mode. Rows are keyed by
 * `dedupeHash`, so any number of runs keeps the same row count.
 */

const prisma = new PrismaClient();

interface SeedOpportunity {
  source: 'GREENHOUSE' | 'LEVER' | 'ASHBY' | 'ARBEITNOW' | 'ADZUNA';
  sourceJobId: string;
  title: string;
  companyName: string;
  opportunityType: OpportunityType;
  roleCategory: RoleCategory;
  experienceLevel: ExperienceLevel;
  workMode: WorkMode;
  locations: string[];
  skills: string[];
  minYearsExp: number | null;
  maxYearsExp: number | null;
  compensationText: string | null;
  /** Days before "now"; null means the source does not publish a date. */
  postedDaysAgo: number | null;
  applyUrl: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * DAY_MS);
}

function companySlug(companyName: string): string {
  return companyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

const OPPORTUNITIES: SeedOpportunity[] = [
  {
    source: 'GREENHOUSE',
    sourceJobId: 'seed-gh-1001',
    title: 'Frontend Engineering Intern',
    companyName: 'Razorpay',
    opportunityType: 'INTERNSHIP',
    roleCategory: 'FRONTEND',
    experienceLevel: 'INTERN',
    workMode: 'REMOTE',
    locations: ['Remote'],
    skills: ['React.js', 'TypeScript', 'Tailwind CSS'],
    minYearsExp: 0,
    maxYearsExp: 1,
    compensationText: '₹40,000/mo',
    postedDaysAgo: 1,
    applyUrl: 'https://boards.greenhouse.io/razorpay/jobs/1001',
  },
  {
    source: 'LEVER',
    sourceJobId: 'seed-lv-2002',
    title: 'Frontend Engineer',
    companyName: 'Zerodha',
    opportunityType: 'FULL_TIME',
    roleCategory: 'FRONTEND',
    experienceLevel: 'JUNIOR_1_3',
    workMode: 'HYBRID',
    locations: ['Bengaluru'],
    skills: ['react', 'typescript', 'redux toolkit'],
    minYearsExp: 1,
    maxYearsExp: 3,
    compensationText: null,
    postedDaysAgo: null,
    applyUrl: 'https://jobs.lever.co/zerodha/2002',
  },
  {
    source: 'GREENHOUSE',
    sourceJobId: 'seed-gh-1003',
    title: 'Backend Engineer',
    companyName: 'Postman',
    opportunityType: 'FULL_TIME',
    roleCategory: 'BACKEND',
    experienceLevel: 'FRESHER_0_1',
    workMode: 'ONSITE',
    locations: ['Bengaluru'],
    skills: ['Node.js', 'PostgreSQL', 'Redis', 'REST APIs'],
    minYearsExp: 0,
    maxYearsExp: 1,
    compensationText: '₹12–16 LPA',
    postedDaysAgo: 3,
    applyUrl: 'https://boards.greenhouse.io/postman/jobs/1003',
  },
  {
    source: 'LEVER',
    sourceJobId: 'seed-lv-2004',
    title: 'Backend Development Intern',
    companyName: 'Zepto',
    opportunityType: 'INTERNSHIP',
    roleCategory: 'BACKEND',
    experienceLevel: 'INTERN',
    workMode: 'ONSITE',
    locations: ['Mumbai'],
    skills: ['Python', 'Django', 'Postgres'],
    minYearsExp: 0,
    maxYearsExp: 0,
    compensationText: '₹35,000/mo',
    postedDaysAgo: 2,
    applyUrl: 'https://jobs.lever.co/zepto/2004',
  },
  {
    source: 'ASHBY',
    sourceJobId: 'seed-as-3005',
    title: 'Senior Backend Engineer (Contract)',
    companyName: 'Atlan',
    opportunityType: 'CONTRACT',
    roleCategory: 'BACKEND',
    experienceLevel: 'MID_3_PLUS',
    workMode: 'REMOTE',
    locations: ['Remote'],
    skills: ['Go', 'Kubernetes', 'Kafka', 'gRPC'],
    minYearsExp: 4,
    maxYearsExp: null,
    compensationText: null,
    postedDaysAgo: 9,
    applyUrl: 'https://jobs.ashbyhq.com/atlan/3005',
  },
  {
    source: 'GREENHOUSE',
    sourceJobId: 'seed-gh-1006',
    title: 'Full Stack Engineer',
    companyName: 'Razorpay',
    opportunityType: 'FULL_TIME',
    roleCategory: 'FULLSTACK',
    experienceLevel: 'JUNIOR_1_3',
    workMode: 'HYBRID',
    locations: ['Bengaluru'],
    skills: ['Next.js', 'Node.js', 'PostgreSQL', 'TypeScript'],
    minYearsExp: 1,
    maxYearsExp: 3,
    compensationText: '₹18–24 LPA',
    postedDaysAgo: 5,
    applyUrl: 'https://boards.greenhouse.io/razorpay/jobs/1006',
  },
  {
    source: 'LEVER',
    sourceJobId: 'seed-lv-2007',
    title: 'Full Stack Developer Intern',
    companyName: 'BrowserStack',
    opportunityType: 'INTERNSHIP',
    roleCategory: 'FULLSTACK',
    experienceLevel: 'INTERN',
    workMode: 'REMOTE',
    locations: ['Remote'],
    skills: ['JavaScript', 'Node.js', 'React'],
    minYearsExp: null,
    maxYearsExp: null,
    compensationText: '₹25,000/mo',
    postedDaysAgo: null,
    applyUrl: 'https://jobs.lever.co/browserstack/2007',
  },
  {
    source: 'GREENHOUSE',
    sourceJobId: 'seed-gh-1008',
    title: 'Android Engineer',
    companyName: 'Swiggy',
    opportunityType: 'FULL_TIME',
    roleCategory: 'MOBILE',
    experienceLevel: 'JUNIOR_1_3',
    workMode: 'ONSITE',
    locations: ['Bengaluru'],
    skills: ['Kotlin', 'Android', 'Jetpack Compose'],
    minYearsExp: 1,
    maxYearsExp: 3,
    compensationText: '₹16–22 LPA',
    postedDaysAgo: 4,
    applyUrl: 'https://boards.greenhouse.io/swiggy/jobs/1008',
  },
  {
    source: 'ASHBY',
    sourceJobId: 'seed-as-3009',
    title: 'React Native Developer',
    companyName: 'Cult.fit',
    opportunityType: 'CONTRACT',
    roleCategory: 'MOBILE',
    experienceLevel: 'MID_3_PLUS',
    workMode: 'REMOTE',
    locations: ['Remote'],
    skills: ['React Native', 'TypeScript', 'Redux'],
    minYearsExp: 3,
    maxYearsExp: null,
    compensationText: null,
    postedDaysAgo: null,
    applyUrl: 'https://jobs.ashbyhq.com/cultfit/3009',
  },
  {
    source: 'GREENHOUSE',
    sourceJobId: 'seed-gh-1010',
    title: 'Data Science Intern',
    companyName: 'Flipkart',
    opportunityType: 'INTERNSHIP',
    roleCategory: 'DATA_AI',
    experienceLevel: 'INTERN',
    workMode: 'ONSITE',
    locations: ['Bengaluru'],
    skills: ['Python', 'pandas', 'scikit-learn', 'SQL'],
    minYearsExp: 0,
    maxYearsExp: 1,
    compensationText: '₹30,000/mo',
    postedDaysAgo: 1,
    applyUrl: 'https://boards.greenhouse.io/flipkart/jobs/1010',
  },
  {
    source: 'ADZUNA',
    sourceJobId: 'seed-az-5011',
    title: 'Data Analyst',
    companyName: 'Meesho',
    opportunityType: 'FULL_TIME',
    roleCategory: 'DATA_AI',
    experienceLevel: 'FRESHER_0_1',
    workMode: 'HYBRID',
    locations: ['Bengaluru'],
    skills: ['SQL', 'Python', 'Power BI', 'Excel'],
    minYearsExp: 0,
    maxYearsExp: 2,
    compensationText: '₹8–11 LPA',
    postedDaysAgo: 6,
    applyUrl: 'https://www.adzuna.in/land/ad/5011',
  },
  {
    source: 'ASHBY',
    sourceJobId: 'seed-as-3012',
    title: 'Machine Learning Engineer',
    companyName: 'Sarvam AI',
    opportunityType: 'FULL_TIME',
    roleCategory: 'DATA_AI',
    experienceLevel: 'MID_3_PLUS',
    workMode: 'ONSITE',
    locations: ['Bengaluru'],
    skills: ['PyTorch', 'LLMs', 'NLP', 'Python'],
    minYearsExp: 3,
    maxYearsExp: null,
    compensationText: null,
    postedDaysAgo: 8,
    applyUrl: 'https://jobs.ashbyhq.com/sarvam/3012',
  },
  {
    source: 'GREENHOUSE',
    sourceJobId: 'seed-gh-1013',
    title: 'DevOps Engineer',
    companyName: 'Freshworks',
    opportunityType: 'FULL_TIME',
    roleCategory: 'DEVOPS_CLOUD',
    experienceLevel: 'MID_3_PLUS',
    workMode: 'HYBRID',
    locations: ['Chennai'],
    skills: ['AWS', 'Terraform', 'Kubernetes', 'GitHub Actions'],
    minYearsExp: 3,
    maxYearsExp: 6,
    compensationText: null,
    postedDaysAgo: 7,
    applyUrl: 'https://boards.greenhouse.io/freshworks/jobs/1013',
  },
  {
    source: 'LEVER',
    sourceJobId: 'seed-lv-2014',
    title: 'Cloud Support Engineer (Part-Time)',
    companyName: 'Hasura',
    opportunityType: 'PART_TIME',
    roleCategory: 'DEVOPS_CLOUD',
    experienceLevel: 'JUNIOR_1_3',
    workMode: 'REMOTE',
    locations: ['Remote'],
    skills: ['AWS', 'Linux', 'Docker'],
    minYearsExp: 1,
    maxYearsExp: 3,
    compensationText: '₹1,200/day',
    postedDaysAgo: null,
    applyUrl: 'https://jobs.lever.co/hasura/2014',
  },
  {
    source: 'ARBEITNOW',
    sourceJobId: 'seed-an-4015',
    title: 'QA Engineer',
    companyName: 'Zoho',
    opportunityType: 'FULL_TIME',
    roleCategory: 'QA_SECURITY',
    experienceLevel: 'FRESHER_0_1',
    workMode: 'ONSITE',
    locations: ['Chennai'],
    skills: ['Manual Testing', 'Selenium', 'Postman'],
    minYearsExp: 0,
    maxYearsExp: 2,
    compensationText: '₹5–7 LPA',
    postedDaysAgo: 2,
    applyUrl: 'https://www.arbeitnow.com/view/qa-engineer-zoho-4015',
  },
  {
    source: 'GREENHOUSE',
    sourceJobId: 'seed-gh-1016',
    title: 'Security Analyst Intern',
    companyName: 'CRED',
    opportunityType: 'INTERNSHIP',
    roleCategory: 'QA_SECURITY',
    experienceLevel: 'INTERN',
    workMode: 'HYBRID',
    locations: ['Bengaluru'],
    skills: ['Application Security', 'OWASP', 'Python'],
    minYearsExp: 0,
    maxYearsExp: 1,
    compensationText: null,
    postedDaysAgo: null,
    applyUrl: 'https://boards.greenhouse.io/cred/jobs/1016',
  },
  {
    source: 'LEVER',
    sourceJobId: 'seed-lv-2017',
    title: 'Product Designer',
    companyName: 'Groww',
    opportunityType: 'FULL_TIME',
    roleCategory: 'DESIGN_PRODUCT',
    experienceLevel: 'JUNIOR_1_3',
    workMode: 'HYBRID',
    locations: ['Bengaluru'],
    skills: ['Figma', 'UI/UX', 'Design Systems', 'Prototyping'],
    minYearsExp: 1,
    maxYearsExp: 4,
    compensationText: null,
    postedDaysAgo: 5,
    applyUrl: 'https://jobs.lever.co/groww/2017',
  },
  {
    source: 'ADZUNA',
    sourceJobId: 'seed-az-5018',
    title: 'Junior Product Designer (Part-Time)',
    companyName: 'Jupiter',
    opportunityType: 'PART_TIME',
    roleCategory: 'DESIGN_PRODUCT',
    experienceLevel: 'FRESHER_0_1',
    workMode: 'REMOTE',
    locations: ['Remote'],
    skills: ['Figma', 'Wireframing', 'Product Design'],
    minYearsExp: 0,
    maxYearsExp: 2,
    compensationText: '₹30,000/mo',
    postedDaysAgo: 3,
    applyUrl: 'https://www.adzuna.in/land/ad/5018',
  },
];

/**
 * Boards the worker polls. Every board below answered its public API with
 * HTTP 200 and India or Remote-India listings when it was added.
 */
const SOURCE_BOARDS: Array<{ source: string; boardIdentifier: string }> = [
  { source: 'GREENHOUSE', boardIdentifier: 'groww' },
  { source: 'LEVER', boardIdentifier: 'meesho' },
  { source: 'ASHBY', boardIdentifier: 'atlan' },
  { source: 'ASHBY', boardIdentifier: 'sarvam' },
  { source: 'ASHBY', boardIdentifier: 'aiprise' },
  { source: 'ASHBY', boardIdentifier: 'commure' },
  { source: 'ARBEITNOW', boardIdentifier: 'global' },
  { source: 'ADZUNA', boardIdentifier: 'in' },
];

async function seedOpportunities(): Promise<{ created: number; updated: number }> {
  let created = 0;
  let updated = 0;

  for (const item of OPPORTUNITIES) {
    const roleCategory = normalizeRoleCategory(item.roleCategory);
    if (roleCategory === null) {
      throw new Error(`Unknown role category in seed data: ${String(item.roleCategory)}`);
    }

    const locations = normalizeCities(item.locations);
    const primaryLocation = locations[0] ?? null;
    const dedupeHash = buildDedupeHash({
      companyName: item.companyName,
      title: item.title,
      primaryLocation,
      workMode: item.workMode,
    });

    const postedAt = item.postedDaysAgo === null ? null : daysAgo(item.postedDaysAgo);
    const discoveredAt = daysAgo(Math.max(item.postedDaysAgo ?? 0, 0));
    const data = {
      source: item.source,
      sourceJobId: item.sourceJobId,
      applyUrl: item.applyUrl,
      title: item.title,
      companyName: item.companyName,
      companySlug: companySlug(item.companyName),
      opportunityType: item.opportunityType,
      roleCategory,
      experienceLevel: item.experienceLevel,
      workMode: item.workMode,
      locations,
      isIndiaEligible: true,
      skills: normalizeSkills(item.skills),
      minYearsExp: item.minYearsExp,
      maxYearsExp: item.maxYearsExp,
      compensationText: item.compensationText,
      postedAt,
      discoveredAt,
      lastVerifiedAt: new Date(),
      expiresAt: null,
      isActive: true,
    };

    const existing = await prisma.opportunity.findUnique({ where: { dedupeHash }, select: { id: true } });
    await prisma.opportunity.upsert({
      where: { dedupeHash },
      create: { dedupeHash, ...data },
      update: data,
    });

    if (existing === null) {
      created += 1;
    } else {
      updated += 1;
    }
  }

  return { created, updated };
}

async function seedSourceSyncStates(): Promise<void> {
  for (const board of SOURCE_BOARDS) {
    await prisma.sourceSyncState.upsert({
      where: {
        source_boardIdentifier: {
          source: board.source,
          boardIdentifier: board.boardIdentifier,
        },
      },
      create: {
        source: board.source,
        boardIdentifier: board.boardIdentifier,
        lastSyncedAt: null,
        lastSuccessAt: null,
        consecutiveFailures: 0,
        isEnabled: true,
      },
      update: {},
    });
  }
}

async function main(): Promise<void> {
  const before = await prisma.opportunity.count();
  const { created, updated } = await seedOpportunities();
  await seedSourceSyncStates();

  const after = await prisma.opportunity.count();
  const syncStates = await prisma.sourceSyncState.count();

  console.log(
    `Seed done: opportunities ${String(before)} -> ${String(after)} (created ${String(created)}, updated ${String(updated)}), source sync states: ${String(syncStates)}`,
  );
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
