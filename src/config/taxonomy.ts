/**
 * Canonical V1 taxonomy: role categories, skill tags and Indian city aliases.
 *
 * All values follow docs/PRD.MD and docs/SPECS.MD. Nothing here touches the
 * database, the network or the environment, so it is safe to use in tests,
 * seeds and request handlers.
 */

// ---------------------------------------------------------------------------
// Role categories
// ---------------------------------------------------------------------------

export const ROLE_CATEGORIES = [
  'FRONTEND',
  'BACKEND',
  'FULLSTACK',
  'MOBILE',
  'DATA_AI',
  'DEVOPS_CLOUD',
  'QA_SECURITY',
  'DESIGN_PRODUCT',
] as const;

export type RoleCategory = (typeof ROLE_CATEGORIES)[number];

export const ROLE_CATEGORY_LABELS: Record<RoleCategory, string> = {
  FRONTEND: 'Frontend',
  BACKEND: 'Backend',
  FULLSTACK: 'Full Stack',
  MOBILE: 'Mobile',
  DATA_AI: 'Data / AI',
  DEVOPS_CLOUD: 'DevOps / Cloud',
  QA_SECURITY: 'QA / Security',
  DESIGN_PRODUCT: 'UI/UX & Product',
};

const ROLE_CATEGORY_ALIASES: Record<string, RoleCategory> = {
  frontend: 'FRONTEND',
  front: 'FRONTEND',
  'front end': 'FRONTEND',
  'front-end': 'FRONTEND',
  'frontend development': 'FRONTEND',
  'frontend engineer': 'FRONTEND',
  ui: 'FRONTEND',
  'ui engineer': 'FRONTEND',
  backend: 'BACKEND',
  back: 'BACKEND',
  'back end': 'BACKEND',
  'back-end': 'BACKEND',
  'backend development': 'BACKEND',
  'backend engineer': 'BACKEND',
  fullstack: 'FULLSTACK',
  'full stack': 'FULLSTACK',
  'full-stack': 'FULLSTACK',
  'full stack development': 'FULLSTACK',
  'full stack engineer': 'FULLSTACK',
  mobile: 'MOBILE',
  'mobile development': 'MOBILE',
  android: 'MOBILE',
  ios: 'MOBILE',
  'app development': 'MOBILE',
  data: 'DATA_AI',
  'data science': 'DATA_AI',
  'data scientist': 'DATA_AI',
  analytics: 'DATA_AI',
  'data analytics': 'DATA_AI',
  'data / ai': 'DATA_AI',
  'data/ai': 'DATA_AI',
  'data and ai': 'DATA_AI',
  'ai/ml': 'DATA_AI',
  'machine learning': 'DATA_AI',
  'artificial intelligence': 'DATA_AI',
  devops: 'DEVOPS_CLOUD',
  cloud: 'DEVOPS_CLOUD',
  'devops / cloud': 'DEVOPS_CLOUD',
  'devops/cloud': 'DEVOPS_CLOUD',
  infrastructure: 'DEVOPS_CLOUD',
  sre: 'DEVOPS_CLOUD',
  qa: 'QA_SECURITY',
  security: 'QA_SECURITY',
  testing: 'QA_SECURITY',
  'qa / security': 'QA_SECURITY',
  'qa/security': 'QA_SECURITY',
  'quality assurance': 'QA_SECURITY',
  cyber: 'QA_SECURITY',
  design: 'DESIGN_PRODUCT',
  product: 'DESIGN_PRODUCT',
  'ui/ux': 'DESIGN_PRODUCT',
  ux: 'DESIGN_PRODUCT',
  'ui/ux & product': 'DESIGN_PRODUCT',
  'ui/ux and product': 'DESIGN_PRODUCT',
  'product design': 'DESIGN_PRODUCT',
  'product management': 'DESIGN_PRODUCT',
};

function normalizeKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d]/g, "'")
    .replace(/[_]+/g, '/')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isRoleCategory(value: string): value is RoleCategory {
  return (ROLE_CATEGORIES as readonly string[]).includes(value);
}

/** Maps a free-text or enum role label to a canonical role category key. */
export function normalizeRoleCategory(raw: string | null | undefined): RoleCategory | null {
  if (raw === null || raw === undefined) {
    return null;
  }

  const key = normalizeKey(raw);
  if (key.length === 0) {
    return null;
  }

  const direct = ROLE_CATEGORY_ALIASES[key];
  if (direct !== undefined) {
    return direct;
  }

  const upper = key.replace(/[^a-z]/g, '_').toUpperCase();
  return isRoleCategory(upper) ? upper : null;
}

