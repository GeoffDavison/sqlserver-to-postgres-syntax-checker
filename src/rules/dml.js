/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.1     | 2026-12-04 | GD/G   | CORRECTED UPDATE FROM MESSAGE, DELETE RETURNING ADVICE AND SELECT INTO SEVERITY AFTER TESTING AGAINST POSTGRESQL                             |
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: DML AND QUERY RULES FOR TOP, UPDATE FROM SELF JOIN, DELETE FORMS, OUTPUT, MERGE, HINTS, APPLY, PIVOT, RECURSIVE CTE, GO      |
*/
import { matchParen, splitArgs } from '../scan.js';

const HINT_ADVICE = {
  NOLOCK: 'Remove it. PostgreSQL readers never block and never see uncommitted rows, so results can differ from a dirty read.',
  READUNCOMMITTED: 'Remove it. PostgreSQL has no dirty reads.',
  UPDLOCK: 'Use SELECT ... FOR UPDATE.',
  XLOCK: 'Use SELECT ... FOR UPDATE.',
  HOLDLOCK: 'Use SELECT ... FOR SHARE, or SERIALIZABLE isolation.',
  READPAST: 'Use FOR UPDATE SKIP LOCKED (queue pattern).',
  NOWAIT: 'Use FOR UPDATE NOWAIT.',
};

