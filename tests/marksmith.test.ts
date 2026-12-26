import { describe, expect, it } from 'vitest';
import { markSolution, verifyCorrection } from '../server/math/engine.js';
import { validateExtractionPayload } from '../server/gemini/extractor.js';
import { NeuUrduRealtimeProvider, RuleBasedUrduTutorProvider } from '../server/tutor/provider.js';

describe('Marksmith deterministic mathematics engine', () => {
  it('1. validates a correct algebraic transformation', () => {
    const result = markSolution({
      problem: {
        originalText: 'Solve 3(x - 2) = 12',
        normalizedExpression: '3*(x-2)=12',
      },
      steps: [
        { id: 's1', originalText: '3x - 6 = 12', normalizedExpression: '3*x-6=12', confidence: 0.99 },
        { id: 's2', originalText: '3x = 18', normalizedExpression: '3*x=18', confidence: 0.98 },
        { id: 's3', originalText: 'x = 6', normalizedExpression: 'x=6', confidence: 0.99 },
      ],
    });

    expect(result.steps.map((s) => s.verdict)).toEqual(['correct', 'correct', 'correct']);
    expect(result.summary.incorrectSteps).toBe(0);
    expect(result.summary.verifiedFinalAnswer).toBe('x = 6');
  });

  it('2. catches an incorrect sign transformation and marks later steps dependent', () => {
    const result = markSolution({
      problem: {
        originalText: 'Solve 3(x - 2) = 12',
        normalizedExpression: '3*(x-2)=12',
      },
      steps: [
        { id: 's1', originalText: '3x - 6 = 12', normalizedExpression: '3*x-6=12', confidence: 0.98 },
        { id: 's2', originalText: '3x = 12 - 6', normalizedExpression: '3*x=12-6', confidence: 0.97 },
        { id: 's3', originalText: 'x = 2', normalizedExpression: 'x=2', confidence: 0.96 },
      ],
    });

    expect(result.steps[0].verdict).toBe('correct');
    expect(result.steps[1].verdict).toBe('incorrect');
    expect(result.steps[1].errorType).toBe('sign_error');
    expect(result.steps[1].isFirstError).toBe(true);
    expect(result.steps[2].verdict).toBe('dependent');
    expect(result.steps[2].dependentOnStepId).toBe('s2');
  });

  it('3. catches incorrect distribution across brackets', () => {
    const result = markSolution({
      problem: {
        originalText: 'Solve 2(x + 5) = 18',
        normalizedExpression: '2*(x+5)=18',
      },
      steps: [
        { id: 's1', originalText: '2x + 5 = 18', normalizedExpression: '2*x+5=18', confidence: 0.98 },
        { id: 's2', originalText: '2x = 13', normalizedExpression: '2*x=13', confidence: 0.96 },
      ],
    });

    expect(result.steps[0].verdict).toBe('incorrect');
    expect(result.steps[0].errorType).toBe('distribution_error');
    expect(result.steps[1].verdict).toBe('dependent');
  });

  it('4. catches invalid cancellation in algebraic simplification', () => {
    const result = markSolution({
      problem: {
        originalText: 'Simplify (x + 2)/2',
        normalizedExpression: '(x+2)/2',
        taskType: 'simplify',
      },
      steps: [
        { id: 's1', originalText: 'x + 2', normalizedExpression: 'x+2', confidence: 0.97 },
      ],
    });

    expect(result.steps[0].verdict).toBe('incorrect');
    expect(result.steps[0].errorType).toBe('cancellation_error');
  });

  it('5. validates correct differentiation using the power and sum rules', () => {
    const result = markSolution({
      problem: {
        originalText: 'Differentiate 3x^2 + 5x - 7 with respect to x',
        normalizedExpression: '3*x^2+5*x-7',
        taskType: 'differentiate',
      },
      steps: [
        { id: 's1', originalText: "f'(x) = 6x + 5", normalizedExpression: '6*x+5', confidence: 0.98 },
      ],
    });

    expect(result.steps[0].verdict).toBe('correct');
    expect(result.summary.incorrectSteps).toBe(0);
  });

  it('6. catches incorrect differentiation (keeping constant term)', () => {
    const result = markSolution({
      problem: {
        originalText: 'Differentiate 3x^2 + 5x - 7 with respect to x',
        normalizedExpression: '3*x^2+5*x-7',
        taskType: 'differentiate',
      },
      steps: [
        { id: 's1', originalText: "f'(x) = 6x + 5 - 7", normalizedExpression: '6*x+5-7', confidence: 0.97 },
      ],
    });

    expect(result.steps[0].verdict).toBe('incorrect');
    expect(result.steps[0].errorType).toBe('differentiation_rule_error');
  });

  it('7. flags ambiguous transcription as uncertain instead of grading confidently', () => {
    const result = markSolution({
      problem: {
        originalText: 'Solve 3(x - 2) = 12',
        normalizedExpression: '3*(x-2)=12',
      },
      steps: [
        { id: 's1', originalText: '3x - 6 = 12', normalizedExpression: '3*x-6=12', confidence: 0.55 },
      ],
    });

    expect(result.steps[0].verdict).toBe('uncertain');
    expect(result.steps[0].needsReview).toBe(true);
    expect(result.summary.uncertainSteps).toBe(1);
    expect(result.summary.incorrectSteps).toBe(0);
  });

  it('8. rejects malformed AI extraction payloads via Zod validation', () => {
    expect(() =>
      validateExtractionPayload(JSON.stringify({ wrong: 'shape' }))
    ).toThrow(/Invalid AI response payload/);

    const valid = validateExtractionPayload(
      JSON.stringify({
        problem: { originalText: 'Solve x + 2 = 5', normalizedExpression: 'x+2=5' },
        steps: [
          {
            id: 'step-1',
            originalText: 'x = 3',
            normalizedExpression: 'x=3',
            confidence: 0.95,
            boundingBox: { x: 0.1, y: 0.2, width: 0.5, height: 0.08 },
          },
        ],
        subject: 'linear_equation',
        needsStudentReview: false,
      })
    );
    expect(valid.steps[0].originalText).toBe('x = 3');
  });

  it('9. verifies student correction deterministically', () => {
    const wrong = verifyCorrection({
      problem: { originalText: 'Solve 3(x - 2) = 12', normalizedExpression: '3*(x-2)=12' },
      previousVerifiedExpression: '3*x-6=12',
      originalIncorrectExpression: '3*x=12-6',
      proposedExpression: '3x = 6',
    });
    expect(wrong.isCorrect).toBe(false);

    const right = verifyCorrection({
      problem: { originalText: 'Solve 3(x - 2) = 12', normalizedExpression: '3*(x-2)=12' },
      previousVerifiedExpression: '3*x-6=12',
      originalIncorrectExpression: '3*x=12-6',
      proposedExpression: '3x = 12 + 6',
    });
    expect(right.isCorrect).toBe(true);
    expect(right.isFinalSolution).toBe(false);

    const finalStep = verifyCorrection({
      problem: { originalText: 'Solve 3(x - 2) = 12', normalizedExpression: '3*(x-2)=12' },
      previousVerifiedExpression: '3x = 12 + 6',
      originalIncorrectExpression: 'x=2',
      proposedExpression: 'x = 6',
    });
    expect(finalStep.isCorrect).toBe(true);
    expect(finalStep.isFinalSolution).toBe(true);
  });

  it('10. enforces consent and honest unavailable voice fallback in UrduTutorProvider', async () => {
    const provider = new NeuUrduRealtimeProvider(new RuleBasedUrduTutorProvider());
    const ctx = {
      problemText: 'Solve 3(x - 2) = 12',
      verifiedSteps: ['3x - 6 = 12'],
      incorrectStep: '3x = 12 - 6',
      mathematicalRule: 'Transposition / Inverse Operation Rule',
      correctionDirection: 'Add 6 to both sides.',
      errorType: 'sign_error',
    };

    const needsConsent = await provider.startSession(ctx, false, 'voice');
    expect(needsConsent.status).toBe('consent_required');

    const voiceUnavailable = await provider.startSession(ctx, true, 'voice');
    expect(voiceUnavailable.status).toBe('unavailable');
    expect(voiceUnavailable.voiceAvailable).toBe(false);
    expect(voiceUnavailable.openingPromptUrdu.length).toBeGreaterThan(10);

    const textSession = await provider.startSession(ctx, false, 'text');
    expect(textSession.status).toBe('ready');

    const hint = await provider.generateHint(ctx, 'Give me the answer', 1);
    expect(hint.remindsNoFinalAnswer).toBe(true);
    expect(hint.replyUrdu.length).toBeGreaterThan(10);
  });
});
