/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.1     | 2026-12-04 | GD/G   | ADDED CASES FOR LOG10 AND DATEADD WITH A STRING LITERAL                                                                                      |
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: TABLE-DRIVEN TESTS FOR POSITIVE AND NEGATIVE RULE MATCHES, MASKING, SUPPRESSION AND FIXTURE SCAN                            |
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../src/index.js';
import { mask } from '../src/lexer.js';

const ids = (sql, opts) => new Set(analyse(sql, opts).map((f) => f.ruleId));

// [sql, rule ids that must fire, rule ids that must not fire]
const cases = [
  ["SELECT * FROM t WHERE name = 'rice'", ['PG-CASE-001'], []],
  ["SELECT * FROM t WHERE 'rice' = name", ['PG-CASE-001'], []],
  ["UPDATE t SET name = 'rice' WHERE id = 1", [], ['PG-CASE-001']],
  ["SET @x = 'abc'", [], ['PG-CASE-001']],
  ["DECLARE @x VARCHAR(10) = 'abc'", [], ['PG-CASE-001']],
  ["SELECT 1 -- WHERE name = 'rice'", [], ['PG-CASE-001']],
  ["SELECT * FROM t WHERE name LIKE 'a%'", ['PG-CASE-002'], []],
  ["SELECT * FROM t WHERE x IN ('a','b')", ['PG-CASE-003'], []],
  ["SELECT CASE status WHEN 'A' THEN 1 END", ['PG-CASE-004'], []],
  ['SELECT a COLLATE SQL_Latin1_General_CP1_CI_AS FROM t', ['PG-CASE-005'], []],
  ["SELECT REPLACE(a, 'x', 'y')", ['PG-CASE-007'], []],
  ['SELECT * FROM t WHERE a = NULL', ['PG-NULL-001'], []],
  ['UPDATE t SET a = NULL', [], ['PG-NULL-001']],
  ['SET ANSI_NULLS OFF', ['PG-NULL-002'], ['PG-SYS-001']],
  ['SELECT ISNULL(a, 0)', ['PG-NULL-003'], []],
  ['CREATE UNIQUE INDEX ix ON t (a)', ['PG-NULL-004'], []],
  ['CREATE TABLE t (id UNIQUEIDENTIFIER)', ['PG-TYPE-008'], []],
  ['SELECT * FROM t ORDER BY a', ['PG-NULL-005'], []],
  ['SELECT ROW_NUMBER() OVER (ORDER BY (SELECT NULL))', [], ['PG-NULL-005']],
  ['DECLARE @s NVARCHAR(MAX)', ['PG-TYPE-001', 'PG-TYPE-002'], []],
  ['CREATE TABLE t (f BIT)', ['PG-TYPE-004'], []],
  ['SELECT * FROM t WHERE IsActive = 1', ['PG-TYPE-005'], []],
  ['CREATE TABLE t (a DATETIME2(7))', ['PG-TYPE-006', 'PG-TYPE-016'], []],
  ['CREATE TABLE t (a DECIMAL)', ['PG-TYPE-013'], []],
  ['CREATE TABLE t (a DECIMAL(10,2))', [], ['PG-TYPE-013']],
  ['SELECT CAST(x AS INT)', ['PG-TYPE-015'], []],
  ['SELECT CAST(ROUND(x, 2) AS DECIMAL(9,2))', [], ['PG-TYPE-015']],
  ['SELECT GETDATE()', ['PG-DATE-001'], []],
  ["SELECT DATEADD(day, 1, d)", ['PG-DATE-003'], []],
  ["SELECT DATEDIFF(month, a, b)", ['PG-DATE-004'], []],
  ["SELECT DATEPART(weekday, d)", ['PG-DATE-005', 'PG-DATE-006'], []],
  ["SELECT CONVERT(varchar(10), d, 103)", ['PG-DATE-009'], []],
  ["SELECT '31/01/2024'", ['PG-DATE-010'], []],
  ["SELECT d AT TIME ZONE 'GMT Standard Time'", ['PG-DATE-011'], []],
  ['SELECT LEN(a)', ['PG-FUNC-003'], []],
  ["SELECT CHARINDEX('a', b)", ['PG-FUNC-004'], []],
  ["SELECT STRING_AGG(a, ',') WITHIN GROUP (ORDER BY a)", ['PG-FUNC-005'], []],
  ['SELECT LOG(x)', ['PG-NUM-003'], []],
  ['SELECT LOG10(x)', [], ['PG-FUNC-001']],
  ["SELECT DATEADD(day, 1, '2024-01-31')", ['PG-DATE-003'], []],
  ['SELECT AVG(qty)', ['PG-NUM-001'], []],
  ['SELECT a ^ b', ['PG-NUM-004'], []],
  ["SELECT * FROM t WHERE a LIKE '[^a]%'", ['PG-STR-002'], ['PG-NUM-004']],
  ['SET @x += 1', ['PG-NUM-005'], []],
  ["SELECT 'a' + b", ['PG-STR-001'], []],
  ["SELECT N'abc'", ['PG-STR-003'], []],
  ['SELECT TOP 5 * FROM t', ['PG-DML-001', 'PG-DML-003'], []],
  ['SELECT TOP 5 * FROM t ORDER BY id', ['PG-DML-001'], ['PG-DML-003']],
  ['UPDATE o SET a = 1\nFROM Orders o JOIN C c ON c.id = o.cid', ['PG-DML-004'], []],
  ['UPDATE o SET a = c.a\nFROM C c WHERE c.id = o.cid', [], ['PG-DML-004']],
  ['DELETE o FROM Orders o JOIN C c ON c.id = o.cid', ['PG-DML-005'], []],
  ['DELETE FROM t WHERE id = 1', [], ['PG-DML-005']],
  ['INSERT t (a) VALUES (1)', ['PG-DML-006'], []],
  ['INSERT INTO t (a) VALUES (1)', [], ['PG-DML-006']],
  ['INSERT INTO t OUTPUT inserted.id VALUES (1)', ['PG-DML-007'], []],
  ['SELECT * INTO #x FROM t', ['PG-DML-009', 'PG-PROC-014'], []],
  ['INSERT INTO t (a)\nSELECT a FROM u', [], ['PG-DML-009', 'PG-DML-006']],
  ['SELECT Total = SUM(x) FROM t', ['PG-DML-010'], []],
  ['SELECT @x = a FROM t', [], ['PG-DML-010']],
  ['SELECT * FROM t WITH (NOLOCK)', ['PG-DML-011'], []],
  ['SELECT * FROM a CROSS APPLY f(a.x) b', ['PG-DML-013'], []],
  ['SELECT a FROM t FOR JSON PATH', ['PG-DML-015'], []],
  ['SELECT SCOPE_IDENTITY()', ['PG-DML-017'], []],
  ['SELECT 1\nGO\nSELECT 2', ['PG-DML-021'], []],
  ['WITH n AS (SELECT 1 AS i UNION ALL SELECT i + 1 FROM n WHERE i < 5) SELECT * FROM n', ['PG-DML-023'], []],
  ['WITH n AS (SELECT 1 AS i) SELECT * FROM n', [], ['PG-DML-023']],
  ['DECLARE @x INT = 1; SET @x = 2;', ['PG-PROC-003', 'PG-PROC-004', 'PG-PROC-005'], []],
  ['IF @x = 1 SELECT 1', ['PG-PROC-006'], []],
  ['DROP TABLE IF EXISTS t', [], ['PG-PROC-006']],
  ['BEGIN TRY SELECT 1 END TRY BEGIN CATCH SELECT ERROR_MESSAGE() END CATCH', ['PG-PROC-007', 'PG-PROC-008'], []],
  ["RAISERROR('x', 16, 1)", ['PG-PROC-009'], []],
  ["EXEC sp_executesql @sql", ['PG-PROC-010'], ['PG-PROC-011']],
  ['EXEC sp_rename \'a\', \'b\'', ['PG-PROC-011'], []],
  ['SELECT @@ROWCOUNT', ['PG-PROC-012'], []],
  ['CREATE TABLE #t (a INT)', ['PG-PROC-014'], []],
  ['DECLARE @t TABLE (a INT)', ['PG-PROC-015'], []],
  ['CREATE TRIGGER tr ON t AFTER INSERT AS SELECT * FROM inserted', ['PG-PROC-018', 'PG-PROC-019'], []],
  ['BEGIN TRAN\nCOMMIT TRAN', ['PG-TXN-001'], []],
  ['CREATE TABLE t (id INT IDENTITY(1,1))', ['PG-DDL-001'], []],
  ['SELECT @@IDENTITY', ['PG-DML-017'], ['PG-DDL-001']],
  ['CREATE CLUSTERED INDEX ix ON t (a)', ['PG-DDL-002'], []],
  ['CREATE TABLE t (a INT, b AS (a * 2) PERSISTED)', ['PG-DDL-005'], []],
  ['TRUNCATE TABLE t', ['PG-DDL-013'], []],
  ["IF OBJECT_ID('dbo.t', 'U') IS NOT NULL DROP TABLE dbo.t", ['PG-DDL-014', 'PG-FUNC-002'], []],
  ['SET XACT_ABORT ON', ['PG-SYS-001'], []],
  ['SELECT * FROM sys.objects', ['PG-SYS-003'], []],
  // Identifier case
  ['SELECT [OrderId] FROM [Orders]', ['PG-IDENT-001'], []],
  ['CREATE TABLE t (OrderId INT, name VARCHAR(5))', ['PG-IDENT-002'], []],
  ['CREATE TABLE t (order_id INT, name VARCHAR(5))', [], ['PG-IDENT-002']],
  ['SELECT SUM(x) AS TotalSales FROM t', ['PG-IDENT-003'], []],
  ['SELECT CAST(x AS INT) AS total FROM t', [], ['PG-IDENT-003']],
  ['SELECT [Orders].a, [orders].b FROM [Orders]', ['PG-IDENT-004'], []],
  ["SELECT * FROM information_schema.tables WHERE TABLE_NAME = 'Orders'", ['PG-IDENT-005'], []],
  ['SELECT [user] FROM [order]', ['PG-IDENT-006'], []],
  ['SELECT * FROM dbo.t', ['PG-IDENT-008'], []],
  ['SELECT * FROM otherdb.dbo.t', ['PG-IDENT-009'], []],
];