// ---------------------------------------------------------------------------
// Skill dictionary
// ---------------------------------------------------------------------------

/**
 * Canonical skill tag -> accepted aliases (all lowercased, punctuation is kept
 * only where it is part of the name, e.g. `c++`).
 */
export const SKILL_ALIASES: Readonly<Record<string, readonly string[]>> = {
  // Frontend
  react: ['react', 'react.js', 'reactjs', 'react js'],
  nextjs: ['nextjs', 'next.js', 'next js'],
  vue: ['vue', 'vue.js', 'vuejs'],
  angular: ['angular', 'angularjs'],
  svelte: ['svelte', 'sveltekit'],
  redux: ['redux', 'redux-toolkit', 'redux toolkit'],
  javascript: ['javascript', 'js', 'java script', 'es6', 'ecmascript', 'vanilla js'],
  typescript: ['typescript', 'ts', 'type script'],
  html: ['html', 'html5'],
  css: ['css', 'css3', 'scss', 'sass', 'less'],
  tailwind: ['tailwind', 'tailwindcss', 'tailwind css'],
  accessibility: ['accessibility', 'a11y', 'wcag'],
  // Backend
  nodejs: ['nodejs', 'node.js', 'node js', 'node'],
  express: ['express', 'express.js', 'expressjs'],
  nestjs: ['nestjs', 'nest.js', 'nest js'],
  python: ['python', 'python3', 'py'],
  django: ['django', 'django rest framework', 'drf'],
  flask: ['flask'],
  fastapi: ['fastapi', 'fast api'],
  java: ['java', 'core java', 'java 8', 'java8'],
  spring: ['spring', 'spring boot', 'springboot'],
  go: ['go', 'golang'],
  rust: ['rust', 'rustlang'],
  php: ['php', 'laravel'],
  ruby: ['ruby', 'ruby on rails', 'rails'],
  csharp: ['c#', 'csharp', 'c sharp'],
  dotnet: ['dotnet', '.net', '.net core', 'dotnet core', 'asp.net', 'asp.net core', 'net core'],
  cpp: ['c++', 'cpp', 'cplusplus'],
  c: ['c'],
  graphql: ['graphql', 'gql'],
  rest: ['rest', 'rest api', 'rest apis', 'restful api'],
  grpc: ['grpc'],
  websockets: ['websockets', 'websocket', 'socket.io', 'socketio'],
  microservices: ['microservices', 'micro services'],
  // Mobile
  flutter: ['flutter', 'dart'],
  reactnative: ['react native', 'react-native', 'reactnative'],
  android: ['android', 'android sdk', 'jetpack compose'],
  ios: ['ios', 'swift', 'swiftui', 'objective-c'],
  kotlin: ['kotlin'],
  // Data / AI
  sql: ['sql'],
  postgresql: ['postgresql', 'postgres', 'psql'],
  mysql: ['mysql'],
  mongodb: ['mongodb', 'mongo', 'mongo db'],
  redis: ['redis', 'redis cache'],
  elasticsearch: ['elasticsearch', 'elastic search', 'opensearch'],
  kafka: ['kafka', 'apache kafka'],
  rabbitmq: ['rabbitmq', 'rabbit mq', 'sqs'],
  spark: ['spark', 'apache spark', 'pyspark'],
  airflow: ['airflow', 'apache airflow'],
  pandas: ['pandas'],
  numpy: ['numpy'],
  ml: ['ml', 'machine learning', 'machine-learning'],
  tensorflow: ['tensorflow', 'tf'],
  pytorch: ['pytorch', 'torch'],
  sklearn: ['sklearn', 'scikit-learn', 'scikit learn'],
  nlp: ['nlp', 'natural language processing'],
  llm: ['llm', 'llms', 'generative ai', 'genai', 'gen ai'],
  tableau: ['tableau'],
  powerbi: ['power bi', 'powerbi', 'power-bi'],
  excel: ['excel', 'advanced excel'],
  statistics: ['statistics', 'stats', 'probability'],
  // DevOps / Cloud
  docker: ['docker', 'containers', 'containerization'],
  kubernetes: ['kubernetes', 'k8s', 'eks', 'gke'],
  terraform: ['terraform', 'iac', 'infrastructure as code'],
  aws: ['aws', 'amazon web services', 'ec2', 's3', 'lambda'],
  gcp: ['gcp', 'google cloud', 'google cloud platform'],
  azure: ['azure', 'microsoft azure'],
  jenkins: ['jenkins'],
  githubactions: ['github actions', 'github-actions', 'ci/cd', 'cicd', 'ci cd'],
  linux: ['linux', 'unix', 'bash', 'shell scripting'],
  nginx: ['nginx'],
  git: ['git', 'github', 'gitlab', 'version control'],
  observability: ['observability', 'prometheus', 'grafana', 'datadog', 'monitoring'],
  // QA / Security
  jest: ['jest'],
  vitest: ['vitest'],
  cypress: ['cypress'],
  playwright: ['playwright'],
  selenium: ['selenium', 'appium'],
  pytest: ['pytest'],
  postman: ['postman'],
  manualtesting: ['manual testing', 'test cases', 'test planning', 'functional testing'],
  appsec: ['appsec', 'application security', 'owasp', 'penetration testing', 'pentest'],
  // Design / Product
  figma: ['figma'],
  uiux: ['ui/ux', 'ui ux', 'ux design', 'ui design', 'user experience', 'user interface'],
  prototyping: ['prototyping', 'wireframing', 'wireframes'],
  designsystems: ['design systems', 'design system'],
  productmanagement: ['product management', 'product manager', 'roadmap', 'prd'],
  analyticsproduct: ['product analytics', 'mixpanel', 'amplitude'],
  // Shared tooling
  firebase: ['firebase'],
  supabase: ['supabase'],
  prisma: ['prisma', 'prisma orm'],
};

