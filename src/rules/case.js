/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.1     | 2026-12-04 | GD/G   | CLARIFIED CASE COMPARISON MESSAGE TO REFER TO THE STORED VALUE                                                                               |
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: CASE SENSITIVITY AND COLLATION RULES FOR TEXT COMPARISON, LIKE, IN, SIMPLE CASE, COLLATE, REPLACE AND GROUPING              |
*/
import { prevWord } from '../scan.js';
import { STR, REF, PREDICATE_WORDS } from './common.js';

const CASE_ADVICE =
  'Decide per column. Use citext or a nondeterministic ICU collation for columns that should never care about case, ' +
  'lower(col) = lower(x) with an index on lower(col), or ILIKE for search filters (add a pg_trgm GIN index for %term% patterns). ' +
  'Test with mixed-case data.';

export const rules = [
  {
    id: 'PG-CASE-001',
    severity: 'warning',
    category: 'case',
    title: 'String comparison is case-insensitive in SQL Server and case-sensitive in PostgreSQL',
    view: 'text',
    pattern: new RegExp(`(${REF})\\s*(?:=|<>|!=)\\s*${STR}|${STR}\\s*(?:=|<>|!=)\\s*${REF}`, 'gi'),
    filter: (m, ctx) => PREDICATE_WORDS.has(prevWord(ctx.code, m.index)),
    message: (m) =>
      `"${m[0].replace(/\s+/g, ' ')}" finds a stored 'Rice' in SQL Server (default CI collation) but not in PostgreSQL, where the case must match exactly. Trailing spaces are also ignored in SQL Server only.`,
    advice: CASE_ADVICE,
  },
  {
    id: 'PG-CASE-002',
    severity: 'warning',
    category: 'case',
    title: 'LIKE is case-sensitive in PostgreSQL',
    pattern: /\b(?:NOT\s+)?LIKE\b/gi,
    advice:
      'Use ILIKE (or NOT ILIKE). A plain btree index does not serve ILIKE: use pg_trgm GIN for %term% patterns, or lower(col) with text_pattern_ops for prefix searches.',
  },
  {
    id: 'PG-CASE-003',
    severity: 'warning',
    category: 'case',
    title: 'IN list of string literals is case-sensitive in PostgreSQL',
    pattern: /\bIN\s*\(\s*N?'/gi,
    advice: CASE_ADVICE,
  },
  {
    id: 'PG-CASE-004',
    severity: 'warning',
    category: 'case',
    title: 'Simple CASE on text compares case-insensitively in SQL Server only',
    view: 'text',
    pattern: /\bCASE\s+(?!WHEN\b)[\w.\[\]"@#$]+\s+WHEN\s+N?'/gi,
    advice: CASE_ADVICE,
  },
  {
    id: 'PG-CASE-005',
    severity: 'error',
    category: 'case',
    title: 'SQL Server collation name is not valid in PostgreSQL',
    view: 'text',
    pattern: /\bCOLLATE\s+(?:SQL_\w+|DATABASE_DEFAULT|\w+_(?:CI|CS|AI|AS|BIN2?|KS|WS)(?:_\w+)*)\b/gi,
    advice:
      "Create an ICU collation once: CREATE COLLATION case_insensitive (provider = icu, locale = 'und-u-ks-level2', deterministic = false); " +
      'then COLLATE case_insensitive. Nondeterministic collations cannot be a database default, and LIKE on them needs PostgreSQL 18. citext is the simpler option.',
  },
  {
    id: 'PG-CASE-006',
    severity: 'info',
    category: 'case',
    title: 'GROUP BY / DISTINCT on text treats Rice and rice as different values in PostgreSQL',
    aggregate: true,
    pattern: /\bGROUP\s+BY\b|\bSELECT\s+DISTINCT\b|\bCOUNT\s*\(\s*DISTINCT\b/gi,
    advice:
      'Group on lower(col) if the old behaviour was wanted. Result order from GROUP BY, DISTINCT and UNION is also not guaranteed: add ORDER BY.',
  },
  {
    id: 'PG-CASE-007',
    severity: 'warning',
    category: 'case',
    title: 'REPLACE() is case-insensitive in SQL Server under a CI collation',
    pattern: /\bREPLACE\s*\(/gi,
    advice: "PostgreSQL replace() is case-sensitive. For the old behaviour use regexp_replace(x, 'escaped pattern', 'new', 'gi').",
  },
];
