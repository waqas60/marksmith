import { describe, expect, it } from 'vitest';
import {
  ACADEMIC_LEVELS,
  ASSESSMENT_TYPES,
  buildProposedRubric,
  SUBJECTS,
} from '../server/academic/catalog.js';
import { evaluateAssessment, evaluateWrittenRevision } from '../server/academic/evaluator.js';
import { validateExtractionPayload } from '../server/gemini/extractor.js';
import { markSolution, verifyCorrection } from '../server/math/engine.js';
import { NeuUrduRealtimeProvider, RuleBasedUrduTutorProvider } from '../server/tutor/provider.js';

describe('Marksmith deterministic mathematics engine', () => {
  it('1. validates a correct algebraic transformation', () => {
    const result = markSolution({
      problem: { originalText: 'Solve 3(x - 2) = 12', normalizedExpression: '3*(x-2)=12' },
      steps: [
        { id: 's1', originalText: '3x - 6 = 12', normalizedExpression: '3*x-6=12', confidence: 0.99 },
        { id: 's2', originalText: '3x = 18', normalizedExpression: '3*x=18', confidence: 0.98 },
        { id: 's3', originalText: 'x = 6', normalizedExpression: 'x=6', confidence: 0.99 },
      ],
    });
    expect(result.steps.map((s) => s.verdict)).toEqual(['correct', 'correct', 'correct']);
    expect(result.summary.verifiedFinalAnswer).toBe('x = 6');
  });

  it('2. catches an incorrect sign transformation and marks later steps dependent', () => {
    const result = markSolution({
      problem: { originalText: 'Solve 3(x - 2) = 12', normalizedExpression: '3*(x-2)=12' },
      steps: [
        { id: 's1', originalText: '3x - 6 = 12', normalizedExpression: '3*x-6=12', confidence: 0.98 },
        { id: 's2', originalText: '3x = 12 - 6', normalizedExpression: '3*x=12-6', confidence: 0.97 },
        { id: 's3', originalText: 'x = 2', normalizedExpression: 'x=2', confidence: 0.96 },
      ],
    });
    expect(result.steps[1].verdict).toBe('incorrect');
    expect(result.steps[1].errorType).toBe('sign_error');
    expect(result.steps[2].verdict).toBe('dependent');
  });

  it('3. catches incorrect distribution and invalid cancellation', () => {
    const dist = markSolution({
      problem: { originalText: 'Solve 2(x + 5) = 18', normalizedExpression: '2*(x+5)=18' },
      steps: [{ id: 's1', originalText: '2x + 5 = 18', normalizedExpression: '2*x+5=18', confidence: 0.98 }],
    });
    expect(dist.steps[0].errorType).toBe('distribution_error');

    const cancel = markSolution({
      problem: { originalText: 'Simplify (x + 2)/2', normalizedExpression: '(x+2)/2', taskType: 'simplify' },
      steps: [{ id: 's1', originalText: 'x + 2', normalizedExpression: 'x+2', confidence: 0.97 }],
    });
    expect(cancel.steps[0].errorType).toBe('cancellation_error');
  });

  it('4. validates and diagnoses differentiation', () => {
    const ok = markSolution({
      problem: { originalText: 'Differentiate 3x^2 + 5x - 7 with respect to x', normalizedExpression: '3*x^2+5*x-7', taskType: 'differentiate' },
      steps: [{ id: 's1', originalText: "f'(x) = 6x + 5", normalizedExpression: '6*x+5', confidence: 0.98 }],
    });
    expect(ok.steps[0].verdict).toBe('correct');

    const bad = markSolution({
      problem: { originalText: 'Differentiate 3x^2 + 5x - 7 with respect to x', normalizedExpression: '3*x^2+5*x-7', taskType: 'differentiate' },
      steps: [{ id: 's1', originalText: "f'(x) = 6x + 5 - 7", normalizedExpression: '6*x+5-7', confidence: 0.97 }],
    });
    expect(bad.steps[0].verdict).toBe('incorrect');
  });

  it('5. flags ambiguous transcription as uncertain and validates AI JSON strictly', () => {
    const low = markSolution({
      problem: { originalText: 'Solve 3(x - 2) = 12', normalizedExpression: '3*(x-2)=12' },
      steps: [{ id: 's1', originalText: '3x - 6 = 12', normalizedExpression: '3*x-6=12', confidence: 0.52 }],
    });
    expect(low.steps[0].verdict).toBe('uncertain');
    expect(() => validateExtractionPayload(JSON.stringify({ wrong: true }))).toThrow(/Invalid AI response payload/);
  });

  it('6. verifies math corrections deterministically', () => {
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
  });
});

