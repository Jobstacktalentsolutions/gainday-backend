import { InterfaceType, SAVED_INTERFACE_SCHEMAS } from '../../roles/interface-type';
import { TASK_TEXT_LIMITS } from '../../task-text-rules';

const tableOfWidth = (width: number) => ({
  columns: Array.from({ length: width }, (_, i) => `Column ${i + 1}`),
  rows: [Array.from({ length: width }, () => 'x')],
});

describe('table column limit', () => {
  it.each([InterfaceType.TABLE_VIEW_RESPONSE_PANEL, InterfaceType.TABLE_VIEW_WITH_CHART])(
    '%s accepts the widest allowed table and rejects one column more',
    (interfaceType) => {
      const payload = (width: number) => ({
        interfaceType,
        table: tableOfWidth(width),
        chart: { type: 'bar', categories: ['a'], series: [{ name: 'S', values: [1] }] },
        placeholder: null,
        wordLimit: null,
      });
      const schema = SAVED_INTERFACE_SCHEMAS[interfaceType];
      expect(schema.safeParse(payload(TASK_TEXT_LIMITS.maxTableColumns)).success).toBe(true);
      expect(schema.safeParse(payload(TASK_TEXT_LIMITS.maxTableColumns + 1)).success).toBe(false);
    },
  );
});
