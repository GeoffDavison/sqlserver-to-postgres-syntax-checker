/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.1     | 2026-12-04 | GD/G   | CORRECTED TRANCOUNT ADVICE AND ADDED CHECK CONSTRAINT SQLSTATE TO ERROR MAP                                                                  |
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: PROCEDURAL AND TRANSACTION RULES FOR VARIABLES, CONTROL FLOW, TRY CATCH, ERRORS, EXEC, TEMP TABLES, TRIGGERS, CURSORS       |
*/

const SYSVARS = {
  ROWCOUNT: 'GET DIAGNOSTICS n = ROW_COUNT; straight after the statement',
  ERROR: 'an EXCEPTION block with SQLSTATE / SQLERRM',
  TRANCOUNT: 'nothing: PostgreSQL has no nested transaction count, so restructure code that branches on it',
  FETCH_STATUS: 'FOUND, or a FOR rec IN SELECT ... LOOP',
  SPID: 'pg_backend_pid()',
  VERSION: 'version()',
  SERVERNAME: "current_setting('cluster_name') or inet_server_addr()",
  NESTLEVEL: 'pg_trigger_depth() inside triggers',
  PROCID: 'TG_RELID / TG_NAME in triggers',
  LANGUAGE: "current_setting('lc_messages')",
  DATEFIRST: 'nothing: use isodow (Monday = 1)',
};
const SYSPROCS = {
  SP_RENAME: 'ALTER TABLE / ALTER TABLE ... RENAME COLUMN',
  SP_HELP: 'psql \\d, or information_schema',
  SP_HELPTEXT: 'pg_get_functiondef() / pg_get_viewdef()',
  SP_ADDEXTENDEDPROPERTY: 'COMMENT ON',
  SP_WHO: 'pg_stat_activity',
  SP_WHO2: 'pg_stat_activity',
  SP_GETAPPLOCK: 'pg_advisory_lock() / pg_try_advisory_lock()',
  SP_RELEASEAPPLOCK: 'pg_advisory_unlock()',
  SP_SEND_DBMAIL: 'application code, or pg_notify with a worker',
  XP_CMDSHELL: 'nothing safe: move it to the application',
  SP_START_JOB: 'pg_cron or an external scheduler',
};

const CATCH_MAP =
  '2627/2601 unique violation = 23505, 547 foreign key = 23503 (check constraint = 23514), 515 not null = 23502, 1205 deadlock = 40P01, 8152 truncation = 22001, 245/8114 conversion = 22P02';

