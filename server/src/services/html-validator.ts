import vm from 'node:vm';
import { extractGameData } from '@teacher-gen/shared';

export interface HtmlValidationResult {
  valid: boolean;
  issues: string[];
}

/**
 * Lightweight, zero-execution static validator for AI-generated single-file HTML5 games.
 * Checks HTML structural completeness, GAME_DATA JSON validity, and V8 JS syntax via `new vm.Script`.
 */
export function validateGeneratedHtml(html: string): HtmlValidationResult {
  const issues: string[] = [];
  const trimmed = html.trim();

  if (trimmed.length < 200) {
    issues.push('生成的 HTML 代码过短，疑似未完整输出');
    return { valid: false, issues };
  }

  if (!/<html[\s>]/i.test(trimmed) || !/<body[\s>]/i.test(trimmed)) {
    issues.push('缺少完整的 <html> 或 <body> 结构');
  }

  if (!/<\/html>/i.test(trimmed) && !/<\/body>/i.test(trimmed)) {
    issues.push('HTML 代码尾部疑似被截断，缺少闭合标签 </body> 或 </html>');
  }

  // Validate GAME_DATA block if markers exist
  if (trimmed.includes('GAME_DATA_START') && !extractGameData(trimmed)) {
    issues.push('GAME_DATA_START 与 GAME_DATA_END 之间的 JSON 数据格式不合法（请确保使用标准双引号 JSON，无注释和尾逗号）');
  }

  // Parse every inline <script> tag with V8 syntax parser (compiles only, never runs)
  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  let scriptIndex = 0;

  while ((match = scriptRegex.exec(trimmed)) !== null) {
    scriptIndex++;
    const attrs = match[1] || '';
    // Skip non-JS script blocks like application/json
    const typeMatch = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i);
    if (typeMatch) {
      const t = typeMatch[1].toLowerCase();
      if (!t.includes('javascript') && !t.includes('ecmascript') && t !== 'module') {
        continue;
      }
    }

    const code = match[2].trim();
    if (!code) continue;

    try {
      new vm.Script(code, { filename: `inline-script-${scriptIndex}.js` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      issues.push(`第 ${scriptIndex} 段 <script> 存在 JavaScript 语法错误：${msg}`);
    }
  }

  if (scriptIndex === 0) {
    issues.push('未检测到任何 <script> 交互脚本，游戏无法运行');
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}
