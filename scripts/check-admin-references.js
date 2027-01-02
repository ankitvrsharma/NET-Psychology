'use strict';
const fs = require('node:fs');
const path = require('node:path');

const targetArg = process.argv[2] || 'admin.js';
const targetPath = path.resolve(process.cwd(), targetArg);
const source = fs.readFileSync(targetPath, 'utf8');

const KEYWORDS = new Set([
  'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends',
  'false', 'finally', 'for', 'from', 'function', 'if', 'import', 'in',
  'instanceof', 'let', 'new', 'null', 'of', 'return', 'static', 'super',
  'switch', 'this', 'throw', 'true', 'try', 'typeof', 'undefined', 'var',
  'void', 'while', 'with', 'yield'
]);

const BROWSER_GLOBALS = new Set([
  'Array', 'BigInt', 'Boolean', 'Date', 'Error', 'EvalError', 'Function',
  'Infinity', 'Intl', 'JSON', 'Map', 'Math', 'NaN', 'Number', 'Object',
  'Promise', 'Proxy', 'RangeError', 'ReferenceError', 'Reflect', 'RegExp',
  'Set', 'String', 'Symbol', 'SyntaxError', 'TypeError', 'URIError',
  'WeakMap', 'WeakSet', 'decodeURI', 'decodeURIComponent', 'encodeURI',
  'encodeURIComponent', 'globalThis', 'isFinite', 'isNaN', 'parseFloat',
  'parseInt', 'AbortController', 'Blob', 'CustomEvent', 'DOMException',
  'Document', 'Element', 'Event', 'FormData', 'Headers', 'HTMLElement',
  'IntersectionObserver', 'MutationObserver', 'Node', 'Request', 'Response',
  'ResizeObserver', 'Storage', 'TextDecoder', 'TextEncoder', 'URL',
  'URLSearchParams', 'alert', 'atob', 'btoa', 'cancelAnimationFrame',
  'clearInterval', 'clearTimeout', 'confirm', 'console', 'crypto', 'document',
  'fetch', 'history', 'localStorage', 'location', 'navigator', 'performance',
  'prompt', 'queueMicrotask', 'requestAnimationFrame', 'self',
  'sessionStorage', 'setInterval', 'setTimeout', 'structuredClone', 'window'
]);

