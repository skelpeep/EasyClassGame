import type { GamePlan } from '@teacher-gen/shared';

/**
 * Safe recursive-descent arithmetic evaluator for elementary math expressions (+, -, *, /, parentheses).
 * Never uses eval() or Function().
 */
function safeEvalArithmetic(expr: string): number | null {
  const normalized = expr
    .replace(/×|✕|x|X/g, '*')
    .replace(/÷/g, '/')
    .replace(/（/g, '(')
    .replace(/）/g, ')')
    .replace(/\s+/g, '');

  if (!/^[0-9+\-*/().]+$/.test(normalized)) return null;
  if (!/[+\-*/]/.test(normalized)) return null;

  let pos = 0;

  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;
    while (pos < normalized.length && (normalized[pos] === '+' || normalized[pos] === '-')) {
      const op = normalized[pos++];
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parseFactor();
    if (left === null) return null;
    while (pos < normalized.length && (normalized[pos] === '*' || normalized[pos] === '/')) {
      const op = normalized[pos++];
      const right = parseFactor();
      if (right === null) return null;
      if (op === '/') {
        if (right === 0) return null;
        left = left / right;
      } else {
        left = left * right;
      }
    }
    return left;
  }

  function parseFactor(): number | null {
    if (normalized[pos] === '(') {
      pos++;
      const val = parseExpression();
      if (val === null || normalized[pos] !== ')') return null;
      pos++;
      return val;
    }
    const start = pos;
    if (normalized[pos] === '-') pos++;
    while (pos < normalized.length && /[0-9.]/.test(normalized[pos])) {
      pos++;
    }
    if (pos === start || (pos === start + 1 && normalized[start] === '-')) return null;
    const num = Number(normalized.slice(start, pos));
    return Number.isFinite(num) ? num : null;
  }

  const result = parseExpression();
  if (result === null || pos !== normalized.length || !Number.isFinite(result)) {
    return null;
  }
  return Math.round(result * 10000) / 10000;
}

function extractArithmeticExpression(question: string): string | null {
  // Match simple forms like "28 + 15 = ?", "7 × 8 =", "(12 + 8) ÷ 4 = ？", "9 × 6"
  const cleaned = question.trim();
  const eqMatch = cleaned.match(/^([0-9\s+\-×✕÷*/().（）]+?)\s*=\s*[?？_（）()]*$/);
  if (eqMatch) return eqMatch[1];

  if (/^[0-9\s+\-×✕÷*/().（）]+$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

export function verifyMathInPlan(plan: GamePlan): { plan: GamePlan; fixedCount: number } {
  if (!Array.isArray(plan.items)) return { plan, fixedCount: 0 };

  let fixedCount = 0;
  const verifiedItems = plan.items.map((item) => {
    const expr = extractArithmeticExpression(String(item.question ?? ''));
    if (!expr) return item;

    const computed = safeEvalArithmetic(expr);
    if (computed === null) return item;

    const expectedStr = String(computed);
    const currentAnswer = String(item.answer ?? '').trim();

    if (currentAnswer === expectedStr) {
      return item;
    }

    fixedCount++;
    let nextOptions = item.options ? [...item.options] : undefined;
    if (nextOptions && !nextOptions.includes(expectedStr)) {
      const wrongIdx = nextOptions.indexOf(currentAnswer);
      if (wrongIdx >= 0) {
        nextOptions[wrongIdx] = expectedStr;
      } else if (nextOptions.length > 0) {
        nextOptions[0] = expectedStr;
      }
    }

    return {
      ...item,
      answer: expectedStr,
      ...(nextOptions ? { options: nextOptions } : {}),
    };
  });

  return {
    plan: { ...plan, items: verifiedItems },
    fixedCount,
  };
}
