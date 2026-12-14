import type { AssignmentState, LabStatus } from '@ailab/contracts';

/** Words for workflow states, coloured by design/system.ts → statusTone. */
export const ASSIGNMENT_LABEL: Record<AssignmentState, string> = {
  NOT_OPEN: 'Not open',
  TODO: 'To do',
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  RETURNED: 'Returned',
  RELEASED: 'Graded',
  MISSED: 'Missed',
};

/** Lab code once submitted: Code → Code review → Verified. */
export const LAB_LABEL: Record<LabStatus, string> = {
  NOT_STARTED: 'Not started',
  SUBMITTED: 'Submitted',
  IN_REVIEW: 'In code review',
  CORRECTION_REQUESTED: 'Correction required',
  VERIFIED: 'Verified',
};
