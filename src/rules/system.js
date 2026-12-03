/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: SESSION SET OPTIONS, CATALOGUE VIEWS, EXECUTE AS AND DATABASE LEVEL COLLATION RULES                                          |
*/

const SET_OPTIONS = {
  NOCOUNT: 'Remove it.',
  XACT_ABORT:
    'Remove it. Any error aborts the whole PostgreSQL transaction ("current transaction is aborted"), and code that logged an error and carried on needs a savepoint or an EXCEPTION block.',
  ANSI_NULLS: 'Remove it.',
  ANSI_PADDING: 'Remove it.',
  ANSI_WARNINGS: 'Remove it.',
  ARITHABORT: 'Remove it.',
  ARITHIGNORE: 'Remove it.',
  NUMERIC_ROUNDABORT: 'Remove it.',
  CONCAT_NULL_YIELDS_NULL: 'Remove it. || always yields NULL when either side is NULL.',
  QUOTED_IDENTIFIER: 'Remove it. Double quotes always mean identifiers.',
  IMPLICIT_TRANSACTIONS: 'Controlled by the client: autocommit in the driver, or psql AUTOCOMMIT.',
  LOCK_TIMEOUT: "Use SET lock_timeout = '5s'.",
  DEADLOCK_PRIORITY: 'Remove it. Retry on SQLSTATE 40P01.',
  DATEFIRST: 'Remove it, and use isodow for Monday-based weekdays.',
  DATEFORMAT: "Use SET datestyle = 'ISO, DMY' (or MDY), or better, ISO literals.",
  LANGUAGE: 'Use lc_time / lc_messages, or to_char with locale-aware modifiers.',
  ROWCOUNT: 'Use LIMIT.',
  TEXTSIZE: 'Remove it.',
  NOEXEC: 'Use EXPLAIN.',
  FMTONLY: 'Use a LIMIT 0 query.',
  IDENTITY_INSERT: 'Insert with OVERRIDING SYSTEM VALUE (for GENERATED ALWAYS), then reset the sequence with setval().',
  CONTEXT_INFO: "Use set_config('app.key', value, false) and current_setting('app.key').",
  STATISTICS: 'Use EXPLAIN (ANALYZE, BUFFERS).',
  SHOWPLAN_XML: 'Use EXPLAIN.',
  SHOWPLAN_TEXT: 'Use EXPLAIN.',
};

const PG_SYS = {
  tables: 'pg_tables or information_schema.tables',
  objects: 'pg_class',
  columns: 'information_schema.columns or pg_attribute',
  indexes: 'pg_indexes',
  schemas: 'pg_namespace',
  databases: 'pg_database',
  types: 'pg_type',
  procedures: 'pg_proc',
  views: 'pg_views',
  foreign_keys: 'pg_constraint (contype = \'f\')',
  sysprocesses: 'pg_stat_activity',
};

export const rules = [
  {
    id: 'PG-SYS-001',
    severity: 'error',
    category: 'system',
    title: 'SET option is not valid',
    pattern: /\bSET\s+(NOCOUNT|XACT_ABORT|ANSI_NULLS|ANSI_PADDING|ANSI_WARNINGS|ARITHABORT|ARITHIGNORE|NUMERIC_ROUNDABORT|CONCAT_NULL_YIELDS_NULL|QUOTED_IDENTIFIER|IMPLICIT_TRANSACTIONS|LOCK_TIMEOUT|DEADLOCK_PRIORITY|DATEFIRST|DATEFORMAT|LANGUAGE|ROWCOUNT|TEXTSIZE|NOEXEC|FMTONLY|IDENTITY_INSERT|CONTEXT_INFO|STATISTICS|SHOWPLAN_XML|SHOWPLAN_TEXT)\b/gi,
    filter: (m, ctx) => !(m[1].toUpperCase() === 'ANSI_NULLS' && /^\s*OFF\b/i.test(ctx.code.slice(m.index + m[0].length))),
    message: (m) => `SET ${m[1].toUpperCase()} is not valid in PostgreSQL`,
    advice: (m) => SET_OPTIONS[m[1].toUpperCase()],
  },
  {
    id: 'PG-SYS-002',
    severity: 'warning',
    category: 'system',
    title: 'Transaction isolation level semantics differ',
    pattern: /\bSET\s+TRANSACTION\s+ISOLATION\s+LEVEL\s+(?:READ\s+UNCOMMITTED|READ\s+COMMITTED|REPEATABLE\s+READ|SNAPSHOT|SERIALIZABLE)\b/gi,
    advice:
      'READ UNCOMMITTED behaves as READ COMMITTED. SNAPSHOT is REPEATABLE READ. SERIALIZABLE can fail with SQLSTATE 40001: the client must retry. READ COMMITTED is already row-versioned.',
  },
  {
    id: 'PG-SYS-003',
    severity: 'error',
    category: 'system',
    title: 'sys.* catalogue view does not exist',
    pattern: /\bsys\.(\w+)|\b(?:sysobjects|syscolumns|sysindexes|sysusers|sysdatabases|syscomments)\b/gi,
    message: (m) => `${m[0]} is a SQL Server catalogue view`,
    advice: (m) => `Use ${PG_SYS[(m[1] || '').toLowerCase()] || 'pg_catalog or information_schema'}. DMVs (sys.dm_*) map to pg_stat_* views.`,
  },
  {
    id: 'PG-SYS-004',
    severity: 'info',
    category: 'system',
    title: 'information_schema names are stored in lower case',
    aggregate: true,
    pattern: /\bINFORMATION_SCHEMA\.\w+/gi,
    advice: 'The views exist, but object names come back as PostgreSQL stored them (lower case unless quoted at creation).',
  },
  {
    id: 'PG-SYS-005',
    severity: 'error',
    category: 'system',
    title: 'EXECUTE AS / REVERT are not valid',
    pattern: /\bEXECUTE\s+AS\s+(?:USER|LOGIN|CALLER|OWNER|SELF)\b|\bREVERT\b/gi,
    advice: 'Use SET ROLE / RESET ROLE, or SECURITY DEFINER on the function.',
  },
  {
    id: 'PG-SYS-006',
    severity: 'error',
    category: 'system',
    title: 'Database-level statement',
    pattern: /\b(?:CREATE|ALTER)\s+DATABASE\b/gi,
    advice:
      'Settings such as READ_COMMITTED_SNAPSHOT do not exist (MVCC is always on). Case-insensitivity set by a database collation cannot be reproduced at database level: use citext or ICU nondeterministic collations per column.',
  },
];
