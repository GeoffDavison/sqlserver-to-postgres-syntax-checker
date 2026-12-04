/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.1     | 2026-12-04 | GD/G   | IDENTIFIER LIMIT STATED IN BYTES                                                                                                             |
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: IDENTIFIER CASE AND NAMING RULES FOR TABLE AND COLUMN NAMES, ALIASES, QUOTING, RESERVED WORDS, LENGTH AND MULTI-PART NAMES  |
*/

const PG_RESERVED = new Set(
  ('all analyse analyze and any array as asc asymmetric both case cast check collate column constraint create current_catalog current_date current_role current_time current_timestamp current_user default deferrable desc distinct do else end except false fetch for foreign from grant group having in initially intersect into lateral leading limit localtime localtimestamp not null offset on only or order placing primary references returning select session_user some symmetric table then to trailing true union unique user using variadic when where window with').split(' '),
);
const NOT_ALIASES = new Set(
  ('int integer bigint smallint tinyint bit varchar nvarchar char nchar text ntext decimal numeric float real money date datetime datetime2 time timestamp uniqueidentifier varbinary binary xml table begin select trigger view procedure proc function return returns with for instead after insert update delete cursor').split(' '),
);

const bracketed = (ctx) => {
  const out = [];
  const re = /\[ +\]/g;
  let m;
  while ((m = re.exec(ctx.code))) {
    out.push({ index: m.index, length: m[0].length, name: ctx.text.slice(m.index + 1, m.index + m[0].length - 1) });
  }
  return out;
};

const mixed = (s) => /[A-Z]/.test(s);

