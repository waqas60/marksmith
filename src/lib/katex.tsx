import katex from 'katex';

/**
 * Converts clean algebraic text into LaTeX so KaTeX renders equations crisply.
 */
export function toLatex(expr: string): string {
  let s = expr.trim();
  if (!s) return '';
  s = s.replace(/[−–—]/g, '-');
  s = s.replace(/\s*×\s*/g, ' \\times ');
  s = s.replace(/\s*÷\s*/g, ' \\div ');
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
    return (
      <span
        className={className}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    );
  } catch {
    return <span className={`type ${className}`}>{expr}</span>;
  }
}
