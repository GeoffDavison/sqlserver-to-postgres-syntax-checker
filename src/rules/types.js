/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.1     | 2026-12-04 | GD/G   | CORRECTED NCHAR, BIT AND UNSIZED CHAR ADVICE: ALL THREE ARE ACCEPTED BY POSTGRESQL WITH DIFFERENT MEANING                                    |
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: DATA TYPE MAPPING RULES FOR UNICODE, MAX, BIT, DATETIME, GUID, MONEY, ROWVERSION, DECIMAL AND CAST TO INTEGER               |
*/

const EXOTIC = {
  SQL_VARIANT: 'jsonb or text; there is no variant type',
  HIERARCHYID: 'ltree (extension) or an adjacency list with recursive CTEs',
  GEOGRAPHY: 'PostGIS geography',
  GEOMETRY: 'PostGIS geometry',
  SYSNAME: 'varchar(128), or the internal name type (63 bytes)',
};
const INT_TYPES = /^(INT|INTEGER|BIGINT|SMALLINT|TINYINT)$/i;

export const rules = [
  {
    id: 'PG-TYPE-001',
    severity: 'error',
    category: 'type',
    title: 'NVARCHAR / NTEXT do not exist in PostgreSQL; NCHAR is accepted as char',
    pattern: /\b(?:N(?:VAR)?CHAR|NTEXT)\b/gi,
    advice: 'Use varchar(n) or text. PostgreSQL strings are Unicode already and n counts characters. nchar(n) is accepted as a synonym for blank-padded char(n).',
  },
  {
    id: 'PG-TYPE-002',
    severity: 'error',
    category: 'type',
    title: 'VARCHAR(MAX) / NVARCHAR(MAX) / VARBINARY(MAX) are not valid',
    pattern: /\b(?:N?VARCHAR|VARBINARY)\s*\(\s*MAX\s*\)/gi,
    advice: 'Use text for character data and bytea for binary data.',
  },
  {
    id: 'PG-TYPE-003',
    severity: 'error',
    category: 'type',
    title: 'IMAGE / VARBINARY / BINARY map to bytea',
    pattern: /\b(?:IMAGE|VARBINARY|BINARY)\b/gi,
    advice: 'Use bytea. Large objects are rarely needed.',
  },
  {
    id: 'PG-TYPE-004',
    severity: 'error',
    category: 'type',
    title: 'BIT is a bit string in PostgreSQL, not a flag: use boolean',
    pattern: /\bBIT\b/gi,
    advice:
      'PostgreSQL accepts BIT but creates bit(1), which rejects integer 1 and 0 without a cast. Use boolean. Rewrite flag = 1 as flag (or = true), values 1/0 as true/false, and check client mappings: drivers return true/false, not 1/0.',
  },
  {
    id: 'PG-TYPE-005',
    severity: 'warning',
    category: 'type',
    title: 'Comparing a flag-like column with 1 or 0 fails once the column is boolean',
    pattern:
      /\b(?:(?:is|has|can|allow|enable|disable|should|was)[A-Za-z_]*|[A-Za-z_]*(?:active|deleted|flag|enabled|disabled|archived|approved|visible|locked|valid))\s*(?:=|<>|!=)\s*[01]\b/gi,
    advice: 'PostgreSQL raises "operator does not exist: boolean = integer". Compare with true/false or use the column directly.',
  },
  {
    id: 'PG-TYPE-006',
    severity: 'error',
    category: 'type',
    title: 'DATETIME / DATETIME2 / SMALLDATETIME map to timestamp',
    pattern: /\b(?:DATETIME2?|SMALLDATETIME)\b/gi,
    advice: 'Use timestamp (no zone) or timestamptz. DATETIME rounds to 3.33 ms; PostgreSQL keeps microseconds.',
  },
  {
    id: 'PG-TYPE-007',
    severity: 'error',
    category: 'type',
    title: 'DATETIMEOFFSET maps to timestamptz, which does not store the original offset',
    pattern: /\bDATETIMEOFFSET\b/gi,
    advice: 'timestamptz stores UTC and displays in the session time zone. If the original offset matters, store it in a separate column.',
  },
  {
    id: 'PG-TYPE-008',
    severity: 'error',
    category: 'type',
    title: 'UNIQUEIDENTIFIER maps to uuid; text form is lower case',
    pattern: /\bUNIQUEIDENTIFIER\b/gi,
    advice:
      'Use uuid. SQL Server prints GUIDs in upper case and PostgreSQL in lower case, so string comparisons, cache keys and logs can break. Sort order of GUIDs also differs.',
  },
  {
    id: 'PG-TYPE-009',
    severity: 'warning',
    category: 'type',
    title: 'MONEY / SMALLMONEY: avoid the PostgreSQL money type',
    pattern: /\b(?:SMALL)?MONEY\b/gi,
    advice: 'Use numeric(19,4) (or numeric(10,4) for SMALLMONEY). The money type depends on lc_monetary and is easy to misread.',
  },
  {
    id: 'PG-TYPE-010',
    severity: 'error',
    category: 'type',
    title: 'TINYINT does not exist (it is unsigned 0 to 255)',
    pattern: /\bTINYINT\b/gi,
    advice: 'Use smallint with CHECK (col BETWEEN 0 AND 255).',
  },
  {
    id: 'PG-TYPE-011',
    severity: 'error',
    category: 'type',
    title: 'ROWVERSION / TIMESTAMP is a row version in SQL Server, not a date',
    pattern: /\b(?:ROWVERSION|TIMESTAMP)\b(?!\s*(?:\(|WITH|WITHOUT))/gi,
    advice:
      'PostgreSQL timestamp is a date and time and is not maintained automatically. For optimistic concurrency use the xmin system column, or a bigint version column bumped by a trigger.',
  },
  {
    id: 'PG-TYPE-012',
    severity: 'error',
    category: 'type',
    title: 'Type has no direct PostgreSQL equivalent',
    pattern: /\b(?:SQL_VARIANT|HIERARCHYID|GEOGRAPHY|GEOMETRY|SYSNAME)\b/gi,
    message: (m) => `${m[0]} has no direct equivalent`,
    advice: (m) => `Use ${EXOTIC[m[0].toUpperCase()]}.`,
  },
  {
    id: 'PG-TYPE-013',
    severity: 'warning',
    category: 'type',
    title: 'DECIMAL / NUMERIC without precision: SQL Server defaults to (18,0), PostgreSQL is unconstrained',
    pattern: /\b(?:DECIMAL|NUMERIC)\b(?!\s*\()/gi,
    advice: 'State precision and scale explicitly. In SQL Server the default silently drops decimals; in PostgreSQL it keeps them.',
  },
  {
    id: 'PG-TYPE-014',
    severity: 'warning',
    category: 'type',
    title: 'CHAR / VARCHAR without a length: SQL Server uses 1 (declarations) or 30 (CAST); PostgreSQL varchar is unbounded and char is 1',
    pattern: /\bN?(?:VAR)?CHAR\b(?!\s*\()/gi,
    advice: 'State the length, or use text. CAST(x AS VARCHAR) cut to 30 characters in SQL Server and keeps everything in PostgreSQL; CAST(x AS CHAR) kept 30 in SQL Server and keeps 1 in PostgreSQL.',
  },
  {
    id: 'PG-TYPE-015',
    severity: 'warning',
    category: 'type',
    title: 'Cast to integer truncates in SQL Server and rounds in PostgreSQL',
    check: (ctx) => {
      const hits = [];
      for (const c of ctx.calls('CAST')) {
        const a = c.args[0];
        const m = a && /\bAS\s+(\w+)\s*$/i.exec(a.text);
        if (m && INT_TYPES.test(m[1])) hits.push({ index: c.index, length: c.length });
      }
      for (const c of ctx.calls('CONVERT')) {
        if (c.args[0] && INT_TYPES.test(c.args[0].text.trim())) hits.push({ index: c.index, length: c.length });
      }
      return hits;
    },
    message: () => 'CAST(1.9 AS INT) is 1 in SQL Server and 2 in PostgreSQL; CAST(\'\' AS INT) is 0 in SQL Server and an error in PostgreSQL',
    advice: 'Use trunc(x)::int to keep truncation. Guard empty strings with NULLIF(x, \'\').',
  },
  {
    id: 'PG-TYPE-016',
    severity: 'warning',
    category: 'type',
    title: 'Precision 7 is more than PostgreSQL stores (microseconds, 6 digits)',
    pattern: /\b(?:DATETIME2|DATETIMEOFFSET|TIME)\s*\(\s*7\s*\)/gi,
    advice: 'Use precision 6 at most. The last digit is rounded away.',
  },
];
