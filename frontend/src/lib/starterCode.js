/*
 * Starter-code helpers shared by the practice page and the live contest.
 *
 * A problem's template is split into three parts:
 *   hiddenImports  – leading import / #include / using lines   (hidden, re-added on run/submit)
 *   userCode       – what the player sees and edits
 *   hiddenWrapper  – the I/O driver after the delimiter comment (hidden, re-added on run/submit)
 */

export const WRAPPER_DELIMITER_RE = /(?:\/\/|#)\s*──\s*I\/O wrapper\s*—\s*do not edit below\s*──+/;

const IMPORT_LINE = {
  JAVA: /^\s*import\s+(?:static\s+)?[\w.]+(?:\.\*)?\s*;\s*$/,
  PYTHON: /^\s*(?:from\s+[\w.]+\s+import\s+.+|import\s+[\w.]+(?:\s+as\s+\w+)?(?:\s*,\s*[\w.]+(?:\s+as\s+\w+)?)*)\s*$/,
  CPP: /^\s*(?:#\s*include\s*[<"][^>"]+[>"]|using\s+namespace\s+\w+\s*;)\s*$/,
  JAVASCRIPT: /^\s*(?:['"]use strict['"];?|import\s.+\sfrom\s+['"][^'"]+['"];?|(?:const|let|var)\s+[\w{}\s,]+=\s*require\(\s*['"][^'"]+['"]\s*\);?)\s*$/,
};

/** Imports the judge needs when a problem has no template of its own. */
export const DEFAULT_IMPORTS = {
  JAVA: 'import java.util.*;\nimport java.io.*;',
  CPP: '#include <bits/stdc++.h>\nusing namespace std;',
  PYTHON: '',
  JAVASCRIPT: '',
};

export const DEFAULT_USER_TEMPLATES = {
  JAVA: `class Solution {
    // Write your solution here
}`,

  PYTHON: `class Solution:
    def solve(self, A):
        # Write your solution here
        pass`,

  CPP: `class Solution {
public:
    // Write your solution here
};`,

  JAVASCRIPT: `class Solution {
    solve(A) {
        // Write your solution here
    }
}`,
};

/** Split the leading block of import lines (and blank lines between them) off the code. */
export function splitImports(code = '', language) {
  const re = IMPORT_LINE[language];
  if (!re || !code) return { imports: '', body: code || '' };
  const lines = code.replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  let lastImport = -1;
  while (i < lines.length && (lines[i].trim() === '' || re.test(lines[i]))) {
    if (lines[i].trim() !== '') lastImport = i;
    i++;
  }
  if (lastImport < 0) return { imports: '', body: code };
  return {
    imports: lines.slice(0, lastImport + 1).join('\n').trim(),
    body: lines.slice(lastImport + 1).join('\n').replace(/^\s*\n/, ''),
  };
}

/** Template from the server → { userCode, hiddenImports, hiddenWrapper }. */
export function splitTemplate(fullCode, language) {
  if (!fullCode) return { userCode: '', hiddenImports: '', hiddenWrapper: '' };
  let visible = fullCode;
  let hiddenWrapper = '';
  const match = fullCode.match(WRAPPER_DELIMITER_RE);
  if (match) {
    const delimIdx = fullCode.indexOf(match[0]);
    const lineStart = fullCode.lastIndexOf('\n', delimIdx - 1) + 1;
    visible = fullCode.substring(0, lineStart).trimEnd();
    hiddenWrapper = fullCode.substring(lineStart);
  }
  const { imports, body } = splitImports(visible, language);
  return { userCode: body, hiddenImports: imports, hiddenWrapper };
}

/** Code cache for every supported language, built from a problem's starter codes. */
export function buildCodeCache(starterCodes = []) {
  const cache = {};
  (starterCodes || []).forEach((sc) => {
    cache[sc.language] = splitTemplate(sc.templateCode, sc.language);
  });
  ['JAVA', 'PYTHON', 'CPP', 'JAVASCRIPT'].forEach((lang) => {
    if (!cache[lang]) {
      cache[lang] = { userCode: DEFAULT_USER_TEMPLATES[lang], hiddenImports: DEFAULT_IMPORTS[lang], hiddenWrapper: '' };
    }
  });
  return cache;
}

/** What gets sent to the judge: hidden imports + the player's code + hidden I/O wrapper. */
export function buildSource(entry = {}, userCode = '') {
  return [entry.hiddenImports, userCode, entry.hiddenWrapper].filter((part) => part && part.trim()).join('\n');
}
