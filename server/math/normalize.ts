/**
 * Sanitizes and normalizes handwritten/typed mathematical expressions into
 * clean symbolic syntax accepted by mathjs and nerdamer.
 */

const SUPERSCRIPT_MAP: Record<string, string> = {
  '⁰': '^0',
  '¹': '^1',
  '²': '^2',
  '³': '^3',
  '⁴': '^4',
  '⁵': '^5',
  '⁶': '^6',
  '⁷': '^7',
  '⁸': '^8',
  '⁹': '^9',
  'ⁿ': '^n',
};

export function cleanRawMathText(input: string): string {
  let s = input.trim();

  // Strip common leading prose prefixes
  s = s.replace(/^(solve|simplify|expand|factor|factorise|factorize|rearrange|find|differentiate|evaluate|answer|ans|therefore|thus|so|step\s*\d+[:.)]?)\s+/i, '');
  s = s.replace(/^[⇒→∴=>]+\s*/, '');

  // Strip differential prefix notations like "d/dx of", "f'(x) =", "dy/dx =", "y' ="
  s = s.replace(/^d\s*\/\s*d([a-zA-Z])\s*(?:of)?\s*/i, '');
  s = s.replace(/^(?:f'\([a-zA-Z]\)|y'|dy\s*\/\s*d[a-zA-Z])\s*=\s*/i, '');

  // Strip trailing punctuation like period or comma
  s = s.replace(/[.,;]+$/, '').trim();

  // Replace Unicode math operators with ASCII equivalents
  s = s
    .replace(/[−–—]/g, '-')
    .replace(/[×·•∗]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/[＝]/g, '=')
    .replace(/[（]/g, '(')
    .replace(/[）]/g, ')')
    .replace(/[［\[]/g, '(')
    .replace(/[］\]]/g, ')')
    .replace(/[｛\{]/g, '(')
    .replace(/[｝\}]/g, ')');

  // Replace unicode superscripts
  for (const [uni, rep] of Object.entries(SUPERSCRIPT_MAP)) {
    s = s.replaceAll(uni, rep);
  }

  // Merge adjacent superscripts like ^2^3 -> ^23 (rare)
  s = s.replace(/\^(\d+)\^(\d+)/g, '^$1$2');

  // Handle "or" / comma-separated root lists separately outside this function
  s = s.replace(/\s+/g, ' ').trim();

  return s;
}

/**
 * Adds explicit multiplication operators so nerdamer/mathjs parse reliably:
 *   3x -> 3*x
 *   3(x - 2) -> 3*(x - 2)
 *   (x+1)(x-1) -> (x+1)*(x-1)
 *   x(x+2) -> x*(x+2)
 *   2xy -> 2*x*y (except known function names)
 */
const RESERVED_FUNCS = new Set([
  'sin',
  'cos',
  'tan',
  'sec',
  'csc',
  'cot',
  'log',
  'ln',
  'exp',
  'sqrt',
  'abs',
  'diff',
]);

export function insertImplicitMultiplication(expr: string): string {
  // Remove spaces around operators for predictable tokenization
  let s = expr.replace(/\s+/g, '');

  // Replace x followed by ( if x is not part of a reserved function name
  s = s.replace(/([0-9a-zA-Z)])(\()/g, (match, left: string, open: string, offset: number, full: string) => {
    if (/[0-9)]/.test(left)) return `${left}*${open}`;
    // Check if trailing identifier is a reserved function
    const before = full.slice(0, offset + 1);
    const idMatch = before.match(/[a-zA-Z]+$/);
    if (idMatch && RESERVED_FUNCS.has(idMatch[0].toLowerCase())) {
      return match;
    }
    return `${left}*${open}`;
  });

  // Number followed by letter: 3x -> 3*x
  s = s.replace(/([0-9])([a-zA-Z])/g, '$1*$2');

  // Closing paren followed by number or letter: (x-1)2 -> (x-1)*2, (x-1)x -> (x-1)*x
  s = s.replace(/(\))([0-9a-zA-Z])/g, '$1*$2');

  // Handle simple juxtaposed single-letter variables like xy -> x*y, unless inside reserved func
  s = s.replace(/[a-zA-Z]{2,}/g, (word) => {
    if (RESERVED_FUNCS.has(word.toLowerCase())) return word;
    return word.split('').join('*');
  });

  return s;
}

