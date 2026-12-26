import type { ReactNode } from 'react';
import katex from 'katex';

/**
 * Normalizes simple algebraic or LaTeX expressions into clean KaTeX LaTeX.
 */
export function toLatex(expr: string): string {
  let s = expr.trim();
  if (!s) return '';
  s = s.replace(/[−–—]/g, '-');
  s = s.replace(/[′’]/g, "'");
  s = s.replace(/\s*×\s*/g, ' \\times ');
  s = s.replace(/\s*÷\s*/g, ' \\div ');
  // Normalize exponents with or without braces so e^-2x always renders as e^{-2x}
  s = s.replace(/\^(\([^)]+\))/g, '^{$1}');
  s = s.replace(/\^(-?[0-9a-zA-Z]+)/g, '^{$1}');
  // If it already contains explicit LaTeX commands, render directly without breaking them
  if (/\\(?:int|frac|cdot|left|right|sqrt|sum|lim|sin|cos|tan|ln|log|pi|alpha|beta|theta|infty|pm|leq|geq|neq|times|div|partial|text|colon)/.test(s)) {
    return s;
  }
  s = s.replace(/(\d)\s*\*\s*([a-zA-Z(])/g, '$1$2');
  s = s.replace(/\)\s*\*\s*\(/g, ')(');
  s = s.replace(/([a-zA-Z])\s*\*\s*\(/g, '$1(');
  s = s.replace(/\s*\*\s*/g, ' \\cdot ');
  s = s.replace(/\bd\/d([a-zA-Z])\b/g, '\\frac{d}{d$1}');
  s = s.replace(/\bdy\/d([a-zA-Z])\b/g, '\\frac{dy}{d$1}');
  s = s.replace(/(?<![a-zA-Z\\])(\d+)\s*\/\s*(\d+)/g, '\\frac{$1}{$2}');
  s = s.replace(/sqrt\(([^)]+)\)/g, '\\sqrt{$1}');
  s = s.replace(/±|\+\/-/g, '\\pm ');
  // Keep connecting short words upright with spacing inside math lines
  s = s.replace(/\s+\b(and|or|where|for|with)\b\s+/gi, ' \\;\\text{$1}\\; ');
  return s;
}

/**
 * Returns true if the string contains LaTeX or clear mathematical syntax
 * (including plain equations like "(r - 2)(r - 3) = 0" or "A = 2 - B").
 */
export function containsMathNotation(text: string): boolean {
  const s = text.trim();
  if (!s) return false;
  if (/\\(?:int|frac|cdot|left|right|sqrt|sum|lim|sin|cos|tan|ln|log|pi|alpha|beta|theta|infty|pm|times|div|partial)/.test(s)) {
    return true;
  }
  if (/[∫∑√±≤≥≠×÷^=]/.test(s)) return true;
  // Simple algebraic expressions like "3x - 6" or "2(x + 1)" without "="
  if (/^[0-9a-zA-Z()'+\-−*/.,\s]+$/.test(s) && /[+\-−*/]/.test(s) && !/[a-zA-Z]{3,}\s+[a-zA-Z]{3,}/.test(s)) {
    return true;
  }
  return false;
}

/**
 * Returns true if the string looks like a natural-language sentence rather than a math line.
 */
function looksLikeProse(text: string): boolean {
  // Strip explicit LaTeX commands and $...$ segments before counting plain words
  const cleaned = text
    .replace(/\$[^$]+\$/g, ' ')
    .replace(/\\(?:text|mathrm)\{[^}]*\}/g, ' ')
    .replace(/\\[a-zA-Z]+/g, ' ');
  const words = cleaned.match(/[A-Za-z]{2,}/g) || [];
  // Ignore common math function names and variable identifiers
  const nonMathWords = words.filter(
    (w) => !/^(sin|cos|tan|cot|sec|csc|log|ln|exp|lim|dx|dy|dt|du|dv|or|and)$/i.test(w)
  );
  return nonMathWords.length >= 2 || /\?$/.test(text.trim());
}

/**
 * Renders a math expression cleanly via KaTeX, falling back safely to text.
 */
