/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.1     | 2026-12-04 | GD/G   | REPLACED REMOVED LC_COLLATE SETTING WITH DATCOLLATE IN ORDER BY ADVICE                                                                       |
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: NULL HANDLING RULES FOR EQUALS NULL, ANSI_NULLS, ISNULL, UNIQUE CONSTRAINTS AND ORDER BY NULL ORDERING                      |
*/
import { prevWord } from '../scan.js';
import { REF, PREDICATE_WORDS } from './common.js';

export const rules = [
  {
    id: 'PG-NULL-001',
    severity: 'error',
    category: 'null',
    title: '= NULL and <> NULL never match',
    view: 'text',
    pattern: new RegExp(`(${REF})\\s*(?:=|<>|!=)\\s*NULL\\b|\\bNULL\\s*(?:=|<>|!=)\\s*${REF}`, 'gi'),
    filter: (m, ctx) => PREDICATE_WORDS.has(prevWord(ctx.code, m.index)),
    advice: 'Use IS NULL / IS NOT NULL, or IS NOT DISTINCT FROM for NULL-safe equality.',
  },
  {
    id: 'PG-NULL-002',
    severity: 'error',
    category: 'null',
    title: 'SET ANSI_NULLS OFF is not supported',
    pattern: /\bSET\s+ANSI_NULLS\s+OFF\b/gi,
    advice: 'PostgreSQL always follows ANSI NULL rules. Rewrite comparisons with IS NOT DISTINCT FROM.',
  },
  {
    id: 'PG-NULL-003',
    severity: 'error',
    category: 'null',
    title: 'ISNULL(a, b) does not exist in PostgreSQL',
    pattern: /\bISNULL\s*\(/gi,
    advice:
      'Use COALESCE(a, b). ISNULL takes the type of the first argument and truncates the replacement to fit; COALESCE uses the highest-precedence type, so cast explicitly where the result type matters.',
  },
  {
    id: 'PG-NULL-004',
    severity: 'warning',
    category: 'null',
    title: 'UNIQUE: NULL, case and trailing-space handling differs',
    pattern: /\bUNIQUE\b/gi,
    advice:
      'SQL Server allows one NULL in a unique column; PostgreSQL allows many (use UNIQUE NULLS NOT DISTINCT on 15+ to keep the old rule). ' +
      'Values differing only by case or trailing spaces are duplicates in SQL Server but not in PostgreSQL: use a unique index on lower(col) or citext.',
  },
  {
    id: 'PG-NULL-005',
    severity: 'warning',
    category: 'null',
    title: 'ORDER BY: NULL position and text ordering differ',
    pattern: /\bORDER\s+BY\b(?!\s*\(\s*SELECT\s+NULL\s*\))/gi,
    advice:
      'SQL Server sorts NULLs first on ASC and last on DESC; PostgreSQL does the opposite. Add NULLS FIRST to ASC keys and NULLS LAST to DESC keys to keep the old order. ' +
      'Text order follows the database collation (case-insensitive under SQL Server defaults): check datcollate in pg_database, or use COLLATE "und-x-icu".',
  },
];
