/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: DDL RULES FOR IDENTITY, CLUSTERED INDEXES, FILEGROUPS, INDEX OPTIONS, COMPUTED COLUMNS, NOCHECK, TRUNCATE AND DROP IF EXISTS |
*/

export const rules = [
  {
    id: 'PG-DDL-001',
    severity: 'error',
    category: 'ddl',
    title: 'IDENTITY is not valid',
    pattern: /\bIDENTITY\b(?:\s*\(\s*\d+\s*,\s*\d+\s*\))?/gi,
    filter: (m, ctx) => ctx.code[m.index - 1] !== '@',
    advice:
      'Use GENERATED ALWAYS AS IDENTITY (or BY DEFAULT if explicit ids are inserted). After copying data with its ids, reset each sequence or the next insert fails with a duplicate key: SELECT setval(pg_get_serial_sequence(\'t\', \'id\'), max(id)) FROM t.',
  },
  {
    id: 'PG-DDL-002',
    severity: 'error',
    category: 'ddl',
    title: 'CLUSTERED / NONCLUSTERED are not valid',
    pattern: /\b(?:NON)?CLUSTERED\b(?:\s+COLUMNSTORE)?/gi,
    advice: 'Remove. PostgreSQL tables are heaps, so code that relied on clustered-key order needs an ORDER BY. CLUSTER reorders once and is not maintained.',
  },
  {
    id: 'PG-DDL-003',
    severity: 'error',
    category: 'ddl',
    title: 'Filegroup clause is not valid',
    view: 'text',
    pattern: /\bTEXTIMAGE_ON\b|\bON\s+\[?PRIMARY\]?|\bFILESTREAM\b/gi,
    advice: 'Remove. Use TABLESPACE only if you manage tablespaces.',
  },
  {
    id: 'PG-DDL-004',
    severity: 'error',
    category: 'ddl',
    title: 'SQL Server index or constraint option is not valid',
    pattern: /\bWITH\s*\(\s*(?:PAD_INDEX|STATISTICS_NORECOMPUTE|IGNORE_DUP_KEY|ALLOW_ROW_LOCKS|ALLOW_PAGE_LOCKS|OPTIMIZE_FOR_SEQUENTIAL_KEY|DATA_COMPRESSION|ONLINE|SORT_IN_TEMPDB|DROP_EXISTING|MAXDOP|STATISTICS_INCREMENTAL|RESUMABLE|XML_COMPRESSION)\b[^)]*\)/gi,
    advice: 'Remove. ONLINE = ON becomes CREATE INDEX CONCURRENTLY (not allowed inside a transaction). IGNORE_DUP_KEY becomes INSERT ... ON CONFLICT DO NOTHING. FILLFACTOR is valid as WITH (fillfactor = 90).',
  },
  {
    id: 'PG-DDL-005',
    severity: 'error',
    category: 'ddl',
    title: 'Computed column syntax',
    check: (ctx) => {
      const hits = [];
      const re = /(?:\]|\w)\s+AS\s*\(/gi;
      let m;
      while ((m = re.exec(ctx.code))) {
        const st = ctx.statementAt(m.index);
        if (st && /^\s*(?:CREATE|ALTER)\s+TABLE\b/i.test(ctx.code.slice(st.start, st.end))) hits.push({ index: m.index, length: m[0].length });
      }
      return hits;
    },
    advice: 'Use col type GENERATED ALWAYS AS (expr) STORED. The expression must be immutable. PERSISTED is implied; non-persisted columns become views or functions before PostgreSQL 18.',
  },
  {
    id: 'PG-DDL-006',
    severity: 'error',
    category: 'ddl',
    title: 'ADD CONSTRAINT ... DEFAULT ... FOR is not valid',
    pattern: /\bADD\s+CONSTRAINT\s+[\w\[\]"]+\s+DEFAULT\b/gi,
    advice: 'Use ALTER TABLE t ALTER COLUMN c SET DEFAULT value.',
  },
  {
    id: 'PG-DDL-007',
    severity: 'error',
    category: 'ddl',
    title: 'ALTER COLUMN needs TYPE / SET NOT NULL',
    pattern: /\bALTER\s+COLUMN\s+[\w\[\]"]+\s+(?!TYPE\b|SET\b|DROP\b|ADD\b|RESTART\b|RESET\b)\w+/gi,
    advice: 'ALTER COLUMN c TYPE new_type USING c::new_type, then ALTER COLUMN c SET NOT NULL as a separate action.',
  },
  {
    id: 'PG-DDL-008',
    severity: 'error',
    category: 'ddl',
    title: 'DROP INDEX ... ON table is not valid',
    pattern: /\bDROP\s+INDEX\s+(?:IF\s+EXISTS\s+)?[\w\[\]."]+\s+ON\b/gi,
    advice: 'DROP INDEX [IF EXISTS] schema.index_name; the table is not named.',
  },
  {
    id: 'PG-DDL-009',
    severity: 'error',
    category: 'ddl',
    title: 'Maintenance command is not valid',
    pattern: /\bALTER\s+INDEX\b[^;]*?\b(?:REBUILD|REORGANIZE|DISABLE)\b|\bUPDATE\s+STATISTICS\b|\bDBCC\s+\w+/gi,
    advice: 'REINDEX for rebuilds, ANALYZE for statistics, VACUUM for space. Autovacuum handles most of it.',
  },
  {
    id: 'PG-DDL-010',
    severity: 'error',
    category: 'ddl',
    title: 'NOCHECK / WITH CHECK constraint syntax',
    pattern: /\bWITH\s+(?:NO)?CHECK\s+(?:ADD\s+)?CONSTRAINT|\bNOCHECK\s+CONSTRAINT|\bCHECK\s+CONSTRAINT\b/gi,
    advice: 'Add constraints as NOT VALID then VALIDATE CONSTRAINT. For bulk loads, load in dependency order, use DEFERRABLE INITIALLY DEFERRED constraints, or ALTER TABLE ... DISABLE TRIGGER ALL (superuser).',
  },
  {
    id: 'PG-DDL-011',
    severity: 'error',
    category: 'ddl',
    title: 'SQL Server object type has no PostgreSQL equivalent',
    view: 'text',
    pattern: /\bCREATE\s+(?:SYNONYM|PARTITION\s+(?:FUNCTION|SCHEME)|FULLTEXT\s+\w+|XML\s+SCHEMA\s+COLLECTION|ASSEMBLY|CERTIFICATE|LOGIN|QUEUE|SERVICE|TYPE\s+\S+\s+AS\s+TABLE|TYPE\s+\S+\s+FROM)\b/gi,
    advice: 'Synonym: a view. Table type: a composite type or temp table. Partition function: declarative partitioning. Full-text: tsvector. Login: CREATE ROLE. Queue: pg_notify or an external queue.',
  },
  {
    id: 'PG-DDL-012',
    severity: 'error',
    category: 'ddl',
    title: 'Module option is not valid',
    pattern: /\bWITH\s+(?:SCHEMABINDING|ENCRYPTION|RECOMPILE|EXECUTE\s+AS|NATIVE_COMPILATION|VIEW_METADATA)\b/gi,
    advice: 'Remove. EXECUTE AS OWNER becomes SECURITY DEFINER (always set search_path on such functions).',
  },
  {
    id: 'PG-DDL-013',
    severity: 'warning',
    category: 'ddl',
    title: 'TRUNCATE TABLE resets identity in SQL Server only',
    pattern: /\bTRUNCATE\s+TABLE\b/gi,
    advice: 'Add RESTART IDENTITY to reset sequences. Tables referenced by foreign keys need CASCADE or truncating together.',
  },
  {
    id: 'PG-DDL-014',
    severity: 'error',
    category: 'ddl',
    title: 'IF OBJECT_ID ... DROP idiom',
    view: 'text',
    pattern: /\bIF\s+OBJECT_ID\s*\(\s*N?'[^']*'(?:\s*,\s*N?'\w+')?\s*\)\s+IS\s+(?:NOT\s+)?NULL\s+DROP\s+\w+/gi,
    advice: 'Use DROP TABLE IF EXISTS name (and the same for views, functions, indexes).',
  },
  {
    id: 'PG-DDL-015',
    severity: 'error',
    category: 'ddl',
    title: 'DENY and OBJECT:: permissions are not valid',
    pattern: /\bDENY\s+\w+|\b(?:OBJECT|SCHEMA|DATABASE|TYPE|ROLE|USER|LOGIN)::/gi,
    advice: 'PostgreSQL only grants: revoke the grant instead. Use row-level security for finer control.',
  },
];
