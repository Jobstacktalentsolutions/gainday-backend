-- Custom SQL migration file, put your code below! --
UPDATE "jobs" SET "seniority" = "skill_level" WHERE "seniority" IS NULL AND "skill_level" IS NOT NULL;