function tokenize(code) {
  const tokens = [];
  let i = 0;
  let line = 1;
  const n = code.length;
  const isIdStart = ch => /[A-Za-z_$]/.test(ch);
  const isIdPart = ch => /[A-Za-z0-9_$]/.test(ch);
  const regexAllowedAfter = new Set([
    '(', '[', '{', ',', ';', ':', '?', '=', '!', '&', '|', '^', '~',
    '+', '-', '*', '%', '<', '>', '=>', 'return', 'throw', 'case',
    'typeof', 'void', 'delete', 'in', 'instanceof', 'of', 'new', 'else', 'do'
  ]);

  function canStartRegex() {
    if (!tokens.length) return true;
    const prev = tokens[tokens.length - 1];
    if (prev.type === 'punct' && regexAllowedAfter.has(prev.value)) return true;
    if (prev.type === 'id' && regexAllowedAfter.has(prev.value)) return true;
    return false;
  }

  function scanTemplate(exprDepth) {
    while (i < n) {
      const ch = code[i];
      if (ch === '\\') {
        if (code[i + 1] === '\n') line++;
        i += 2;
        continue;
      }
      if (ch === '`') {
        i++;
        tokens.push({ type: 'string', value: '`...`', line });
        return;
      }
      if (ch === '$' && code[i + 1] === '{') {
        i += 2;
        tokens.push({ type: 'punct', value: '(', line });
        let braceDepth = 1;
        while (i < n && braceDepth > 0) {
          const inner = scanOne(exprDepth + 1, () => { braceDepth--; });
          if (inner === 'close_brace') {
            if (braceDepth === 0) {
              tokens.push({ type: 'punct', value: ')', line });
              break;
            }
          } else if (inner === 'open_brace') {
            braceDepth++;
          }
        }
        continue;
      }
      if (ch === '\n') line++;
      i++;
    }
  }

  function scanOne(templateDepth, onCloseBrace) {
    while (i < n) {
      const ch = code[i];
      if (ch === ' ' || ch === '\t' || ch === '\r') { i++; continue; }
      if (ch === '\n') { line++; i++; continue; }
      if (ch === '/' && code[i + 1] === '/') {
        i += 2;
        while (i < n && code[i] !== '\n') i++;
        continue;
      }
      if (ch === '/' && code[i + 1] === '*') {
        i += 2;
        while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
          if (code[i] === '\n') line++;
          i++;
        }
        i += 2;
        continue;
      }
      if (ch === '"' || ch === "'") {
        const quote = ch;
        const startLine = line;
        i++;
        while (i < n && code[i] !== quote) {
          if (code[i] === '\\') {
            if (code[i + 1] === '\n') line++;
            i += 2;
            continue;
          }
          if (code[i] === '\n') line++;
          i++;
        }
        i++;
        tokens.push({ type: 'string', value: quote + '...' + quote, line: startLine });
        return 'token';
      }
      if (ch === '`') {
        i++;
        scanTemplate(templateDepth);
        return 'token';
      }
      if (ch === '/' && canStartRegex()) {
        const startLine = line;
        i++;
        let inClass = false;
        while (i < n) {
          if (code[i] === '\\') { i += 2; continue; }
          if (code[i] === '[') inClass = true;
          else if (code[i] === ']') inClass = false;
          else if (code[i] === '/' && !inClass) { i++; break; }
          i++;
        }
        while (i < n && /[a-z]/i.test(code[i])) i++;
        tokens.push({ type: 'regex', value: '/.../', line: startLine });
        return 'token';
      }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(code[i + 1] || ''))) {
        const start = i;
        while (i < n && /[0-9a-zA-Z._]/.test(code[i])) i++;
        tokens.push({ type: 'number', value: code.slice(start, i), line });
        return 'token';
      }
      if (isIdStart(ch)) {
        const start = i;
        while (i < n && isIdPart(code[i])) i++;
        tokens.push({ type: 'id', value: code.slice(start, i), line });
        return 'token';
      }
      if (templateDepth > 0 && ch === '}') {
        i++;
        onCloseBrace();
        return 'close_brace';
      }
      if (templateDepth > 0 && ch === '{') {
        i++;
        tokens.push({ type: 'punct', value: '{', line });
        return 'open_brace';
      }
      const three = code.slice(i, i + 3);
      if (['===', '!==', '...', '>>>', '**=', '&&=', '||=', '??='].includes(three)) {
        tokens.push({ type: 'punct', value: three, line });
        i += 3;
        return 'token';
      }
      const two = code.slice(i, i + 2);
      if (['=>', '?.', '??', '&&', '||', '==', '!=', '<=', '>=', '++', '--', '+=', '-=', '*=', '/=', '%=', '**', '<<', '>>'].includes(two)) {
        tokens.push({ type: 'punct', value: two, line });
        i += 2;
        return 'token';
      }
      tokens.push({ type: 'punct', value: ch, line });
      i++;
      return 'token';
    }
    return 'eof';
  }

  while (i < n) {
    if (scanOne(0, () => {}) === 'eof') break;
  }
  return tokens;
}

function collectPatternBindings(tokens, idx, endPred, out) {
  let depth = 0;
  let i = idx;
  while (i < tokens.length) {
    const t = tokens[i];
    if (depth === 0 && endPred(t, i)) break;
    if (t.type === 'punct' && (t.value === '(' || t.value === '[' || t.value === '{')) {
      depth++;
      i++;
      continue;
    }
    if (t.type === 'punct' && (t.value === ')' || t.value === ']' || t.value === '}')) {
      depth--;
      i++;
      continue;
    }
    if (t.type === 'punct' && t.value === '=') {
      // Skip default value expression until comma or closing bracket at current depth
      let exprDepth = 0;
      i++;
      while (i < tokens.length) {
        const cur = tokens[i];
        if (exprDepth === 0 && (cur.value === ',' || (depth === 0 && endPred(cur, i)) || cur.value === ')' || cur.value === ']' || cur.value === '}')) {
          break;
        }
        if (cur.type === 'punct' && (cur.value === '(' || cur.value === '[' || cur.value === '{')) exprDepth++;
        else if (cur.type === 'punct' && (cur.value === ')' || cur.value === ']' || cur.value === '}')) exprDepth--;
        i++;
      }
      continue;
    }
    if (t.type === 'id' && !KEYWORDS.has(t.value)) {
      const next = tokens[i + 1];
      // In object destructuring `{ key: localVar }`, `key` is a property name, not a binding.
      if (next && next.type === 'punct' && next.value === ':') {
        i += 2;
        continue;
      }
      out.add(t.value);
    }
    i++;
  }
  return i;
}

const tokens = tokenize(source);

