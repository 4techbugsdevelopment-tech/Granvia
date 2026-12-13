export const ACTIVE_INTERVIEW_STATUSES = ['requested', 'pending', 'accepted', 'scheduled'] as const;
export const INTERVIEW_STATUSES = ['pending', 'accepted', 'rejected', 'scheduled', 'cancelled', 'completed'] as const;
export type InterviewStatus = typeof INTERVIEW_STATUSES[number];

export function normalizeInterviewStatus(status: string): InterviewStatus {
  return status === 'requested' ? 'pending' : status as InterviewStatus;
}

const transitions: Record<InterviewStatus, InterviewStatus[]> = {
  pending: ['pending', 'scheduled', 'cancelled'],
  accepted: ['accepted', 'scheduled', 'cancelled'],
  rejected: ['rejected'],
  scheduled: ['scheduled', 'completed', 'cancelled'],
  cancelled: ['cancelled'],
  completed: ['completed'],
};

export function canEmployerTransitionInterview(current: string, next: InterviewStatus) {
  return transitions[normalizeInterviewStatus(current)]?.includes(next) ?? false;
}

export function canAssociateRespondToInterview(current: string, next: 'accepted' | 'rejected') {
  return normalizeInterviewStatus(current) === 'pending' && ['accepted', 'rejected'].includes(next);
}