function selectList(ctx, st) {
  const code = ctx.code;
  const m = /\bSELECT\b/i.exec(code.slice(st.start, st.end));
  if (!m) return null;
  const from = st.start + m.index + 6;
  let depth = 0;
  let to = st.end;
  for (let i = from; i < st.end; i++) {
    const c = code[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (depth === 0 && /^FROM\b/i.test(code.slice(i, i + 5)) && /\W/.test(code[i - 1] || ' ')) {
      to = i;
      break;
    }
  }
  return { from, to };
}

export const rules = [
  {
    id: 'PG-DML-001',
    severity: 'error',
    category: 'query',
    title: 'TOP is not valid',
    pattern: /\bTOP\s*(?:\((?:[^()]|\([^()]*\))*\)|[\w@]+)(?:\s+PERCENT)?(?:\s+WITH\s+TIES)?/gi,
    filter: (m, ctx) => /\b(?:SELECT|DISTINCT|ALL)\s*$/i.test(ctx.code.slice(Math.max(0, m.index - 20), m.index)),
    advice:
      'Use LIMIT n at the end of the query. TOP n PERCENT has no equivalent (count first). TOP n WITH TIES becomes FETCH FIRST n ROWS WITH TIES, which needs ORDER BY.',
  },
  {
    id: 'PG-DML-002',
    severity: 'error',
    category: 'query',
    title: 'UPDATE TOP / DELETE TOP / INSERT TOP are not valid',
    pattern: /\b(?:UPDATE|DELETE|INSERT)\s+TOP\s*\(/gi,
    advice: 'Select the keys with LIMIT in a subquery: DELETE FROM t WHERE id IN (SELECT id FROM t ORDER BY id LIMIT n), or use ctid.',
  },
  {
    id: 'PG-DML-003',
    severity: 'warning',
    category: 'query',
    title: 'TOP without ORDER BY: row order was the clustered index order, now unspecified',
    check: (ctx) =>
      ctx.statements
        .filter((st) => st.first === 'SELECT' || st.first === 'WITH')
        .filter((st) => {
          const body = ctx.code.slice(st.start, st.end);
          return /\bSELECT\s+(?:DISTINCT\s+)?TOP\b/i.test(body) && !/\bORDER\s+BY\b/i.test(body);
        })
        .map((st) => ({ index: st.start, length: 6 })),
    advice: 'Add ORDER BY on a unique key. PostgreSQL heap tables have no clustered order, so the same query returns an arbitrary row.',
  },
  {
    id: 'PG-DML-004',
    severity: 'error',
    category: 'query',
    title: 'UPDATE ... FROM repeats the target table: PostgreSQL rejects it, or treats it as a second, unrelated copy',
    check: (ctx) => {
      const hits = [];
      for (const st of ctx.statements) {
        if (st.first !== 'UPDATE') continue;
        const body = ctx.text.slice(st.start, st.end);
        const t = /^\s*UPDATE\s+(?:TOP\s*\([^)]*\)\s*)?([\w.\[\]"#@$]+)\s+SET\b/i.exec(body);
        if (!t) continue;
        const target = t[1].split('.').pop().replace(/[\[\]"]/g, '');
        const f = /\bFROM\b/i.exec(ctx.code.slice(st.start, st.end));
        if (!f) continue;
        const fromText = body.slice(f.index).replace(/[\[\]"]/g, '').split(/\bWHERE\b/i)[0].replace(/\bON\b[^]*?(?=\b(?:INNER|LEFT|RIGHT|FULL|CROSS|JOIN)\b|$)/gi, ' ');
        if (new RegExp(`\\b${target.replace(/\$/g, '\\$')}\\b`, 'i').test(fromText)) hits.push({ index: st.start, length: 6 });
      }
      return hits;
    },
    message: () =>
      'PostgreSQL rejects an aliased target (relation "o" does not exist) and a repeated name (table name specified more than once). The tempting repair, UPDATE t SET ... FROM t AS x JOIN u, runs and can update every row of t, because x is a separate scan of the table',
    advice: 'Do not repeat the target: UPDATE t SET a = u.a FROM u WHERE u.id = t.id. For an aliased target, drop the alias from FROM and join on the target name.',
  },
  {
    id: 'PG-DML-005',
    severity: 'error',
    category: 'query',
    title: 'DELETE form is not valid (missing FROM, or DELETE alias FROM)',
    check: (ctx) => {
      const hits = [];
      for (const st of ctx.statements) {
        if (st.first !== 'DELETE') continue;
        const body = ctx.code.slice(st.start, st.end);
        if (/^\s*DELETE\s+(?!FROM\b|TOP\b)\S/i.test(body) || /^\s*DELETE\s+FROM\s+\S+(?:\s+(?:AS\s+)?\w+)?\s+FROM\b/i.test(body)) {
          hits.push({ index: st.start, length: 6 });
        }
      }
      return hits;
    },
    advice: 'DELETE FROM t USING u WHERE u.id = t.id. FROM is mandatory in PostgreSQL, and joined deletes use USING.',
  },
  {
    id: 'PG-DML-006',
    severity: 'error',
    category: 'query',
    title: 'INSERT requires INTO',
    check: (ctx) =>
      ctx.statements
        .filter((st) => st.first === 'INSERT' && /^\s*INSERT\s+(?!INTO\b|TOP\b)\S/i.test(ctx.code.slice(st.start, st.end)))
        .map((st) => ({ index: st.start, length: 6 })),
    advice: 'Write INSERT INTO table (...).',
  },
  {
    id: 'PG-DML-007',
    severity: 'error',
    category: 'query',
    title: 'OUTPUT clause is not valid',
    pattern: /\bOUTPUT\s+(?:INSERTED|DELETED|\$ACTION)\b/gi,
    advice:
      'Use RETURNING. inserted.* becomes plain column names, and DELETE ... RETURNING * returns the deleted rows. Old values from an UPDATE (deleted.col) need PostgreSQL 18 (RETURNING old.col). OUTPUT ... INTO @table becomes a CTE or INSERT ... SELECT from a data-modifying CTE.',
  },
  {
    id: 'PG-DML-008',
    severity: 'warning',
    category: 'query',
    title: 'MERGE differs',
    pattern: /(?:^|;)\s*MERGE\b/gim,
    advice:
      'PostgreSQL 15+ has MERGE; RETURNING, merge_action() and WHEN NOT MATCHED BY SOURCE need 17. INSERT ... ON CONFLICT is atomic under concurrency, which SQL Server MERGE is not, and is usually the better fit.',
  },
  {
    id: 'PG-DML-009',
    severity: 'warning',
    category: 'query',
    title: 'SELECT ... INTO creates a table in plain SQL but fills variables inside PL/pgSQL',
    check: (ctx) => {
      const hits = [];
      for (const st of ctx.statements) {
        if (st.first !== 'SELECT' && st.first !== 'WITH') continue;
        const m = /\bINTO\s+([#\w.\[\]"]+)/i.exec(ctx.code.slice(st.start, st.end));
        if (m && !m[1].startsWith('@')) hits.push({ index: st.start + m.index, length: m[0].length });
      }
      return hits;
    },
    advice: 'Use CREATE TABLE t AS SELECT ... (or CREATE TEMP TABLE t AS SELECT ...). Plain PostgreSQL accepts SELECT ... INTO new_table, but inside a function the same statement is read as an assignment to variables. #temp targets are not valid at all.',
  },
  {
    id: 'PG-DML-010',
    severity: 'error',
    category: 'query',
    title: 'alias = expression in a select list is not valid',
    check: (ctx) => {
      const hits = [];
      for (const st of ctx.statements) {
        if (st.first !== 'SELECT' && st.first !== 'WITH') continue;
        const list = selectList(ctx, st);
        if (!list) continue;
        for (const a of splitArgs(ctx.code, list.from, list.to)) {
          const item = ctx.code.slice(a.start, a.end);
          const m = /^(?:(?:DISTINCT|ALL)\s+)?(?:TOP\s*(?:\([^)]*\)|\d+)\s+)?([A-Za-z_]\w*|\[ +\])\s*=(?!=)/i.exec(item);
          if (m && !/^(?:CASE|NOT|EXISTS)$/i.test(m[1])) hits.push({ index: a.start, length: m[0].length });
        }
      }
      return hits;
    },
    advice: 'Write expression AS alias.',
  },
  {
    id: 'PG-DML-011',
    severity: 'error',
    category: 'query',
    title: 'Table hint is not valid',
    pattern: /\bWITH\s*\(\s*(NOLOCK|READUNCOMMITTED|READCOMMITTEDLOCK|READCOMMITTED|REPEATABLEREAD|SERIALIZABLE|HOLDLOCK|UPDLOCK|XLOCK|ROWLOCK|PAGLOCK|TABLOCKX|TABLOCK|READPAST|NOWAIT|NOEXPAND|FORCESEEK|FORCESCAN|INDEX\s*[(=]|SNAPSHOT)/gi,
    message: (m) => `WITH (${m[1].toUpperCase()}) is not valid in PostgreSQL`,
    advice: (m) => HINT_ADVICE[m[1].toUpperCase()] || 'Remove the hint. Use LOCK TABLE for table-level locks; PostgreSQL has no index hints (see pg_hint_plan).',
  },
  {
    id: 'PG-DML-012',
    severity: 'error',
    category: 'query',
    title: 'OPTION (...) query hint is not valid',
    pattern: /\bOPTION\s*\(\s*(?:RECOMPILE|MAXDOP|OPTIMIZE|FAST|HASH|MERGE|LOOP|FORCE|MAXRECURSION|USE\s+HINT|KEEP|KEEPFIXED|EXPAND|ROBUST|QUERYTRACEON|LABEL|TABLE\s+HINT)/gi,
    advice: 'Remove it. MAXRECURSION has no equivalent: bound recursion in the query. Use pg_hint_plan only if you truly need hints.',
  },
  {
    id: 'PG-DML-013',
    severity: 'error',
    category: 'query',
    title: 'CROSS APPLY / OUTER APPLY are not valid',
    pattern: /\b(?:CROSS|OUTER)\s+APPLY\b/gi,
    advice: 'CROSS APPLY becomes CROSS JOIN LATERAL (subquery); OUTER APPLY becomes LEFT JOIN LATERAL (subquery) ON true.',
  },
  {
    id: 'PG-DML-014',
    severity: 'error',
    category: 'query',
    title: 'PIVOT / UNPIVOT are not valid',
    pattern: /\b(?:UN)?PIVOT\s*\(/gi,
    advice: 'Use conditional aggregation: max(v) FILTER (WHERE key = \'a\'), or crosstab() from tablefunc. UNPIVOT becomes CROSS JOIN LATERAL (VALUES ...).',
  },
  {
    id: 'PG-DML-015',
    severity: 'error',
    category: 'query',
    title: 'FOR XML / FOR JSON are not valid',
    pattern: /\bFOR\s+(?:XML|JSON)\b/gi,
    advice: "FOR XML PATH('') string joins become string_agg(expr, sep). FOR JSON becomes json_agg(row_to_json(t)) or jsonb_build_object().",
  },
  {
    id: 'PG-DML-016',
    severity: 'error',
    category: 'query',
    title: 'INSERT ... EXEC is not valid',
    pattern: /\bINSERT\s+(?:INTO\s+)?[\w.#\[\]"@]+\s*(?:\([^)]*\))?\s*EXEC(?:UTE)?\b/gi,
    advice: 'Make the procedure a function that RETURNS TABLE and write INSERT INTO t SELECT * FROM fn().',
  },
  {
    id: 'PG-DML-017',
    severity: 'error',
    category: 'query',
    title: 'Identity function is not valid',
    pattern: /\b(?:SCOPE_IDENTITY|IDENT_CURRENT|IDENT_SEED|IDENT_INCR)\s*\(|@@IDENTITY\b/gi,
    advice: 'Use INSERT ... RETURNING id. Avoid lastval(): it returns the last sequence value used in the session, whichever table it came from.',
  },
  {
    id: 'PG-DML-018',
    severity: 'error',
    category: 'query',
    title: 'NEXT VALUE FOR is not valid',
    pattern: /\bNEXT\s+VALUE\s+FOR\b/gi,
    advice: "Use nextval('schema.sequence').",
  },
  {
    id: 'PG-DML-019',
    severity: 'error',
    category: 'query',
    title: 'Full-text predicate is not valid',
    pattern: /\b(?:CONTAINS|FREETEXT)(?:TABLE)?\s*\(/gi,
    advice: "Use to_tsvector(col) @@ websearch_to_tsquery('term') with a GIN index, or pg_trgm for fuzzy matching.",
  },
  {
    id: 'PG-DML-020',
    severity: 'error',
    category: 'query',
    title: 'External data access is not valid',
    pattern: /\b(?:OPENQUERY|OPENROWSET|OPENDATASOURCE)\s*\(|\bBULK\s+INSERT\b/gi,
    advice: 'Use postgres_fdw / dblink for remote data and COPY for bulk loads.',
  },
  {
    id: 'PG-DML-021',
    severity: 'error',
    category: 'query',
    title: 'GO is a client batch separator, not SQL',
    pattern: /^[ \t]*GO(?:[ \t]+\d+)?[ \t]*$/gim,
    advice: 'Remove it and terminate every statement with a semicolon. GO n (repeat) needs a loop.',
  },
  {
    id: 'PG-DML-022',
    severity: 'error',
    category: 'query',
    title: 'Join hint is not valid',
    pattern: /\b(?:LOOP|HASH|MERGE|REMOTE)\s+JOIN\b/gi,
    advice: 'Remove the hint.',
  },
  {
    id: 'PG-DML-023',
    severity: 'error',
    category: 'query',
    title: 'Recursive CTE needs the RECURSIVE keyword',
    check: (ctx) => {
      const hits = [];
      const re = /\bWITH\s+(?:RECURSIVE\s+)?/gi;
      let m;
      while ((m = re.exec(ctx.code))) {
        if (/RECURSIVE\s*$/i.test(m[0])) continue;
        let pos = m.index + m[0].length;
        for (;;) {
          const head = /^\s*([A-Za-z_]\w*)\s*(\([^)]*\))?\s*AS\s*\(/i.exec(ctx.code.slice(pos));
          if (!head) break;
          const open = pos + head[0].length - 1;
          const close = matchParen(ctx.code, open);
          if (close === -1) break;
          const body = ctx.code.slice(open, close);
          if (new RegExp(`\\b(?:FROM|JOIN)\\s+${head[1]}\\b`, 'i').test(body)) {
            hits.push({ index: m.index, length: 4, message: `CTE ${head[1]} refers to itself` });
            break;
          }
          const comma = /^\s*,/.exec(ctx.code.slice(close + 1));
          if (!comma) break;
          pos = close + 1 + comma[0].length;
        }
      }
      return hits;
    },
    advice: 'Write WITH RECURSIVE. SQL Server infers recursion; PostgreSQL requires the keyword.',
  },
  {
    id: 'PG-QRY-001',
    severity: 'info',
    category: 'query',
    optIn: true,
    title: 'SELECT without ORDER BY: SQL Server often returned clustered-key order',
    check: (ctx) =>
      ctx.statements
        .filter((st) => st.first === 'SELECT')
        .filter((st) => {
          const body = ctx.code.slice(st.start, st.end);
          return !/\bORDER\s+BY\b|\bINTO\b|\bSELECT\s+(?:DISTINCT\s+)?@/i.test(body);
        })
        .map((st) => ({ index: st.start, length: 6 })),
    advice: 'PostgreSQL heap order is arbitrary and changes after UPDATE and VACUUM. Add ORDER BY wherever the application depends on order.',
  },
];