export const rules = [
  {
    id: 'PG-IDENT-001',
    severity: 'warning',
    category: 'identifier',
    title: '[Bracketed] identifiers become "quoted" identifiers, which are case-sensitive in PostgreSQL',
    aggregate: true,
    check: (ctx) => bracketed(ctx).map((b) => ({ index: b.index, length: b.length })),
    advice:
      'SQL Server resolves [Orders] and [orders] to the same object. PostgreSQL folds unquoted names to lower case, so the clean route is to convert every table and column name to unquoted snake_case (OrderId becomes order_id) and update application code. ' +
      'If you keep "OrderId" in quotes, every reference, in every query, ORM mapping and dynamic SQL string, must match the case exactly.',
  },
  {
    id: 'PG-IDENT-002',
    severity: 'warning',
    category: 'identifier',
    title: 'Mixed-case table or column name: unquoted names are folded to lower case by PostgreSQL',
    check: (ctx) => {
      const hits = [];
      for (const st of ctx.statements) {
        if (!['CREATE', 'ALTER'].includes(st.first)) continue;
        const body = ctx.text.slice(st.start, st.end);
        if (!/^\s*(?:CREATE|ALTER)\s+TABLE\b/i.test(body)) continue;
        const re = /(?:^|[\s,(])(\[[^\]\r\n]+\]|[A-Za-z_][\w$]*)(?=\s+(?:N?VAR)?CHAR|\s+N?TEXT|\s+(?:BIG|SMALL|TINY)?INT|\s+INTEGER|\s+BIT|\s+DECIMAL|\s+NUMERIC|\s+MONEY|\s+FLOAT|\s+REAL|\s+DATE|\s+TIME|\s+DATETIME|\s+UNIQUEIDENTIFIER|\s+VARBINARY|\s+XML)/gi;
        let m;
        while ((m = re.exec(body))) {
          const name = m[1].replace(/^\[|\]$/g, '');
          if (mixed(name)) hits.push({ index: st.start + m.index + m[0].length - m[1].length, length: m[1].length, name });
        }
      }
      return hits;
    },
    aggregate: true,
    advice:
      'Convert to lower-case snake_case and map names in the application. Result keys also change: node-postgres returns row.orderid, not row.OrderId, and Go struct tags (db:"OrderId") and Supabase client column names must follow the new names. ' +
      'Create a name-mapping table before converting so views, procedures and app queries are updated together.',
  },
  {
    id: 'PG-IDENT-003',
    severity: 'warning',
    category: 'identifier',
    title: 'Column alias with capitals comes back lower-cased unless quoted',
    aggregate: true,
    check: (ctx) => {
      const hits = [];
      const re = /\bAS\s+([A-Za-z_][\w$]*)\b/gi;
      let m;
      while ((m = re.exec(ctx.code))) {
        const word = m[1];
        if (!mixed(word) || NOT_ALIASES.has(word.toLowerCase())) continue;
        hits.push({ index: m.index, length: m[0].length });
      }
      return hits;
    },
    advice:
      'SELECT SUM(x) AS TotalSales returns a column named totalsales. Either alias in snake_case and update the client, or quote the alias ("TotalSales") when the client contract must not change.',
  },
  {
    id: 'PG-IDENT-004',
    severity: 'warning',
    category: 'identifier',
    title: 'Same identifier written with different capitalisation',
    check: (ctx) => {
      const seen = new Map();
      const hits = [];
      for (const b of bracketed(ctx)) {
        const key = b.name.toLowerCase();
        const first = seen.get(key);
        if (!first) seen.set(key, b.name);
        else if (first !== b.name && !hits.some((h) => h.key === key)) {
          hits.push({ index: b.index, length: b.length, key, message: `[${first}] and [${b.name}] are the same object in SQL Server but different objects once quoted in PostgreSQL` });
        }
      }
      return hits;
    },
    advice: 'Normalise to one spelling, ideally lower-case snake_case, before converting.',
  },
  {
    id: 'PG-IDENT-005',
    severity: 'warning',
    category: 'identifier',
    title: 'Catalogue lookup compares names by case',
    view: 'text',
    pattern: /\b(?:TABLE_NAME|COLUMN_NAME|TABLE_SCHEMA|ROUTINE_NAME|CONSTRAINT_NAME|name)\s*=\s*N?'[^']*[A-Z][^']*'/g,
    filter: (m) => /^(?:TABLE_NAME|COLUMN_NAME|TABLE_SCHEMA|ROUTINE_NAME|CONSTRAINT_NAME)/i.test(m[0]) || /\bname\b/.test(m[0]),
    advice:
      'PostgreSQL stores unquoted names in lower case, so WHERE table_name = \'Orders\' returns nothing. Lower the literal, or compare lower(table_name). The same applies to name strings in dynamic SQL and OBJECT_ID() calls.',
  },
  {
    id: 'PG-IDENT-006',
    severity: 'warning',
    category: 'identifier',
    title: 'Reserved word used as an identifier',
    check: (ctx) =>
      bracketed(ctx)
        .filter((b) => b.name.toLowerCase() !== 'primary' && PG_RESERVED.has(b.name.toLowerCase()))
        .map((b) => ({ index: b.index, length: b.length, message: `[${b.name}] is reserved in PostgreSQL` })),
    advice: 'Rename it (order becomes sales_order, user becomes app_user). Quoting works but must then be repeated everywhere.',
  },
  {
    id: 'PG-IDENT-007',
    severity: 'warning',
    category: 'identifier',
    title: 'Identifier longer than 63 bytes is truncated by PostgreSQL',
    check: (ctx) => {
      const hits = [];
      const re = /[A-Za-z_][\w$]{63,}|\[ {64,}\]/g;
      let m;
      while ((m = re.exec(ctx.code))) hits.push({ index: m.index, length: m[0].length });
      return hits;
    },
    advice: 'Shorten it. Two long names with the same first 63 characters will collide.',
  },
  {
    id: 'PG-IDENT-008',
    severity: 'warning',
    category: 'identifier',
    title: 'dbo schema does not exist in PostgreSQL',
    aggregate: true,
    view: 'text',
    pattern: /\[?dbo\]?\s*\./gi,
    advice: 'Use public, or create a schema of the same name. Schema names follow the same lower-case rule.',
  },
  {
    id: 'PG-IDENT-009',
    severity: 'error',
    category: 'identifier',
    title: 'Cross-database or linked-server name (three or four parts)',
    view: 'text',
    pattern: /\b(?:FROM|JOIN|INTO|UPDATE|TABLE|EXEC(?:UTE)?)\s+(?:\[[^\]]*\]|"[^"]*"|[\w#@$]+)\.(?:\[[^\]]*\]|"[^"]*"|[\w$]*)\.(?:\[[^\]]*\]|"[^"]*"|[\w$]+)/gi,
    advice: 'A PostgreSQL connection sees one database. Move the data into a schema, or use postgres_fdw / dblink.',
  },
];
