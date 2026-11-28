'use client';

import React, { useMemo, useRef, useState } from 'react';

/* ------------------------------------------------------------------ */
/* Lightweight syntax highlighter (no dependencies).                   */
/* A transparent <textarea> sits on top of a coloured <pre> mirror.    */
/* ------------------------------------------------------------------ */

const KEYWORDS = {
  PYTHON: new Set(
    'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(
      ' '
    )
  ),
  JAVA: new Set(
    'abstract boolean break byte case catch char class continue default do double else enum extends final finally float for if implements import instanceof int interface long new null package private protected public return short static super switch this throw throws try var void while true false'.split(
      ' '
    )
  ),
  CPP: new Set(
    'auto bool break case catch char class const constexpr continue default delete do double else enum explicit false float for friend if inline int long namespace new nullptr operator private protected public return short signed sizeof static struct switch template this throw true try typedef typename unsigned using virtual void while'.split(
      ' '
    )
  ),
  JAVASCRIPT: new Set(
    'async await break case catch class const continue default delete do else export extends false finally for function if import in instanceof let new null of return super switch this throw true try typeof undefined var void while yield'.split(
      ' '
    )
  ),
};

const CONSTANTS = new Set(
  'True False None true false null nullptr undefined NaN Infinity self this super'.split(' ')
);

// Order matters: comments and strings must win over everything else.
function buildTokenRegex(language) {
  const lineComment = language === 'PYTHON' ? '#[^\\n]*' : '\\/\\/[^\\n]*';
  const blockComment = language === 'PYTHON' ? null : '\\/\\*[\\s\\S]*?(?:\\*\\/|$)';
  const directive = language === 'CPP' ? '^[ \\t]*#[^\\n]*' : null;
  const tripleString = language === 'PYTHON' ? '"""[\\s\\S]*?(?:"""|$)|\'\'\'[\\s\\S]*?(?:\'\'\'|$)' : null;
  const parts = [
    directive && `(?<directive>${directive})`,
    blockComment && `(?<comment>${blockComment}|${lineComment})`,
    !blockComment && `(?<comment>${lineComment})`,
    tripleString && `(?<tstring>${tripleString})`,
    '(?<string>"(?:\\\\.|[^"\\\\\\n])*"?|\'(?:\\\\.|[^\'\\\\\\n])*\'?|`(?:\\\\.|[^`\\\\])*`?)',
    '(?<number>\\b(?:0[xX][\\da-fA-F]+|\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?)[lLfF]?\\b)',
    '(?<ident>[A-Za-z_$][\\w$]*)',
  ].filter(Boolean);
  return new RegExp(parts.join('|'), 'gm');
}

const TOKEN_CLASS = {
  keyword: 'tok-keyword',
  constant: 'tok-constant',
  type: 'tok-type',
  func: 'tok-func',
  number: 'tok-number',
  string: 'tok-string',
  comment: 'tok-comment',
  directive: 'tok-keyword',
};