function analyzeWithMultiDeclarators(toks) {
  const declared = new Set(BROWSER_GLOBALS);
  const scopes = [declared];
  function currentScope() { return scopes[scopes.length - 1]; }
  function isDeclared(name) {
    for (let s = scopes.length - 1; s >= 0; s--) {
      if (scopes[s].has(name)) return true;
    }
    return false;
  }
  function hoistFunctionsInBlock(startIdx) {
    const names = new Set();
    let depth = 0;
    for (let i = startIdx; i < toks.length; i++) {
      const t = toks[i];
      if (t.type === 'punct' && t.value === '{') { depth++; continue; }
      if (t.type === 'punct' && t.value === '}') {
        if (depth === 0) break;
        depth--;
        continue;
      }
      if (depth === 0 && t.type === 'id' && t.value === 'function') {
        const next = toks[i + 1];
        if (next && next.type === 'id' && !KEYWORDS.has(next.value)) names.add(next.value);
      }
    }
    return names;
  }
  for (const fn of hoistFunctionsInBlock(0)) declared.add(fn);

  const undeclared = [];
  const braceKinds = [];
  let pendingScopeNames = null;
  let parenDepth = 0;
  let bracketDepth = 0;
  const arrowExprScopes = [];

  function isObjectLiteralOpen(i) {
    if (i === 0) return false;
    const prev = toks[i - 1];
    if (prev.type === 'punct' && ['=', '(', '[', ',', ':', '?', '=>', '&&', '||', '??', '!'].includes(prev.value)) return true;
    if (prev.type === 'id' && ['return', 'throw', 'case', 'typeof', 'void', 'delete'].includes(prev.value)) return true;
    return false;
  }
  function findMatchingParen(openIdx) {
    let depth = 1;
    let j = openIdx + 1;
    while (j < toks.length && depth > 0) {
      if (toks[j].type === 'punct' && toks[j].value === '(') depth++;
      else if (toks[j].type === 'punct' && toks[j].value === ')') depth--;
      j++;
    }
    return j - 1;
  }
  function popExpiredArrowScopes(tok) {
    while (arrowExprScopes.length) {
      const top = arrowExprScopes[arrowExprScopes.length - 1];
      const atSameDepth = parenDepth === top.parenDepth && bracketDepth === top.bracketDepth && braceKinds.length === top.braceDepth;
      if (
        parenDepth < top.parenDepth ||
        bracketDepth < top.bracketDepth ||
        braceKinds.length < top.braceDepth ||
        (atSameDepth && tok.type === 'punct' && (tok.value === ',' || tok.value === ';'))
      ) {
        arrowExprScopes.pop();
        scopes.pop();
      } else {
        break;
      }
    }
  }

  // Track `const`/`let`/`var` statement declarator lists across commas at the statement's nesting depth
  const declStacks = []; // { parenDepth, bracketDepth, braceDepth, expectingName }

  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    popExpiredArrowScopes(t);

    // Pop finished declaration list on `;` or closing delimiter below depth
    while (declStacks.length) {
      const top = declStacks[declStacks.length - 1];
      const sameDepth = parenDepth === top.parenDepth && bracketDepth === top.bracketDepth && braceKinds.length === top.braceDepth;
      if (
        parenDepth < top.parenDepth ||
        bracketDepth < top.bracketDepth ||
        braceKinds.length < top.braceDepth ||
        (sameDepth && t.type === 'punct' && t.value === ';')
      ) {
        declStacks.pop();
      } else {
        break;
      }
    }

    if (declStacks.length) {
      const top = declStacks[declStacks.length - 1];
      const sameDepth = parenDepth === top.parenDepth && bracketDepth === top.bracketDepth && braceKinds.length === top.braceDepth;
      if (sameDepth && t.type === 'punct' && t.value === ',') {
        // Next token starts another declarator in the same `const`/`let`/`var` statement
        const nextIdx = collectPatternBindings(toks, i + 1, tok =>
          (tok.type === 'punct' && (tok.value === '=' || tok.value === ',' || tok.value === ';')) ||
          (tok.type === 'id' && (tok.value === 'of' || tok.value === 'in'))
        , currentScope());
        i = nextIdx - 1;
        continue;
      }
    }

    if (t.type === 'punct' && t.value === '(') {
      const closeIdx = findMatchingParen(i);
      if (toks[closeIdx + 1]?.type === 'punct' && toks[closeIdx + 1].value === '=>') {
        const paramNames = new Set();
        collectPatternBindings(toks, i + 1, (tok, idx) => idx >= closeIdx, paramNames);
        const bodyStart = toks[closeIdx + 2];
        if (bodyStart?.type === 'punct' && bodyStart.value === '{') {
          pendingScopeNames = paramNames;
        } else {
          scopes.push(paramNames);
          arrowExprScopes.push({ scope: paramNames, parenDepth, bracketDepth, braceDepth: braceKinds.length });
        }
        i = closeIdx + 1;
        continue;
      }
      parenDepth++;
      continue;
    }
    if (t.type === 'punct' && t.value === ')') {
      parenDepth--;
      popExpiredArrowScopes(t);
      continue;
    }
    if (t.type === 'punct' && t.value === '[') { bracketDepth++; continue; }
    if (t.type === 'punct' && t.value === ']') {
      bracketDepth--;
      popExpiredArrowScopes(t);
      continue;
    }
    if (t.type === 'punct' && t.value === '{') {
      if (!pendingScopeNames && isObjectLiteralOpen(i)) {
        braceKinds.push('object');
      } else {
        braceKinds.push('block');
        const nextScope = pendingScopeNames || new Set();
        pendingScopeNames = null;
        for (const fn of hoistFunctionsInBlock(i + 1)) nextScope.add(fn);
        scopes.push(nextScope);
      }
      continue;
    }
    if (t.type === 'punct' && t.value === '}') {
      const kind = braceKinds.pop();
      if (kind === 'block' && scopes.length > 1) scopes.pop();
      popExpiredArrowScopes(t);
      continue;
    }

    if (t.type === 'id' && t.value === 'function') {
      const paramNames = new Set();
      let j = i + 1;
      if (toks[j]?.type === 'punct' && toks[j].value === '*') j++;
      if (toks[j]?.type === 'id' && !KEYWORDS.has(toks[j].value)) {
        currentScope().add(toks[j].value);
        paramNames.add(toks[j].value);
        j++;
      }
      if (toks[j]?.type === 'punct' && toks[j].value === '(') {
        const closeIdx = findMatchingParen(j);
        collectPatternBindings(toks, j + 1, (tok, idx) => idx >= closeIdx, paramNames);
        pendingScopeNames = paramNames;
        i = closeIdx;
        continue;
      }
    }

    if (t.type === 'id' && t.value === 'catch') {
      if (toks[i + 1]?.type === 'punct' && toks[i + 1].value === '(') {
        const closeIdx = findMatchingParen(i + 1);
        const catchNames = new Set();
        collectPatternBindings(toks, i + 2, (tok, idx) => idx >= closeIdx, catchNames);
        pendingScopeNames = catchNames;
        i = closeIdx;
        continue;
      }
    }

    if (t.type === 'id' && (t.value === 'const' || t.value === 'let' || t.value === 'var')) {
      declStacks.push({ parenDepth, bracketDepth, braceDepth: braceKinds.length });
      const nextIdx = collectPatternBindings(toks, i + 1, tok =>
        (tok.type === 'punct' && (tok.value === '=' || tok.value === ',' || tok.value === ';')) ||
        (tok.type === 'id' && (tok.value === 'of' || tok.value === 'in'))
      , currentScope());
      i = nextIdx - 1;
      continue;
    }

    if (t.type === 'id' && !KEYWORDS.has(t.value) && toks[i + 1]?.type === 'punct' && toks[i + 1].value === '=>') {
      const paramNames = new Set([t.value]);
      const bodyStart = toks[i + 2];
      if (bodyStart?.type === 'punct' && bodyStart.value === '{') {
        pendingScopeNames = paramNames;
      } else {
        scopes.push(paramNames);
        arrowExprScopes.push({ scope: paramNames, parenDepth, bracketDepth, braceDepth: braceKinds.length });
      }
      i += 1;
      continue;
    }

    if (t.type === 'id' && !KEYWORDS.has(t.value)) {
      const prev = toks[i - 1];
      const next = toks[i + 1];
      if (prev && prev.type === 'punct' && (prev.value === '.' || prev.value === '?.')) continue;
      const inObject = braceKinds[braceKinds.length - 1] === 'object';
      if (inObject && next && next.type === 'punct' && next.value === ':') continue;
      if (!inObject && next && next.type === 'punct' && next.value === ':' && (!prev || prev.value === ';' || prev.value === '{' || prev.value === '}')) continue;
      if (!isDeclared(t.value)) {
        undeclared.push({ name: t.value, line: t.line });
      }
    }
  }
  return undeclared;
}

const findings = analyzeWithMultiDeclarators(tokens);
if (findings.length) {
  console.error(`Undeclared identifier references found in ${targetArg}:`);
  for (const item of findings) {
    console.error(`  ${targetArg}:${item.line} - '${item.name}' is not declared`);
  }
  process.exit(1);
}
console.log(`Static reference check passed for ${targetArg} (0 undeclared identifiers).`);
