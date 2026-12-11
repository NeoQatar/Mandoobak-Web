export type EngagementStage = 'Planning' | 'In Progress' | 'Review' | 'Final Sign-off' | 'On Hold' | 'Closed';

const stageStyle: Record<EngagementStage, { backgroundColor: string; color: string; borderColor: string; accentColor: string }> = {
  Planning: { backgroundColor: '#eff6ff', color: '#1d4ed8', borderColor: '#bfdbfe', accentColor: '#3b82f6' },
  'In Progress': { backgroundColor: '#e0f2fe', color: '#0369a1', borderColor: '#bae6fd', accentColor: '#0284c7' },
  Review: { backgroundColor: '#f3e8ff', color: '#7e22ce', borderColor: '#e9d5ff', accentColor: '#9333ea' },
  'Final Sign-off': { backgroundColor: '#dcfce7', color: '#15803d', borderColor: '#bbf7d0', accentColor: '#16a34a' },
  'On Hold': { backgroundColor: '#fff7ed', color: '#c2410c', borderColor: '#fed7aa', accentColor: '#f97316' },
  Closed: { backgroundColor: '#f1f5f9', color: '#475569', borderColor: '#cbd5e1', accentColor: '#64748b' },
};

export function engagementStageStyle(status: string) {
  return stageStyle[status as EngagementStage] || stageStyle.Planning;
}

export function taskStageStyle(status: string) {
  const stage: EngagementStage = status === 'In Progress' ? 'In Progress'
    : status === 'In Review' ? 'Review'
      : status === 'Resolved' ? 'Final Sign-off'
        : 'Planning';
  return stageStyle[stage];
}