function highlight(code, language) {
  const keywords = KEYWORDS[language] || KEYWORDS.PYTHON;
  const regex = buildTokenRegex(language);
  const out = [];
  let last = 0;
  let prevWord = '';
  let key = 0;
  let match;

  while ((match = regex.exec(code)) !== null) {
    if (match[0] === '') {
      regex.lastIndex++;
      continue;
    }
    if (match.index > last) out.push(code.slice(last, match.index));
    const text = match[0];
    const g = match.groups;
    let kind = null;

    if (g.directive) kind = 'directive';
    else if (g.comment) kind = 'comment';
    else if (g.tstring || g.string) kind = 'string';
    else if (g.number) kind = 'number';
    else if (g.ident) {
      const next = code.slice(regex.lastIndex).match(/^\s*(.)/);
      if (CONSTANTS.has(text)) kind = 'constant';
      else if (keywords.has(text)) kind = 'keyword';
      else if (prevWord === 'class' || prevWord === 'struct' || prevWord === 'interface' || /^[A-Z][A-Za-z0-9_]*$/.test(text)) kind = 'type';
      else if (prevWord === 'def' || prevWord === 'function' || (next && next[1] === '(')) kind = 'func';
      prevWord = text;
    }

    if (kind) {
      out.push(
        <span key={key++} className={TOKEN_CLASS[kind]}>
          {text}
        </span>
      );
    } else {
      out.push(text);
    }
    last = regex.lastIndex;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}

/* ------------------------------------------------------------------ */

const PAD_Y = 14;

export default function CodeEditor({
  value = '',
  onChange,
  onRun,
  language = 'PYTHON',
  disabled = false,
  fontSize = 15, // fixed, comfortable size for reading and writing code
  className = '',
}) {
  // Line height follows the font size so gutter, mirror and textarea stay aligned
  const LINE_HEIGHT = Math.round(fontSize * 1.75);
  const textareaRef = useRef(null);
  const gutterRef = useRef(null);
  const mirrorRef = useRef(null);
  const [activeLine, setActiveLine] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);

  const lineCount = Math.max((value || '').split('\n').length, 1);
  const highlighted = useMemo(() => highlight(value || '', language), [value, language]);

  const syncActiveLine = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    const line = ta.value.substring(0, ta.selectionStart).split('\n').length - 1;
    setActiveLine(line);
  };

  // Keep gutter + coloured mirror aligned with the textarea's scroll position
  const handleScroll = (e) => {
    const { scrollTop: top, scrollLeft: left } = e.target;
    if (gutterRef.current) gutterRef.current.scrollTop = top;
    if (mirrorRef.current) {
      mirrorRef.current.scrollTop = top;
      mirrorRef.current.scrollLeft = left;
    }
    setScrollTop(top);
  };

  const setCaret = (pos) => {
    setTimeout(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.selectionStart = ta.selectionEnd = pos;
      syncActiveLine();
    }, 0);
  };

  const handleKeyDown = (e) => {
    if (disabled) return;
    const textarea = textareaRef.current;
    if (!textarea) return;

    // Ctrl+Enter or Cmd+Enter to Run
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (onRun) onRun();
      return;
    }

    // Tab key handling (4 spaces)
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const val = textarea.value;

      if (e.shiftKey) {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const line = val.substring(lineStart, start);
        if (line.startsWith('    ')) {
          onChange(val.substring(0, lineStart) + val.substring(lineStart + 4));
          setCaret(Math.max(lineStart, start - 4));
        } else if (line.startsWith('  ')) {
          onChange(val.substring(0, lineStart) + val.substring(lineStart + 2));
          setCaret(Math.max(lineStart, start - 2));
        }
      } else {
        onChange(val.substring(0, start) + '    ' + val.substring(end));
        setCaret(start + 4);
      }
      return;
    }

    // Auto-indent on Enter
    if (e.key === 'Enter') {
      const start = textarea.selectionStart;
      const val = textarea.value;
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const currentLine = val.substring(lineStart, start);
      const match = currentLine.match(/^(\s+)/);
      const indent = match ? match[1] : '';
      const prevChar = val.substring(0, start).trim().slice(-1);
      const extraIndent = prevChar === '{' || prevChar === ':' ? '    ' : '';

      e.preventDefault();
      onChange(val.substring(0, start) + '\n' + indent + extraIndent + val.substring(start));
      setCaret(start + 1 + indent.length + extraIndent.length);
      return;
    }

    // Auto-close brackets & quotes
    const pairs = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
    if (pairs[e.key]) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      if (start === end) {
        const val = textarea.value;
        e.preventDefault();
        onChange(val.substring(0, start) + e.key + pairs[e.key] + val.substring(end));
        setCaret(start + 1);
        return;
      }
    }

    // Skip closing bracket if typed immediately before it
    if ([')', ']', '}', '"', "'"].includes(e.key)) {
      const start = textarea.selectionStart;
      if (textarea.value[start] === e.key) {
        e.preventDefault();
        textarea.selectionStart = textarea.selectionEnd = start + 1;
      }
    }
  };

  const sharedText = {
    fontSize: `${fontSize}px`,
    lineHeight: `${LINE_HEIGHT}px`,
    tabSize: 4,
    paddingTop: PAD_Y,
    paddingBottom: PAD_Y,
  };

  return (
    <div className={`code-editor relative flex-1 min-h-0 flex w-full h-full bg-white overflow-hidden font-mono ${className}`}>
      {/* Line numbers */}
      <div
        ref={gutterRef}
        aria-hidden="true"
        className="w-14 shrink-0 pr-4 text-right select-none overflow-hidden text-[12.5px]"
        style={{ lineHeight: `${LINE_HEIGHT}px`, paddingTop: PAD_Y, paddingBottom: PAD_Y }}
      >
        {Array.from({ length: lineCount }).map((_, i) => (
          <div key={i} className={i === activeLine ? 'text-[#5D6375]' : 'text-[#A9ADB6]'}>
            {i + 1}
          </div>
        ))}
      </div>

      <div className="relative flex-1 min-w-0 h-full">
        {/* Current line highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-0 right-0 bg-[#F8FAFD]"
          style={{ top: PAD_Y + activeLine * LINE_HEIGHT - scrollTop, height: LINE_HEIGHT }}
        />

        {/* Coloured mirror */}
        <pre
          ref={mirrorRef}
          aria-hidden="true"
          className="absolute inset-0 m-0 pl-2 pr-4 overflow-hidden whitespace-pre text-[#3F4452] pointer-events-none"
          style={sharedText}
        >
          {highlighted}
          {'\n'}
        </pre>

        {/* Editable layer (transparent text, visible caret) */}
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            syncActiveLine();
          }}
          onKeyDown={handleKeyDown}
          onKeyUp={syncActiveLine}
          onClick={syncActiveLine}
          onSelect={syncActiveLine}
          onScroll={handleScroll}
          disabled={disabled}
          spellCheck="false"
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          aria-label="Code editor"
          className="code-editor-input absolute inset-0 w-full h-full m-0 pl-2 pr-4 bg-transparent text-transparent caret-[#0866FF] outline-none resize-none overflow-auto whitespace-pre border-0 focus:ring-0 custom-scrollbar disabled:cursor-progress"
          style={sharedText}
        />
      </div>
    </div>
  );
}
