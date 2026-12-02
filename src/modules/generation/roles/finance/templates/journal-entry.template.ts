import { z } from 'zod';
import { defineTaskSpec, requireUnique, requireValid } from '../../task-spec';
import {
  assertCurrency,
  CENT_TOLERANCE,
  formatAmount,
} from '../finance-format';

export const CASH_ACCOUNT = 'Cash at bank';
export const PPE_ACCOUNT = 'Property, plant and equipment';
export const OPERATING_EXPENSE_ACCOUNT = 'Operating expenses';
export const JOURNAL_TREATMENT = {
  CAPITALISE: 'CAPITALISE',
  EXPENSE: 'EXPENSE',
  AMBIGUOUS: 'AMBIGUOUS',
} as const;

const dataSchema = z.object({
  currency: z.string().describe('ISO 4217 currency code, e.g. "USD".'),
  transactions: z
    .array(
      z.object({
        description: z
          .string()
          .describe(
            'Short transaction name, unique within the task. All transactions have already been paid from Cash at bank.',
          ),
        amount: z.number().positive(),
        treatment: z
          .enum([
            JOURNAL_TREATMENT.CAPITALISE,
            JOURNAL_TREATMENT.EXPENSE,
            JOURNAL_TREATMENT.AMBIGUOUS,
          ])
          .describe(
            `CAPITALISE: creates a long-lived tangible asset posted to ${PPE_ACCOUNT}. EXPENSE: a current-period running cost posted to ${OPERATING_EXPENSE_ACCOUNT}. AMBIGUOUS: a debatable capital-versus-expense case justified only in writing, not a journal entry. Use exactly one AMBIGUOUS transaction.`,
          ),
      }),
    )
    .min(3)
    .max(5),
});

// Capex vs opex with the journal entry (finance doc Section 2.2). Clear-cut transactions are graded
// against one fixed entry each; the single ambiguous one is graded on its written justification.
export const journalEntrySpec = defineTaskSpec(dataSchema, (data) => {
  assertCurrency(data.currency);
  requireUnique(
    data.transactions.map((t) => t.description),
    'transaction descriptions',
  );
  const ambiguousCount = data.transactions.filter(
    (t) => t.treatment === JOURNAL_TREATMENT.AMBIGUOUS,
  ).length;
  requireValid(
    ambiguousCount === 1,
    'exactly one transaction must be AMBIGUOUS',
  );

  const entries = data.transactions
    .filter((t) => t.treatment !== JOURNAL_TREATMENT.AMBIGUOUS)
    .map((t) => {
      const expenseAccount =
        t.treatment === JOURNAL_TREATMENT.CAPITALISE
          ? PPE_ACCOUNT
          : OPERATING_EXPENSE_ACCOUNT;
      return {
        reference: t.description,
        lines: [
          { account: expenseAccount, side: 'DEBIT' as const, amount: t.amount },
          { account: CASH_ACCOUNT, side: 'CREDIT' as const, amount: t.amount },
        ],
      };
    });

  return {
    interfacePayload: {
      table: {
        columns: ['Transaction', `Amount (${data.currency})`],
        rows: data.transactions.map((t) => [
          t.description,
          formatAmount(t.amount, data.currency),
        ]),
      },
      placeholder: null,
    },
    objectiveComponent: {
      accounts: [CASH_ACCOUNT, PPE_ACCOUNT, OPERATING_EXPENSE_ACCOUNT],
      entries,
      tolerance: CENT_TOLERANCE,
      unit: data.currency,
    },
  };
});
