import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { RunnableLambda } from '@langchain/core/runnables';
import { checkRelevance } from '../../critic/relevance-check';
import { InterfaceType } from '../../roles/interface-type';
import { GeneratedTaskCandidate } from '../../roles/role-module.interface';
import { SENIORITY } from '../../../../common/seniority';

const scenario = 'Always\n reassure the customer first.';
const candidate: GeneratedTaskCandidate = {
  taskType: 'DRAFTED_COMMUNICATION',
  taskContent: {
    title: 'A customer reply',
    scenarioDescription: scenario,
    questionPrompt: 'Write a reply.',
    interfaceType: InterfaceType.TEXT_AREA,
    interfacePayload: { placeholder: 'Write here' },
    businessProblemDerived: false,
  },
};

function checkQuote(quote: string) {
  const model = {
    withStructuredOutput: () =>
      RunnableLambda.from(async () => ({
        relevant: true,
        reasons: [],
        tipSentences: [quote],
        presentationProblems: [],
      })),
  } as unknown as BaseChatModel;
  return checkRelevance(model, candidate, {
    category: 'Sales',
    intent: 'Write a customer reply',
    problem: null,
    seniority: SENIORITY.ENTRY,
  });
}

describe('critic quoted candidate tips', () => {
  it('retains an exact quote from visible text', async () => {
    expect((await checkQuote(scenario)).tipSentences).toEqual([scenario]);
  });

  it('retains a quoted sentence when whitespace formatting differs', async () => {
    const quote = 'Always reassure the customer first.';
    expect((await checkQuote(quote)).tipSentences).toEqual([quote]);
  });

  it('rejects commentary that only matches after replacing the letter s', async () => {
    const quote = 'Alway \n rea ure the cu tomer fir t.';
    expect((await checkQuote(quote)).tipSentences).toEqual([]);
  });
});