for (const [sql, fire, silent] of cases) {
  test(sql.replace(/\s+/g, ' ').slice(0, 70), () => {
    const got = ids(sql);
    for (const id of fire) assert.ok(got.has(id), `expected ${id}, got ${[...got].join(', ')}`);
    for (const id of silent) assert.ok(!got.has(id), `did not expect ${id}`);
  });
}

test('lexer keeps length and blanks comments and string contents', () => {
  const src = "SELECT 'a--b' /* x /* nested */ y */ , [Col Name] -- tail\nFROM t";
  const { text, code } = mask(src);
  assert.equal(text.length, src.length);
  assert.equal(code.length, src.length);
  assert.ok(!text.includes('nested'));
  assert.ok(text.includes("'a--b'"));
  assert.ok(!code.includes('a--b'));
  assert.ok(!code.includes('Col Name'));
});

test('suppression on the same line and the previous line', () => {
  assert.ok(!ids("SELECT * FROM t WHERE a = 'x' -- sqlpg-ignore PG-CASE-001").has('PG-CASE-001'));
  assert.ok(!ids("-- sqlpg-ignore PG-CASE-001\nSELECT * FROM t WHERE a = 'x'").has('PG-CASE-001'));
  assert.ok(ids("-- sqlpg-ignore PG-CASE-002\nSELECT * FROM t WHERE a = 'x'").has('PG-CASE-001'));
  assert.ok(!ids("-- sqlpg-ignore-file PG-CASE-001\n\n\nSELECT * FROM t WHERE a = 'x'").has('PG-CASE-001'));
});

test('opt-in rules need --enable', () => {
  assert.ok(!ids('SELECT a FROM t').has('PG-QRY-001'));
  assert.ok(ids('SELECT a FROM t', { enable: ['PG-QRY-001'] }).has('PG-QRY-001'));
});

test('only and ignore options', () => {
  assert.deepEqual([...ids("SELECT ISNULL(a,0) FROM t WHERE b = 'x'", { only: ['null'] })], ['PG-NULL-003']);
  assert.ok(!ids('SELECT ISNULL(a,0)', { ignore: ['PG-NULL-003'] }).has('PG-NULL-003'));
});

test('reports line and column', () => {
  const f = analyse('SELECT 1;\nSELECT ISNULL(a, 0);').find((x) => x.ruleId === 'PG-NULL-003');
  assert.equal(f.line, 2);
  assert.equal(f.column, 8);
});
