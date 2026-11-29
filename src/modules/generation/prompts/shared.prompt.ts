/** The allowed task types as "- key: description" lines, the list every task-picking prompt shows. */
export function formatAllowedTaskTypes(
  types: ReadonlyArray<{ key: string; description: string; planningHint?: string }>,
): string {
  return types
    .map((t) => `- ${t.key}: ${t.description}${t.planningHint ? ` Choose it when ${t.planningHint}.` : ''}`)
    .join('\n');
}
