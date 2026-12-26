import { all, create } from 'mathjs';
import nerdamer from 'nerdamer';
import 'nerdamer/Algebra.js';
import 'nerdamer/Calculus.js';
import 'nerdamer/Solve.js';
import { z } from 'zod';
import { hasGeminiKey } from '../env.js';
import { runGeminiWithFallback } from '../gemini/router.js';
import { detectVariables, normalizeExpression } from '../math/normalize.js';

const math = create(all, {});
const n = nerdamer as unknown as {
  (expr: string): {
    expand: () => { text: () => string };
    simplify?: () => { text: () => string };
    text: () => string;
  };
  solve: (eq: string, variable: string) => { text: () => string };
};

export interface FullSolutionStep {
  stepNumber: number;
  latex: string;
  explanation: string;
}

export interface FullSolutionResult {
  questionText: string;
  steps: FullSolutionStep[];
  finalAnswerLatex: string;
  finalAnswerPlain: string;
  verification: {
    verified: boolean;
    checkText: string;
    method: 'integral_differentiation' | 'equation_substitution' | 'derivative_match' | 'unverified';
  };
}

const FullSolutionSchema = z.object({
  steps: z
    .array(
      z.object({
        latex: z.string().min(1),
        explanation: z.string().min(1),
      })
    )
    .min(1),
  finalAnswerLatex: z.string().min(1),
  finalAnswerPlain: z.string().min(1),
  integrandAscii: z.string().optional(),
  variable: z.string().optional(),
  checkHint: z.string().optional(),
});

function cleanAsciiForNerdamer(s: string): string {
  return s
    .replace(/\+\s*C\b/gi, '')
    .replace(/\\left|\\right/g, '')
    .replace(/\\cdot/g, '*')
    .replace(/\\times/g, '*')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '(($1)/($2))')
    .replace(/\\ln\b/g, 'log')
    .replace(/\\exp\(([^)]+)\)/g, 'e^($1)')
    .replace(/e\^\{([^}]+)\}/g, 'e^($1)')
    .replace(/∫|\\int/g, '')
    .replace(/\bd[a-zA-Z]\b/g, '')
    .replace(/[−–—]/g, '-')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .trim();
}

function areNumericEquivalent(exprA: string, exprB: string, variable: string): boolean | null {
  try {
    const a = normalizeExpression(cleanAsciiForNerdamer(exprA));
    const b = normalizeExpression(cleanAsciiForNerdamer(exprB));
    if (!a || !b) return null;

    // Symbolic difference first
    try {
      const diff = n(`(${a})-(${b})`).expand().text();
      if (diff === '0') return true;
    } catch {
      // fall through
    }

    const compA = math.compile(a);
    const compB = math.compile(b);
    const pts = [0.7, 1.3, 1.9, 2.4];
    let ok = 0;
    for (const v of pts) {
      const va = compA.evaluate({ [variable]: v, e: Math.E, pi: Math.PI });
      const vb = compB.evaluate({ [variable]: v, e: Math.E, pi: Math.PI });
      if (typeof va !== 'number' || typeof vb !== 'number' || !Number.isFinite(va) || !Number.isFinite(vb)) {
        continue;
      }
      ok++;
      if (Math.abs(va - vb) > 1e-4 * Math.max(1, Math.abs(va), Math.abs(vb))) {
        return false;
      }
    }
    return ok >= 2 ? true : null;
  } catch {
    return null;
  }
}

