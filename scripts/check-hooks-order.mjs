#!/usr/bin/env node
// React hooks 顺序门（rules-of-hooks 的静态近似·2026-09-02）。
//
// 背景：src/ui/SeaChartView.tsx 曾把 `if (buildFocusId !== null) return <LighthouseBuildPanel …/>` 早退写在
// 最后一个 useMemo（hitTargets）**之前**——点海图上的灯塔/前哨 → 重渲染少一个 hook → React 18 抛
// "Rendered fewer hooks than expected"（生产包同样检查·React minified error 300·仓里无 ErrorBoundary ＝ 整页白屏）。
// 仓里没有 eslint（12 处 `eslint-disable react-hooks/…` 注释只是装饰），这条规则此前只靠人记；按 CLAUDE.md
// 「约定落成机制」，用已有 devDependency `typescript` 的编译器 API 做成会红的门（纯 node·零新依赖）。
//
// 判定对象「组件 / 自定义 hook 函数」（各自独立判定；嵌套在组件里、同样命名规则的内层函数＝**独立作用域**，
// 不算外层的嵌套函数）：
//   - 函数声明 `function X() {}` / `export default function [X]() {}`（无名也算·报 `default`）
//   - `const X = (…) => {…}` / `const X = function () {…}` / `export default (…) => {…}`
//   - 以上被 `memo(…)` / `forwardRef(…)`（含 `React.` 前缀）包一层的也认
//   名字须 /^[A-Z]/（组件）或 /^use[A-Z0-9]/（自定义 hook）。
// 「hook 调用」＝ CallExpression 的 callee 是标识符 /^use[A-Z0-9]/，或 `<PascalCase>.useXxx`（React.useState）。
//
// 规则（近似 eslint react-hooks/rules-of-hooks·抓最常见两类）：
//   R1 条件 / 嵌套：hook 调用不在组件函数体的**顶层语句**里——藏在 if / for / while / do / switch / try 的
//      分支、三元分支、&& || ?? 右侧、或任何嵌套函数体（useEffect 回调、事件处理器、IIFE）里 → 红。
//      `const x = useMemo(() => …)` 是顶层变量声明＝合法；`if (useX())` 的条件表达式每次都算＝合法。
//   R2 早退之后：顶层语句按顺序扫，某条语句 S 的子树含 return / throw（不进嵌套函数）→ S 之后任何顶层
//      hook 调用 → 红（SeaChartView 白屏那类）。最后一条 return 之后没有语句 ⇒ 自然不红。
//      注：eslint 不把 throw 算早退（抛出的渲染被 React 整个丢弃，hook 数不会被比对）；这里**从严**一并算——
//      「先 hook 后早退」对 throw 同样成立、写法更整齐，且不用向读者解释两种早退为何待遇不同。
//
// 不管的（不是 rules-of-hooks 全集）：非组件非 hook 的普通函数里调 hook（eslint 会报·这里不报）；
// 类组件；对象字面量属性上的组件。要扩就在 collectScopes / hookCallName 上加。
//
// 导出纯函数 findHookOrderViolations(sourceText, fileName) 供单测（scripts/__tests__/check-hooks-order.test.mjs）。
// 在 scripts/regress.mjs 注册为 check-hooks-order 任务（纯 node·无 esbuild·沙箱也跑）。
//
// 跑法： node scripts/check-hooks-order.mjs

import ts from 'typescript';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { SRC, walk, rel, readText, report } from './lib/repo.mjs';

/** 自定义 hook 命名（函数名与 callee 共用）。 */
const HOOK_NAME_RE = /^use[A-Z0-9]/;
/** 组件命名。 */
const COMPONENT_NAME_RE = /^[A-Z]/;
/** 包一层也认的高阶包装（memo / forwardRef·含 React. 前缀）。 */
const WRAPPERS = new Set(['memo', 'forwardRef']);

function isScopeName(name) {
  return typeof name === 'string' && (COMPONENT_NAME_RE.test(name) || HOOK_NAME_RE.test(name));
}

/** 值层面的函数节点（进入即「嵌套函数」；类型层的函数签名不算）。 */
function isFunctionNode(node) {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node)
  );
}

/** `memo(fn)` / `React.forwardRef(fn)` → fn；否则原样返回。 */
function unwrapWrapper(expr) {
  if (!expr) return expr;
  if (ts.isParenthesizedExpression(expr)) return unwrapWrapper(expr.expression);
  if (!ts.isCallExpression(expr) || expr.arguments.length === 0) return expr;
  const callee = expr.expression;
  const name = ts.isIdentifier(callee)
    ? callee.text
    : ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.name)
      ? callee.name.text
      : null;
  if (name === null || !WRAPPERS.has(name)) return expr;
  const inner = expr.arguments[0];
  return ts.isArrowFunction(inner) || ts.isFunctionExpression(inner) ? inner : expr;
}