describe('Marksmith multi-level academic evaluation engine', () => {
  it('7. exposes all 4 academic levels, 14 subjects, and 10 assessment types', () => {
    expect(ACADEMIC_LEVELS.map((l) => l.id)).toEqual(['school', 'college', 'undergraduate', 'masters']);
    expect(SUBJECTS.length).toBe(14);
    expect(ASSESSMENT_TYPES.length).toBe(10);
  });

  it('8. genuinely differentiates School vs Masters rubric criteria and labels AI rubrics honestly', () => {
    const school = buildProposedRubric('school', 'physics', 'numerical_problem');
    const masters = buildProposedRubric('masters', 'electrical_engineering', 'technical_report');

    expect(school.source).toBe('ai_generated');
    expect(school.notice).toMatch(/not an official/i);
    expect(masters.criteria.length).toBeGreaterThan(school.criteria.length);
    expect(masters.criteria.some((c) => /methodolog|assumptions/i.test(c.label))).toBe(true);
    expect(masters.criteria.some((c) => /critical|limitations/i.test(c.label))).toBe(true);
  });

  it('9. refuses to confidently guess unsupported calculus (integration) and marks it Needs review', async () => {
    const res = await evaluateAssessment({
      academicLevel: 'college',
      subject: 'mathematics',
      assessmentType: 'mathematical_solution',
      questionText: 'Evaluate: ∫ (3x^2 + 4x - 5) dx',
      items: [
        { id: 'p1-s1', pageNumber: 1, originalText: '3(x^3/3) + 4x^2 - 5x', normalizedExpression: '3*(x^3/3)+4*x^2-5*x', confidence: 0.96, kind: 'math_step' },
        { id: 'p1-s2', pageNumber: 1, originalText: 'x^3 + 4x^2 - 5x + C', normalizedExpression: 'x^3+4*x^2-5*x+C', confidence: 0.95, kind: 'math_step' },
      ],
    });
    expect(res.findings.every((f) => f.needsReview && f.verificationSource === 'unverifiable')).toBe(true);
    expect(res.findings[0].title).toMatch(/cannot verify this step reliably/i);
    expect(res.summary.confirmedIssues).toBe(0);
  });

  it('10. follows instructor-supplied official rubric and evaluates Master-level missing depth honestly', async () => {
    const res = await evaluateAssessment({
      academicLevel: 'masters',
      subject: 'computer_science',
      assessmentType: 'analytical_critical',
      questionText: 'Critically evaluate Dijkstra vs Bellman-Ford for dynamic routing graphs.',
      officialRubricText: 'States graph weight assumptions\nAnalyzes time complexity\nEvaluates real-world limitations',
      items: [
        { id: 'p1-s1', pageNumber: 1, originalText: 'Dijkstra is faster than Bellman-Ford so it is better.', normalizedExpression: 'Dijkstra is faster.', confidence: 0.98, kind: 'text_paragraph' },
      ],
    });
    expect(res.rubric.source).toBe('official');
    expect(res.engineTrace.usedOfficialRubric).toBe(true);
    expect(res.missingPoints.length).toBeGreaterThan(0);
    expect(res.criterionEvaluations.some((c) => c.status === 'missing')).toBe(true);
  });

  it('11. detects genuine improvements in written revisions (units, assumptions, complexity)', () => {
    const improved = evaluateWrittenRevision({
      academicLevel: 'undergraduate',
      subject: 'physics',
      assessmentType: 'numerical_problem',
      originalText: 'Velocity is 9.8 after falling.',
      revisedText: 'Assuming negligible air resistance, because a = 9.8 m/s^2, velocity reaches 9.8 m/s after 1 s.',
      previousIssue: 'Missing units and assumptions',
    });
    expect(improved.improved).toBe(true);
    expect(improved.verificationSource).toBe('rubric_check');
  });

  it('12. enforces NEU consent and supports both Urdu and English tutor fallback', async () => {
    const provider = new NeuUrduRealtimeProvider(new RuleBasedUrduTutorProvider());
    const baseCtx = {
      problemText: 'Derive damping condition for RLC circuit',
      verifiedSteps: [],
      incorrectStep: 'alpha = -R/(2L)',
      mathematicalRule: 'Sign conventions & units',
      correctionDirection: 'Check sign of damping coefficient and add SI units.',
      errorType: 'sign_error',
      academicLevel: 'undergraduate' as const,
      subjectLabel: 'Electrical Engineering',
    };

    const consent = await provider.startSession({ ...baseCtx, language: 'urdu' }, false, 'voice');
    expect(consent.status).toBe('consent_required');

    const voiceOff = await provider.startSession({ ...baseCtx, language: 'urdu' }, true, 'voice');
    expect(voiceOff.status).toBe('unavailable');
    expect(voiceOff.voiceAvailable).toBe(false);

    const eng = await provider.startSession({ ...baseCtx, language: 'english' }, false, 'text');
    expect(eng.status).toBe('ready');
    expect(eng.openingPrompt).toMatch(/Undergraduate level/i);

    const engHint = await provider.generateHint({ ...baseCtx, language: 'english' }, 'Give me the full answer', 1);
    expect(engHint.remindsNoFinalAnswer).toBe(true);
  });
});