export const rules = [
  {
    id: 'PG-PROC-001',
    severity: 'error',
    category: 'procedural',
    title: 'T-SQL procedure body needs rewriting as PL/pgSQL',
    pattern: /\b(?:CREATE\s+(?:OR\s+ALTER\s+)?|ALTER\s+)PROC(?:EDURE)?\b/gi,
    advice:
      "Use CREATE FUNCTION ... RETURNS ... LANGUAGE plpgsql AS $$ ... $$, or CREATE PROCEDURE (called with CALL; it cannot return result sets). A bare SELECT that returned rows to the client becomes RETURNS TABLE / SETOF, or a refcursor.",
  },
  {
    id: 'PG-PROC-002',
    severity: 'error',
    category: 'procedural',
    title: 'CREATE OR ALTER is not valid',
    pattern: /\bCREATE\s+OR\s+ALTER\b/gi,
    advice: 'Use CREATE OR REPLACE. It cannot change a function\'s return type or parameter names: DROP FUNCTION first.',
  },
  {
    id: 'PG-PROC-003',
    severity: 'error',
    category: 'procedural',
    title: '@variables do not exist',
    aggregate: true,
    pattern: /(?<![@\w])@(?!@)[A-Za-z_]\w*/g,
    advice:
      'Declare variables in the DECLARE section without @ and prefix them (v_total, p_customer_id). Unprefixed names that match a column fail with "column reference is ambiguous". Outside PL/pgSQL use driver parameters ($1, $2).',
  },
  {
    id: 'PG-PROC-004',
    severity: 'error',
    category: 'procedural',
    title: 'DECLARE @x is not valid',
    pattern: /\bDECLARE\s+@\w+/gi,
    advice: 'Move declarations to the DECLARE block of a plpgsql body: v_x integer := 5;',
  },
  {
    id: 'PG-PROC-005',
    severity: 'error',
    category: 'procedural',
    title: 'Variable assignment syntax',
    pattern: /\bSET\s+@\w+\s*(?:=|[-+*\/%&|^]=)|\bSELECT\s+(?:(?:DISTINCT|ALL)\s+)?(?:TOP\s*(?:\([^)]*\)|\d+)\s+)?@\w+\s*(?:=|[-+*\/%&|^]=)/gi,
    advice:
      'Use v := expr; and SELECT col INTO v FROM ... . With several matching rows SELECT @v = col keeps the last row; SELECT ... INTO keeps the first (add STRICT to fail instead).',
  },
  {
    id: 'PG-PROC-006',
    severity: 'error',
    category: 'procedural',
    title: 'IF / WHILE need PL/pgSQL syntax',
    aggregate: true,
    pattern: /\b(?:IF|WHILE)\b/gi,
    filter: (m, ctx) => {
      const before = ctx.code.slice(Math.max(0, m.index - 40), m.index).trim();
      if (/\b(?:TABLE|INDEX|VIEW|SCHEMA|COLUMN|CONSTRAINT|PROCEDURE|PROC|FUNCTION|TRIGGER|SEQUENCE|TYPE|DATABASE|SYNONYM|USER|ROLE)$/i.test(before)) return false;
      return !/^IF\s*\(/i.test(m[0]) || true;
    },
    advice: 'IF cond THEN ... ELSIF ... ELSE ... END IF; and WHILE cond LOOP ... END LOOP; BREAK becomes EXIT. BEGIN/END blocks inside them go away.',
  },
  {
    id: 'PG-PROC-007',
    severity: 'error',
    category: 'procedural',
    title: 'TRY / CATCH is not valid, and its semantics differ',
    pattern: /\bBEGIN\s+(?:TRY|CATCH)\b/gi,
    advice:
      'Use BEGIN ... EXCEPTION WHEN OTHERS THEN ... END. The whole block is rolled back to its start when an exception is caught (SQL Server only rolls back if you say so), and each block opens a subtransaction, which is costly in tight loops.',
  },
  {
    id: 'PG-PROC-008',
    severity: 'error',
    category: 'procedural',
    title: 'ERROR_xxx() functions are not valid',
    pattern: /\bERROR_(?:NUMBER|MESSAGE|SEVERITY|STATE|LINE|PROCEDURE)\s*\(\s*\)/gi,
    advice: `Use SQLERRM and SQLSTATE (GET STACKED DIAGNOSTICS for detail). Application code that tests error numbers must test SQLSTATE codes: ${CATCH_MAP}.`,
  },
  {
    id: 'PG-PROC-009',
    severity: 'error',
    category: 'procedural',
    title: 'PRINT / RAISERROR / THROW are not valid',
    pattern: /\b(?:RAISERROR|THROW|PRINT)\b/gi,
    advice: "PRINT x becomes RAISE NOTICE '%', x. RAISERROR with severity 11 or more and THROW become RAISE EXCEPTION '...' USING ERRCODE = '...'. Format markers %s and %d become %. A bare THROW; becomes RAISE;.",
  },
  {
    id: 'PG-PROC-010',
    severity: 'error',
    category: 'procedural',
    title: 'EXEC / EXECUTE is not valid',
    pattern: /\bEXEC(?:UTE)?\b(?!\s+AS\b)/gi,
    advice:
      "A procedure call becomes CALL proc(...) or PERFORM fn(...). Dynamic SQL becomes EXECUTE format('... %I ... %L', ident, value) with USING for values: never concatenate input into the string.",
  },
  {
    id: 'PG-PROC-011',
    severity: 'error',
    category: 'procedural',
    title: 'System procedure has no PostgreSQL counterpart',
    pattern: /\b(?:sp|xp)_(?!executesql\b)\w+/gi,
    message: (m) => `${m[0]} is a SQL Server system procedure`,
    advice: (m) => {
      const to = SYSPROCS[m[0].toUpperCase()];
      return to ? `Use ${to}.` : 'No direct equivalent. If this is a user-defined procedure, ignore this finding.';
    },
  },
  {
    id: 'PG-PROC-012',
    severity: 'error',
    category: 'procedural',
    title: '@@system variable is not valid',
    pattern: /@@([A-Za-z_]+)/g,
    filter: (m) => m[1].toUpperCase() !== 'IDENTITY',
    message: (m) => `@@${m[1]} does not exist`,
    advice: (m) => `Use ${SYSVARS[m[1].toUpperCase()] || 'the matching pg_catalog function or setting'}.`,
  },
  {
    id: 'PG-PROC-013',
    severity: 'warning',
    category: 'procedural',
    title: 'T-SQL cursor',
    pattern: /\bDECLARE\s+@?\w+\s+(?:INSENSITIVE\s+|SCROLL\s+)?CURSOR\b/gi,
    advice: 'Prefer one set-based statement. Otherwise use FOR rec IN SELECT ... LOOP; FETCH_STATUS loops become that loop.',
  },
  {
    id: 'PG-PROC-014',
    severity: 'error',
    category: 'procedural',
    title: '#temp tables: not valid, and PostgreSQL temp tables live for the session, not the procedure',
    aggregate: true,
    pattern: /(?<![\w@])#{1,2}[A-Za-z_]\w*/g,
    advice:
      'CREATE TEMP TABLE t (...) ON COMMIT DROP, or DROP TABLE IF EXISTS t. Behind a pooler (PgBouncer, Supabase) a temp table outlives the call and collides on the next one. A temp table also shadows a permanent table of the same name, because pg_temp is searched first.',
  },
  {
    id: 'PG-PROC-015',
    severity: 'error',
    category: 'procedural',
    title: 'Table variable: not valid, and it survives ROLLBACK in SQL Server',
    pattern: /\bDECLARE\s+@\w+\s+(?:AS\s+)?TABLE\b/gi,
    advice: 'Use a temp table. Rows in a table variable were not rolled back, so error-logging written that way will vanish with a rolled-back transaction in PostgreSQL.',
  },
  {
    id: 'PG-PROC-016',
    severity: 'warning',
    category: 'procedural',
    title: 'OUTPUT parameter',
    pattern: /@\w+\s+\w+(?:\s*\([^)]*\))?(?:\s*=\s*[^,\s)]+)?\s+OUT(?:PUT)?\b/gi,
    advice: 'Use an OUT or INOUT parameter, or return a record. A function with OUT parameters returns them as one row.',
  },
  {
    id: 'PG-PROC-017',
    severity: 'warning',
    category: 'procedural',
    title: 'RETURN status code',
    pattern: /\bRETURN\s+(?:-?\d+|@\w+)\b/gi,
    advice: 'Procedures return nothing. Use an OUT parameter, or let the function return the value, and raise exceptions for errors.',
  },
  {
    id: 'PG-PROC-018',
    severity: 'error',
    category: 'procedural',
    title: 'Trigger needs rewriting',
    pattern: /\bCREATE\s+(?:OR\s+ALTER\s+)?TRIGGER\b/gi,
    advice:
      'Write a trigger function returning trigger, then CREATE TRIGGER ... EXECUTE FUNCTION. inserted/deleted become NEW/OLD for FOR EACH ROW, or transition tables (REFERENCING NEW TABLE AS inserted). INSTEAD OF works on views only. UPDATE(col) becomes NEW.col IS DISTINCT FROM OLD.col.',
  },
  {
    id: 'PG-PROC-019',
    severity: 'warning',
    category: 'procedural',
    title: 'inserted / deleted pseudo-tables',
    aggregate: true,
    pattern: /\b(?:FROM|JOIN)\s+(?:inserted|deleted)\b/gi,
    advice: 'Use NEW / OLD in a row trigger, or REFERENCING NEW TABLE AS inserted OLD TABLE AS deleted in a statement trigger.',
  },
  {
    id: 'PG-PROC-020',
    severity: 'warning',
    category: 'procedural',
    title: 'CREATE FUNCTION needs rewriting',
    pattern: /\bCREATE\s+(?:OR\s+ALTER\s+)?FUNCTION\b/gi,
    advice: 'RETURNS type LANGUAGE plpgsql AS $$ ... $$. An inline table-valued function becomes LANGUAGE sql RETURNS TABLE. Mark IMMUTABLE / STABLE where true.',
  },
  {
    id: 'PG-PROC-021',
    severity: 'error',
    category: 'procedural',
    title: 'WAITFOR is not valid',
    pattern: /\bWAITFOR\b/gi,
    advice: "Use pg_sleep(seconds).",
  },
  {
    id: 'PG-PROC-022',
    severity: 'error',
    category: 'procedural',
    title: 'GOTO and labels are not supported',
    pattern: /\bGOTO\b/gi,
    advice: 'Restructure with nested blocks, labelled loops and EXIT label.',
  },
  {
    id: 'PG-PROC-023',
    severity: 'error',
    category: 'procedural',
    title: 'USE database is not valid',
    pattern: /^[ \t]*USE\s+[\w\[\]"]+[ \t]*;?[ \t]*$/gim,
    advice: 'A PostgreSQL connection is bound to one database. Connect to the right one (\\c in psql).',
  },
  {
    id: 'PG-TXN-001',
    severity: 'error',
    category: 'transaction',
    title: 'Transaction statement syntax and nesting',
    pattern: /\b(?:BEGIN|COMMIT|ROLLBACK|SAVE)\s+TRAN(?:SACTION)?\b/gi,
    advice:
      'BEGIN; COMMIT; ROLLBACK; SAVE TRAN becomes SAVEPOINT. There is no nesting: an inner COMMIT ends the outer transaction. Functions cannot COMMIT; procedures can, but only when not called inside an open transaction.',
  },
];