function hasModifier(node, kind) {
  return ts.canHaveModifiers(node) && !!ts.getModifiers(node)?.some((m) => m.kind === kind);
}

/**
 * 收集文件里全部「组件 / 自定义 hook 函数」（含嵌套·各自独立作用域）。
 * @returns {{ name: string, fn: ts.Node }[]}
 */
function collectScopes(sourceFile) {
  const scopes = [];
  const push = (name, fn) => {
    if (fn && (ts.isArrowFunction(fn) || ts.isFunctionExpression(fn) || ts.isFunctionDeclaration(fn))) {
      scopes.push({ name, fn });
    }
  };
  (function rec(node) {
    if (ts.isFunctionDeclaration(node)) {
      if (!node.name) {
        // `export default function () {}`：无名＝默认导出的组件（名字规则无从判·按约定算）
        if (hasModifier(node, ts.SyntaxKind.DefaultKeyword)) push('default', node);
      } else if (isScopeName(node.name.text)) {
        push(node.name.text, node);
      }
    } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      if (isScopeName(node.name.text)) push(node.name.text, unwrapWrapper(node.initializer));
    } else if (ts.isExportAssignment(node) && !node.isExportEquals) {
      push('default', unwrapWrapper(node.expression));
    }
    ts.forEachChild(node, rec);
  })(sourceFile);
  return scopes;
}

/** hook 调用的显示名（`useState` / `React.useState`）；不是 hook 调用返回 null。 */
function hookCallName(call) {
  const callee = call.expression;
  if (ts.isIdentifier(callee)) return HOOK_NAME_RE.test(callee.text) ? callee.text : null;
  if (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    COMPONENT_NAME_RE.test(callee.expression.text) &&
    ts.isIdentifier(callee.name) &&
    HOOK_NAME_RE.test(callee.name.text)
  ) {
    return `${callee.expression.text}.${callee.name.text}`;
  }
  return null;
}

/** 语句子树是否含 return / throw（不进嵌套函数 / 类体——那是别的函数的出口）。 */
function containsExit(node) {
  if (ts.isReturnStatement(node) || ts.isThrowStatement(node)) return true;
  if (isFunctionNode(node) || ts.isClassLike(node)) return false;
  return !!ts.forEachChild(node, (c) => (containsExit(c) ? true : undefined));
}

