/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.1     | 2026-12-04 | GD/G   | REMOVED LOG10 FROM RENAMES (EXISTS IN POSTGRESQL), CORRECTED FORMAT, STRING PLUS NUMBER AND ROUND ADVICE AFTER TESTING AGAINST POSTGRESQL    |
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: FUNCTION, OPERATOR, NUMERIC AND STRING RULES INCLUDING RENAME MAP, REWRITE MAP, LEN, CHARINDEX, LOG, AVG, XOR               |
*/

const RENAMES = {
  DATALENGTH: ['octet_length(x)', 'DATALENGTH counts UTF-16 bytes for nvarchar, so numbers can differ.'],
  REPLICATE: ['repeat(text, n)'],
  UNICODE: ['ascii(x)'],
  QUOTENAME: ['quote_ident(x)'],
  STDEV: ['stddev_samp(x)'],
  STDEVP: ['stddev_pop(x)'],
  VAR: ['var_samp(x)'],
  VARP: ['var_pop(x)'],
  COUNT_BIG: ['count(x)', 'count() returns bigint in PostgreSQL already.'],
  NEWID: ['gen_random_uuid()', 'Output is lower case; SQL Server prints upper case.'],
  NEWSEQUENTIALID: ['uuidv7() (PostgreSQL 18) or an extension'],
  RAND: ['random()', 'RAND(seed) becomes setseed(x) then random().'],
  SQUARE: ['power(x, 2)'],
  ATN2: ['atan2(y, x)'],
  USER_NAME: ['current_user'],
  SUSER_SNAME: ['current_user'],
  DB_NAME: ['current_database()'],
  SCHEMA_NAME: ['current_schema()'],
  HOST_NAME: ['inet_client_addr()'],
  APP_NAME: ["current_setting('application_name')"],
};

const REWRITES = {
  IIF: 'CASE WHEN cond THEN a ELSE b END',
  CHOOSE: '(ARRAY[a, b, c])[index]',
  STUFF: 'overlay(s PLACING repl FROM start FOR length)',
  PATINDEX: 'a regular expression, for example regexp_instr(s, pattern) on PostgreSQL 15+ (translate % to .* and _ to .)',
  SPACE: "repeat(' ', n)",
  STR: "to_char(x, 'FM9999990.00') or round(x, n)::text",
  FORMAT: "to_char(x, 'YYYY-MM-DD'). PostgreSQL format() is printf-style and takes different arguments",
  STRING_SPLIT: 'string_to_table(s, sep) (PostgreSQL 14+) or unnest(string_to_array(s, sep)); alias the column as value',
  ISNUMERIC: "no equivalent. ISNUMERIC accepts '$', ',' and 'e'; use a regular expression or pg_input_is_valid(x, 'numeric') on 16+",
  ISDATE: "pg_input_is_valid(x, 'date') on PostgreSQL 16+",
  TRY_CAST: "pg_input_is_valid() with a CASE (16+), or a small plpgsql function with an EXCEPTION block",
  TRY_CONVERT: "pg_input_is_valid() with a CASE (16+), or a small plpgsql function with an EXCEPTION block",
  TRY_PARSE: "pg_input_is_valid() with a CASE (16+), or a small plpgsql function with an EXCEPTION block",
  PARSE: 'to_date / to_timestamp with an explicit format',
  HASHBYTES: "digest(x, 'sha256') (pgcrypto), sha256(x), or md5(x). HASHBYTES returns varbinary; wrap with encode(..., 'hex') where hex strings were compared",
  CHECKSUM: 'hashtext(); it is not stable across versions, so do not persist it',
  BINARY_CHECKSUM: 'hashtext(); it is not stable across versions, so do not persist it',
  SOUNDEX: 'soundex() from the fuzzystrmatch extension',
  DIFFERENCE: 'difference() from the fuzzystrmatch extension',
  OBJECT_ID: "to_regclass('schema.name'), which returns NULL when the object is absent",
  OBJECT_NAME: 'a pg_class lookup, or oid::regclass',
  DB_ID: 'a pg_database lookup',
  SCHEMA_ID: 'a pg_namespace lookup',
  COLUMNPROPERTY: 'a query on information_schema.columns or pg_attribute',
  OBJECTPROPERTY: 'a query on pg_catalog',
  COL_LENGTH: 'information_schema.columns.character_maximum_length',
  COL_NAME: 'pg_attribute.attname',
  TYPE_NAME: 'format_type(oid, typmod)',
  SERVERPROPERTY: 'version() or current_setting()',
  JSON_VALUE: "col::jsonb ->> 'key', or jsonb_path_query_first(col::jsonb, '$.a.b')",
  JSON_QUERY: "col::jsonb -> 'key'",
  JSON_MODIFY: "jsonb_set(col::jsonb, '{key}', to_jsonb(value))",
  ISJSON: "pg_input_is_valid(x, 'json') on PostgreSQL 16+",
  OPENJSON: 'jsonb_to_recordset(...) or jsonb_array_elements(...)',
  OPENXML: 'xpath() or XMLTABLE',
  EOMONTH: "(date_trunc('month', d) + interval '1 month - 1 day')::date",
  DATEFROMPARTS: 'make_date(y, m, d)',
  DATETIMEFROMPARTS: 'make_timestamp(y, mo, d, h, mi, s)',
  DATETIME2FROMPARTS: 'make_timestamp(y, mo, d, h, mi, s)',
  SMALLDATETIMEFROMPARTS: 'make_timestamp(y, mo, d, h, mi, 0)',
  TIMEFROMPARTS: 'make_time(h, mi, s)',
  DATETRUNC: "date_trunc('unit', x)",
  DATE_BUCKET: 'date_bin(interval, ts, origin)',
  SWITCHOFFSET: 'x AT TIME ZONE zone',
  TODATETIMEOFFSET: 'x AT TIME ZONE zone',
  FORMATMESSAGE: "format('... %s ...', args)",
  PARSENAME: "split_part(s, '.', n); note PARSENAME counts parts from the right",
};