function verifyGeneratedSolution(
  questionText: string,
  finalAnswerPlain: string,
  integrandAscii?: string,
  varHint?: string
): FullSolutionResult['verification'] {
  const isIntegral = /∫|\\int|\bintegrate\b|\bintegral\b/i.test(questionText);
  const v = varHint || 'x';

  // 1. Integral verification: differentiate the candidate antiderivative and compare with integrand
  if (isIntegral) {
    let rawIntegrand = integrandAscii || '';
    if (!rawIntegrand) {
      const m = questionText.match(/(?:∫|\\int)\s*(.+?)\s*d([a-zA-Z])/i);
      if (m) rawIntegrand = m[1];
    }
    const cleanCand = cleanAsciiForNerdamer(finalAnswerPlain);
    const cleanInt = cleanAsciiForNerdamer(rawIntegrand);

    if (cleanCand && cleanInt) {
      try {
        const deriv = n(`diff(${cleanCand}, ${v})`).expand().text();
        const matches = areNumericEquivalent(deriv, cleanInt, v);
        if (matches === true) {
          return {
            verified: true,
            checkText: `Check: the derivative of ${finalAnswerPlain.replace(/\s*\+\s*C\b/i, '')} equals the original expression ✓`,
            method: 'integral_differentiation',
          };
        }
        if (matches === false) {
          return {
            verified: false,
            checkText: 'We could not verify this final answer automatically — double-check it with your teacher.',
            method: 'unverified',
          };
        }
      } catch {
        // fall through
      }
    }

    return {
      verified: false,
      checkText: 'We could not verify this integral automatically — double-check by differentiating the answer.',
      method: 'unverified',
    };
  }

  // 2. Equation verification: substitute solution back into original equation
  const eqMatch = questionText.match(/([^:?]+)=([^.?]+)/);
  const ansMatch = finalAnswerPlain.match(/^([a-zA-Z])\s*=\s*(.+)$/);
  if (eqMatch && ansMatch) {
    const variable = ansMatch[1];
    const rhsValStr = cleanAsciiForNerdamer(ansMatch[2]);
    try {
      const val = math.evaluate(rhsValStr);
      const lhs = math.compile(normalizeExpression(cleanAsciiForNerdamer(eqMatch[1])));
      const rhs = math.compile(normalizeExpression(cleanAsciiForNerdamer(eqMatch[2])));
      const scope = { [variable]: val, e: Math.E, pi: Math.PI };
      const lv = lhs.evaluate(scope);
      const rv = rhs.evaluate(scope);
      if (typeof lv === 'number' && typeof rv === 'number' && Math.abs(lv - rv) < 1e-4) {
        return {
          verified: true,
          checkText: `Check: substituting ${variable} = ${ansMatch[2].trim()} makes both sides equal (${Number(lv.toFixed(4))}) ✓`,
          method: 'equation_substitution',
        };
      }
      return {
        verified: false,
        checkText: 'We could not verify this solution by substitution — please double-check it.',
        method: 'unverified',
      };
    } catch {
      // fall through
    }
  }

  // 3. Derivative verification
  if (/\bdifferentiate\b|d\s*\/\s*d[a-zA-Z]/i.test(questionText)) {
    const vars = detectVariables(cleanAsciiForNerdamer(finalAnswerPlain));
    const dv = varHint || vars[0] || 'x';
    const target = cleanAsciiForNerdamer(
      questionText.replace(/^.*?\b(?:differentiate|d\/d[a-zA-Z])\s*/i, '').replace(/with\s+respect\s+to.*$/i, '')
    );
    try {
      const exact = n(`diff(${target}, ${dv})`).expand().text();
      if (areNumericEquivalent(exact, finalAnswerPlain, dv) === true) {
        return {
          verified: true,
          checkText: `Check: matches the exact derivative with respect to ${dv} ✓`,
          method: 'derivative_match',
        };
      }
    } catch {
      // fall through
    }
  }

  return {
    verified: false,
    checkText: 'Automatic check is unavailable for this question type — review each step carefully.',
    method: 'unverified',
  };
}

export async function generateFullSolution(questionText: string): Promise<FullSolutionResult> {
  if (!hasGeminiKey()) {
    return {
      questionText,
      steps: [
        {
          stepNumber: 1,
          latex: questionText,
          explanation: 'Full step-by-step solutions are temporarily unavailable.',
        },
      ],
      finalAnswerLatex: '',
      finalAnswerPlain: '',
      verification: {
        verified: false,
        checkText: 'Unable to generate or verify a full solution right now.',
        method: 'unverified',
      },
    };
  }

  const prompt = `Write a clear, concise, textbook-quality step-by-step handwritten solution for this exact question:

Question: ${questionText}

Rules:
1. Break the solution into 3 to 6 short, logical steps.
2. For each step, provide:
   - latex: clean LaTeX math (use \\int, \\frac{}{}, e^{x}, \\cdot, etc., never raw "int(f*g)" or ugly ASCII!).
   - explanation: ONE short, friendly, simple sentence (max 12 words) explaining why this step is done.
3. For integrals, include + C in the final answer and provide integrandAscii (e.g. "x*e^x") and variable (e.g. "x") so our checker can differentiate your answer to verify it.
4. Make finalAnswerPlain simple ASCII math (e.g. "(x - 1)*e^x + C" or "x = 6") so our math checker can verify it.
5. Make finalAnswerLatex clean LaTeX (e.g. "(x - 1)e^{x} + C").
6. Return JSON only.`;

  const raw = await runGeminiWithFallback({
    input: prompt,
    responseFormat: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                latex: { type: 'string' },
                explanation: { type: 'string' },
              },
              required: ['latex', 'explanation'],
            },
          },
          finalAnswerLatex: { type: 'string' },
          finalAnswerPlain: { type: 'string' },
          integrandAscii: { type: 'string' },
          variable: { type: 'string' },
          checkHint: { type: 'string' },
        },
        required: ['steps', 'finalAnswerLatex', 'finalAnswerPlain'],
      },
    },
    timeoutMs: 30_000,
  });

  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const parsed = FullSolutionSchema.parse(JSON.parse(cleaned));

  const verification = verifyGeneratedSolution(
    questionText,
    parsed.finalAnswerPlain,
    parsed.integrandAscii,
    parsed.variable
  );

  return {
    questionText,
    steps: parsed.steps.map((s, idx) => ({
      stepNumber: idx + 1,
      latex: s.latex,
      explanation: s.explanation,
    })),
    finalAnswerLatex: parsed.finalAnswerLatex,
    finalAnswerPlain: parsed.finalAnswerPlain,
    verification,
  };
}
