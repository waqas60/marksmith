import { all, create } from 'mathjs';
import nerdamer from 'nerdamer';
import 'nerdamer/Algebra.js';
import 'nerdamer/Calculus.js';
import 'nerdamer/Solve.js';
import type { BoundingBox } from '../schemas.js';
import {
  cleanRawMathText,
  detectVariables,
  normalizeExpression,
  parseDifferentiationProblem,
  parseRootAssignment,
} from './normalize.js';

const math = create(all, {});

// nerdamer augments its default export at runtime when Algebra/Calculus/Solve are loaded.
const n = nerdamer as unknown as {
  (expr: string): {
    expand: () => { text: () => string };
    simplify?: () => { text: () => string };
    text: () => string;
  };
  solve: (eq: string, variable: string) => { text: () => string };
};

function nerdamerSimplify(expr: string): string {
  const res = n(expr);
  if (typeof res.simplify === 'function') {
    return res.simplify().text();
  }
  return n(`simplify(${expr})`).text();
}

export type StepVerdict = 'correct' | 'incorrect' | 'uncertain' | 'dependent';

export type ErrorType =
  | 'sign_error'
  | 'distribution_error'
  | 'arithmetic_error'
  | 'cancellation_error'
  | 'transposition_error'
  | 'missing_brackets'
  | 'power_error'
  | 'differentiation_rule_error'
  | 'division_by_zero'
  | 'invalid_transformation'
  | 'ambiguous_transcription'
  | 'unsupported_expression'
  | 'dependent_error'
  | 'incomplete_roots';

export interface MarkedStep {
  id: string;
  index: number;
  originalText: string;
  normalizedExpression: string;
  verdict: StepVerdict;
  errorType?: ErrorType;
  mathematicalRule: string;
  explanation: string;
  evidence: string;
  confidence: number;
  correctionDirection: string;
  boundingBox?: BoundingBox;
  isFirstError: boolean;
  needsReview: boolean;
  dependentOnStepId?: string;
  suggestedHintUrdu: string;
}

export interface MarkingSummary {
  totalSteps: number;
  correctSteps: number;
  incorrectSteps: number;
  uncertainSteps: number;
  dependentSteps: number;
  firstErrorStepId: string | null;
  verifiedFinalAnswer: string | null;
  conceptsToImprove: string[];
  summaryLine: string;
}

export interface MarkingResult {
  problem: {
    originalText: string;
    normalizedExpression: string;
    variable: string;
    taskType: 'solve' | 'simplify' | 'rearrange' | 'differentiate' | 'unknown';
  };
  subject: string;
  steps: MarkedStep[];
  summary: MarkingSummary;
  engineNotes: string[];
}

export interface MarkInputStep {
  id: string;
  originalText: string;
  normalizedExpression: string;
  confidence: number;
  boundingBox?: BoundingBox;
}

export interface CorrectionVerificationResult {
  isCorrect: boolean;
  verdict: StepVerdict;
  errorType?: ErrorType;
  explanation: string;
  mathematicalRule: string;
  hint: string;
  hintUrdu: string;
  evidence: string;
  normalizedProposed: string;
  isFinalSolution: boolean;
}

const CONFIDENCE_REVIEW_THRESHOLD = 0.72;
const NUMERIC_TOL = 1e-6;

/**
 * Safely simplifies a symbolic expression via nerdamer.
 */
function safeExpand(expr: string): string | null {
  try {
    return nerdamer(expr).expand().text();
  } catch {
    return null;
  }
}

/**
 * Checks whether two single expressions (no '=') are algebraically equivalent
 * via symbolic expansion subtraction and multi-point numerical fallback.
 */
function areExpressionsEquivalent(a: string, b: string): boolean | null {
  const na = normalizeExpression(a);
  const nb = normalizeExpression(b);
  if (!na || !nb) return null;

  // Symbolic check using nerdamer
  try {
    const diff = n(`(${na}) - (${nb})`).expand().text();
    if (diff === '0') return true;
    const simplified = nerdamerSimplify(diff);
    if (simplified === '0') return true;
  } catch {
    // Fall through to numeric probe
  }

  // Numerical multi-point check via mathjs
  try {
    const vars = Array.from(new Set([...detectVariables(na), ...detectVariables(nb)]));
    if (vars.length > 3) return null;

    const compA = math.compile(na);
    const compB = math.compile(nb);
    const testSets = [
      [2.3, 1.7, 3.1],
      [-1.4, 2.9, 0.7],
      [4.1, -0.8, 1.9],
      [0.6, 3.5, -2.2],
      [5.2, 1.3, -1.1],
    ];

    let evaluatedCount = 0;
    let mismatches = 0;

    for (const vals of testSets) {
      const scope: Record<string, number> = {};
      vars.forEach((v, idx) => {
        scope[v] = vals[idx];
      });
      const va = compA.evaluate(scope);
      const vb = compB.evaluate(scope);
      if (typeof va !== 'number' || typeof vb !== 'number' || !Number.isFinite(va) || !Number.isFinite(vb)) {
        continue;
      }
      evaluatedCount++;
      if (Math.abs(va - vb) > NUMERIC_TOL * Math.max(1, Math.abs(va), Math.abs(vb))) {
        mismatches++;
      }
    }

    if (evaluatedCount < 2) return null;
    return mismatches === 0;
  } catch {
    return null;
  }
}

/**
 * Checks whether an equation step contains a potential division by a variable
 * expression that can equal zero (e.g. dividing both sides by x or (x - 2)).
 */
function hasPotentialZeroDivision(expr: string): { found: boolean; divisor?: string } {
  const matches = expr.matchAll(/\/(\([^)]+\)|[a-zA-Z][a-zA-Z0-9^]*)/g);
  for (const m of matches) {
    const divisor = m[1];
    const vars = detectVariables(divisor);
    if (vars.length > 0) {
      return { found: true, divisor };
    }
  }
  return { found: false };
}

/**
 * Attempts to solve a single-variable polynomial/linear equation for numeric roots.
 */
function solveEquationNumeric(eq: string, variable: string): number[] | null {
  const norm = normalizeExpression(eq);
  if (!norm.includes('=')) return null;
  try {
    const raw = n.solve(norm, variable).text();
    const cleaned = raw.replace(/^\[|\]$/g, '').trim();
    if (!cleaned) return [];
    const parts = cleaned.split(',').map((p: string) => p.trim()).filter(Boolean);
    const roots: number[] = [];
    for (const p of parts) {
      const val = math.evaluate(p);
      if (typeof val === 'number' && Number.isFinite(val)) {
        if (!roots.some((r) => Math.abs(r - val) < 1e-5)) {
          roots.push(Number(val.toFixed(8)));
        }
      } else if (typeof val === 'object' && val !== null && 're' in val && 'im' in val) {
        // Complex roots not supported for elementary real-number check
        return null;
      } else {
        return null;
      }
    }
    roots.sort((a, b) => a - b);
    return roots;
  } catch {
    return null;
  }
}

/**
 * Compares two equations for algebraic equivalence:
 *   Returns true if identical solution set / proportional difference polynomial,
 *   false if demonstrably different, null if indeterminable.
 */