export function MathFormula({
  expr,
  display = false,
  className = '',
}: {
  expr: string;
  display?: boolean;
  className?: string;
}) {
  try {
    const html = katex.renderToString(toLatex(expr), {
      displayMode: display,
      throwOnError: false,
      strict: false,
    });
    return <span className={`ms-katex-inline ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
  } catch {
    return <span className={className}>{expr}</span>;
  }
}

/**
 * Renders inline math segments inside normal prose sentences while keeping every
 * English word in upright normal text (never squishing words in KaTeX math mode).
 */
function renderMixedProse(text: string, className = '') {
  if (/\$[^$]+\$/.test(text)) {
    const parts = text.split(/(\$[^$]+\$)/g);
    return (
      <span className={className}>
        {parts.map((part, idx) =>
          part.startsWith('$') && part.endsWith('$') ? (
            <MathFormula key={idx} expr={part.slice(1, -1)} />
          ) : (
            <span key={idx}>{part}</span>
          )
        )}
      </span>
    );
  }

  // Match standalone inline math snippets (equations like "r - 2 = 0", "u = x", powers like "e^x", "x^2", LaTeX commands)
  const tokenRegex =
    /(\\[a-zA-Z]+(?:\{[^}]*\})*|\([^()]{1,20}\)\s*=\s*-?[0-9a-zA-Z]+|[A-Za-z0-9]+(?:\s*[+\-−*/]\s*[A-Za-z0-9]+)*\s*=\s*-?[0-9a-zA-Z()+\-−*/^]+|[a-zA-Z]\^(?:\{[^}]+\}|\([^)]+\)|-?[0-9a-zA-Z]+)|∫\s*[^\s,.;?!]+(?:\s+[^\s,.;?!]+){0,3})/g;

  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    nodes.push(<MathFormula key={key++} expr={token} />);
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return <span className={className}>{nodes}</span>;
}

/**
 * Smart text & math renderer:
 * - Renders English words/labels as normal upright text (never "Auxiliaryequation").
 * - Renders ALL math expressions consistently with KaTeX (never mixing typewriter & KaTeX).
 * - Splits "math : math" lines (like "y(0) = 2 : A + B = 2") into two clean KaTeX segments.
 * - Handles prose lines (hints, tutor messages) without collapsing words into math mode.
 */
export function SmartMathLine({
  text,
  className = '',
  prose = false,
}: {
  text: string;
  className?: string;
  prose?: boolean;
}) {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // Explicit prose mode (used in Hint / Ask teacher): keep words as normal text, KaTeX only for math snippets
  if (prose) {
    return renderMixedProse(trimmed, className);
  }

  // Plain label or sentence with zero math notation
  if (!containsMathNotation(trimmed)) {
    return <span className={`font-sans ${className}`}>{trimmed}</span>;
  }

  // Explicit $...$ delimited segments
  if (/\$[^$]+\$/.test(trimmed)) {
    return renderMixedProse(trimmed, className);
  }

  // Leading word label followed by colon and math, e.g. "Q. Solve: ...", "Auxiliary equation : r^2 - 5r + 6 = 0", "Step 1: ..."
  const labelColonMatch = trimmed.match(/^([A-Za-z][A-Za-z0-9\s.'()/-]{0,36}?)\s*:\s+(.+)$/);
  if (labelColonMatch && !/[=+^\\∫∑√]/.test(labelColonMatch[1])) {
    const label = labelColonMatch[1].trim();
    const rest = labelColonMatch[2].trim();
    return (
      <span className={`inline-flex flex-wrap items-baseline gap-x-1.5 ${className}`}>
        <span className="font-sans font-semibold text-ink">{label}:</span>
        {looksLikeProse(rest) ? renderMixedProse(rest) : <MathFormula expr={rest} />}
      </span>
    );
  }

  // Math on both sides of a colon, e.g. "y(0) = 2 : A + B = 2"
  const mathColonMatch = trimmed.match(/^(.+?)\s*:\s+(.+)$/);
  if (mathColonMatch && containsMathNotation(mathColonMatch[1]) && containsMathNotation(mathColonMatch[2])) {
    return (
      <span className={`inline-flex flex-wrap items-baseline gap-x-1.5 ${className}`}>
        <MathFormula expr={mathColonMatch[1].trim()} />
        <span className="font-sans text-ink/70">:</span>
        <MathFormula expr={mathColonMatch[2].trim()} />
      </span>
    );
  }

  // Leading multi-word label WITHOUT a colon before math, e.g. "Auxiliary equation r^2 - 5r + 6 = 0"
  const bareLabelMatch = trimmed.match(/^([A-Za-z]{2,}(?:\s+[A-Za-z]{2,})+)\s+([a-zA-Z0-9\\([∫∑√+-].*[=^\\∫∑√].*)$/);
  if (bareLabelMatch && !looksLikeProse(bareLabelMatch[2])) {
    return (
      <span className={`inline-flex flex-wrap items-baseline gap-x-1.5 ${className}`}>
        <span className="font-sans font-semibold text-ink">{bareLabelMatch[1].trim()}</span>
        <MathFormula expr={bareLabelMatch[2].trim()} />
      </span>
    );
  }

  // Natural-language prose that happens to mention math (e.g. a question prompt or hint)
  if (looksLikeProse(trimmed)) {
    return renderMixedProse(trimmed, className);
  }

  // Pure math line — render consistently with KaTeX
  return <MathFormula expr={trimmed} className={className} />;
}
