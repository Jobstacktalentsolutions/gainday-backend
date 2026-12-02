import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateJobDto } from './create-job.dto';

const validJob = {
  title: 'Frontend Engineer',
  role: 'Engineering',
  seniority: 'Senior',
  location: 'London, UK',
  employmentType: 'Full-time',
  description: 'A'.repeat(60),
};

async function errorsFor(overrides: Record<string, unknown>) {
  const dto = plainToInstance(CreateJobDto, { ...validJob, ...overrides });
  const errors = await validate(dto);
  return errors.map((error) => error.property);
}

describe('CreateJobDto meaningful text rule', () => {
  it('accepts a valid job', async () => {
    expect(await errorsFor({})).toEqual([]);
  });

  it.each(['location', 'title', 'role', 'seniority', 'employmentType'])(
    'rejects punctuation-only %s',
    async (field) => {
      expect(await errorsFor({ [field]: '...' })).toContain(field);
    },
  );

  it('rejects whitespace-only location because it is trimmed to empty', async () => {
    expect(await errorsFor({ location: '   ' })).toContain('location');
  });

  it('rejects a punctuation-only description even when it meets the length', async () => {
    expect(await errorsFor({ description: '!'.repeat(60) })).toContain('description');
  });

  it('rejects punctuation-only skills', async () => {
    expect(await errorsFor({ skills: ['Excel', '.'] })).toContain('skills');
  });
});
