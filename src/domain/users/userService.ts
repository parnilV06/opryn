import type {
  ExperienceLevel,
  OpportunityType,
  Prisma,
  User,
  UserStatus,
  WorkMode,
} from '@prisma/client';
import { prisma } from '../../db/client.js';

/**
 * User profile service (docs/SPECS.MD §3).
 *
 * Bot handlers call this module for all `User` reads and writes. Writes return
 * the raw Prisma row; conversations must use `toUserProfile` because a Prisma
 * `User` holds `BigInt` ids, which cannot be stored in a bot session.
 */

export interface TelegramIdentity {
  telegramId: bigint;
  chatId: bigint;
  firstName?: string | null;
  username?: string | null;
}

/** Plain, JSON-safe view of a user used by conversations and summaries. */
export interface UserProfile {
  status: UserStatus;
  onboardingStep: string | null;
  careerStage: string | null;
  experienceLevel: ExperienceLevel | null;
  opportunityTypes: OpportunityType[];
  preferredRoles: string[];
  skills: string[];
  workModes: WorkMode[];
  preferredCities: string[];
  digestHourIst: number;
}

type ProfileFields = Pick<User, keyof UserProfile>;

export interface UserPreferencesPatch {
  careerStage?: string | null;
  experienceLevel?: ExperienceLevel | null;
  opportunityTypes?: OpportunityType[];
  preferredRoles?: string[];
  skills?: string[];
  workModes?: WorkMode[];
  preferredCities?: string[];
  digestHourIst?: number;
  onboardingStep?: string | null;
  status?: UserStatus;
}

export function toUserProfile(user: ProfileFields): UserProfile {
  return {
    status: user.status,
    onboardingStep: user.onboardingStep,
    careerStage: user.careerStage,
    experienceLevel: user.experienceLevel,
    opportunityTypes: [...user.opportunityTypes],
    preferredRoles: [...user.preferredRoles],
    skills: [...user.skills],
    workModes: [...user.workModes],
    preferredCities: [...user.preferredCities],
    digestHourIst: user.digestHourIst,
  };
}

export function findUserByTelegramId(telegramId: bigint): Promise<User | null> {
  return prisma.user.findUnique({ where: { telegramId } });
}

/** Creates the user on first contact, or refreshes chat id and names. */
export async function getOrCreateUser(identity: TelegramIdentity): Promise<User> {
  const now = new Date();

  return prisma.user.upsert({
    where: { telegramId: identity.telegramId },
    create: {
      telegramId: identity.telegramId,
      chatId: identity.chatId,
      firstName: identity.firstName ?? null,
      username: identity.username ?? null,
      lastActiveAt: now,
    },
    update: {
      chatId: identity.chatId,
      lastActiveAt: now,
      ...(identity.firstName !== undefined ? { firstName: identity.firstName } : {}),
      ...(identity.username !== undefined ? { username: identity.username } : {}),
    },
  });
}

/** Updates only the given preference fields and marks the user active. */
export async function updatePreferences(
  telegramId: bigint,
  patch: UserPreferencesPatch,
): Promise<User> {
  const data: Prisma.UserUpdateInput = { lastActiveAt: new Date() };

  if (patch.careerStage !== undefined) {
    data.careerStage = patch.careerStage;
  }
  if (patch.experienceLevel !== undefined) {
    data.experienceLevel = patch.experienceLevel;
  }
  if (patch.opportunityTypes !== undefined) {
    data.opportunityTypes = patch.opportunityTypes;
  }
  if (patch.preferredRoles !== undefined) {
    data.preferredRoles = patch.preferredRoles;
  }
  if (patch.skills !== undefined) {
    data.skills = patch.skills;
  }
  if (patch.workModes !== undefined) {
    data.workModes = patch.workModes;
  }
  if (patch.preferredCities !== undefined) {
    data.preferredCities = patch.preferredCities;
  }
  if (patch.digestHourIst !== undefined) {
    data.digestHourIst = patch.digestHourIst;
  }
  if (patch.onboardingStep !== undefined) {
    data.onboardingStep = patch.onboardingStep;
  }
  if (patch.status !== undefined) {
    data.status = patch.status;
  }

  return prisma.user.update({ where: { telegramId }, data });
}

export function updateOnboardingStep(
  telegramId: bigint,
  onboardingStep: string | null,
): Promise<User> {
  return updatePreferences(telegramId, { onboardingStep });
}

export function setUserStatus(telegramId: bigint, status: UserStatus): Promise<User> {
  return updatePreferences(telegramId, { status });
}

/**
 * Chunk 6.4 — Telegram said `403 Forbidden` for this user, so stop sending.
 * Idempotent: an already blocked user is left as is. Returns `true` on change.
 */
export async function markUserBlocked(userId: string): Promise<boolean> {
  const result = await prisma.user.updateMany({
    where: { id: userId, status: { not: 'PAUSED_BLOCKED' } },
    data: { status: 'PAUSED_BLOCKED' },
  });

  return result.count > 0;
}

/**
 * Flips `ACTIVE` to `PAUSED_USER` and any paused state back to `ACTIVE`.
 * `ONBOARDING` users are left unchanged.
 */
export async function togglePauseStatus(telegramId: bigint): Promise<User | null> {
  const user = await findUserByTelegramId(telegramId);
  if (user === null) {
    return null;
  }

  if (user.status === 'ONBOARDING') {
    return user;
  }

  const nextStatus: UserStatus = user.status === 'ACTIVE' ? 'PAUSED_USER' : 'ACTIVE';
  return setUserStatus(telegramId, nextStatus);
}

/** Hard-deletes the user; Prisma cascades to `UserOpportunityMatch` rows. */
export async function deleteUserByTelegramId(telegramId: bigint): Promise<boolean> {
  const result = await prisma.user.deleteMany({ where: { telegramId } });
  return result.count > 0;
}

export async function touchLastActive(telegramId: bigint): Promise<void> {
  await prisma.user.update({ where: { telegramId }, data: { lastActiveAt: new Date() } });
}
