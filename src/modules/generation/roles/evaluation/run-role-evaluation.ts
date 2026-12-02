/**
 * Checks role inference against the labelled postings. Calls the same inferRole the pipeline uses, with
 * the chat model the app builds, and reports each posting's result. Sends the postings to the model, so it
 * needs the API key for the configured provider. It writes nothing to the database.
 *
 * Run with: pnpm roles:evaluate
 */
import * as dotenv from 'dotenv';
dotenv.config();

import { ConfigService } from '@nestjs/config';
import { buildAiSettings } from '../../../../config/ai-settings';
import { buildChatModel } from '../../../ai/ai.module';
import { inferRole } from '../role-inference';
import { OTHER_INDUSTRY, SUPPORTED_INDUSTRIES } from '../industries';
import { ROLE_FIXTURES } from './role-fixtures';
import { isCorrect } from './scoring';

async function main(): Promise<void> {
  const config = new ConfigService({ ai: buildAiSettings() });
  const model = buildChatModel(config, 'generationModel', 'ai.generationTemperature');

  let correct = 0;
  for (const fixture of ROLE_FIXTURES) {
    const result = await inferRole(model, {
      jobDescription: fixture.jobDescription,
      requiredSkills: fixture.requiredSkills,
      chosenRole: null,
      // No database here, so the evaluation offers only the supported industries and no existing sub-roles.
      roleOptions: { industries: [...SUPPORTED_INDUSTRIES, OTHER_INDUSTRY] },
    });
    const ok = isCorrect(result.role, fixture.expected);
    if (ok) correct += 1;
    console.log(
      `${ok ? 'PASS' : 'FAIL'}  ${fixture.id.padEnd(32)} expected ${fixture.expected.padEnd(18)} got "${result.role}"`,
    );
    console.log(`      because: ${result.rationale}`);
  }
  console.log(`\n${correct} of ${ROLE_FIXTURES.length} postings classified as expected.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
