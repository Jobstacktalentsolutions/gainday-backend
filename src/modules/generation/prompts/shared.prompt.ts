/** The allowed task types as "- key: description" lines, the list every task-picking prompt shows. */
export function formatAllowedTaskTypes(
  types: ReadonlyArray<{ key: string; description: string }>,
): string {
  return types.map((t) => `- ${t.key}: ${t.description}`).join('\n');
}