const alt = (o) => Object.keys(o).join('|');

export const rules = [
  {
    id: 'PG-FUNC-001',
    severity: 'error',
    category: 'function',
    title: 'Function has a PostgreSQL equivalent under another name',
    pattern: new RegExp(`\\b(${alt(RENAMES)})\\s*\\(`, 'gi'),
    message: (m) => `${m[1].toUpperCase()}() is not available in PostgreSQL`,
    advice: (m) => {
      const [to, note] = RENAMES[m[1].toUpperCase()];
      return `Use ${to}.${note ? ' ' + note : ''}`;
    },
  },
  {
    id: 'PG-FUNC-002',
    severity: 'error',
    category: 'function',
    title: 'Function needs rewriting',
    pattern: new RegExp(`\\b(${alt(REWRITES)})\\s*\\(`, 'gi'),
    message: (m) =>
      m[1].toUpperCase() === 'FORMAT'
        ? 'FORMAT() exists in PostgreSQL but is printf-style, not a date and number formatter'
        : `${m[1].toUpperCase()}() is not available in PostgreSQL`,
    advice: (m) => `Use ${REWRITES[m[1].toUpperCase()]}.`,
  },
  {
    id: 'PG-FUNC-003',
    severity: 'warning',
    category: 'function',
    title: 'LEN ignores trailing spaces; PostgreSQL length does not',
    pattern: /\bLEN\s*\(/gi,
    advice: "Use length(x), or length(rtrim(x)) to keep the old behaviour. LEN('ab  ') is 2 in SQL Server and 4 in PostgreSQL for varchar/text.",
  },
  {
    id: 'PG-FUNC-004',
    severity: 'warning',
    category: 'function',
    title: 'CHARINDEX: arguments are reversed and the match is case-sensitive',
    check: (ctx) =>
      ctx.calls('CHARINDEX').map((c) => {
        const [find, text, start] = c.args;
        let advice = 'Use strpos(text, find): the argument order is swapped. strpos is case-sensitive.';
        if (find && text && !start) advice = `Use strpos(${text.text}, ${find.text}). The argument order is swapped and strpos is case-sensitive.`;
        if (start) advice += ' With a start position, search substr(text, start) and add start - 1 to a non-zero result.';
        return { index: c.index, length: c.length, advice };
      }),
  },
  {
    id: 'PG-FUNC-005',
    severity: 'error',
    category: 'function',
    title: 'STRING_AGG ... WITHIN GROUP is not valid',
    check: (ctx) =>
      ctx.calls('STRING_AGG')
        .filter((c) => /^\s*WITHIN\s+GROUP\b/i.test(ctx.code.slice(c.close + 1)))
        .map((c) => ({ index: c.index, length: c.length })),
    advice: 'Put the ordering inside the call: string_agg(expr, sep ORDER BY col).',
  },
  {
    id: 'PG-FUNC-006',
    severity: 'error',
    category: 'function',
    title: 'PERCENTILE_CONT / PERCENTILE_DISC cannot take OVER',
    check: (ctx) =>
      [...ctx.calls('PERCENTILE_CONT'), ...ctx.calls('PERCENTILE_DISC')]
        .filter((c) => /^\s*WITHIN\s+GROUP\s*\((?:[^()]|\([^()]*\))*\)\s*OVER\b/i.test(ctx.code.slice(c.close + 1)))
        .map((c) => ({ index: c.index, length: c.length })),
    advice: 'In PostgreSQL these are ordered-set aggregates, not window functions. Use GROUP BY, or a subquery joined back on the partition key.',
  },
  {
    id: 'PG-NUM-001',
    severity: 'warning',
    category: 'number',
    title: 'AVG of an integer column returns an integer in SQL Server and numeric in PostgreSQL',
    pattern: /\bAVG\s*\(/gi,
    advice: 'If the truncated integer was relied on, use trunc(avg(x))::int. Otherwise check how the client formats numeric.',
  },
  {
    id: 'PG-NUM-002',
    severity: 'info',
    category: 'number',
    title: 'COUNT and SUM return bigint (and numeric for SUM of bigint) in PostgreSQL',
    pattern: /\b(?:COUNT|SUM)\s*\(/gi,
    aggregate: true,
    advice:
      'SQL Server COUNT returns int. node-postgres returns bigint and numeric as strings; Go scans them into int64 or string. Cast with ::int where the client expects a number.',
  },
  {
    id: 'PG-NUM-003',
    severity: 'warning',
    category: 'number',
    title: 'LOG() is the natural logarithm in SQL Server and base 10 in PostgreSQL',
    check: (ctx) =>
      ctx.calls('LOG').map((c) => ({
        index: c.index,
        length: c.length,
        advice:
          c.args.length === 2
            ? `Use log(${c.args[1].text}, ${c.args[0].text}): PostgreSQL takes the base first.`
            : 'Use ln(x) for the natural logarithm.',
      })),
  },
  {
    id: 'PG-NUM-004',
    severity: 'error',
    category: 'number',
    title: '^ is XOR in SQL Server and exponentiation in PostgreSQL',
    pattern: /\^/g,
    advice: 'Use # for bitwise XOR. The query would otherwise run and return different numbers.',
  },
  {
    id: 'PG-NUM-005',
    severity: 'error',
    category: 'number',
    title: 'Compound assignment and T-SQL-only operators are not supported',
    pattern: /[-+*\/%&|^]=|!<|!>/g,
    advice: 'Write the expression out in full: x := x + 1 in PL/pgSQL, SET col = col + 1 in UPDATE. Use >= and <= for !< and !>.',
  },
  {
    id: 'PG-NUM-006',
    severity: 'error',
    category: 'number',
    title: 'ROUND with a third argument truncates in SQL Server',
    check: (ctx) => ctx.calls('ROUND').filter((c) => c.args.length === 3).map((c) => ({ index: c.index, length: c.length })),
    advice: 'Use trunc(x, n) when the third argument is non-zero. With 0 it is ordinary rounding: drop the argument.',
  },
  {
    id: 'PG-NUM-007',
    severity: 'info',
    category: 'number',
    title: 'ROUND(x, n) only accepts numeric in PostgreSQL',
    check: (ctx) => ctx.calls('ROUND').filter((c) => c.args.length === 2).map((c) => ({ index: c.index, length: c.length })),
    aggregate: true,
    advice: 'round(double precision, integer) does not exist: write round(x::numeric, n) for float columns. numeric rounds half away from zero, as SQL Server does; single-argument round() on double precision rounds half to even.',
  },
  {
    id: 'PG-STR-001',
    severity: 'error',
    category: 'string',
    title: '+ is not string concatenation in PostgreSQL',
    pattern: /'\s*\+|\+\s*N?'/g,
    advice: "Use || or concat(). || returns NULL if either side is NULL, as SQL Server's + does; concat() treats NULL as ''. SQL Server also converts a text column to a number for col + 1; PostgreSQL raises an error unless the text is an untyped literal.",
  },
  {
    id: 'PG-STR-002',
    severity: 'error',
    category: 'string',
    title: 'LIKE character classes [a-z] are not supported',
    view: 'text',
    pattern: /\bLIKE\s+N?'(?:[^']|'')*\[(?:[^']|'')*'/gi,
    advice: "Use a regular expression: col ~ '^[a-z]' (or ~* for case-insensitive), or SIMILAR TO. [%] escapes become ESCAPE '\\'.",
  },
  {
    id: 'PG-STR-003',
    severity: 'warning',
    category: 'string',
    title: "N'...' is a blank-padded national character literal in PostgreSQL",
    aggregate: true,
    pattern: /\bN'/g,
    advice: "Drop the N prefix. PostgreSQL types N'x' as bpchar, which changes comparison and padding behaviour.",
  },
  {
    id: 'PG-STR-004',
    severity: 'warning',
    category: 'string',
    title: 'Double-quoted text is an identifier in PostgreSQL',
    view: 'text',
    pattern: /(?:=|<>|!=|,|\bIN\s*\(|\bLIKE)\s*"[^"\r\n]*"/gi,
    advice: "Use single quotes for string values. Under SET QUOTED_IDENTIFIER OFF SQL Server accepted \"text\" as a string.",
  },
  {
    id: 'PG-STR-005',
    severity: 'info',
    category: 'string',
    optIn: true,
    title: "Comparison with '' converts to 0 or 1900-01-01 for numbers and dates in SQL Server",
    pattern: /(?:=|<>|!=)\s*''(?!')/g,
    view: 'text',
    advice: "PostgreSQL raises an invalid input syntax error for '' on numeric or date columns. Use NULLIF(x, '').",
  },
];
