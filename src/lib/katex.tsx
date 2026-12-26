import katex from 'katex';

/**
 * Normalizes simple algebraic or LaTeX expressions into clean KaTeX LaTeX.
 */
export function toLatex(expr: string): string {
  let s = expr.trim();
  if (!s) return '';
  s = s.replace(/[−–—]/g, '-');
  s = s.replace(/\s*×\s*/g, ' \\times ');
  s = s.replace(/\s*÷\s*/g, ' \\div ');
  // If it already contains explicit LaTeX commands, render directly without breaking them
  if (/\\(?:int|frac|cdot|left|right|sqrt|sum|lim|sin|cos|tan|ln|log|pi|alpha|beta|theta|infty|pm|leq|geq|neq|times|div|partial)/.test(s)) {
    return s;
  }
  s = s.replace(/(\d)\s*\*\s*([a-zA-Z(])/g, '$1$2');
  s = s.replace(/\)\s*\*\s*\(/g, ')(');
  s = s.replace(/([a-zA-Z])\s*\*\s*\(/g, '$1(');
  s = s.replace(/\s*\*\s*/g, ' \\cdot ');
  s = s.replace(/\^(\([^)]+\))/g, '^{$1}');
  s = s.replace(/\^(-?[0-9a-zA-Z]+)/g, '^{$1}');
  s = s.replace(/\bd\/d([a-zA-Z])\b/g, '\\frac{d}{d$1}');
  s = s.replace(/\bdy\/d([a-zA-Z])\b/g, '\\frac{dy}{d$1}');
  s = s.replace(/(?<![a-zA-Z\\])(\d+)\s*\/\s*(\d+)/g, '\\frac{$1}{$2}');
  s = s.replace(/sqrt\(([^)]+)\)/g, '\\sqrt{$1}');
  s = s.replace(/±|\+\/-/g, '\\pm ');
  return s;
}

/**
 * Detects whether a string is primarily a mathematical expression or contains LaTeX.
 */
export function containsMathNotation(text: string): boolean {
  return /\\(?:int|frac|cdot|left|right|sqrt|sum|lim|sin|cos|tan|ln|log|pi|alpha|beta|theta|infty|pm|times|div|partial)|∫|∑|√|\^[0-9a-zA-Z({]/.test(
    text
  );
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
    return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
  } catch {
    return <span className={`type ${className}`}>{expr}</span>;
  }
}

/**
 * Smart text renderer: strips leading labels like "Q. Evaluate:" or "Solution:" and
 * renders the math portion with KaTeX so students never see raw `\int` / `\frac` strings.
 */
export function SmartMathLine({ text, className = '' }: { text: string; className?: string }) {
  const trimmed = text.trim();
  if (!containsMathNotation(trimmed)) {
    return <span className={className}>{trimmed}</span>;
  }

  // Split optional leading label like "Q. Evaluate:" / "Solution:" / "Ans:"
  const prefixMatch = trimmed.match(/^((?:Q\.?\s*\d*\.?\s*)?(?:Evaluate|Solve|Simplify|Find|Differentiate|Integrate|Solution|Answer|Ans|Step\s*\d+)\s*:?)\s+(.+)$/i);
  if (prefixMatch && prefixMatch[2]) {
    const label = prefixMatch[1];
    const rest = prefixMatch[2].replace(/^:\s*/, '');
    return (
      <span className={className}>
        <span className="font-bold mr-1.5">{label}</span>
        <MathFormula expr={rest} />
      </span>
    );
  }

  // Otherwise render inline dollar segments or the whole expression
  if (/\$[^$]+\$/.test(trimmed)) {
    const parts = trimmed.split(/(\$[^$]+\$)/g);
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

  return <MathFormula expr={trimmed} className={className} />;
}
