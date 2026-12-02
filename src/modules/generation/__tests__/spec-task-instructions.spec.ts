import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { RunnableLambda } from '@langchain/core/runnables';
import { SENIORITY } from '../../../common/seniority';
import {
  generateTaskContent,
  reviseTaskContent,
} from '../task-content-generator';
import {
  CustomerServiceRoleModule,
  CustomerServiceTaskType,
} from '../roles/customer-service/customer-service.role-module';
import { DIAGNOSTIC_QUESTION_PROMPT } from '../roles/customer-service/templates/diagnostic-questions.template';

const writtenQuestion =
  'Write a message asking the customer for the selected details.';
const output = {
  title: 'A missing delivery',
  expectedDurationMinutes: 7,
  wordLimit: { min: 30, max: 80 },
  scenarioDescription:
    'A customer says a delivery has not arrived. Find out what happened.',
  questionPrompt: writtenQuestion,
  businessProblemDerived: false,
  data: {
    customerName: 'Sam',
    product: 'Delivery',
    symptomReport: 'My order has not arrived.',
    causes: [
      { label: 'Delayed' },
      { label: 'Wrong address' },
      { label: 'Left with neighbour' },
    ],
    questions: [
      {
        text: 'Has the expected arrival date passed?',
        answers: ['No', 'Yes', 'Yes'],
      },
      {
        text: 'Does your order show the right address?',
        answers: ['Yes', 'No', 'Yes'],
      },
      { text: 'Would you like help?', answers: ['Yes', 'Yes', 'Yes'] },
      { text: 'Is this about a delivery?', answers: ['Yes', 'Yes', 'Yes'] },
      { text: 'Did you contact us today?', answers: ['Yes', 'Yes', 'Yes'] },
    ],
  },
  openEndedComponent: {
    recipient: 'Sam',
    goal: 'Ask for the selected details.',
  },
};

const model = {
  withStructuredOutput: () => RunnableLambda.from(async () => output),
} as unknown as BaseChatModel;

const context = {
  model,
  roleModule: CustomerServiceRoleModule,
  category: 'Customer Service',
  intent: 'Diagnose a delivery problem',
  problem: null,
  seniority: SENIORITY.JUNIOR,
};

describe('spec-backed diagnostic task instructions', () => {
  it('keeps the code-owned question over the model wording after generation and repair', async () => {
    const generated = await generateTaskContent({
      ...context,
      taskType: CustomerServiceTaskType.DIAGNOSTIC_QUESTIONS,
      briefDescription: 'Choose questions that distinguish delivery problems.',
    });
    const repaired = await reviseTaskContent({
      ...context,
      existingTask: generated,
      revisionNotes: ['Keep the customer message concise.'],
    });

    for (const task of [generated, repaired]) {
      expect(task.questionPrompt).toBe(DIAGNOSTIC_QUESTION_PROMPT);
      expect(task.objectiveComponent).toMatchObject({ selectCount: 2 });
      expect(task.objectiveComponent?.options).toHaveLength(5);
      expect(task.openEndedComponent).toEqual(output.openEndedComponent);
    }
  });
});
