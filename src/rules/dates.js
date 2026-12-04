/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.1     | 2026-12-04 | GD/G   | DATEADD CASTS STRING LITERALS, MILLISECOND EXTRACT NOTE, LOCALTIMESTAMP AND CONVERT WORDING CORRECTED                                        |
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: DATE AND TIME RULES FOR GETDATE, DATEADD, DATEDIFF BOUNDARIES, DATEPART, WEEKDAY, CONVERT STYLES, LITERALS AND TIME ZONES   |
*/

const UNIT = {
  year: 'year', yy: 'year', yyyy: 'year', quarter: 'quarter', qq: 'quarter', q: 'quarter',
  month: 'month', mm: 'month', m: 'month', dayofyear: 'doy', dy: 'doy', y: 'doy', day: 'day', dd: 'day', d: 'day',
  week: 'week', wk: 'week', ww: 'week', weekday: 'dow', dw: 'dow', w: 'dow', hour: 'hour', hh: 'hour',
  minute: 'minute', mi: 'minute', n: 'minute', second: 'second', ss: 'second', s: 'second',
  millisecond: 'millisecond', ms: 'millisecond',
};
const wrap = (s) => (/^[\w."]+$|^\(.*\)$/.test(s.trim()) ? s.trim() : `(${s.trim()})`);

const STYLES = {
  1: 'MM/DD/YY', 2: 'YY.MM.DD', 3: 'DD/MM/YY', 4: 'DD.MM.YY', 5: 'DD-MM-YY', 6: 'DD Mon YY', 7: 'Mon DD, YY',
  10: 'MM-DD-YY', 11: 'YY/MM/DD', 12: 'YYMMDD', 20: 'YYYY-MM-DD HH24:MI:SS', 21: 'YYYY-MM-DD HH24:MI:SS.MS',
  23: 'YYYY-MM-DD', 100: 'Mon DD YYYY HH12:MIAM', 101: 'MM/DD/YYYY', 102: 'YYYY.MM.DD', 103: 'DD/MM/YYYY',
  104: 'DD.MM.YYYY', 105: 'DD-MM-YYYY', 106: 'DD Mon YYYY', 107: 'Mon DD, YYYY', 108: 'HH24:MI:SS',
  110: 'MM-DD-YYYY', 111: 'YYYY/MM/DD', 112: 'YYYYMMDD', 120: 'YYYY-MM-DD HH24:MI:SS',
  121: 'YYYY-MM-DD HH24:MI:SS.MS', 126: 'YYYY-MM-DD"T"HH24:MI:SS.MS', 127: 'YYYY-MM-DD"T"HH24:MI:SS.MS',
};

const NOW_MAP = {
  GETDATE: 'localtimestamp (local time, no zone) or now() (timestamptz)',
  GETUTCDATE: "now() AT TIME ZONE 'utc'",
  SYSDATETIME: 'localtimestamp',
  SYSUTCDATETIME: "now() AT TIME ZONE 'utc'",
  SYSDATETIMEOFFSET: 'now()',
};

function dateAdd(c) {
  const [u, n, e] = c.args;
  if (!u || !n || !e) return undefined;
  const unit = UNIT[u.text.toLowerCase()];
  if (!unit) return undefined;
  const iv = { quarter: "interval '3 months'", dow: "interval '1 day'", doy: "interval '1 day'" }[unit] || `interval '1 ${unit}'`;
  const base = /^N?'/.test(e.text.trim()) ? `${e.text.trim().replace(/^N/, '')}::timestamp` : wrap(e.text);
  return `${base} + ${wrap(n.text)} * ${iv}`;
}

function dateDiff(c) {
  const [u, a, b] = c.args;
  if (!u || !a || !b) return undefined;
  const unit = UNIT[u.text.toLowerCase()];
  const A = a.text.trim();
  const B = b.text.trim();
  const ex = (f, x) => `EXTRACT(${f} FROM ${x})`;
  switch (unit) {
    case 'year': return `${ex('YEAR', B)} - ${ex('YEAR', A)}`;
    case 'quarter': return `(${ex('YEAR', B)} * 4 + ${ex('QUARTER', B)}) - (${ex('YEAR', A)} * 4 + ${ex('QUARTER', A)})`;
    case 'month': return `(${ex('YEAR', B)} * 12 + ${ex('MONTH', B)}) - (${ex('YEAR', A)} * 12 + ${ex('MONTH', A)})`;
    case 'day': return `${wrap(B)}::date - ${wrap(A)}::date`;
    case 'week': return `(date_trunc('week', ${wrap(B)} + interval '1 day')::date - date_trunc('week', ${wrap(A)} + interval '1 day')::date) / 7`;
    case 'hour': return `(EXTRACT(EPOCH FROM date_trunc('hour', ${B}) - date_trunc('hour', ${A})) / 3600)::int`;
    case 'minute': return `(EXTRACT(EPOCH FROM date_trunc('minute', ${B}) - date_trunc('minute', ${A})) / 60)::int`;
    case 'second': return `EXTRACT(EPOCH FROM date_trunc('second', ${B}) - date_trunc('second', ${A}))::int`;
    default: return undefined;
  }
}

export const rules = [
  {
    id: 'PG-DATE-001',
    severity: 'error',
    category: 'date',
    title: 'SQL Server current-time function does not exist in PostgreSQL',
    pattern: /\b(GETDATE|GETUTCDATE|SYSDATETIME|SYSUTCDATETIME|SYSDATETIMEOFFSET)\s*\(\s*\)/gi,
    message: (m) => `${m[1].toUpperCase()}() has no PostgreSQL equivalent by that name`,
    advice: (m) =>
      `Use ${NOW_MAP[m[1].toUpperCase()]}. now(), CURRENT_TIMESTAMP and localtimestamp are fixed at the start of the transaction; use clock_timestamp() where the wall clock is needed inside a long transaction.`,
  },
  {
    id: 'PG-DATE-002',
    severity: 'info',
    category: 'date',
    title: 'CURRENT_TIMESTAMP is timestamptz and fixed per transaction in PostgreSQL',
    pattern: /\bCURRENT_TIMESTAMP\b/gi,
    advice: 'The type changes from a local datetime to timestamptz, and every call in one transaction returns the same value.',
  },
  {
    id: 'PG-DATE-003',
    severity: 'error',
    category: 'date',
    title: 'DATEADD does not exist',
    check: (ctx) => ctx.calls('DATEADD').map((c) => ({ index: c.index, length: c.length, advice: (() => { const s = dateAdd(c); return s ? `Use ${s}.` : "Use ts + n * interval '1 unit'."; })() })),
  },
  {
    id: 'PG-DATE-004',
    severity: 'warning',
    category: 'date',
    title: 'DATEDIFF counts boundaries crossed, not elapsed time',
    check: (ctx) => ctx.calls('DATEDIFF').map((c) => ({ index: c.index, length: c.length, advice: (() => { const s = dateDiff(c); return s ? `To keep boundary counting use ${s}. age() and (b - a) measure elapsed time and give different answers.` : 'age() and (b - a) measure elapsed time; DATEDIFF counts boundaries, so build the expression with EXTRACT and date_trunc.'; })() })),
    message: () => 'DATEDIFF(day, 23:59 on the 1st, 00:01 on the 2nd) is 1 in SQL Server; elapsed-time arithmetic in PostgreSQL gives 0 days',
  },
  {
    id: 'PG-DATE-005',
    severity: 'error',
    category: 'date',
    title: 'DATEPART / DATENAME do not exist',
    check: (ctx) => [...ctx.calls('DATEPART'), ...ctx.calls('DATENAME')].map((c) => {
      const unit = c.args[0] && UNIT[c.args[0].text.toLowerCase()];
      const expr = c.args[1] ? c.args[1].text.trim() : 'x';
      let advice = 'Use EXTRACT(field FROM x), or to_char(x, \'FMMonth\') for names.';
      if (unit === 'millisecond') advice = `EXTRACT(MILLISECONDS FROM x) includes the seconds (28.5 s gives 28500). Use EXTRACT(MILLISECONDS FROM ${expr})::int % 1000.`;
      else if (unit) advice = `Use EXTRACT(${unit.toUpperCase()} FROM ${expr}), or to_char(${expr}, 'FMMonth' / 'FMDay') for names.`;
      return { index: c.index, length: c.length, advice };
    }),
  },
  {
    id: 'PG-DATE-006',
    severity: 'warning',
    category: 'date',
    title: 'Weekday and week numbers differ',
    pattern: /\b(?:DATEPART|DATENAME)\s*\(\s*(?:WEEKDAY|DW|W|WEEK|WK|WW)\b/gi,
    advice:
      'SQL Server weekday numbering depends on SET DATEFIRST (Sunday = 1 by default for us_english) and its week 1 is the week containing 1 January. PostgreSQL dow is Sunday = 0, isodow is Monday = 1, and week is ISO 8601.',
  },
  {
    id: 'PG-DATE-007',
    severity: 'error',
    category: 'date',
    title: 'YEAR() / MONTH() / DAY() do not exist',
    pattern: /\b(?:YEAR|MONTH|DAY)\s*\(/gi,
    advice: 'Use EXTRACT(YEAR FROM x) (and MONTH, DAY).',
  },
  {
    id: 'PG-DATE-008',
    severity: 'warning',
    category: 'date',
    title: 'datetime +/- number means days in SQL Server',
    pattern: /\b(?:GETDATE|GETUTCDATE|SYSDATETIME)\s*\(\s*\)\s*[-+]\s*\d/gi,
    advice: "PostgreSQL does not add an integer to a timestamp. Use now() - interval '1 day'.",
  },
  {
    id: 'PG-DATE-009',
    severity: 'error',
    category: 'date',
    title: 'CONVERT(type, value, style) is not valid (PostgreSQL convert() changes text encoding)',
    check: (ctx) => ctx.calls('CONVERT').map((c) => {
      const [t, e, s] = c.args;
      const style = s && STYLES[Number(s.text)];
      let advice = 'Use CAST(expr AS type) or expr::type.';
      if (t && e && style && /CHAR|TEXT/i.test(t.text)) advice = `Use to_char(${e.text.trim()}, '${style}').`;
      else if (t && e && style) advice = `Parse with to_date / to_timestamp(${e.text.trim()}, '${style}').`;
      return { index: c.index, length: c.length, advice };
    }),
  },
  {
    id: 'PG-DATE-010',
    severity: 'warning',
    category: 'date',
    title: 'Ambiguous day/month date literal',
    view: 'text',
    pattern: /'\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}'/g,
    advice: "The meaning depends on SET DATEFORMAT in SQL Server and DateStyle in PostgreSQL. Use ISO 8601: 'YYYY-MM-DD'.",
  },
  {
    id: 'PG-DATE-011',
    severity: 'error',
    category: 'date',
    title: 'AT TIME ZONE with a Windows time zone name',
    view: 'text',
    pattern: /\bAT\s+TIME\s+ZONE\s+'[^']*(?:Standard|Daylight)\s+Time'/gi,
    advice: "PostgreSQL uses IANA names: 'Europe/London', 'America/New_York'. Also note that AT TIME ZONE flips between timestamp and timestamptz.",
  },
];
