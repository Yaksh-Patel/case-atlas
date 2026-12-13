import type { Step } from '#lib/progress/types.ts';

export const STEP_LABEL: Record<Step, string> = {
	brief: 'Brief',
	investigate: 'Investigate',
	answer: 'Answer',
	review: 'Review'
};
