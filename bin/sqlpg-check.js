#!/usr/bin/env node
/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: COMMAND LINE INTERFACE WITH FILE, DIRECTORY AND STDIN INPUT, FORMATS, FILTERS, EXIT CODES, RULE LISTING AND EXPLAIN          |
*/
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { analyse, rules, formatters, SEVERITIES } from '../src/index.js';

const HELP = `sqlpg-check: find SQL Server constructs that break or change behaviour in PostgreSQL

Usage:
  sqlpg-check [options] <file | directory | ->...

Options:
  -f, --format <text|json|markdown>   Output format (default: text)
      --min-severity <level>          Hide findings below info | warning | error (default: info)
      --fail-on <level|none>          Exit 1 if a finding at this level or above exists (default: error)
      --only <ids|categories>         Run only these rule ids or categories (comma separated)
      --ignore <ids>                  Skip these rule ids (comma separated)
      --enable <ids|all>              Turn on noisy opt-in rules
      --list-rules                    List every rule
      --explain <id>                  Show one rule in full
      --no-color                      Disable colour
  -h, --help                          Show this help
  -v, --version                       Show the version

Suppress a finding in the script itself:
  SELECT * FROM t WHERE a = 'x'; -- sqlpg-ignore PG-CASE-001
  -- sqlpg-ignore-file PG-NUM-002

Exit codes: 0 clean, 1 findings at or above --fail-on, 2 usage or read error.
`;

function fail(msg) {
  process.stderr.write(`sqlpg-check: ${msg}\n`);
  process.exit(2);
}

function parseArgs(argv) {
  const o = { paths: [], format: 'text', minSeverity: 'info', failOn: 'error', only: [], ignore: [], enable: [], colour: process.stdout.isTTY && !process.env.NO_COLOR };
  const list = (v) => v.split(',').map((s) => s.trim()).filter(Boolean);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      if (i + 1 >= argv.length) fail(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '-h' || a === '--help') o.help = true;
    else if (a === '-v' || a === '--version') o.version = true;
    else if (a === '-f' || a === '--format') o.format = val();
    else if (a === '--min-severity') o.minSeverity = val();
    else if (a === '--fail-on') o.failOn = val();
    else if (a === '--only') o.only.push(...list(val()));
    else if (a === '--ignore') o.ignore.push(...list(val()));
    else if (a === '--enable') o.enable.push(...list(val()));
    else if (a === '--list-rules') o.listRules = true;
    else if (a === '--explain') o.explain = val();
    else if (a === '--no-color') o.colour = false;
    else if (a === '-' || !a.startsWith('-')) o.paths.push(a);
    else fail(`unknown option ${a}`);
  }
  return o;
}

function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(2)).swap16().toString('utf16le');
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  return buf.toString('utf8');
}

function collect(p, out) {
  if (p === '-') {
    out.push('-');
    return;
  }
  let st;
  try {
    st = statSync(p);
  } catch {
    fail(`cannot read ${p}`);
  }
  if (st.isDirectory()) {
    for (const name of readdirSync(p).sort()) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const child = join(p, name);
      if (statSync(child).isDirectory() || extname(name).toLowerCase() === '.sql') collect(child, out);
    }
  } else out.push(p);
}

const opts = parseArgs(process.argv.slice(2));

if (opts.help) {
  process.stdout.write(HELP);
  process.exit(0);
}
if (opts.version) {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  process.stdout.write(`${pkg.version}\n`);
  process.exit(0);
}
if (opts.listRules) {
  if (opts.format === 'json') process.stdout.write(JSON.stringify(rules.map(({ id, severity, category, title, optIn }) => ({ id, severity, category, title, optIn: !!optIn })), null, 2) + '\n');
  else for (const r of rules) process.stdout.write(`${r.id}  ${r.severity.padEnd(7)}  ${r.optIn ? '[opt-in] ' : ''}${r.title}\n`);
  process.exit(0);
}
if (opts.explain) {
  const r = rules.find((x) => x.id === opts.explain.toUpperCase());
  if (!r) fail(`no rule ${opts.explain}`);
  const adv = typeof r.advice === 'function' ? '(depends on the matched text)' : r.advice || '(see the finding for advice)';
  process.stdout.write(`${r.id}  ${r.severity}  ${r.category}${r.optIn ? '  opt-in' : ''}\n${r.title}\n\n${adv}\n`);
  process.exit(0);
}

if (!formatters[opts.format]) fail(`unknown format ${opts.format}`);
if (!SEVERITIES.includes(opts.minSeverity)) fail(`unknown severity ${opts.minSeverity}`);
if (opts.failOn !== 'none' && !SEVERITIES.includes(opts.failOn)) fail(`unknown --fail-on ${opts.failOn}`);
if (opts.paths.length === 0) {
  process.stdout.write(HELP);
  process.exit(2);
}

const files = [];
opts.paths.forEach((p) => collect(p, files));
const rank = (s) => SEVERITIES.indexOf(s);
const results = files.map((file) => {
  const source = decode(file === '-' ? readFileSync(0) : readFileSync(file));
  const findings = analyse(source, { only: opts.only, ignore: opts.ignore, enable: opts.enable }).filter((f) => rank(f.severity) >= rank(opts.minSeverity));
  return { file: file === '-' ? '<stdin>' : file, findings };
});

process.stdout.write(formatters[opts.format](results, { colour: opts.colour }) + '\n');

if (opts.failOn !== 'none') {
  const hit = results.some((r) => r.findings.some((f) => rank(f.severity) >= rank(opts.failOn)));
  process.exit(hit ? 1 : 0);
}
