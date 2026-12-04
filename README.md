# sqlpg-check

![sqlpg-check: SQL Server to PostgreSQL differences that run without an error](docs/infographic.png)

A static checker for SQL Server scripts that are being converted to PostgreSQL.

Most conversion tools catch syntax that will not run. The expensive problems are the ones that do run: a search that quietly returns nothing because PostgreSQL compares text case-sensitively, an `UPDATE ... FROM` that now touches every row, a `LOG()` that changed base. `sqlpg-check` looks for both kinds and tells you what to change.

- 135 rules across 13 categories, each with a fix, not just a warning.
- Zero dependencies. Node.js 20 or later.
- Works on files, directories, or stdin. Text, JSON and Markdown output.
- Reads the UTF-16 files that SSMS writes by default.
- Comments, string literals and quoted identifiers are masked before matching, so `-- WHERE a = NULL` never triggers a finding.

It is a linter, not a parser. It reads patterns, so expect the odd false positive and the odd miss. See [Limits](#limits).

## Install

```bash
git clone https://github.com/GeoffDavison/sqlserver-to-postgres-syntax-checker.git
cd sqlserver-to-postgres-syntax-checker
npm link            # optional: puts `sqlpg-check` on your PATH
```

Without `npm link`, run `node bin/sqlpg-check.js` in place of `sqlpg-check` in every example below.

## Quick start

Given `orders.sql`:

```sql
SELECT TOP 10 OrderId, Total = SUM(Amount)
FROM dbo.Orders WITH (NOLOCK)
WHERE CustomerName = 'rice'
  AND Note LIKE '%rice%'
ORDER BY Total DESC;
```

```bash
sqlpg-check orders.sql
```

```
orders.sql
  1:8  error   PG-DML-001  TOP is not valid
      > SELECT TOP 10 OrderId, Total = SUM(Amount)
      Fix: Use LIMIT n at the end of the query. ...
  1:24  error   PG-DML-010  alias = expression in a select list is not valid
  2:6  warning PG-IDENT-008  dbo schema does not exist in PostgreSQL
  2:17  error   PG-DML-011  WITH (NOLOCK) is not valid in PostgreSQL
  3:7  warning PG-CASE-001  "CustomerName = 'rice'" finds a stored 'Rice' in SQL Server
                            (default CI collation) but not in PostgreSQL. ...
      Fix: Decide per column. Use citext or a nondeterministic ICU collation ...
  4:12  warning PG-CASE-002  LIKE is case-sensitive in PostgreSQL
      Fix: Use ILIKE (or NOT ILIKE). ...
  5:1  warning PG-NULL-005  ORDER BY: NULL position and text ordering differ

7 findings in 1 file: 3 error, 4 warning, 0 info
```

(Output shortened here. The real output includes the offending line and a fix for each finding.)

## Severity

| Level | Meaning |
|-------|---------|
| `error` | Will not run in PostgreSQL, or runs and is certainly wrong (`^` is XOR in SQL Server and a power in PostgreSQL). |
| `warning` | Runs, but behaviour probably changes: case sensitivity, NULL ordering, rounding, week numbering. |
| `info` | Worth a look. Often a client-side effect, such as `COUNT` returning `bigint`. |

## Examples of use

### Check a whole folder

```bash
sqlpg-check ./migrations
```

Directories are searched recursively for `.sql` files. `node_modules` and dot-folders are skipped.

### Check a script piped in

```bash
sqlcmd -S server -d Sales -Q "SELECT OBJECT_DEFINITION(OBJECT_ID('dbo.usp_FindOrders'))" -h -1 | sqlpg-check -
```

### Show only what matters

```bash
sqlpg-check --min-severity warning ./migrations      # hide info
sqlpg-check --only case,null ./migrations            # run two categories only
sqlpg-check --only PG-CASE-001 ./migrations          # run a single rule
sqlpg-check --ignore PG-IDENT-001,PG-NUM-002 ./migrations
```

### Fail a CI build

The exit code is `0` when clean, `1` when a finding at or above `--fail-on` exists (default `error`), and `2` for a usage or read error.

```bash
sqlpg-check --fail-on warning ./migrations
```

GitHub Actions:

```yaml
- uses: actions/setup-node@v4
  with: { node-version: 22 }
- run: node tools/sqlpg-check/bin/sqlpg-check.js --fail-on warning --format markdown db/ >> "$GITHUB_STEP_SUMMARY"
```

### Machine-readable output

```bash
sqlpg-check -f json ./migrations > report.json
```

```json
{
  "summary": { "error": 3, "warning": 4, "info": 0, "total": 7 },
  "files": [
    {
      "file": "orders.sql",
      "findings": [
        {
          "ruleId": "PG-CASE-001",
          "severity": "warning",
          "category": "case",
          "message": "\"CustomerName = 'rice'\" finds a stored 'Rice' in SQL Server ...",
          "advice": "Decide per column. Use citext ...",
          "line": 3,
          "column": 7,
          "snippet": "WHERE CustomerName = 'rice'"
        }
      ]
    }
  ]
}
```

`-f markdown` produces a table per file, suitable for a pull request comment.

### Suppress a finding you have reviewed

```sql
SELECT * FROM t WHERE code = 'A'; -- sqlpg-ignore PG-CASE-001

-- sqlpg-ignore PG-CASE-001, PG-NULL-005
SELECT * FROM t WHERE code = 'A' ORDER BY code;

-- sqlpg-ignore-file PG-NUM-002
```

A directive on its own line applies to the next line. `sqlpg-ignore-file` applies to the whole file. With no rule id, the directive suppresses every rule.

### Browse the rules

```bash
sqlpg-check --list-rules
sqlpg-check --list-rules -f json
sqlpg-check --explain PG-DML-004
```

### Use it from code

```js
import { analyse } from './src/index.js';

const findings = analyse("SELECT * FROM t WHERE name = 'rice'");
// [{ ruleId: 'PG-CASE-001', severity: 'warning', line: 1, column: 23, message, advice, snippet, ... }]
```

`analyse(source, { only, ignore, enable })` takes the same filters as the command line.

## What it checks

| Category | Rules | Examples |
|----------|-------|----------|
| `case` | `PG-CASE-*` | `= 'rice'`, `LIKE`, `IN ('a','b')`, simple `CASE`, `COLLATE SQL_Latin1_General_CP1_CI_AS`, `REPLACE` |
| `identifier` | `PG-IDENT-*` | Table and column name case, `[brackets]`, alias casing, reserved words, `dbo.`, three-part names, 63-character limit |
| `null` | `PG-NULL-*` | `= NULL`, `ISNULL`, `UNIQUE` with NULLs, `ORDER BY` NULL position |
| `type` | `PG-TYPE-*` | `NVARCHAR`, `BIT`, `DATETIME`, `UNIQUEIDENTIFIER`, `MONEY`, `ROWVERSION`, `DECIMAL` with no scale, `CAST(1.9 AS INT)` |
| `date` | `PG-DATE-*` | `GETDATE`, `DATEADD`, `DATEDIFF` boundaries, `DATEPART(weekday)`, `CONVERT` styles, ambiguous literals, Windows time zone names |
| `function` | `PG-FUNC-*` | About 70 functions: `LEN`, `CHARINDEX`, `STRING_AGG ... WITHIN GROUP`, `HASHBYTES`, `TRY_CAST`, `JSON_VALUE` |
| `number` | `PG-NUM-*` | `LOG`, `^`, `AVG` on integers, `COUNT` returning `bigint`, `ROUND`, `+=` |
| `string` | `PG-STR-*` | `+` concatenation, `LIKE '[a-z]%'`, `N'...'`, double-quoted text |
| `query` | `PG-DML-*` | `TOP`, `UPDATE ... FROM`, `DELETE alias FROM`, `OUTPUT`, `MERGE`, `NOLOCK`, `CROSS APPLY`, `PIVOT`, recursive CTEs |
| `procedural` | `PG-PROC-*` | `@variables`, `IF`/`WHILE`, `TRY/CATCH`, `RAISERROR`, `EXEC`, `#temp` tables, triggers, `@@ROWCOUNT` |
| `transaction` | `PG-TXN-*` | `BEGIN TRAN`, nested transactions, `COMMIT` inside procedures |
| `ddl` | `PG-DDL-*` | `IDENTITY`, `CLUSTERED`, filegroups, index options, computed columns, `TRUNCATE`, `DROP ... IF OBJECT_ID` |
| `system` | `PG-SYS-*` | `SET NOCOUNT`, `SET XACT_ABORT`, isolation levels, `sys.*` views, `EXECUTE AS` |

Run `sqlpg-check --list-rules` for the full list with severities.

### The silent ones

These run without error and return different results. They are the main reason to run a check before you test.

| Rule | SQL Server | PostgreSQL |
|------|------------|------------|
| `PG-CASE-001/002/003` | `name = 'rice'` finds a stored `Rice` (default collation) | Finds nothing. Trailing spaces also stop being ignored |
| `PG-NULL-005` | `ORDER BY` puts NULLs first | NULLs last |
| `PG-NULL-004` | `UNIQUE` allows one NULL | Allows many |
| `PG-DML-004` | `UPDATE t SET ... FROM t AS x JOIN u` updates the matching rows | `x` is a second copy of `t`: every row can be updated |
| `PG-DML-003` | `TOP 1` without `ORDER BY` returns clustered-key order | Arbitrary row |
| `PG-NUM-003` | `LOG(x)` is the natural logarithm | `log(x)` is base 10 |
| `PG-NUM-004` | `a ^ b` is XOR | Power |
| `PG-TYPE-015` | `CAST(1.9 AS INT)` is 1 | 2 |
| `PG-DATE-004` | `DATEDIFF(day, ...)` counts midnights crossed | Elapsed time differs |
| `PG-DATE-006` | Weekday depends on `DATEFIRST` | `dow` is Sunday = 0, `isodow` is Monday = 1 |
| `PG-FUNC-003` | `LEN('ab  ')` is 2 | `length('ab  ')` is 4 |
| `PG-PROC-005` | `SELECT @v = col` keeps the last row | `SELECT ... INTO` keeps the first |
| `PG-PROC-014` | `#temp` ends with the procedure | Temp table lives for the session, which breaks behind a pooler |
| `PG-DDL-001` | `IDENTITY` | Sequence is not advanced after loading rows with explicit ids |

## Table and column name case

SQL Server resolves `[Orders]`, `[orders]` and `ORDERS` to the same object. PostgreSQL folds unquoted names to lower case and treats quoted names as case-sensitive. The conversion affects more than the DDL:

| Symptom after conversion | Rule |
|--------------------------|------|
| `[OrderId]` becomes `"OrderId"`, and every later reference must be quoted and match exactly | `PG-IDENT-001` |
| `CREATE TABLE Orders (OrderId INT)` creates `orders (orderid)`, and application code expecting `OrderId` breaks | `PG-IDENT-002` |
| `SELECT SUM(x) AS TotalSales` returns a column called `totalsales`. `row.TotalSales` is `undefined` in node-postgres | `PG-IDENT-003` |
| `[Orders]` and `[orders]` in the same script were one table and become two | `PG-IDENT-004` |
| `WHERE TABLE_NAME = 'Orders'` against `information_schema` returns no rows | `PG-IDENT-005` |
| `[user]`, `[order]`, `[group]` and other reserved words | `PG-IDENT-006` |
| Names longer than 63 characters are cut short and can collide | `PG-IDENT-007` |

Recommended approach: convert every table, column and alias to lower-case `snake_case`, unquoted, and change application code, ORM mappings, Go `db:"..."` tags and Supabase client column names in the same release. Quoting mixed-case names is possible, but it has to be repeated in every query for the life of the system.

## Typical migration workflow

1. Export the objects: tables, views, procedures, functions, triggers. SSMS "Generate Scripts" output is UTF-16, which the tool reads.
2. Run `sqlpg-check --min-severity warning ./export`. Fix the `error` findings first.
3. Work through the `warning` findings by rule. A single `PG-CASE-001` decision (for example, `citext` on specific columns) usually clears dozens at once.
4. Add `-- sqlpg-ignore` comments for findings you have reviewed and accepted, so the report stays short enough to read.
5. Add the check to CI with `--fail-on warning` so new SQL Server habits do not creep back in.
6. Test behaviour with mixed-case data, NULLs in sort and unique columns, and rows that differ by trailing spaces. A check cannot replace this.

## Limits

- It matches patterns. It does not parse T-SQL and does not know column types. `PG-CASE-001` therefore flags a comparison on a numeric-looking text column as readily as a name column.
- Statement boundaries are inferred, because T-SQL does not require semicolons. Unusual formatting can confuse the statement-level rules (`UPDATE ... FROM`, `TOP` without `ORDER BY`).
- Dynamic SQL built in strings is not analysed.
- Application code (ORM queries, query strings in Node or Go) is not scanned. Export or extract the SQL first.
- It checks SQL Server to PostgreSQL only. Version notes in the advice refer to PostgreSQL 15 to 18.

Opt-in rules that are too noisy for every run are switched on with `--enable`, for example `--enable PG-QRY-001` (any `SELECT` without `ORDER BY`) or `--enable all`.

## Adding a rule

Rules live in `src/rules/`. A rule is an object with an id, severity, title, advice and either a `pattern` (regular expression) or a `check(ctx)` function:

```js
{
  id: 'PG-NULL-003',
  severity: 'error',
  category: 'null',
  title: 'ISNULL(a, b) does not exist in PostgreSQL',
  pattern: /\bISNULL\s*\(/gi,
  advice: 'Use COALESCE(a, b).',
}
```

Patterns run on a masked copy of the script (comments, strings and quoted identifiers blanked) unless the rule sets `view: 'text'`. Add a row to `test/rules.test.js` naming the SQL that must and must not match, then run:

```bash
npm test
```

## Background

The first version of this tool was announced with the post below.

> A SQL Server to PostgreSQL migration that compiles and runs is not finished.
>
> The queries that hurt are the ones that run. `WHERE name = 'rice'` finds a row stored as 'Rice' in SQL Server. In PostgreSQL it returns nothing, and the API still says 200 OK.
>
> Case sensitivity is one of many. A few more that fail quietly:
>
> - `ORDER BY` puts NULLs first in SQL Server and last in PostgreSQL
> - `UPDATE t ... FROM t AS x JOIN u` can update every row
> - `LOG(x)` changes from natural log to base 10
> - `CAST(1.9 AS INT)` gives 1, then 2
> - `SELECT OrderId` comes back as `orderid`, so `row.OrderId` is undefined in your Node code
>
> So I built sqlpg-check. It scans SQL Server scripts and flags what will not run and what will run differently, with a fix for each finding.
>
> It is a pattern-based linter, not a parser, so expect some false positives. It does not replace testing with mixed-case data and NULLs.

The graphic at the top of this page is also available as [docs/infographic.png](docs/infographic.png), with its source in [docs/infographic.html](docs/infographic.html).

## Licence

MIT. See [LICENSE](LICENSE).
