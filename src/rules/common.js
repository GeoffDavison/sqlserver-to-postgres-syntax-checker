/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: SHARED REGEX FRAGMENTS AND PREDICATE KEYWORD SET FOR RULES                                                                   |
*/

/** String literal, including N'...' and doubled-quote escapes. */
export const STR = String.raw`N?'(?:[^']|'')*'`;
/** Column, variable or dotted reference, bracketed or not. */
export const REF = String.raw`[\w.\[\]"@#$]+`;
/** Words that put the next comparison in a predicate (as opposed to an assignment). */
export const PREDICATE_WORDS = new Set(['WHERE', 'AND', 'OR', 'ON', 'WHEN', 'IF', 'HAVING', 'NOT', 'WHILE']);
export const words = (list) => `\\b(?:${list.join('|')})\\b`;