const SKILL_LOOKUP: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [canonical, aliases] of Object.entries(SKILL_ALIASES)) {
    map.set(canonical, canonical);
    for (const alias of aliases) {
      map.set(normalizeKey(alias), canonical);
    }
  }
  return map;
})();

/**
 * Removes parenthetical qualifiers such as `(Advanced)`, `(Basic)` or
 * `(Object-Relational Mapping)` so the skill name alone drives the lookup.
 */
function stripParentheticals(raw: string): string {
  let text = raw;
  let previous = '';
  while (text !== previous) {
    previous = text;
    text = text.replace(/\([^()]*\)/g, ' ').replace(/\[[^[\]]*\]/g, ' ');
  }
  return text;
}

/** Trims a raw skill into a lowercase, separator-safe tag. */
function cleanSkillToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, ' ')
    .replace(/\.+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes one skill to its canonical lowercase tag.
 * Known aliases map to the dictionary tag (`"Node.js"` -> `"nodejs"`).
 * Parenthetical qualifiers are dropped first (`"C++ (Advanced)"` -> `"cpp"`).
 * Unknown skills are kept as a cleaned lowercase tag. Empty input gives `null`.
 */
export function normalizeSkill(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }

  const token = cleanSkillToken(stripParentheticals(raw));
  if (token.length === 0) {
    return null;
  }

  const known = SKILL_LOOKUP.get(token);
  if (known !== undefined) {
    return known;
  }

  // Try again without dots so "node.js" style input still resolves.
  const withoutDots = token.replace(/\./g, '');
  const knownWithoutDots = SKILL_LOOKUP.get(withoutDots);
  if (knownWithoutDots !== undefined) {
    return knownWithoutDots;
  }

  return token.replace(/\s/g, '');
}

/**
 * Normalizes a comma-separated string or a list of skills.
 * Trims, lowercases, drops empties and removes duplicates (first wins).
 */
export function normalizeSkills(input: string | readonly string[] | null | undefined): string[] {
  if (input === null || input === undefined) {
    return [];
  }

  const parts = typeof input === 'string' ? input.split(',') : input;
  const result: string[] = [];
  const seen = new Set<string>();

  for (const part of parts) {
    const tag = normalizeSkill(part);
    if (tag === null || seen.has(tag)) {
      continue;
    }
    seen.add(tag);
    result.push(tag);
  }

  return result;
}

// ---------------------------------------------------------------------------
// Indian city aliases
// ---------------------------------------------------------------------------

/** Sentinel used by onboarding when a user accepts any city in India. */
export const ANY_INDIA_CITY = 'Any India City';
/** Canonical label for fully remote work. */
export const REMOTE_CITY = 'Remote';

