-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ONBOARDING', 'ACTIVE', 'PAUSED_USER', 'PAUSED_BLOCKED');

-- CreateEnum
CREATE TYPE "OpportunityType" AS ENUM ('INTERNSHIP', 'FULL_TIME', 'PART_TIME', 'CONTRACT');

-- CreateEnum
CREATE TYPE "WorkMode" AS ENUM ('REMOTE', 'HYBRID', 'ONSITE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "ExperienceLevel" AS ENUM ('INTERN', 'FRESHER_0_1', 'JUNIOR_1_3', 'MID_3_PLUS');

-- CreateEnum
CREATE TYPE "MatchAction" AS ENUM ('UNSEEN', 'DELIVERED', 'SAVED', 'APPLIED', 'DISMISSED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "telegramId" BIGINT NOT NULL,
    "chatId" BIGINT NOT NULL,
    "firstName" TEXT,
    "username" TEXT,
    "status" "UserStatus" NOT NULL DEFAULT 'ONBOARDING',
    "onboardingStep" TEXT DEFAULT 'STATUS',
    "careerStage" TEXT,
    "opportunityTypes" "OpportunityType"[],
    "preferredRoles" TEXT[],
    "skills" TEXT[],
    "workModes" "WorkMode"[],
    "preferredCities" TEXT[],
    "experienceLevel" "ExperienceLevel",
    "digestHourIst" INTEGER NOT NULL DEFAULT 9,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "lastActiveAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Opportunity" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceJobId" TEXT NOT NULL,
    "dedupeHash" TEXT NOT NULL,
    "applyUrl" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "companyName" TEXT NOT NULL,
    "companySlug" TEXT NOT NULL,
    "opportunityType" "OpportunityType" NOT NULL,
    "roleCategory" TEXT NOT NULL,
    "experienceLevel" "ExperienceLevel" NOT NULL,
    "workMode" "WorkMode" NOT NULL,
    "locations" TEXT[],
    "isIndiaEligible" BOOLEAN NOT NULL DEFAULT true,
    "skills" TEXT[],
    "minYearsExp" INTEGER,
    "maxYearsExp" INTEGER,
    "compensationText" TEXT,
    "postedAt" TIMESTAMP(3),
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastVerifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Opportunity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserOpportunityMatch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "matchReasons" TEXT[],
    "action" "MatchAction" NOT NULL DEFAULT 'UNSEEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMP(3),
    "actionUpdatedAt" TIMESTAMP(3),

    CONSTRAINT "UserOpportunityMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SourceSyncState" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "boardIdentifier" TEXT NOT NULL,
    "lastSyncedAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "SourceSyncState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_telegramId_key" ON "User"("telegramId");

-- CreateIndex
CREATE UNIQUE INDEX "User_chatId_key" ON "User"("chatId");

-- CreateIndex
CREATE INDEX "User_status_digestHourIst_idx" ON "User"("status", "digestHourIst");

-- CreateIndex
CREATE UNIQUE INDEX "Opportunity_dedupeHash_key" ON "Opportunity"("dedupeHash");

-- CreateIndex
CREATE INDEX "Opportunity_isActive_opportunityType_roleCategory_idx" ON "Opportunity"("isActive", "opportunityType", "roleCategory");

-- CreateIndex
CREATE INDEX "Opportunity_discoveredAt_idx" ON "Opportunity"("discoveredAt");

-- CreateIndex
CREATE INDEX "Opportunity_skills_idx" ON "Opportunity" USING GIN ("skills");

-- CreateIndex
CREATE UNIQUE INDEX "Opportunity_source_sourceJobId_key" ON "Opportunity"("source", "sourceJobId");

-- CreateIndex
CREATE INDEX "UserOpportunityMatch_userId_action_score_idx" ON "UserOpportunityMatch"("userId", "action", "score" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "UserOpportunityMatch_userId_opportunityId_key" ON "UserOpportunityMatch"("userId", "opportunityId");

-- CreateIndex
CREATE UNIQUE INDEX "SourceSyncState_source_boardIdentifier_key" ON "SourceSyncState"("source", "boardIdentifier");

-- AddForeignKey
ALTER TABLE "UserOpportunityMatch" ADD CONSTRAINT "UserOpportunityMatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserOpportunityMatch" ADD CONSTRAINT "UserOpportunityMatch_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
