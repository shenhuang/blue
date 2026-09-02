// scripts/check-hooks-order.mjs 单测——`findHookOrderViolations` 纯逻辑校验（node:test·由 run-tooling-tests.mjs 自动发现）。
//
// 为什么补这份（regress 里的 check-hooks-order 任务已扫真 src，为什么还不够）：集成任务只能证明「当前 src 里
// 没有坏写法」——若某个分支判断写反（比如把三元分支当成无条件、或 containsExit 误进嵌套函数），只要现在没人
// 凑巧写出那种代码，集成任务照样全绿，门失去牙齿的事实不会冒泡。这里对每一类坏写法**故意**喂一份，断言真的
// 被抓到；同时钉死几种**合法**写法不误报（早退在末尾 / 嵌套组件独立作用域 / 模块级 hook 引用不是调用）——
// 门误报比漏报更伤（会逼人改对的代码）。
//
// 覆盖：R1 条件（if / 三元 / && / 循环 / switch / try）· R1 回调（useEffect 回调 / 事件处理器）· R2 早退后
// （SeaChartView 原状形状·throw 也算）· 合法早退在末尾 · 嵌套组件独立作用域 · `.ts` 自定义 hook ·
// 模块级 `const useIso = cond ? useLayoutEffect : useEffect`（引用非调用·不得误报）· memo/forwardRef 包裹 ·
// `export default function` 无名 · 非组件普通函数不在管辖内。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findHookOrderViolations, analyzeFile, formatViolation } from '../check-hooks-order.mjs';

const rules = (vs) => vs.map((v) => `${v.rule}@${v.line}:${v.hook}`);

test('R1：hook 藏在 if 分支里', () => {
  const src = `
export function Foo({ on }: { on: boolean }) {
  if (on) {
    const [a] = useState(0);
    return <div>{a}</div>;
  }
  return null;
}`;
  const vs = findHookOrderViolations(src, 'Foo.tsx');
  assert.deepEqual(rules(vs), ['R1@4:useState']);
  assert.equal(vs[0].fn, 'Foo');
  assert.match(vs[0].msg, /if 分支/);
});

test('R1：三元两支各一条；条件表达式本身合法', () => {
  const src = `
const Foo = ({ on }: { on: boolean }) => {
  const a = on ? useA() : useB();
  if (useFlag()) { /* 条件表达式每次都算 */ }
  return <div>{a}</div>;
};`;
  assert.deepEqual(rules(findHookOrderViolations(src, 'Foo.tsx')), ['R1@3:useA', 'R1@3:useB']);
});

test('R1：&& / || / ?? 右侧、循环体、switch 分支、try 块', () => {
  const src = `
function Foo({ on, xs }: { on: boolean; xs: number[] }) {
  const a = on && useA();
  for (const x of xs) useB(x);
  switch (a) { case 1: useC(); break; }
  try { useD(); } catch { }
  let i = 0;
  while (i < 1) { useE(); i++; }
  return null;
}`;
  assert.deepEqual(rules(findHookOrderViolations(src, 'Foo.tsx')), [
    'R1@3:useA',
    'R1@4:useB',
    'R1@5:useC',
    'R1@6:useD',
    'R1@8:useE',
  ]);
});

test('R1：hook 在 useEffect 回调 / 事件处理器 / IIFE 里（嵌套函数）', () => {
  const src = `
export function Foo() {
  useEffect(() => {
    const [x] = useState(0); // 回调里
  }, []);
  function onClick() { useRef(null); } // 事件处理器
  const y = (() => useMemo(() => 1, []))(); // IIFE
  return <button onClick={() => useCallback(() => {}, [])}>{y}</button>;
}`;
  const vs = findHookOrderViolations(src, 'Foo.tsx');
  assert.deepEqual(rules(vs), ['R1@4:useState', 'R1@6:useRef', 'R1@7:useMemo', 'R1@8:useCallback']);
  for (const v of vs) assert.match(v.msg, /嵌套函数/);
});

test('R2：早退在中间、后面还有顶层 hook（SeaChartView 原状形状）', () => {
  const src = `
export function SeaChartView({ state }: Props) {
  const chart = useMemo(() => build(state), [state]);
  const [buildFocusId, setBuildFocusId] = useState<string | null>(null);
  if (buildFocusId !== null) {
    return <Panel onClose={() => setBuildFocusId(null)} />;
  }
  function openBuildPanel(id: string) { setBuildFocusId(id); }
  const hitTargets = useMemo(() => chart.map((c) => ({ id: c.id, onSelect: () => openBuildPanel(c.id) })), [chart]);
  return <div>{hitTargets.length}</div>;
}`;
  const vs = findHookOrderViolations(src, 'src/ui/SeaChartView.tsx');
  assert.deepEqual(rules(vs), ['R2@9:useMemo']);
  assert.equal(vs[0].fn, 'SeaChartView');
  assert.match(vs[0].msg, /第 5 行/);
  // 报错行格式 `file:line  <函数名>  <R1|R2> <说明>`（两个空格分隔·regress 输出里好扫）
  assert.equal(
    formatViolation('src/ui/SeaChartView.tsx', vs[0]),
    `src/ui/SeaChartView.tsx:9  SeaChartView  R2 ${vs[0].msg}`,
  );
});