export function normalizeExpression(input: string): string {
  const cleaned = cleanRawMathText(input);
  if (!cleaned) return '';

  if (cleaned.includes('=')) {
    const parts = cleaned.split('=');
    if (parts.length === 2) {
      return `${insertImplicitMultiplication(parts[0])}=${insertImplicitMultiplication(parts[1])}`;
    }
  }

  return insertImplicitMultiplication(cleaned);
}

/**
 * Extracts a differentiation target when text looks like:
 *   "Differentiate 3x^2 + 5x", "d/dx (3x^2 + 5x)", "Find dy/dx for y = 3x^2 + 5x"
 */
export function parseDifferentiationProblem(text: string): {
  isDifferentiation: boolean;
  variable: string;
  targetExpression: string;
} {
  const raw = text.trim();

  // Check d/dx (...) or d/dt [...]
  const ddxMatch = raw.match(/d\s*\/\s*d([a-zA-Z])\s*(?:of\s*)?(?:\(|\[)?(.+?)(?:\)|\])?$/i);
  if (ddxMatch) {
    const variable = ddxMatch[1];
    const body = ddxMatch[2].replace(/[)\]]$/, '').trim();
    // Strip trailing unmatched )
    const balancedBody = balanceTrailingParen(body);
    return {
      isDifferentiation: true,
      variable,
      targetExpression: normalizeExpression(balancedBody),
    };
  }

  // Check "differentiate y = 3x^2 + 5x" or "find dy/dx if y = 3x^2 + 5x"
  if (/\b(differentiate|derivative|dy\s*\/\s*dx|f'\s*\(|find\s+d\/d[a-z])\b/i.test(raw)) {
    const varMatch = raw.match(/d\s*\/\s*d([a-zA-Z])|with\s+respect\s+to\s+([a-zA-Z])|f'\s*\(([a-zA-Z])\)/i);
    const variable = varMatch?.[1] || varMatch?.[2] || varMatch?.[3] || 'x';

    // Pull expression after "y =", "f(x) =", "of", or "differentiate"
    const eqMatch = raw.match(/(?:y|f\([a-zA-Z]\))\s*=\s*(.+)$/i);
    if (eqMatch) {
      return {
        isDifferentiation: true,
        variable,
        targetExpression: normalizeExpression(eqMatch[1].replace(/[.,;]+$/, '')),
      };
    }

    const stripped = raw
      .replace(/^.*?\b(?:differentiate|derivative\s+of|find\s+the\s+derivative\s+of)\s+/i, '')
      .replace(/\bwith\s+respect\s+to\s+[a-zA-Z].*$/i, '')
      .trim();

    return {
      isDifferentiation: true,
      variable,
      targetExpression: normalizeExpression(stripped),
    };
  }

  return { isDifferentiation: false, variable: 'x', targetExpression: '' };
}

function balanceTrailingParen(s: string): string {
  const opens = (s.match(/\(/g) || []).length;
  const closes = (s.match(/\)/g) || []).length;
  if (closes > opens) {
    return s.slice(0, s.length - (closes - opens));
  }
  return s;
}

/**
 * Splits multi-root answers such as "x = 2 or x = 3", "x = 2, -3", "x = ±3".
 */
export function parseRootAssignment(text: string): { variable: string; roots: string[] } | null {
  const cleaned = text
    .trim()
    .replace(/[−–—]/g, '-')
    .replace(/^[⇒→∴=>]+\s*/, '')
    .replace(/[.,;]+$/, '');

  // Handle x = ±3 or x = +/- 3
  const pmMatch = cleaned.match(/^([a-zA-Z])\s*=\s*(?:±|\+\/-)\s*(.+)$/);
  if (pmMatch) {
    const val = normalizeExpression(pmMatch[2]);
    return { variable: pmMatch[1], roots: [val, `-(${val})`] };
  }

  // Handle "x = 2 or x = 3" / "x = 2, x = 3"
  const multiVarParts = cleaned.split(/\s*(?:\bor\b|,|;)\s*/i).filter(Boolean);
  if (multiVarParts.length >= 2) {
    const roots: string[] = [];
    let variable = '';
    for (const part of multiVarParts) {
      const m = part.match(/^([a-zA-Z])\s*=\s*(.+)$/);
      if (m) {
        if (!variable) variable = m[1];
        if (m[1] !== variable) return null;
        roots.push(normalizeExpression(m[2]));
      } else if (variable && /^[0-9\-+*/^().\s]+$/.test(part)) {
        roots.push(normalizeExpression(part));
      } else {
        return null;
      }
    }
    if (variable && roots.length >= 2) {
      return { variable, roots };
    }
  }

  // Single root assignment "x = 6"
  const singleMatch = cleaned.match(/^([a-zA-Z])\s*=\s*([^=]+)$/);
  if (singleMatch) {
    return {
      variable: singleMatch[1],
      roots: [normalizeExpression(singleMatch[2])],
    };
  }

  return null;
}

export function detectVariables(expr: string): string[] {
  const matches = expr.match(/[a-zA-Z]+/g) || [];
  const vars = new Set<string>();
  for (const m of matches) {
    if (!RESERVED_FUNCS.has(m.toLowerCase())) {
      vars.add(m);
    }
  }
  return Array.from(vars).sort();
}

export function formatMathDisplay(expr: string): string {
  return expr
    .replace(/\*/g, '·')
    .replace(/\s*=\s*/g, ' = ')
    .replace(/([0-9a-zA-Z)])\+([0-9a-zA-Z(])/g, '$1 + $2')
    .replace(/([0-9a-zA-Z)])-([0-9a-zA-Z(])/g, '$1 - $2');
}

/**
 * Best-effort conversion of simple algebraic expressions to LaTeX for KaTeX rendering.
 */
export function expressionToLatex(expr: string): string {
  let s = expr.trim();
  if (!s) return '';

  // Normalize multiplication dots/asterisks cleanly
  s = s.replace(/[−–—]/g, '-');
  s = s.replace(/\s*×\s*/g, ' \\times ');
  s = s.replace(/\s*÷\s*/g, ' \\div ');
  s = s.replace(/(\d)\s*\*\s*([a-zA-Z(])/g, '$1$2');
  s = s.replace(/\)\s*\*\s*\(/g, ')(');
  s = s.replace(/([a-zA-Z])\s*\*\s*\(/g, '$1(');
  s = s.replace(/\s*\*\s*/g, ' \\cdot ');

  // Convert simple exponents like x^2 or x^(n-1)
  s = s.replace(/\^(\([^)]+\))/g, '^{$1}');
  s = s.replace(/\^(-?[0-9a-zA-Z]+)/g, '^{$1}');

  // Handle d/dx notation
  s = s.replace(/\bd\/d([a-zA-Z])\b/g, '\\frac{d}{d$1}');
  s = s.replace(/\bdy\/d([a-zA-Z])\b/g, '\\frac{dy}{d$1}');

  // Handle simple numeric fractions like 12/3 -> \frac{12}{3}
  s = s.replace(/(?<![a-zA-Z\\])(\d+)\s*\/\s*(\d+)/g, '\\frac{$1}{$2}');

  // Convert sqrt(...)
  s = s.replace(/sqrt\(([^)]+)\)/g, '\\sqrt{$1}');

  // Convert ±
  s = s.replace(/±|\+\/-/g, '\\pm ');

  return s;
}
