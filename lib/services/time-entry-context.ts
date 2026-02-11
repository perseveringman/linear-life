interface IssueLike {
  linearAccount: { userId: string };
  projectId?: string | null;
  project?: { goalMappings?: Array<{ goalId: string }> | null } | null;
}

export function deriveAutoEntryContext(issue: IssueLike) {
  const goalId = issue.project?.goalMappings?.[0]?.goalId || null;
  return {
    userId: issue.linearAccount.userId,
    projectId: issue.projectId || null,
    goalId,
  };
}
