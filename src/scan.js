/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: SCANNING HELPERS FOR LINE LOOKUP, PREVIOUS WORD, BALANCED PARENTHESES, FUNCTION CALL ARGUMENTS AND STATEMENT SPLITTING       |
*/

export function lineIndex(source) {
  const starts = [0];
  for (let i = 0; i < source.length; i++) if (source[i] === '\n') starts.push(i + 1);
  return starts;
}

export function locate(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo + 1, column: offset - starts[lo] + 1 };
}

/** Upper-cased word before idx, skipping whitespace and '('. Returns ',' for a comma, '' otherwise. */
export function prevWord(code, idx) {
  let i = idx - 1;
  while (i >= 0 && /[\s(]/.test(code[i])) i--;
  if (i < 0) return '';
  if (code[i] === ',') return ',';
  let j = i;
  while (j >= 0 && /[A-Za-z_]/.test(code[j])) j--;
  return code.slice(j + 1, i + 1).toUpperCase();
}

export function matchParen(code, open) {
  let depth = 0;
  for (let i = open; i < code.length; i++) {
    const c = code[i];
    if (c === '(') depth++;
    else if (c === ')') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function trimRange(code, a, b) {
  while (a < b && /\s/.test(code[a])) a++;
  while (b > a && /\s/.test(code[b - 1])) b--;
  return { start: a, end: b };
}

export function splitArgs(code, from, to) {
  const out = [];
  let depth = 0;
  let s = from;
  for (let i = from; i < to; i++) {
    const c = code[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) {
      out.push(trimRange(code, s, i));
      s = i + 1;
    }
  }
  out.push(trimRange(code, s, to));
  return out;
}

/** Finds NAME( ... ) calls and returns their arguments, with text taken from the unmasked view. */
export function findCalls(ctx, name) {
  const re = new RegExp(`\\b${name}\\s*\\(`, 'gi');
  const calls = [];
  let m;
  while ((m = re.exec(ctx.code))) {
    const open = m.index + m[0].length - 1;
    const close = matchParen(ctx.code, open);
    if (close === -1) continue;
    const args = splitArgs(ctx.code, open + 1, close).map((r) => ({
      ...r,
      text: ctx.text.slice(r.start, r.end),
    }));
    calls.push({ index: m.index, length: close + 1 - m.index, open, close, args });
  }
  return calls;
}

const STARTERS = new Set([
  'INSERT', 'UPDATE', 'DELETE', 'MERGE', 'EXEC', 'EXECUTE', 'DECLARE', 'WHILE', 'PRINT', 'RETURN',
  'DROP', 'TRUNCATE', 'COMMIT', 'ROLLBACK', 'RAISERROR', 'THROW', 'USE', 'GO', 'BREAK', 'CONTINUE',
  'GOTO', 'WAITFOR', 'IF', 'ELSE', 'BEGIN', 'END', 'CREATE', 'ALTER', 'GRANT', 'REVOKE', 'DENY',
  'SET', 'SELECT', 'WITH',
]);
const WITH_OPTIONS = new Set(['SCHEMABINDING', 'ENCRYPTION', 'RECOMPILE', 'EXECUTE', 'NATIVE_COMPILATION', 'VIEW_METADATA', 'CHECK', 'NOCHECK']);

function firstOnLine(code, idx) {
  let i = idx - 1;
  while (i >= 0 && code[i] !== '\n') {
    if (!/\s/.test(code[i])) return false;
    i--;
  }
  return true;
}

function splits(up, cur, prev, code, idx) {
  if (up === 'GO') return true;
  if (up === 'SET') return cur.first !== 'UPDATE' && cur.first !== 'MERGE';
  if (up === 'DROP') return cur.first !== 'ALTER';
  if (up === 'ALTER') return !(cur.first === 'ALTER' && /^\s*COLUMN\b/i.test(code.slice(idx + 5)));
  if (up === 'WITH') {
    const next = /^\s*([A-Za-z_]+|\()/.exec(code.slice(idx + 4));
    if (!next || next[1] === '(' || WITH_OPTIONS.has(next[1].toUpperCase())) return false;
    return true;
  }
  if (['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'MERGE'].includes(up)) {
    if (['UNION', 'ALL', 'EXCEPT', 'INTERSECT', 'FOR', 'ON', 'OF', 'AFTER', 'BEFORE', 'THEN'].includes(prev)) return false;
    if (cur.first === 'MERGE') return false;
    if (cur.first === 'WITH' && !cur.cteMain) {
      cur.cteMain = true;
      return false;
    }
    if (up === 'SELECT' && cur.first === 'INSERT' && !/\bVALUES\b/i.test(code.slice(cur.start, idx))) return false;
  }
  return true;
}

/**
 * Heuristic statement splitter for T-SQL, which does not require terminators.
 * A new statement starts at a terminating semicolon or at a statement keyword
 * that is first on its line at parenthesis depth zero.
 */
export function splitStatements(code) {
  const tokRe = /[A-Za-z_@#$][\w@#$]*|[();]/g;
  const out = [];
  let cur = null;
  let depth = 0;
  let caseDepth = 0;
  let prev = '';
  const open = (idx, word) => {
    cur = { start: idx, end: idx, first: word.toUpperCase() };
  };
  const close = (end) => {
    if (!cur) return;
    cur.end = end;
    out.push(cur);
    cur = null;
  };
  let m;
  while ((m = tokRe.exec(code))) {
    const tok = m[0];
    const idx = m.index;
    const up = tok.toUpperCase();
    if (tok === '(') {
      depth++;
      if (!cur) open(idx, '(');
    } else if (tok === ')') {
      depth = Math.max(0, depth - 1);
    } else if (tok === ';') {
      close(idx + 1);
      depth = 0;
      caseDepth = 0;
    } else {
      if (up === 'CASE') caseDepth++;
      const isCaseEnd = up === 'END' && caseDepth > 0;
      if (isCaseEnd) caseDepth--;
      if (!cur) open(idx, tok);
      else if (!isCaseEnd && depth === 0 && caseDepth === 0 && STARTERS.has(up) && firstOnLine(code, idx) && splits(up, cur, prev, code, idx)) {
        close(idx);
        open(idx, tok);
      }
    }
    prev = up;
  }
  close(code.length);
  return out;
}

export function statementAt(statements, idx) {
  let lo = 0;
  let hi = statements.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const s = statements[mid];
    if (idx < s.start) hi = mid - 1;
    else if (idx >= s.end) lo = mid + 1;
    else return s;
  }
  return null;
}
