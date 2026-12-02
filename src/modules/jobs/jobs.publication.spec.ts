import { ConflictException } from '@nestjs/common';
import type { DrizzleDb } from '../../db/client';
import { generationConfig } from '../../config/ai.config';
import { JobStatus, type SimulationTask } from '../../db/schema';
import { InterfaceType } from '../generation/roles/interface-type';
import { JobsService } from './jobs.service';
import type { JobBoardCacheService } from './job-board/job-board-cache.service';
import type { NotificationsService } from '../notifications/notifications.service';

function setup(taskCount: number | null) {
  const tasks: SimulationTask[] = Array.from(
    { length: taskCount ?? 0 },
    (_, index) => ({
      id: `task-${index}`,
      questionBankId: null,
      taskType: 'DRAFTED_COMMUNICATION',
      category: 'Sales',
      title: 'Customer reply',
      scenarioDescription: 'A customer asks when an order arrives.',
      questionPrompt: 'Write a reply.',
      businessProblemDerived: false,
      interfaceType: InterfaceType.TEXT_AREA,
      interfacePayload: { placeholder: 'Write your reply.' },
    }),
  );
  const existing = {
    id: 'job-fixture',
    title: 'Customer service',
    status: JobStatus.DRAFT,
    employer: { user: { email: 'fixture@example.invalid' } },
    simulation: taskCount === null ? null : { tasks },
  };
  const published = { ...existing, status: JobStatus.ACTIVE };
  const update = jest.fn(() => ({
    set: () => ({ where: () => ({ returning: async () => [published] }) }),
  }));
  const db = {
    query: { jobs: { findFirst: jest.fn(async () => existing) } },
    update,
  } as unknown as DrizzleDb;
  const invalidateAll = jest.fn(async () => {});
  const sendJobLiveEmail = jest.fn(async () => {});
  const service = new JobsService(
    db,
    { invalidateAll } as unknown as JobBoardCacheService,
    { sendJobLiveEmail } as unknown as NotificationsService,
  );
  return { service, update, invalidateAll, sendJobLiveEmail };
}

describe('job publication', () => {
  it.each([null, 0])(
    'rejects an absent or empty simulation (%s tasks)',
    async (taskCount) => {
      const fixture = setup(taskCount);
      await expect(
        fixture.service.publishJob('job-fixture'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(fixture.update).not.toHaveBeenCalled();
      expect(fixture.invalidateAll).not.toHaveBeenCalled();
      expect(fixture.sendJobLiveEmail).not.toHaveBeenCalled();
    },
  );

  it.each([1, generationConfig.selectedTaskCount])(
    'publishes a simulation the employer kept %s tasks in',
    async (taskCount) => {
      const fixture = setup(taskCount);
      await expect(
        fixture.service.publishJob('job-fixture'),
      ).resolves.toMatchObject({ status: JobStatus.ACTIVE });
      expect(fixture.update).toHaveBeenCalledTimes(1);
      expect(fixture.sendJobLiveEmail).toHaveBeenCalledTimes(1);
    },
  );
});