/** Canonical city -> accepted spellings/short forms. */
export const CITY_ALIASES: Readonly<Record<string, readonly string[]>> = {
  Bengaluru: ['bengaluru', 'bangalore', 'blr', 'bengalooru', 'bengluru'],
  Gurugram: ['gurugram', 'gurgaon', 'ggn'],
  Mumbai: ['mumbai', 'bombay', 'bom', 'navi mumbai'],
  Delhi: ['delhi', 'new delhi', 'ncr', 'delhi ncr', 'noida', 'greater noida', 'faridabad', 'ghaziabad'],
  Chennai: ['chennai', 'madras', 'chn'],
  Kolkata: ['kolkata', 'calcutta', 'ccu'],
  Pune: ['pune', 'poona', 'pna'],
  Hyderabad: ['hyderabad', 'hyd', 'secunderabad', 'cyberabad'],
  Ahmedabad: ['ahmedabad', 'amdavad'],
  Jaipur: ['jaipur'],
  Kochi: ['kochi', 'cochin', 'ernakulam'],
  Coimbatore: ['coimbatore', 'cbe', 'kovai'],
  Indore: ['indore'],
  Chandigarh: ['chandigarh', 'mohali', 'panchkula'],
  Thiruvananthapuram: ['thiruvananthapuram', 'trivandrum'],
  Mysuru: ['mysuru', 'mysore'],
  Visakhapatnam: ['visakhapatnam', 'vizag'],
  Bhubaneswar: ['bhubaneswar', 'bhubaneshwar'],
  Nagpur: ['nagpur'],
  Surat: ['surat'],
  Lucknow: ['lucknow'],
  Dehradun: ['dehradun'],
  [REMOTE_CITY]: ['remote', 'work from home', 'wfh', 'anywhere', 'fully remote', 'remote (india)'],
  [ANY_INDIA_CITY]: ['any india city', 'anywhere in india', 'pan india', 'all india', 'india'],
};

const CITY_LOOKUP: ReadonlyMap<string, string> = (() => {
  const map = new Map<string, string>();
  for (const [canonical, aliases] of Object.entries(CITY_ALIASES)) {
    map.set(normalizeKey(canonical), canonical);
    for (const alias of aliases) {
      map.set(normalizeKey(alias), canonical);
    }
  }
  return map;
})();

function titleCase(value: string): string {
  return value
    .split(' ')
    .map((word) => (word.length === 0 ? word : word[0]!.toUpperCase() + word.slice(1)))
    .join(' ');
}

/**
 * Normalizes one city to its canonical label.
 * Unknown cities are returned in Title Case so they stay comparable.
 */
export function normalizeCity(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }

  const key = normalizeKey(raw.replace(/[.,]/g, ' ')).replace(/\s+/g, ' ').trim();
  if (key.length === 0) {
    return null;
  }

  const known = CITY_LOOKUP.get(key);
  if (known !== undefined) {
    return known;
  }

  return titleCase(key);
}

/** Normalizes a city list, removes duplicates and drops empties. */
export function normalizeCities(input: string | readonly string[] | null | undefined): string[] {
  if (input === null || input === undefined) {
    return [];
  }

  const parts = typeof input === 'string' ? input.split(',') : input;
  const result: string[] = [];
  const seen = new Set<string>();

  for (const part of parts) {
    const city = normalizeCity(part);
    if (city === null) {
      continue;
    }
    const dedupeKey = city.toLowerCase();
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);
    result.push(city);
  }

  return result;
}

export function isRemoteCity(city: string): boolean {
  return normalizeCity(city) === REMOTE_CITY;
}

const INDIAN_CITIES = new Set(
  Object.keys(CITY_ALIASES).filter((city) => city !== REMOTE_CITY && city !== ANY_INDIA_CITY),
);

/** True when a city resolves to a known Indian city (Remote and India-wide are not cities). */
export function isIndianCity(city: string | null | undefined): boolean {
  const canonical = normalizeCity(city ?? null);
  return canonical !== null && INDIAN_CITIES.has(canonical);
}

function escapeCityRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const INDIAN_CITY_PATTERNS: readonly { city: string; pattern: RegExp }[] = Object.entries(
  CITY_ALIASES,
)
  .filter(([city]) => city !== REMOTE_CITY && city !== ANY_INDIA_CITY)
  .flatMap(([city, aliases]) =>
    [...new Set([city, ...aliases])].map((alias) => ({
      city,
      pattern: new RegExp(`(?<![a-z0-9])${escapeCityRegExp(alias.toLowerCase())}(?![a-z0-9])`, 'i'),
    })),
  );

/**
 * Finds Indian city names inside free text such as `"Hybrid - Pune"` or
 * `"Bengaluru / Hyderabad"`, in the order they appear.
 */
export function findIndianCities(text: string | null | undefined): string[] {
  const haystack = (text ?? '').toLowerCase();
  if (haystack.length === 0) {
    return [];
  }

  const hits: { city: string; index: number }[] = [];
  for (const { city, pattern } of INDIAN_CITY_PATTERNS) {
    const match = pattern.exec(haystack);
    if (match !== null) {
      hits.push({ city, index: match.index });
    }
  }

  hits.sort((a, b) => a.index - b.index || a.city.localeCompare(b.city));

  const result: string[] = [];
  for (const hit of hits) {
    if (!result.includes(hit.city)) {
      result.push(hit.city);
    }
  }
  return result;
}
