/*
| Version | Date       | Author | Change Summary                                                                                                                               |
|---------|------------|--------|----------------------------------------------------------------------------------------------------------------------------------------------|
| 1.0     | 2026-12-03 | GD/G   | INITIAL VERSION: T-SQL MASKING LEXER THAT BLANKS COMMENTS, STRING LITERAL CONTENTS AND QUOTED IDENTIFIER CONTENTS WHILE PRESERVING OFFSETS    |
*/

/**
 * Produces two views of a T-SQL source string. Both keep the exact length and
 * line structure of the original, so an offset in a view is an offset in the
 * source.
 *
 *   text: comments blanked, everything else intact.
 *   code: comments blanked, plus the contents of '...' strings, [...] and
 *         "..." identifiers blanked. Quote and bracket characters stay.
 *
 * Rules that look for keywords run on `code`, so a keyword inside a string or
 * a comment never matches. Rules that need the literal text run on `text`.
 */
export function mask(source) {
  const n = source.length;
  const text = source.split('');
  const code = source.split('');

  const blank = (arr, from, to) => {
    for (let k = from; k < to; k++) {
      const ch = arr[k];
      if (ch !== '\n' && ch !== '\r') arr[k] = ' ';
    }
  };

  const closing = (open, close, from) => {
    // Finds the closing delimiter, treating a doubled delimiter as an escape.
    let j = from;
    while (j < n) {
      if (source[j] === close) {
        if (source[j + 1] === close) {
          j += 2;
          continue;
        }
        return j;
      }
      j++;
    }
    return n;
  };

  let i = 0;
  while (i < n) {
    const c = source[i];
    const d = source[i + 1];

    if (c === '-' && d === '-') {
      let j = i;
      while (j < n && source[j] !== '\n') j++;
      blank(text, i, j);
      blank(code, i, j);
      i = j;
      continue;
    }

    if (c === '/' && d === '*') {
      // T-SQL block comments nest.
      let depth = 1;
      let j = i + 2;
      while (j < n && depth > 0) {
        if (source[j] === '/' && source[j + 1] === '*') {
          depth++;
          j += 2;
        } else if (source[j] === '*' && source[j + 1] === '/') {
          depth--;
          j += 2;
        } else {
          j++;
        }
      }
      blank(text, i, j);
      blank(code, i, j);
      i = j;
      continue;
    }

    if (c === "'") {
      const j = closing("'", "'", i + 1);
      blank(code, i + 1, j);
      i = j + 1;
      continue;
    }

    if (c === '[') {
      const j = closing('[', ']', i + 1);
      blank(code, i + 1, j);
      i = j + 1;
      continue;
    }

    if (c === '"') {
      const j = closing('"', '"', i + 1);
      blank(code, i + 1, j);
      i = j + 1;
      continue;
    }

    i++;
  }

  return { text: text.join(''), code: code.join('') };
}
