/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: AGGREGATES ALL RULE MODULES AND CHECKS FOR DUPLICATE RULE IDS                                                               |
*/
import { rules as caseRules } from './case.js';
import { rules as nullRules } from './nulls.js';
import { rules as typeRules } from './types.js';
import { rules as dateRules } from './dates.js';
import { rules as functionRules } from './functions.js';
import { rules as identifierRules } from './identifiers.js';
import { rules as dmlRules } from './dml.js';
import { rules as procRules } from './procedural.js';
import { rules as ddlRules } from './ddl.js';
import { rules as systemRules } from './system.js';

export const rules = [
  ...identifierRules,
  ...caseRules,
  ...nullRules,
  ...typeRules,
  ...dateRules,
  ...functionRules,
  ...dmlRules,
  ...procRules,
  ...ddlRules,
  ...systemRules,
];

const ids = new Set();
for (const r of rules) {
  if (ids.has(r.id)) throw new Error(`Duplicate rule id ${r.id}`);
  ids.add(r.id);
}