test('R2：throw 也算早退（从严·见门头注）', () => {
  const src = `
function useThing(x: number | null) {
  if (x === null) throw new Error('no');
  return useMemo(() => x * 2, [x]);
}`;
  assert.deepEqual(rules(findHookOrderViolations(src, 'useThing.ts')), ['R2@4:useMemo']);
});

test('合法：早退在全部 hook 之后（最后一条 return 之后没有语句）', () => {
  const src = `
export function Foo({ on }: { on: boolean }) {
  const [a] = useState(0);
  const b = useMemo(() => a + 1, [a]);
  useEffect(() => { if (on) return; }, [on]); // 回调里的 return 不是组件出口
  if (on) return <Panel />;
  return <div>{b}</div>;
}`;
  assert.deepEqual(findHookOrderViolations(src, 'Foo.tsx'), []);
});

test('合法：嵌套组件是独立作用域——外层早退不波及内层 hook；内层自己的违规归内层', () => {
  const src = `
export function Outer({ on }: { on: boolean }) {
  const [a] = useState(0);
  if (on) return null;
  function Inner({ b }: { b: boolean }) {
    const c = useMemo(() => 1, []);   // 内层顶层 hook：不算外层 R2
    const d = b ? useD() : null;      // 内层 R1
    return <span>{c}{d}</span>;
  }
  const Arrow = () => { const [e] = useState(1); return <i>{e}</i>; }; // 独立作用域·不算外层 R2
  return <Inner b={on} />;
}`;
  const vs = findHookOrderViolations(src, 'Outer.tsx');
  assert.deepEqual(rules(vs), ['R1@7:useD']);
  assert.equal(vs[0].fn, 'Inner');
});

test('.ts 自定义 hook（无 JSX·泛型箭头不会被当 JSX 解析）', () => {
  const src = `
export const useList = <T,>(items: T[], on: boolean) => {
  const sorted = useMemo(() => [...items], [items]);
  if (on) { useEffect(() => {}, []); }
  return sorted;
};
export function useCount(n: number) {
  const [c, setC] = useState(n);
  return [c, setC] as const;
}`;
  const vs = findHookOrderViolations(src, 'src/ui/useList.ts');
  assert.deepEqual(rules(vs), ['R1@4:useEffect']);
  assert.equal(vs[0].fn, 'useList');
  assert.equal(analyzeFile(src, 'src/ui/useList.ts').scopes, 2);
});

test('合法：模块级 `const useIso = cond ? useLayoutEffect : useEffect` 是引用不是调用；组件里调 useIso 也合法', () => {
  const src = `
const useIso = typeof window !== 'undefined' ? useLayoutEffect : useEffect;
export function Foo() {
  useIso(() => {}, []);
  const pick = Math.random() > 0.5 ? useMemo : useCallback; // 组件里引用也不是调用
  return null;
}`;
  assert.deepEqual(findHookOrderViolations(src, 'Foo.tsx'), []);
});

test('memo / React.forwardRef 包裹、export default 无名函数、export default 箭头都算组件', () => {
  const src = `
const A = memo(({ on }: { on: boolean }) => { if (on) useA(); return null; });
const B = React.forwardRef(function B(props, ref) { const x = props.on ? useB() : 0; return null; });
export default function ({ on }: { on: boolean }) { if (on) return null; const [c] = useState(0); return c; }`;
  const vs = findHookOrderViolations(src, 'X.tsx');
  assert.deepEqual(rules(vs), ['R1@2:useA', 'R1@3:useB', 'R2@4:useState']);
  assert.deepEqual(vs.map((v) => v.fn), ['A', 'B', 'default']);
  const arrow = `export default () => { const [x] = useState(0); if (x) return null; useEffect(() => {}, []); return x; };`;
  assert.deepEqual(rules(findHookOrderViolations(arrow, 'Y.tsx')), ['R2@1:useEffect']);
});

test('React.useXxx 形式也算 hook 调用；非 PascalCase 命名空间不算', () => {
  const src = `
export function Foo({ on }: { on: boolean }) {
  if (on) React.useEffect(() => {}, []);
  if (on) store.useSelector(); // 小写命名空间＝普通方法（eslint 同此口径）
  return null;
}`;
  assert.deepEqual(rules(findHookOrderViolations(src, 'Foo.tsx')), ['R1@3:React.useEffect']);
});

test('边界：非组件非 hook 的普通函数不在管辖内（eslint 会报·本门不报·见头注）', () => {
  const src = `
function helper(on: boolean) { if (on) useState(0); }
const lower = () => { const [a] = useState(0); if (a) return 1; useEffect(() => {}, []); };`;
  assert.deepEqual(findHookOrderViolations(src, 'h.tsx'), []);
  assert.equal(analyzeFile(src, 'h.tsx').scopes, 0);
});

test('边界：无 body 的重载签名跳过；无 hook 的组件 0 违规且计入扫描数', () => {
  const src = `
export function Foo(p: A): JSX.Element;
export function Foo(p: B): JSX.Element;
export function Foo(p: A | B) { return <div />; }`;
  const r = analyzeFile(src, 'Foo.tsx');
  assert.deepEqual(r.violations, []);
  assert.equal(r.scopes, 3);
});