function areEquationsEquivalent(eqA: string, eqB: string, preferredVar?: string): boolean | null {
  const normA = normalizeExpression(eqA);
  const normB = normalizeExpression(eqB);
  const partsA = normA.split('=');
  const partsB = normB.split('=');
  if (partsA.length !== 2 || partsB.length !== 2) return null;

  const [aL, aR] = partsA;
  const [bL, bR] = partsB;

  const diffA = `(${aL})-(${aR})`;
  const diffB = `(${bL})-(${bR})`;

  // 1. Direct difference equality or sign-flipped equality (e.g. moving sides)
  if (areExpressionsEquivalent(diffA, diffB) === true) return true;
  if (areExpressionsEquivalent(diffA, `-(${diffB})`) === true) return true;

  // 2. Check proportional constant multiple (e.g., 3x = 18 vs x = 6, factor = 3)
  const vars = Array.from(new Set([...detectVariables(normA), ...detectVariables(normB)]));
  const mainVar = preferredVar && vars.includes(preferredVar) ? preferredVar : vars[0];

  if (vars.length === 1 && mainVar) {
    try {
      const expA = n(diffA).expand().text();
      const expB = n(diffB).expand().text();
      const ratio = nerdamerSimplify(`(${expA})/(${expB})`);
      if (ratio && detectVariables(ratio).length === 0) {
        const num = math.evaluate(ratio);
        if (typeof num === 'number' && Number.isFinite(num) && Math.abs(num) > NUMERIC_TOL) {
          return true;
        }
      }
    } catch {
      // Fall through to root-set comparison
    }

    // 3. Compare numeric solution sets
    const rootsA = solveEquationNumeric(normA, mainVar);
    const rootsB = solveEquationNumeric(normB, mainVar);
    if (rootsA && rootsB && rootsA.length > 0 && rootsB.length > 0) {
      if (rootsA.length !== rootsB.length) return false;
      const allMatch = rootsA.every((r, idx) => Math.abs(r - rootsB[idx]) < 1e-4);
      return allMatch;
    }
    return false;
  }

  // Multi-variable rearrangement: probe whether diffA / diffB is a nonzero constant
  if (vars.length >= 2) {
    try {
      const ratio = nerdamerSimplify(`(${diffA})/(${diffB})`);
      if (ratio && detectVariables(ratio).length === 0) {
        const val = math.evaluate(ratio);
        if (typeof val === 'number' && Number.isFinite(val) && Math.abs(val) > NUMERIC_TOL) {
          return true;
        }
      }
      // Also check direct variable isolation: e.g. y = 2x + 3 vs 2x - y = -3
      const compA = math.compile(diffA);
      const compB = math.compile(diffB);
      const ratios: number[] = [];
      const testPoints = [
        [1.7, 2.3, 0.9],
        [-1.3, 2.8, 1.5],
        [3.1, -0.7, 2.2],
        [0.8, 4.1, -1.4],
      ];
      for (const pt of testPoints) {
        const scope: Record<string, number> = {};
        vars.forEach((v, i) => (scope[v] = pt[i]));
        const va = compA.evaluate(scope);
        const vb = compB.evaluate(scope);
        if (typeof va === 'number' && typeof vb === 'number' && Math.abs(vb) > 1e-5) {
          ratios.push(va / vb);
        }
      }
      if (ratios.length >= 3) {
        const first = ratios[0];
        if (Math.abs(first) > 1e-5 && ratios.every((r) => Math.abs(r - first) < 1e-4 * Math.max(1, Math.abs(first)))) {
          return true;
        }
        return false;
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Classifies the specific mathematical error between two equations or expressions
 * so the student gets teacher-quality diagnosis instead of a vague "Wrong".
 */
function diagnoseEquationError(prevEq: string, currEq: string): {
  errorType: ErrorType;
  rule: string;
  explanation: string;
  correctionDirection: string;
  evidence: string;
  hintUrdu: string;
} {
  const [pL, pR] = normalizeExpression(prevEq).split('=');
  const [cL, cR] = normalizeExpression(currEq).split('=');

  // 1. Check sign/transposition error: moving a constant or term without flipping its sign
  //    Classic case: 3x - 6 = 12  ->  3x = 12 - 6
  const constTransposedMatch = pL?.match(/([+-])(\d+(?:\.\d+)?)$/);
  if (constTransposedMatch && cR) {
    const origSign = constTransposedMatch[1];
    const numStr = constTransposedMatch[2];
    const flippedSign = origSign === '-' ? '+' : '-';
    const expectedSameSideOp = `${cR.includes(origSign + numStr) ? 'kept the same sign' : ''}`;
    if (expectedSameSideOp || cR.endsWith(`${origSign}${numStr}`)) {
      const action = origSign === '-' ? `add ${numStr} to` : `subtract ${numStr} from`;
      const urduAction = origSign === '-' ? `dono taraf ${numStr} add` : `dono taraf se ${numStr} subtract`;
      return {
        errorType: 'sign_error',
        rule: 'Transposition / Inverse Operation Rule',
        explanation: `When moving ${origSign}${numStr} across the equals sign, its sign must flip to ${flippedSign}${numStr}. Here it stayed ${origSign}${numStr}.`,
        correctionDirection: `Undo ${origSign}${numStr} by doing the inverse operation: ${action} both sides.`,
        evidence: `${prevEq} → ${currEq} (${origSign}${numStr} stayed ${origSign}${numStr} on the right side)`,
        hintUrdu: `Yahan tumne ${origSign === '-' ? 'minus' : 'plus'} ${numStr} ko doosri taraf le ja kar ${origSign === '-' ? 'minus' : 'plus'} hi rakha hai. Socho, agar ${urduAction} karein, toh equation kya banegi?`,
      };
    }
  }

  // Also detect flipped sign in general when |cL - pL| cancels term but cR differs by 2 * constant
  if (pL && pR && cL && cR) {
    try {
      const movedFromLeft = nerdamer(`(${pL}) - (${cL})`).expand().text();
      const movedToRight = nerdamer(`(${cR}) - (${pR})`).expand().text();
      if (movedFromLeft !== '0' && areExpressionsEquivalent(movedFromLeft, movedToRight) === true) {
        return {
          errorType: 'sign_error',
          rule: 'Transposition / Inverse Operation Rule',
          explanation: `A term moved across the equals sign without changing its sign. Subtracting ${movedFromLeft} from the left means subtracting ${movedFromLeft} from the right too.`,
          correctionDirection: `Check the sign of ${movedFromLeft} when moving it to the opposite side.`,
          evidence: `Removed ${movedFromLeft} from left, but added ${movedToRight} on right instead of subtracting it.`,
          hintUrdu: `Jab koi term equals ke doosri taraf jaati hai toh uska sign ulta ho jaata hai. Dobara check karo ke ${movedFromLeft} ko doosri taraf kis sign ke saath rakhna tha?`,
        };
      }
      // Also check right-to-left sign error
      const movedFromRight = nerdamer(`(${pR}) - (${cR})`).expand().text();
      const movedToLeft = nerdamer(`(${cL}) - (${pL})`).expand().text();
      if (movedFromRight !== '0' && areExpressionsEquivalent(movedFromRight, movedToLeft) === true) {
        return {
          errorType: 'sign_error',
          rule: 'Transposition / Inverse Operation Rule',
          explanation: `A term was moved from the right side to the left side without flipping its sign.`,
          correctionDirection: `Apply the inverse operation to move ${movedFromRight} to the left side.`,
          evidence: `${prevEq} → ${currEq} (term ${movedFromRight} kept the same sign)`,
          hintUrdu: `Right side se ${movedFromRight} ko left side par laate waqt uska sign change karna tha. Dobara try karo!`,
        };
      }
    } catch {
      // Continue to other classifiers
    }
  }

  // 2. Check incorrect distribution: e.g. 3(x - 2) = 12 -> 3x - 2 = 12
  const distRegex = /(-?\d*\.?\d+)\*\(([^()]+)\)/;
  const distMatch = pL?.match(distRegex);
  if (distMatch && cL) {
    const outer = Number(distMatch[1]);
    const inner = distMatch[2];
    const terms = inner.match(/[+-]?[^+-]+/g) || [];
    if (terms.length >= 2 && Number.isFinite(outer)) {
      const unmultiplied = `${outer}*${terms[0]}${terms.slice(1).join('')}`;
      const unmultipliedOnLeft = pL.replace(distMatch[0], unmultiplied);
      if (areExpressionsEquivalent(unmultipliedOnLeft, cL) === true) {
        return {
          errorType: 'distribution_error',
          rule: 'Distributive Law: a(b + c) = ab + ac',
          explanation: `The factor ${outer} outside the bracket must multiply every term inside, not just the first term.`,
          correctionDirection: `Multiply ${outer} by each term inside (${inner}).`,
          evidence: `${distMatch[0]} was expanded like ${unmultiplied} instead of multiplying all terms by ${outer}.`,
          hintUrdu: `Bracket ke bahar jo ${outer} hai, usse sirf pehli term se nahi balkay bracket ke andar har term se multiply karna tha. ${terms[1]} ko ${outer} se multiply karo toh kya aata hai?`,
        };
      }
      // Missing negative distribution: -(x - 2) -> -x - 2
      if (outer === -1 || pL.includes('-(')) {
        return {
          errorType: 'missing_brackets',
          rule: 'Distributive Law with Negative Signs',
          explanation: `Check how the factor outside the bracket affects every sign inside (${inner}).`,
          correctionDirection: `Carefully distribute both the number and its sign across all terms in the bracket.`,
          evidence: `${prevEq} → ${currEq}`,
          hintUrdu: `Bracket kholte waqt sign ka khayal rakho — bahar ka sign andar ki har term par lagta hai. Har term dobara multiply karke dekho.`,
        };
      }
    }
  }

  // 3. Check incorrect cancellation (e.g. (x + 2)/2 -> x + 2 or x + 1)
  if (pL?.includes('/') && !cL?.includes('/')) {
    return {
      errorType: 'cancellation_error',
      rule: 'Fraction Cancellation Rule',
      explanation: `You can only cancel a common factor that multiplies the entire numerator, or divide every term separately.`,
      correctionDirection: `Divide every term in the numerator by the denominator before cancelling.`,
      evidence: `${pL} → ${cL}`,
      hintUrdu: `Numerator ki sirf ek term ko cancel nahi kar sakte. Pura bracket ya har alag term ko denominator se divide karke dekho.`,
    };
  }

  // 4. Check division by potentially zero variable expression
  const divZero = hasPotentialZeroDivision(currEq);
  if (divZero.found) {
    return {
      errorType: 'division_by_zero',
      rule: 'Zero-Division Restriction',
      explanation: `Dividing by ${divZero.divisor} is invalid if ${divZero.divisor} = 0, because division by zero is undefined and can lose solutions.`,
      correctionDirection: `Instead of dividing by ${divZero.divisor}, rearrange to one side and factor.`,
      evidence: `Found division by variable expression ${divZero.divisor} in ${currEq}.`,
      hintUrdu: `Yahan tumne ${divZero.divisor} se divide kiya hai, jo zero bhi ho sakta hai! Zero se divide nahi kar sakte. Sab terms ek taraf la kar factor karne ki koshish karo.`,
    };
  }

  // 5. Check arithmetic mismatch when variable term matches (e.g., 3x = 18 -> x = 5)
  if (pL && cL && pR && cR) {
    const vars = detectVariables(prevEq);
    if (vars.length === 1) {
      const v = vars[0];
      const rootP = solveEquationNumeric(prevEq, v);
      const rootC = solveEquationNumeric(currEq, v);
      if (rootP && rootC && rootP.length === 1 && rootC.length === 1) {
        if (Math.abs(rootP[0] + rootC[0]) < 1e-4 && Math.abs(rootP[0]) > 1e-4) {
          return {
            errorType: 'sign_error',
            rule: 'Sign Rules for Multiplication and Division',
            explanation: `The magnitude is right, but the sign is flipped (${v} has the opposite sign).`,
            correctionDirection: `Recheck the positive/negative sign on each side before dividing.`,
            evidence: `Previous line implies ${v} = ${rootP[0]}, while this line gives ${v} = ${rootC[0]}.`,
            hintUrdu: `Number bilkul sahi lag raha hai, bas sign ulta ho gaya hai. Ek baar dono sides ke plus aur minus signs dobara check karo.`,
          };
        }
        return {
          errorType: 'arithmetic_error',
          rule: 'Equivalent Division / Arithmetic Rule',
          explanation: `This step does not keep both sides of the equation equal. Check the multiplication, division, or addition.`,
          correctionDirection: `Perform the exact same operation carefully on both sides of ${prevEq}.`,
          evidence: `${prevEq} is not equivalent to ${currEq}.`,
          hintUrdu: `Is step mein calculation ya operation mein ghalti hui hai — dono sides ab barabar nahi rahi. ${prevEq} par apna step aahista se dobara karo.`,
        };
      }
    }
  }

  return {
    errorType: 'invalid_transformation',
    rule: 'Equivalence of Algebraic Equations',
    explanation: `This line is not algebraically equivalent to the previous step.`,
    correctionDirection: `Apply one valid inverse operation to both sides of ${prevEq}.`,
    evidence: `${prevEq} → ${currEq} does not preserve the solution.`,
    hintUrdu: `Yeh step pichle step ke barabar nahi hai. Equation ko balance rakhne ke liye dono sides par ek hi operation lagao.`,
  };
}

/**
 * Diagnoses common differentiation mistakes (e.g. forgot to reduce power,
 * forgot to multiply by exponent, dropped/kept constant wrongly).
 */
function diagnoseDifferentiationError(
  targetExpr: string,
  studentDerivative: string,
  exactDerivative: string,
  variable: string
): {
  errorType: ErrorType;
  rule: string;
  explanation: string;
  correctionDirection: string;
  evidence: string;
  hintUrdu: string;
} {
  // Check if student kept constant term (e.g. d/dx(3x^2 + 5) = 6x + 5)
  const targetTerms = targetExpr.match(/[+-]?[^+-]+/g) || [];
  const constantTerms = targetTerms.filter((t) => !detectVariables(t).includes(variable));
  if (constantTerms.length > 0) {
    for (const c of constantTerms) {
      if (areExpressionsEquivalent(studentDerivative, `(${exactDerivative}) + (${c})`) === true) {
        return {
          errorType: 'differentiation_rule_error',
          rule: 'Constant Rule: d/dx(c) = 0',
          explanation: `The derivative of the constant term (${c}) is 0, so it should disappear after differentiating.`,
          correctionDirection: `Remove the derivative of the constant term ${c}.`,
          evidence: `Kept constant ${c} when differentiating ${targetExpr}.`,
          hintUrdu: `Constant number (${c}) ka derivative zero hota hai. Isse apne jawab se hata kar dekho kya bachta hai?`,
        };
      }
    }
  }

  // Check if student forgot to reduce power by 1 or forgot coefficient multiplication
  const powerTermRegex = /([+-]?\d*\.?\d*)\*?\b([a-zA-Z])\^(\d+)\b/g;
  const studentPowers = [...studentDerivative.matchAll(powerTermRegex)].map((m) => Number(m[3]));
  const targetPowers = [...targetExpr.matchAll(powerTermRegex)].map((m) => Number(m[3]));
  if (targetPowers.some((p) => studentPowers.includes(p))) {
    return {
      errorType: 'power_error',
      rule: 'Power Rule: d/dx(axⁿ) = a·n·xⁿ⁻¹',
      explanation: `When using the power rule, bring the exponent down to multiply AND subtract 1 from the exponent.`,
      correctionDirection: `Check the exponent on each term — every power of ${variable} should decrease by 1.`,
      evidence: `Student wrote ${studentDerivative} for d/d${variable}(${targetExpr}).`,
      hintUrdu: `Power rule mein exponent ko neeche la kar multiply karte hain aur power mein se 1 minus karte hain. Har term ki power dobara check karo!`,
    };
  }

  // Check sign error in differentiation
  if (areExpressionsEquivalent(studentDerivative, `-(${exactDerivative})`) === true) {
    return {
      errorType: 'sign_error',
      rule: 'Sum and Difference Rule for Derivatives',
      explanation: `The terms match in magnitude, but every sign is reversed.`,
      correctionDirection: `Keep the original plus/minus sign of each term when differentiating.`,
      evidence: `Expected opposite signs in ${studentDerivative}.`,
      hintUrdu: `Tumhara jawab magnitude mein sahi hai, bas signs ulte ho gaye hain. Dobara signs check karo!`,
    };
  }

  return {
    errorType: 'differentiation_rule_error',
    rule: 'Power Rule: d/dx(axⁿ) = a·n·xⁿ⁻¹',
    explanation: `One or more terms were differentiated incorrectly. Remember: multiply by the old power, then reduce the power by 1.`,
    correctionDirection: `Differentiate each term of ${targetExpr} separately with respect to ${variable}.`,
    evidence: `For d/d${variable}(${targetExpr}), ${studentDerivative} does not match the derivative.`,
    hintUrdu: `Har term ko alag alag differentiate karo: power ko coefficient se multiply karo aur power se 1 kam kar do. Constant ka derivative 0 hota hai.`,
  };
}

/**
 * Classifies errors for pure algebraic simplification steps (no '=').
 */
function diagnoseSimplificationError(prevExpr: string, currExpr: string): {
  errorType: ErrorType;
  rule: string;
  explanation: string;
  correctionDirection: string;
  evidence: string;
  hintUrdu: string;
} {
  if (prevExpr.includes('/') && !currExpr.includes('/')) {
    return {
      errorType: 'cancellation_error',
      rule: 'Fraction Simplification & Cancellation Rule',
      explanation: `You cannot cancel terms that are added or subtracted unless the common factor divides the entire numerator.`,
      correctionDirection: `Factor the numerator first before cancelling with the denominator.`,
      evidence: `${prevExpr} → ${currExpr}`,
      hintUrdu: `Plus ya minus wali terms ko seedha cancel nahi kar sakte. Pehle numerator ko factor karo ya alag alag divide karke dekho.`,
    };
  }

  if (prevExpr.includes('(') && !currExpr.includes('(')) {
    return {
      errorType: 'distribution_error',
      rule: 'Distributive Law: a(b + c) = ab + ac',
      explanation: `Check how the factor or sign outside the bracket was distributed to every term inside.`,
      correctionDirection: `Multiply each term inside the bracket carefully, including negative signs.`,
      evidence: `${prevExpr} → ${currExpr}`,
      hintUrdu: `Bracket kholte waqt bahar wali value aur sign dono ko andar ki har term se multiply karo.`,
    };
  }

  if (areExpressionsEquivalent(prevExpr, `-(${currExpr})`) === true) {
    return {
      errorType: 'sign_error',
      rule: 'Sign Rules for Algebraic Expressions',
      explanation: `The simplified expression has the opposite sign of the previous step.`,
      correctionDirection: `Recheck the negative signs when combining or expanding terms.`,
      evidence: `${prevExpr} vs ${currExpr} (overall sign flipped)`,
      hintUrdu: `Tumhara jawab taqreeban sahi hai, bas sign ulta hai. Minus signs ko ek baar dobara dekho.`,
    };
  }

  return {
    errorType: 'invalid_transformation',
    rule: 'Combining Like Terms & Equivalence',
    explanation: `This expression is not equivalent to the previous step.`,
    correctionDirection: `Only combine like terms (same variable and power) and verify coefficients.`,
    evidence: `${prevExpr} → ${currExpr}`,
    hintUrdu: `Yeh expression pichle step ke barabar nahi hai. Sirf like terms ko combine karo aur signs check karo.`,
  };
}

/**
 * Formats a clean, factual summary line without fabricating exam percentages or marks.
 */
function buildSummaryLine(total: number, incorrect: number, uncertain: number, corrected: number): string {
  const parts = [`${total} ${total === 1 ? 'step' : 'steps'} checked.`];
  if (incorrect === 0 && uncertain === 0) {
    parts.push('No mistakes found.');
  } else {
    if (incorrect > 0) {
      parts.push(`${incorrect} ${incorrect === 1 ? 'mistake' : 'mistakes'} found.`);
    }
    if (uncertain > 0) {
      parts.push(`${uncertain} ${uncertain === 1 ? 'step needs' : 'steps need'} review.`);
    }
  }
  if (corrected > 0) {
    parts.push(`${corrected} ${corrected === 1 ? 'correction' : 'corrections'} completed.`);
  }
  return parts.join(' ');
}

/**
 * Main deterministic marking entry point.
 */
export function markSolution(input: {
  problem: {
    originalText: string;
    normalizedExpression: string;
    variable?: string;
    taskType?: 'solve' | 'simplify' | 'rearrange' | 'differentiate' | 'unknown';
  };
  steps: MarkInputStep[];
  subject?: string;
}): MarkingResult {
  const diffInfo = parseDifferentiationProblem(input.problem.originalText);
  const cleanProbNorm = normalizeExpression(input.problem.normalizedExpression || input.problem.originalText);

  const taskType: MarkingResult['problem']['taskType'] =
    input.problem.taskType && input.problem.taskType !== 'unknown'
      ? input.problem.taskType
      : diffInfo.isDifferentiation
      ? 'differentiate'
      : cleanProbNorm.includes('=')
      ? 'solve'
      : 'simplify';

  const detectedVars = detectVariables(
    diffInfo.isDifferentiation ? diffInfo.targetExpression : cleanProbNorm
  );
  const mainVar = input.problem.variable || diffInfo.variable || detectedVars[0] || 'x';

  const subject =
    input.subject && input.subject !== 'unknown'
      ? input.subject
      : taskType === 'differentiate'
      ? 'differentiation'
      : detectedVars.length > 1
      ? 'rearrangement'
      : cleanProbNorm.includes('^2')
      ? 'quadratic_equation'
      : cleanProbNorm.includes('=')
      ? 'linear_equation'
      : 'algebra';

  const markedSteps: MarkedStep[] = [];
  const engineNotes: string[] = [];
  const conceptsSet = new Set<string>();

  let firstErrorStepId: string | null = null;
  let firstErrorPrevExpr = diffInfo.isDifferentiation ? diffInfo.targetExpression : cleanProbNorm;
  let lastVerifiedExpr = diffInfo.isDifferentiation ? diffInfo.targetExpression : cleanProbNorm;
  let exactDerivative: string | null = null;

  if (taskType === 'differentiate') {
    try {
      exactDerivative = nerdamer(`diff(${diffInfo.targetExpression || cleanProbNorm}, ${mainVar})`).expand().text();
    } catch {
      exactDerivative = null;
    }
  }

  for (let i = 0; i < input.steps.length; i++) {
    const rawStep = input.steps[i];
    const normStep = normalizeExpression(rawStep.normalizedExpression || rawStep.originalText);
    const stepConfidence = rawStep.confidence ?? 1;

    // 1. Ambiguous handwriting safety gate: never confidently grade unclear text
    if (stepConfidence < CONFIDENCE_REVIEW_THRESHOLD || !normStep || normStep.includes('?')) {
      markedSteps.push({
        id: rawStep.id,
        index: i,
        originalText: rawStep.originalText,
        normalizedExpression: normStep || rawStep.originalText,
        verdict: 'uncertain',
        errorType: 'ambiguous_transcription',
        mathematicalRule: 'Clear Handwriting Verification',
        explanation: 'This line is uncertain to read. Please confirm or edit the transcription before trusting the mark.',
        evidence: `Recognition confidence ${Math.round(stepConfidence * 100)}% is below the grading threshold.`,
        confidence: stepConfidence,
        correctionDirection: 'Confirm the exact signs, digits, and brackets in the transcription review.',
        boundingBox: rawStep.boundingBox,
        isFirstError: false,
        needsReview: true,
        suggestedHintUrdu: 'Is line ki writing saaf samajh nahi aayi. Pehle isay confirm ya edit kar lo, phir main sahi tareeqay se check karunga.',
      });
      conceptsSet.add('Handwriting review');
      continue;
    }

    // 2. If an earlier step was already confirmed incorrect, mark subsequent steps as dependent!
    if (firstErrorStepId) {
      const prevStepNorm = markedSteps[i - 1]?.normalizedExpression || firstErrorPrevExpr;
      let followedOwnMistake = false;
      if (prevStepNorm.includes('=') && normStep.includes('=')) {
        followedOwnMistake = areEquationsEquivalent(prevStepNorm, normStep, mainVar) === true;
      } else if (!prevStepNorm.includes('=') && !normStep.includes('=')) {
        followedOwnMistake = areExpressionsEquivalent(prevStepNorm, normStep) === true;
      }

      markedSteps.push({
        id: rawStep.id,
        index: i,
        originalText: rawStep.originalText,
        normalizedExpression: normStep,
        verdict: 'dependent',
        errorType: 'dependent_error',
        mathematicalRule: 'Follow-Through Dependency',
        explanation: followedOwnMistake
          ? 'This step follows correctly from your earlier line, but inherits the mistake from the first marked error.'
          : 'This step depends on an earlier mistake. Fix the first marked step first, then recheck this line.',
        evidence: `Depends on step ${markedSteps.findIndex((s) => s.id === firstErrorStepId) + 1} (${firstErrorStepId}).`,
        confidence: 0.9,
        correctionDirection: 'Correct the earliest red-marked step first, then rework this step.',
        boundingBox: rawStep.boundingBox,
        isFirstError: false,
        needsReview: false,
        dependentOnStepId: firstErrorStepId,
        suggestedHintUrdu: 'Yeh step pichli ghalti ki wajah se mutasir hua hai. Pehle upar wala red-marked step theek karo, phir isay dobara check karenge.',
      });
      continue;
    }

    // 3. Check for explicit division by zero anywhere in the step
    const divZeroCheck = hasPotentialZeroDivision(normStep);
    if (divZeroCheck.found && !lastVerifiedExpr.includes(`/${divZeroCheck.divisor}`)) {
      firstErrorStepId = rawStep.id;
      firstErrorPrevExpr = lastVerifiedExpr;
      markedSteps.push({
        id: rawStep.id,
        index: i,
        originalText: rawStep.originalText,
        normalizedExpression: normStep,
        verdict: 'incorrect',
        errorType: 'division_by_zero',
        mathematicalRule: 'Zero-Division Restriction',
        explanation: `Dividing by ${divZeroCheck.divisor} can divide by zero if ${divZeroCheck.divisor} = 0, which is undefined.`,
        evidence: `Variable expression ${divZeroCheck.divisor} used as a divisor.`,
        confidence: 0.95,
        correctionDirection: `Move all terms to one side and factor instead of dividing by ${divZeroCheck.divisor}.`,
        boundingBox: rawStep.boundingBox,
        isFirstError: true,
        needsReview: false,
        suggestedHintUrdu: `Yahan ${divZeroCheck.divisor} se divide kiya gaya hai, jo zero bhi ho sakta hai. Zero se divide karne ki bajaye terms ko ek side par la kar factor karo.`,
      });
      conceptsSet.add('Division by zero');
      continue;
    }

    // 4. Branch by task type
    if (taskType === 'differentiate') {
      if (!exactDerivative) {
        markedSteps.push({
          id: rawStep.id,
          index: i,
          originalText: rawStep.originalText,
          normalizedExpression: normStep,
          verdict: 'uncertain',
          errorType: 'unsupported_expression',
          mathematicalRule: 'Symbolic Checker Boundary',
          explanation: 'The checker could not reliably differentiate this expression automatically.',
          evidence: `Could not compute exact derivative of ${input.problem.originalText}.`,
          confidence: 0.4,
          correctionDirection: 'Review manually or simplify the notation.',
          boundingBox: rawStep.boundingBox,
          isFirstError: false,
          needsReview: true,
          suggestedHintUrdu: 'Is expression ko checker pakka verify nahi kar saka. Isay teacher review ke liye mark kar diya hai.',
        });
        continue;
      }

      const cleanDerivStep = cleanRawMathText(normStep.includes('=') ? normStep.split('=').pop() || '' : normStep);
      const eqCheck = areExpressionsEquivalent(cleanDerivStep, exactDerivative);

      if (eqCheck === true) {
        markedSteps.push({
          id: rawStep.id,
          index: i,
          originalText: rawStep.originalText,
          normalizedExpression: normalizeExpression(cleanDerivStep),
          verdict: 'correct',
          mathematicalRule: 'Power & Sum Rule for Differentiation',
          explanation: 'Each term is differentiated accurately with respect to the variable.',
          evidence: `Matches d/d${mainVar}(${diffInfo.targetExpression}).`,
          confidence: 0.99,
          correctionDirection: 'Good work — continue simplifying if needed.',
          boundingBox: rawStep.boundingBox,
          isFirstError: false,
          needsReview: false,
          suggestedHintUrdu: 'Shabash! Yeh derivative bilkul sahi hai.',
        });
        lastVerifiedExpr = normalizeExpression(cleanDerivStep);
      } else if (eqCheck === false) {
        const diag = diagnoseDifferentiationError(
          diffInfo.targetExpression,
          normalizeExpression(cleanDerivStep),
          exactDerivative,
          mainVar
        );
        firstErrorStepId = rawStep.id;
        firstErrorPrevExpr = diffInfo.targetExpression;
        markedSteps.push({
          id: rawStep.id,
          index: i,
          originalText: rawStep.originalText,
          normalizedExpression: normalizeExpression(cleanDerivStep),
          verdict: 'incorrect',
          errorType: diag.errorType,
          mathematicalRule: diag.rule,
          explanation: diag.explanation,
          evidence: diag.evidence,
          confidence: 0.96,
          correctionDirection: diag.correctionDirection,
          boundingBox: rawStep.boundingBox,
          isFirstError: true,
          needsReview: false,
          suggestedHintUrdu: diag.hintUrdu,
        });
        conceptsSet.add(diag.rule.split(':')[0]);
      } else {
        markedSteps.push({
          id: rawStep.id,
          index: i,
          originalText: rawStep.originalText,
          normalizedExpression: normStep,
          verdict: 'uncertain',
          errorType: 'unsupported_expression',
          mathematicalRule: 'Needs Review',
          explanation: 'This differentiation step could not be verified with certainty.',
          evidence: `Unable to compare ${rawStep.originalText} symbolically.`,
          confidence: 0.45,
          correctionDirection: 'Check notation and review each term manually.',
          boundingBox: rawStep.boundingBox,
          isFirstError: false,
          needsReview: true,
          suggestedHintUrdu: 'Is derivative step ko system pakka verify nahi kar saka. Notation check karo.',
        });
      }
      continue;
    }

    // Multi-root final answer check (e.g., quadratic "x = 2 or x = -3")
    const rootList = parseRootAssignment(rawStep.originalText);
    if (rootList && rootList.roots.length >= 2 && lastVerifiedExpr.includes('=')) {
      const expectedRoots = solveEquationNumeric(lastVerifiedExpr, rootList.variable);
      if (expectedRoots && expectedRoots.length >= 2) {
        const studentNums: number[] = [];
        for (const r of rootList.roots) {
          try {
            const val = math.evaluate(r);
            if (typeof val === 'number' && Number.isFinite(val)) studentNums.push(Number(val.toFixed(8)));
          } catch {
            // ignore
          }
        }
        studentNums.sort((a, b) => a - b);
        const matches =
          studentNums.length === expectedRoots.length &&
          studentNums.every((val, idx) => Math.abs(val - expectedRoots[idx]) < 1e-4);

        if (matches) {
          markedSteps.push({
            id: rawStep.id,
            index: i,
            originalText: rawStep.originalText,
            normalizedExpression: normStep,
            verdict: 'correct',
            mathematicalRule: 'Zero Product Property',
            explanation: 'Both roots satisfy the equation accurately.',
            evidence: `Roots verified in ${lastVerifiedExpr}.`,
            confidence: 0.99,
            correctionDirection: 'Complete and verified.',
            boundingBox: rawStep.boundingBox,
            isFirstError: false,
            needsReview: false,
            suggestedHintUrdu: 'Zabardast! Dono roots bilkul sahi hain.',
          });
          lastVerifiedExpr = rawStep.originalText;
          continue;
        } else {
          firstErrorStepId = rawStep.id;
          markedSteps.push({
            id: rawStep.id,
            index: i,
            originalText: rawStep.originalText,
            normalizedExpression: normStep,
            verdict: 'incorrect',
            errorType: 'sign_error',
            mathematicalRule: 'Zero Product Property: If (x - a) = 0, then x = a',
            explanation: 'At least one root does not satisfy the equation. Check the sign when setting each factor equal to zero.',
            evidence: `Substituted ${rawStep.originalText} into ${lastVerifiedExpr} and at least one root failed.`,
            confidence: 0.95,
            correctionDirection: 'Set each bracket equal to 0 separately and solve for the variable.',
            boundingBox: rawStep.boundingBox,
            isFirstError: true,
            needsReview: false,
            suggestedHintUrdu: 'Har factor ko alag alag zero ke barabar rakh kar sign check karo. Misal: agar (x - 3) = 0 ho, toh x = +3 hota hai.',
          });
          conceptsSet.add('Zero Product Property');
          continue;
        }
      }
    }

    // Standard equation step comparison
    if (lastVerifiedExpr.includes('=') && normStep.includes('=')) {
      const equiv = areEquationsEquivalent(lastVerifiedExpr, normStep, mainVar);

      if (equiv === true) {
        markedSteps.push({
          id: rawStep.id,
          index: i,
          originalText: rawStep.originalText,
          normalizedExpression: normStep,
          verdict: 'correct',
          mathematicalRule: 'Equivalent Equation Transformation',
          explanation: 'Valid step — both sides remain balanced and preserve the solution.',
          evidence: `${lastVerifiedExpr} ⇔ ${normStep}`,
          confidence: 0.98,
          correctionDirection: 'Carry on from this verified line.',
          boundingBox: rawStep.boundingBox,
          isFirstError: false,
          needsReview: false,
          suggestedHintUrdu: 'Bilkul sahi step hai! Ab agla step dekhte hain.',
        });
        lastVerifiedExpr = normStep;
      } else if (equiv === false) {
        const diag = diagnoseEquationError(lastVerifiedExpr, normStep);
        firstErrorStepId = rawStep.id;
        firstErrorPrevExpr = lastVerifiedExpr;
        markedSteps.push({
          id: rawStep.id,
          index: i,
          originalText: rawStep.originalText,
          normalizedExpression: normStep,
          verdict: 'incorrect',
          errorType: diag.errorType,
          mathematicalRule: diag.rule,
          explanation: diag.explanation,
          evidence: diag.evidence,
          confidence: 0.96,
          correctionDirection: diag.correctionDirection,
          boundingBox: rawStep.boundingBox,
          isFirstError: true,
          needsReview: false,
          suggestedHintUrdu: diag.hintUrdu,
        });
        conceptsSet.add(diag.rule.split(':')[0]);
      } else {
        markedSteps.push({
          id: rawStep.id,
          index: i,
          originalText: rawStep.originalText,
          normalizedExpression: normStep,
          verdict: 'uncertain',
          errorType: 'unsupported_expression',
          mathematicalRule: 'Needs Review',
          explanation: 'The mathematical checker could not confirm equivalence for this step.',
          evidence: `Comparison between ${lastVerifiedExpr} and ${normStep} was inconclusive.`,
          confidence: 0.45,
          correctionDirection: 'Double-check symbols or ask a teacher to review this line.',
          boundingBox: rawStep.boundingBox,
          isFirstError: false,
          needsReview: true,
          suggestedHintUrdu: 'Is step ko checker pakka verify nahi kar saka. Isay review ke liye yellow mark kiya hai.',
        });
      }
      continue;
    }

    // Pure algebraic simplification step comparison (no '=')
    if (!lastVerifiedExpr.includes('=') && !normStep.includes('=')) {
      const equiv = areExpressionsEquivalent(lastVerifiedExpr, normStep);
      if (equiv === true) {
        markedSteps.push({
          id: rawStep.id,
          index: i,
          originalText: rawStep.originalText,
          normalizedExpression: normStep,
          verdict: 'correct',
          mathematicalRule: 'Algebraic Equivalence',
          explanation: 'Valid simplification — this expression is equivalent to the previous step.',
          evidence: `${lastVerifiedExpr} = ${normStep}`,
          confidence: 0.98,
          correctionDirection: 'Continue simplifying or state your final result.',
          boundingBox: rawStep.boundingBox,
          isFirstError: false,
          needsReview: false,
          suggestedHintUrdu: 'Sahi simplification hai!',
        });
        lastVerifiedExpr = normStep;
      } else if (equiv === false) {
        const diag = diagnoseSimplificationError(lastVerifiedExpr, normStep);
        firstErrorStepId = rawStep.id;
        firstErrorPrevExpr = lastVerifiedExpr;
        markedSteps.push({
          id: rawStep.id,
          index: i,
          originalText: rawStep.originalText,
          normalizedExpression: normStep,
          verdict: 'incorrect',
          errorType: diag.errorType,
          mathematicalRule: diag.rule,
          explanation: diag.explanation,
          evidence: diag.evidence,
          confidence: 0.95,
          correctionDirection: diag.correctionDirection,
          boundingBox: rawStep.boundingBox,
          isFirstError: true,
          needsReview: false,
          suggestedHintUrdu: diag.hintUrdu,
        });
        conceptsSet.add(diag.rule.split(':')[0]);
      } else {
        markedSteps.push({
          id: rawStep.id,
          index: i,
          originalText: rawStep.originalText,
          normalizedExpression: normStep,
          verdict: 'uncertain',
          errorType: 'unsupported_expression',
          mathematicalRule: 'Needs Review',
          explanation: 'This expression could not be verified automatically.',
          evidence: `Unsupported comparison: ${lastVerifiedExpr} vs ${normStep}.`,
          confidence: 0.45,
          correctionDirection: 'Check for unrecognized symbols or simplify notation.',
          boundingBox: rawStep.boundingBox,
          isFirstError: false,
          needsReview: true,
          suggestedHintUrdu: 'Is step ko automatically verify karna mushkil hai, is liye yellow review mark lagaya hai.',
        });
      }
      continue;
    }

    // Equation vs single-expression mismatch: treat cautiously as uncertain
    markedSteps.push({
      id: rawStep.id,
      index: i,
      originalText: rawStep.originalText,
      normalizedExpression: normStep,
      verdict: 'uncertain',
      errorType: 'unsupported_expression',
      mathematicalRule: 'Needs Review',
      explanation: 'Keep the full equation (with "=") or clarify whether this line is only one side of the working.',
      evidence: `Previous line: ${lastVerifiedExpr}; current line: ${normStep}.`,
      confidence: 0.5,
      correctionDirection: 'Write the complete equation with "=" so it can be verified reliably.',
      boundingBox: rawStep.boundingBox,
      isFirstError: false,
      needsReview: true,
      suggestedHintUrdu: 'Is line ko poori equation ("=" ke saath) likh kar confirm karo taake main theek se check kar sakoon.',
    });
  }

  // Compute final verified answer hint for the summary (only after grading)
  let verifiedFinalAnswer: string | null = null;
  if (taskType === 'differentiate' && exactDerivative) {
    verifiedFinalAnswer = `d/d${mainVar} = ${exactDerivative.replace(/\*/g, '')}`;
  } else if (cleanProbNorm.includes('=') && detectedVars.length === 1) {
    const roots = solveEquationNumeric(cleanProbNorm, mainVar);
    if (roots && roots.length === 1) {
      verifiedFinalAnswer = `${mainVar} = ${roots[0]}`;
    } else if (roots && roots.length > 1) {
      verifiedFinalAnswer = roots.map((r) => `${mainVar} = ${r}`).join(' or ');
    }
  } else if (!cleanProbNorm.includes('=')) {
    const exp = safeExpand(cleanProbNorm);
    if (exp) verifiedFinalAnswer = exp.replace(/\*/g, '');
  }

  const correctSteps = markedSteps.filter((s) => s.verdict === 'correct').length;
  const incorrectSteps = markedSteps.filter((s) => s.verdict === 'incorrect').length;
  const uncertainSteps = markedSteps.filter((s) => s.verdict === 'uncertain').length;
  const dependentSteps = markedSteps.filter((s) => s.verdict === 'dependent').length;

  return {
    problem: {
      originalText: input.problem.originalText,
      normalizedExpression: cleanProbNorm,
      variable: mainVar,
      taskType,
    },
    subject,
    steps: markedSteps,
    summary: {
      totalSteps: markedSteps.length,
      correctSteps,
      incorrectSteps,
      uncertainSteps,
      dependentSteps,
      firstErrorStepId,
      verifiedFinalAnswer,
      conceptsToImprove: Array.from(conceptsSet),
      summaryLine: buildSummaryLine(markedSteps.length, incorrectSteps, uncertainSteps, 0),
    },
    engineNotes,
  };
}

/**
 * Verifies a student's proposed correction for a marked step using the
 * deterministic mathematics engine — never trusting an LLM alone.
 */
export function verifyCorrection(input: {
  problem: {
    originalText: string;
    normalizedExpression: string;
    variable?: string;
    taskType?: 'solve' | 'simplify' | 'rearrange' | 'differentiate' | 'unknown';
  };
  previousVerifiedExpression: string;
  originalIncorrectExpression: string;
  proposedExpression: string;
}): CorrectionVerificationResult {
  const diffInfo = parseDifferentiationProblem(input.problem.originalText);
  const taskType =
    input.problem.taskType && input.problem.taskType !== 'unknown'
      ? input.problem.taskType
      : diffInfo.isDifferentiation
      ? 'differentiate'
      : input.previousVerifiedExpression.includes('=')
      ? 'solve'
      : 'simplify';

  const prevNorm = normalizeExpression(input.previousVerifiedExpression);
  const proposedNorm = normalizeExpression(input.proposedExpression);
  const vars = detectVariables(diffInfo.isDifferentiation ? diffInfo.targetExpression : prevNorm);
  const mainVar = input.problem.variable || diffInfo.variable || vars[0] || 'x';

  if (!proposedNorm) {
    return {
      isCorrect: false,
      verdict: 'uncertain',
      errorType: 'ambiguous_transcription',
      explanation: 'Please enter a valid mathematical expression to check.',
      mathematicalRule: 'Clear Mathematical Input',
      hint: 'Write the corrected line using numbers, variables, and operators like +, -, *, /, =.',
      hintUrdu: 'Pehle apna sahi step likho, phir main usay check karunga.',
      evidence: 'Empty input.',
      normalizedProposed: '',
      isFinalSolution: false,
    };
  }

  // Differentiation correction
  if (taskType === 'differentiate') {
    let exactDeriv: string | null = null;
    try {
      exactDeriv = nerdamer(`diff(${diffInfo.targetExpression || prevNorm}, ${mainVar})`).expand().text();
    } catch {
      exactDeriv = null;
    }

    const cleanProposed = cleanRawMathText(
      proposedNorm.includes('=') ? proposedNorm.split('=').pop() || '' : proposedNorm
    );
    if (!exactDeriv) {
      return {
        isCorrect: false,
        verdict: 'uncertain',
        errorType: 'unsupported_expression',
        explanation: 'Could not verify this derivative automatically.',
        mathematicalRule: 'Needs Review',
        hint: 'Check your syntax and try writing only the differentiated expression.',
        hintUrdu: 'Is derivative ko verify karne ke liye notation saaf likho.',
        evidence: 'Symbolic derivative unavailable.',
        normalizedProposed: proposedNorm,
        isFinalSolution: false,
      };
    }

    const eq = areExpressionsEquivalent(cleanProposed, exactDeriv);
    if (eq === true) {
      return {
        isCorrect: true,
        verdict: 'correct',
        explanation: 'Spot on! That derivative is verified.',
        mathematicalRule: 'Power & Sum Rule for Differentiation',
        hint: 'Well done — your correction resolves the earlier mistake.',
        hintUrdu: 'Shabash! Yeh derivative bilkul theek hai.',
        evidence: `Matches d/d${mainVar}(${diffInfo.targetExpression}).`,
        normalizedProposed: normalizeExpression(cleanProposed),
        isFinalSolution: true,
      };
    }

    const diag = diagnoseDifferentiationError(diffInfo.targetExpression, cleanProposed, exactDeriv, mainVar);
    return {
      isCorrect: false,
      verdict: 'incorrect',
      errorType: diag.errorType,
      explanation: diag.explanation,
      mathematicalRule: diag.rule,
      hint: diag.correctionDirection,
      hintUrdu: diag.hintUrdu,
      evidence: diag.evidence,
      normalizedProposed: normalizeExpression(cleanProposed),
      isFinalSolution: false,
    };
  }

  // Check division by zero in proposed correction
  const divZero = hasPotentialZeroDivision(proposedNorm);
  if (divZero.found && !prevNorm.includes(`/${divZero.divisor}`)) {
    return {
      isCorrect: false,
      verdict: 'incorrect',
      errorType: 'division_by_zero',
      explanation: `Dividing by ${divZero.divisor} is unsafe because ${divZero.divisor} might be 0.`,
      mathematicalRule: 'Zero-Division Restriction',
      hint: `Rearrange to one side and factor instead of dividing by ${divZero.divisor}.`,
      hintUrdu: `Yahan ${divZero.divisor} se divide karne se zero-division ka risk hai. Factor karne ki koshish karo.`,
      evidence: `Found /${divZero.divisor}.`,
      normalizedProposed: proposedNorm,
      isFinalSolution: false,
    };
  }

  // Equation correction
  if (prevNorm.includes('=') && proposedNorm.includes('=')) {
    // Multi-root check
    const rootList = parseRootAssignment(input.proposedExpression);
    if (rootList && rootList.roots.length >= 2) {
      const expected = solveEquationNumeric(prevNorm, rootList.variable);
      if (expected && expected.length >= 2) {
        const studentNums: number[] = [];
        for (const r of rootList.roots) {
          try {
            const v = math.evaluate(r);
            if (typeof v === 'number' && Number.isFinite(v)) studentNums.push(Number(v.toFixed(8)));
          } catch {
            // ignore
          }
        }
        studentNums.sort((a, b) => a - b);
        const ok =
          studentNums.length === expected.length &&
          studentNums.every((v, idx) => Math.abs(v - expected[idx]) < 1e-4);
        if (ok) {
          return {
            isCorrect: true,
            verdict: 'correct',
            explanation: 'Both roots are verified and satisfy the original equation.',
            mathematicalRule: 'Zero Product Property',
            hint: 'Complete!',
            hintUrdu: 'Bohat khoob! Dono roots sahi hain.',
            evidence: `${input.proposedExpression} satisfies ${prevNorm}.`,
            normalizedProposed: proposedNorm,
            isFinalSolution: true,
          };
        }
      }
    }

    const eq = areEquationsEquivalent(prevNorm, proposedNorm, mainVar);
    if (eq === true) {
      const solvedForm = new RegExp(`^${mainVar}=[^${mainVar}=]+$`).test(proposedNorm);
      return {
        isCorrect: true,
        verdict: 'correct',
        explanation: solvedForm
          ? `Verified! ${input.proposedExpression.trim()} solves the equation cleanly.`
          : 'Verified! This corrected step preserves equality with the previous line.',
        mathematicalRule: 'Equivalent Equation Transformation',
        hint: solvedForm ? 'You have reached the final verified solution.' : 'Now finish the remaining step from this line.',
        hintUrdu: solvedForm
          ? 'Shabash! Bilkul sahi jawab nikal liya.'
          : 'Bilkul sahi! Ab is step se aage solve karo.',
        evidence: `${prevNorm} ⇔ ${proposedNorm}`,
        normalizedProposed: proposedNorm,
        isFinalSolution: solvedForm,
      };
    }

    if (eq === false) {
      const diag = diagnoseEquationError(prevNorm, proposedNorm);
      return {
        isCorrect: false,
        verdict: 'incorrect',
        errorType: diag.errorType,
        explanation: diag.explanation,
        mathematicalRule: diag.rule,
        hint: diag.correctionDirection,
        hintUrdu: diag.hintUrdu,
        evidence: diag.evidence,
        normalizedProposed: proposedNorm,
        isFinalSolution: false,
      };
    }
  }

  // Simplification correction
  if (!prevNorm.includes('=') && !proposedNorm.includes('=')) {
    const eq = areExpressionsEquivalent(prevNorm, proposedNorm);
    if (eq === true) {
      return {
        isCorrect: true,
        verdict: 'correct',
        explanation: 'Verified! That expression is algebraically equivalent.',
        mathematicalRule: 'Algebraic Equivalence',
        hint: 'Great — error resolved.',
        hintUrdu: 'Bilkul theek! Ab yeh step sahi hai.',
        evidence: `${prevNorm} = ${proposedNorm}`,
        normalizedProposed: proposedNorm,
        isFinalSolution: true,
      };
    }
    if (eq === false) {
      const diag = diagnoseSimplificationError(prevNorm, proposedNorm);
      return {
        isCorrect: false,
        verdict: 'incorrect',
        errorType: diag.errorType,
        explanation: diag.explanation,
        mathematicalRule: diag.rule,
        hint: diag.correctionDirection,
        hintUrdu: diag.hintUrdu,
        evidence: diag.evidence,
        normalizedProposed: proposedNorm,
        isFinalSolution: false,
      };
    }
  }

  return {
    isCorrect: false,
    verdict: 'uncertain',
    errorType: 'unsupported_expression',
    explanation: 'Could not verify equivalence with certainty. Try writing the complete step (with "=" for equations).',
    mathematicalRule: 'Needs Review',
    hint: `Write a full step equivalent to ${input.previousVerifiedExpression}.`,
    hintUrdu: `Apna step poori equation ke saath likho taake main ${input.previousVerifiedExpression} se compare kar sakoon.`,
    evidence: `Unable to compare ${prevNorm} with ${proposedNorm}.`,
    normalizedProposed: proposedNorm,
    isFinalSolution: false,
  };
}
