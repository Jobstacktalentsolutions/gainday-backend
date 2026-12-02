import { Logger } from '@nestjs/common';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { GenerationContext } from '../graph/generation-context';
import {
  GenerationState,
  GenerationStateUpdate,
} from '../state/generation-state';
import { intentProblemExtractionSchema } from '../schemas/extraction.schema';
import { withGeminiSafeStructuredOutput } from '../../ai/gemini-structured-output.util';
import {
  canonicalCategory,
  needsRoleInference,
  resolveCategory,
  splitCategory,
} from '../roles/category-routing';
import { inferRole } from '../roles/role-inference';
import { loadRoleOptions } from '../roles/role-options';
import { buildIntentProblemPrompt } from '../prompts/extraction.prompt';

const logger = new Logger('GenerationPipeline:extraction');

export function extractionNode(ctx: GenerationContext) {
  return async (state: GenerationState): Promise<GenerationStateUpdate> => {
    logger.log(`Starting extraction for job ${state.jobId}`);

    // An employer role that already names a sub-role is used as saved. Otherwise the shared classifier
    // (see role-inference.ts) picks the sub-role, and resolveCategory keeps the employer's industry.
    const declared = state.declaredRole;
    let category: string;
    if (declared && !needsRoleInference(declared)) {
      category = canonicalCategory(declared);
      logger.log(`Category from employer role: "${category}"`);
    } else {
      // An industry the employer chose fixes the classifier to that one industry, so it only picks the
      // sub-role. Without one, it picks from the full industry list.
      const declaredIndustry = declared ? splitCategory(declared).industry : null;
      const inferred = await inferRole(ctx.generationModel, {
        jobDescription: state.jobDescription,
        requiredSkills: state.requiredSkills,
        chosenRole: declared ?? null,
        roleOptions: declaredIndustry
          ? { industries: [declaredIndustry] }
          : await loadRoleOptions(ctx.db),
      });
      category = resolveCategory(declared, inferred.role);
      logger.log(`Category inferred: "${category}" — ${inferred.rationale}`);
    }

    const roleModule = ctx.roleRegistry.resolve(category);
    logger.log(
      `Resolved role module for "${category}" (${roleModule.allowedTaskPatternTypes.length} allowed task pattern types)`,
    );


    const intentProblemModel = withGeminiSafeStructuredOutput(
      ctx.generationModel,
      intentProblemExtractionSchema,
    );
    const intentProblemResult = await intentProblemModel.invoke([
      new SystemMessage(buildIntentProblemPrompt(category, roleModule.extraction)),
      new HumanMessage(
        JSON.stringify({
          jobDescription: state.jobDescription,
          requiredSkills: state.requiredSkills,
          businessProblemRaw: state.businessProblemRaw ?? null,
          seniority: state.seniority ?? null,
        }),
      ),
    ]);
    logger.log(
      `Intent/problem extracted: intent="${intentProblemResult.intent}", problem=${intentProblemResult.problem ? `"${intentProblemResult.problem}"` : 'null'}`,
    );

    return {
      category: category,
      roleModule,
      intent: intentProblemResult.intent,
      problem: intentProblemResult.problem,
    };
  };
}
