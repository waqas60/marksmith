export interface SampleSheet {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  subject: 'linear_equation' | 'quadratic_equation' | 'differentiation' | 'algebra';
  problem: {
    originalText: string;
    normalizedExpression: string;
    variable: string;
    taskType: 'solve' | 'simplify' | 'rearrange' | 'differentiate';
  };
  steps: {
    id: string;
    originalText: string;
    normalizedExpression: string;
    confidence: number;
  }[];
  exampleCorrections: string[];
}

export const SAMPLE_SHEETS: SampleSheet[] = [
  {
    id: 'linear-sign-error',
    title: 'Solve 3(x - 2) = 12',
    subtitle: 'A classic sign mistake when moving -6 across the equals sign.',
    tag: 'Linear equation · 3 steps',
    subject: 'linear_equation',
    problem: {
      originalText: 'Solve 3(x - 2) = 12',
      normalizedExpression: '3*(x-2)=12',
      variable: 'x',
      taskType: 'solve',
    },
    steps: [
      { id: 'step-1', originalText: '3x - 6 = 12', normalizedExpression: '3*x-6=12', confidence: 0.99 },
      { id: 'step-2', originalText: '3x = 12 - 6', normalizedExpression: '3*x=12-6', confidence: 0.98 },
      { id: 'step-3', originalText: 'x = 2', normalizedExpression: 'x=2', confidence: 0.97 },
    ],
    exampleCorrections: ['3x = 12 + 6', '3x = 18', 'x = 6'],
  },
  {
    id: 'distribution-error',
    title: 'Solve 2(x + 5) = 18',
    subtitle: 'Distributing 2 to x while forgetting to multiply the +5.',
    tag: 'Distribution · 3 steps',
    subject: 'linear_equation',
    problem: {
      originalText: 'Solve 2(x + 5) = 18',
      normalizedExpression: '2*(x+5)=18',
      variable: 'x',
      taskType: 'solve',
    },
    steps: [
      { id: 'step-1', originalText: '2x + 5 = 18', normalizedExpression: '2*x+5=18', confidence: 0.98 },
      { id: 'step-2', originalText: '2x = 13', normalizedExpression: '2*x=13', confidence: 0.96 },
      { id: 'step-3', originalText: 'x = 6.5', normalizedExpression: 'x=6.5', confidence: 0.95 },
    ],
    exampleCorrections: ['2x + 10 = 18', '2x = 8', 'x = 4'],
  },
  {
    id: 'power-rule-diff',
    title: 'Differentiate 3x² + 5x - 7',
    subtitle: 'Checking the power rule and what happens to a constant.',
    tag: 'Differentiation · 1 step',
    subject: 'differentiation',
    problem: {
      originalText: 'Differentiate 3x^2 + 5x - 7 with respect to x',
      normalizedExpression: '3*x^2+5*x-7',
      variable: 'x',
      taskType: 'differentiate',
    },
    steps: [
      { id: 'step-1', originalText: "f'(x) = 6x + 5 - 7", normalizedExpression: '6*x+5-7', confidence: 0.97 },
    ],
    exampleCorrections: ['6x + 5'],
  },
];