const COND_ASSIGN_OPS = new Set([
  ts.SyntaxKind.AmpersandAmpersandToken,
  ts.SyntaxKind.BarBarToken,
  ts.SyntaxKind.QuestionQuestionToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

/**
 * 沿语句子树找 hook 调用，带着「当前位置是否顶层无条件」的上下文：
 *   ctx.cond   ＝ null（无条件）或落入的条件结构名（外层优先）
 *   ctx.nested ＝ 已进入嵌套函数（回调 / 事件处理器 / 类体）
 * 独立作用域（roots 里的组件 / hook 函数）不进入——它们各自判。
 */
function visitHooks(node, ctx, roots, onHook) {
  const go = (child, c) => {
    if (child) visitHooks(child, c, roots, onHook);
  };
  const cond = (why) => (ctx.cond ? ctx : { ...ctx, cond: why });
  const nested = { cond: ctx.cond, nested: true };

  if (isFunctionNode(node) || ts.isClassLike(node)) {
    if (roots.has(node)) return; // 独立作用域：内层组件 / hook 自己判
    ts.forEachChild(node, (c) => go(c, nested));
    return;
  }
  if (ts.isCallExpression(node)) {
    const hook = hookCallName(node);
    if (hook) onHook(node, hook, ctx);
  }

  if (ts.isIfStatement(node)) {
    go(node.expression, ctx);
    go(node.thenStatement, cond('if 分支'));
    go(node.elseStatement, cond('if 分支'));
  } else if (ts.isConditionalExpression(node)) {
    go(node.condition, ctx);
    go(node.whenTrue, cond('三元分支'));
    go(node.whenFalse, cond('三元分支'));
  } else if (ts.isBinaryExpression(node) && COND_ASSIGN_OPS.has(node.operatorToken.kind)) {
    go(node.left, ctx);
    go(node.right, cond('&& / || / ?? 右侧'));
  } else if (ts.isForStatement(node)) {
    go(node.initializer, ctx); // 只跑一次
    go(node.condition, cond('循环'));
    go(node.incrementor, cond('循环'));
    go(node.statement, cond('循环'));
  } else if (ts.isForInStatement(node) || ts.isForOfStatement(node)) {
    go(node.expression, ctx); // 被迭代对象只求值一次
    go(node.initializer, cond('循环'));
    go(node.statement, cond('循环'));
  } else if (ts.isWhileStatement(node) || ts.isDoStatement(node)) {
    ts.forEachChild(node, (c) => go(c, cond('循环')));
  } else if (ts.isSwitchStatement(node)) {
    go(node.expression, ctx);
    go(node.caseBlock, cond('switch 分支'));
  } else if (ts.isTryStatement(node)) {
    ts.forEachChild(node, (c) => go(c, cond('try / catch / finally')));
  } else {
    ts.forEachChild(node, (c) => go(c, ctx));
  }
}

/**
 * 分析单个源文件（纯函数·无 IO）。
 * @param {string} sourceText
 * @param {string} fileName  只用于选 TS/TSX 语法与报错定位（`.tsx` 走 JSX 语法）
 * @returns {{ scopes: number, violations: { line: number, fn: string, rule: 'R1'|'R2', hook: string, msg: string }[] }}
 */
export function analyzeFile(sourceText, fileName) {
  const kind = fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, kind);
  const scopes = collectScopes(sf);
  const roots = new Set(scopes.map((s) => s.fn));
  const violations = [];
  const lineOf = (node) => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  for (const { name, fn } of scopes) {
    const body = fn.body;
    if (!body) continue; // 重载签名 / 声明
    let exitLine = null; // 第一条含 return/throw 的顶层语句所在行（R2 依据）
    const onHook = (call, hook, ctx) => {
      const line = lineOf(call);
      if (ctx.nested || ctx.cond) {
        const where = ctx.nested ? '嵌套函数（回调 / 事件处理器 / IIFE）' : ctx.cond;
        violations.push({
          line,
          fn: name,
          rule: 'R1',
          hook,
          msg: `${hook} 调用藏在「${where}」里——hook 必须在组件顶层、每次渲染都以相同顺序无条件调用`,
        });
      }
      if (exitLine !== null && !ctx.nested) {
        violations.push({
          line,
          fn: name,
          rule: 'R2',
          hook,
          msg: `${hook} 在可能早退的语句之后（第 ${exitLine} 行有 return/throw）——早退挪到全部 hook 之后（SeaChartView 白屏那类）`,
        });
      }
    };
    const ctx0 = { cond: null, nested: false };
    if (!ts.isBlock(body)) {
      visitHooks(body, ctx0, roots, onHook); // 箭头函数表达式体＝单条 return
      continue;
    }
    for (const stmt of body.statements) {
      visitHooks(stmt, ctx0, roots, onHook);
      if (exitLine === null && containsExit(stmt)) exitLine = lineOf(stmt);
    }
  }
  violations.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));
  return { scopes: scopes.length, violations };
}

/** 单测入口：只要违规数组。 */
export function findHookOrderViolations(sourceText, fileName) {
  return analyzeFile(sourceText, fileName).violations;
}

/** 报错行格式：`file:line  <函数名>  <R1|R2> <说明>`。 */
export function formatViolation(file, v) {
  return `${file}:${v.line}  ${v.fn}  ${v.rule} ${v.msg}`;
}

// ── CLI ──（被 import 时不执行）
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const files = walk(SRC, { ext: /\.(ts|tsx)$/ });
  let scopes = 0;
  const failures = [];
  for (const abs of files) {
    const file = rel(abs);
    const r = analyzeFile(readText(abs), file);
    scopes += r.scopes;
    for (const v of r.violations) failures.push(formatViolation(file, v));
  }
  report({
    failures,
    bullet: '  ',
    header: '✘ hooks 顺序违规（React rules-of-hooks·R1 条件/嵌套调用 · R2 早退之后调用）',
    footer:
      `共 ${failures.length} 处。hook 必须每次渲染都以相同顺序、在组件顶层无条件调用；` +
      '早退（return/throw）挪到全部 hook 之后——否则 React 抛 "Rendered fewer hooks than expected"（React minified error 300·生产包同样抛·无 ErrorBoundary ＝ 白屏）。',
    ok: `✓ hooks 顺序：扫 ${scopes} 个组件/hook 函数·0 违规`,
  });
}
