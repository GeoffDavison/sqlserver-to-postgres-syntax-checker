/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: TEXT, JSON AND MARKDOWN REPORTERS                                                                                           |
*/
import { summarise } from './engine.js';

const COLOURS = { error: '\x1b[31m', warning: '\x1b[33m', info: '\x1b[36m', dim: '\x1b[2m', bold: '\x1b[1m', reset: '\x1b[0m' };

function paint(on, key, s) {
  return on ? `${COLOURS[key]}${s}${COLOURS.reset}` : s;
}

/** results: [{ file, findings }] */
export function formatText(results, { colour = false } = {}) {
  const out = [];
  const all = [];
  for (const { file, findings } of results) {
    if (findings.length === 0) continue;
    out.push(paint(colour, 'bold', file));
    for (const f of findings) {
      all.push(f);
      out.push(`  ${f.line}:${f.column}  ${paint(colour, f.severity, f.severity.padEnd(7))} ${f.ruleId}  ${f.message}`);
      if (f.snippet) out.push(paint(colour, 'dim', `      > ${f.snippet}`));
      if (f.advice) out.push(`      Fix: ${f.advice}`);
    }
    out.push('');
  }
  const s = summarise(all);
  out.push(`${s.total} finding${s.total === 1 ? '' : 's'} in ${results.length} file${results.length === 1 ? '' : 's'}: ${s.error} error, ${s.warning} warning, ${s.info} info`);
  return out.join('\n');
}

export function formatJson(results) {
  const all = results.flatMap((r) => r.findings);
  return JSON.stringify(
    {
      summary: summarise(all),
      files: results.map((r) => ({ file: r.file, findings: r.findings })),
    },
    null,
    2,
  );
}

export function formatMarkdown(results) {
  const all = results.flatMap((r) => r.findings);
  const s = summarise(all);
  const out = ['# SQL Server to PostgreSQL check', '', `${s.total} findings: ${s.error} errors, ${s.warning} warnings, ${s.info} info.`, ''];
  for (const { file, findings } of results) {
    if (findings.length === 0) continue;
    out.push(`## ${file}`, '', '| Line | Severity | Rule | Finding |', '|------|----------|------|---------|');
    for (const f of findings) {
      out.push(`| ${f.line} | ${f.severity} | ${f.ruleId} | ${f.message.replace(/\|/g, '\\|')} |`);
    }
    out.push('');
    for (const f of findings.filter((x) => x.advice)) {
      out.push(`- **${f.ruleId}** (line ${f.line}): ${f.advice}`);
    }
    out.push('');
  }
  return out.join('\n');
}

export const formatters = { text: formatText, json: formatJson, markdown: formatMarkdown };
