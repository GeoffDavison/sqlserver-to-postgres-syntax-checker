/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.1     | 2026-12-04 | GD/G   | CHECK RULES NOW FALL BACK TO THE RULE-LEVEL MESSAGE SO DETAILED MESSAGES ARE SHOWN                                                            |
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: RULE ENGINE WITH PATTERN AND CHECK RULES, AGGREGATION, OPT-IN RULES AND INLINE SUPPRESSION DIRECTIVES                        |
*/
import { mask } from './lexer.js';
import { lineIndex, locate, findCalls, splitStatements, statementAt } from './scan.js';
import { rules as allRules } from './rules/index.js';

export const SEVERITIES = ['info', 'warning', 'error'];

function buildContext(source) {
  const { text, code } = mask(source);
  const starts = lineIndex(source);
  const statements = splitStatements(code);
  const cache = new Map();
  const ctx = {
    source,
    text,
    code,
    statements,
    locate: (i) => locate(starts, i),
    statementAt: (i) => statementAt(statements, i),
    calls: (name) => {
      const key = name.toUpperCase();
      if (!cache.has(key)) cache.set(key, findCalls(ctx, name));
      return cache.get(key);
    },
    isMasked: (i) => code[i] !== text[i] && !/\s/.test(text[i]),
  };
  return ctx;
}

const DIRECTIVE = /sqlpg-ignore(-file)?(?::|\s)?\s*((?:PG-[A-Z]+-\d{3}\s*,?\s*)*)/gi;

function parseSuppressions(source) {
  const lines = source.split('\n');
  const perLine = new Map();
  let fileAll = false;
  const fileIds = new Set();
  const add = (line, ids) => {
    if (!perLine.has(line)) perLine.set(line, new Set());
    const set = perLine.get(line);
    if (ids.length === 0) set.add('*');
    ids.forEach((id) => set.add(id));
  };
  lines.forEach((text, i) => {
    DIRECTIVE.lastIndex = 0;
    let m;
    while ((m = DIRECTIVE.exec(text))) {
      const ids = (m[2].match(/PG-[A-Z]+-\d{3}/gi) || []).map((s) => s.toUpperCase());
      if (m[1]) {
        if (ids.length === 0) fileAll = true;
        ids.forEach((id) => fileIds.add(id));
      } else {
        const before = text.slice(0, m.index).replace(/(--|\/\*)\s*$/, '').trim();
        add(i + 1, ids);
        if (before === '') add(i + 2, ids);
      }
    }
  });
  return (line, id) => fileAll || fileIds.has(id) || perLine.get(line)?.has('*') || perLine.get(line)?.has(id) || false;
}

function resolve(value, ...args) {
  return typeof value === 'function' ? value(...args) : value;
}

function collectHits(rule, ctx) {
  const hits = [];
  if (rule.check) {
    for (const h of rule.check(ctx) || []) hits.push(h);
    return hits;
  }
  const view = ctx[rule.view || 'code'];
  const re = new RegExp(rule.pattern.source, rule.pattern.flags.includes('g') ? rule.pattern.flags : rule.pattern.flags + 'g');
  let m;
  while ((m = re.exec(view))) {
    if (m[0] === '') {
      re.lastIndex++;
      continue;
    }
    if (rule.view === 'text' && !rule.allowMasked && ctx.isMasked(m.index)) continue;
    if (rule.filter && !rule.filter(m, ctx)) continue;
    hits.push({
      index: m.index,
      length: m[0].length,
      message: rule.message ? resolve(rule.message, m, ctx) : undefined,
      advice: rule.advice ? resolve(rule.advice, m, ctx) : undefined,
    });
  }
  return hits;
}

/**
 * Analyses one SQL Server script.
 * options: { enable: string[] (opt-in rule ids or 'all'), ignore: string[], only: string[] (ids or categories) }
 */
export function analyse(source, options = {}) {
  const ctx = buildContext(source);
  const suppressed = parseSuppressions(source);
  const enable = new Set((options.enable || []).map((s) => s.toUpperCase()));
  const ignore = new Set((options.ignore || []).map((s) => s.toUpperCase()));
  const only = (options.only || []).map((s) => s.toUpperCase());
  const lines = source.split('\n');
  const findings = [];

  for (const rule of allRules) {
    if (ignore.has(rule.id)) continue;
    if (only.length && !only.includes(rule.id) && !only.includes(rule.category.toUpperCase())) continue;
    if (rule.optIn && !enable.has('ALL') && !enable.has(rule.id)) continue;

    const seen = new Set();
    const hits = collectHits(rule, ctx).filter((h) => {
      if (seen.has(h.index)) return false;
      seen.add(h.index);
      return true;
    });
    const located = hits
      .map((h) => ({ ...h, ...ctx.locate(h.index) }))
      .filter((h) => !suppressed(h.line, rule.id))
      .sort((a, b) => a.index - b.index);
    if (located.length === 0) continue;

    const make = (h, extra = {}) => ({
      ruleId: rule.id,
      severity: h.severity || rule.severity,
      category: rule.category,
      title: rule.title,
      message: h.message || (rule.check && rule.message ? resolve(rule.message) : rule.title),
      advice: h.advice !== undefined ? h.advice : resolve(rule.advice),
      line: h.line,
      column: h.column,
      snippet: (lines[h.line - 1] || '').replace(/\r$/, '').trim().slice(0, 200),
      ...extra,
    });

    if (rule.aggregate) {
      const first = located[0];
      const lineNos = [...new Set(located.map((h) => h.line))];
      const shown = lineNos.slice(0, 8).join(', ') + (lineNos.length > 8 ? ', ...' : '');
      const base = first.message || rule.title;
      findings.push(
        make(first, {
          message: located.length > 1 ? `${base} (${located.length} occurrences, lines ${shown})` : base,
          occurrences: located.length,
        }),
      );
    } else {
      located.forEach((h) => findings.push(make(h)));
    }
  }

  findings.sort((a, b) => a.line - b.line || a.column - b.column || a.ruleId.localeCompare(b.ruleId));
  return findings;
}

export function summarise(findings) {
  const summary = { error: 0, warning: 0, info: 0, total: findings.length };
  for (const f of findings) summary[f.severity]++;
  return summary;
}
