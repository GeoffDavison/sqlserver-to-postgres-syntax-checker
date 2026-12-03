/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: COMMAND LINE TESTS FOR EXIT CODES, STDIN, JSON OUTPUT, UTF-16 INPUT AND RULE LISTING                                        |
*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const bin = new URL('../bin/sqlpg-check.js', import.meta.url).pathname;
const run = (args, input) => spawnSync('node', [bin, ...args], { input, encoding: 'utf8' });

test('exit 1 on error findings, 0 when clean', () => {
  assert.equal(run(['-'], 'SELECT ISNULL(a, 0)').status, 1);
  assert.equal(run(['-'], 'SELECT 1').status, 0);
});

test('--fail-on none always exits 0', () => {
  assert.equal(run(['--fail-on', 'none', '-'], 'SELECT ISNULL(a, 0)').status, 0);
});

test('--fail-on warning fails on warnings only scripts', () => {
  assert.equal(run(['--fail-on', 'warning', '-'], "SELECT * FROM t WHERE a = 'x'").status, 1);
  assert.equal(run(['-'], "SELECT * FROM t WHERE a = 'x'").status, 0);
});

test('json output parses', () => {
  const out = JSON.parse(run(['-f', 'json', '-'], 'SELECT GETDATE()').stdout);
  assert.equal(out.summary.error, 1);
  assert.equal(out.files[0].findings[0].ruleId, 'PG-DATE-001');
});

test('reads UTF-16 LE files with a BOM, as SSMS writes them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sqlpg-'));
  const file = join(dir, 'a.sql');
  writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('SELECT ISNULL(a, 0)', 'utf16le')]));
  assert.equal(run(['-f', 'json', dir]).status, 1);
});

test('unknown option and missing file exit 2', () => {
  assert.equal(run(['--nope']).status, 2);
  assert.equal(run(['/does/not/exist.sql']).status, 2);
});

test('--list-rules and --explain', () => {
  assert.match(run(['--list-rules']).stdout, /PG-CASE-001/);
  assert.match(run(['--explain', 'pg-case-001']).stdout, /citext/);
});
