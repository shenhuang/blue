# 深海回响 (Deep Echo)

**[重制方向与七张概念图](docs/spec/reboot/README.md)** · 从这里接续设计讨论。新作保留大致剧情和世界观，玩法、美术制作与开发流程重新设计。当前处于概念阶段。

## 旧版原型

仓库中的可运行程序是潜水题材的文字冒险 Roguelike。以下设计、技术栈和命令均属旧版。旧教学与第一章主线已在 `e8d1ddf` 移除，普通新档开局没有可下潜点。本地启动后可在网址末尾加 `?editor=playtest` 直接体验潜点。

## 设计文档

- [`docs/spec/深海回响_SPEC.md`](docs/spec/深海回响_SPEC.md) — 主设计文档
- [`docs/spec/深海回响_战斗系统_SPEC.md`](docs/spec/深海回响_战斗系统_SPEC.md) — 战斗系统专题
- [`docs/spec/深海回响_上浮系统_SPEC.md`](docs/spec/深海回响_上浮系统_SPEC.md) — 上浮单按钮（结果=f(氧/氮/深/被追)·删假选择）
- [`docs/STATUS.md`](docs/STATUS.md) — 旧版系统记录，教学与主线部分已过时

## 技术栈

Vite + React + TypeScript。JSON 配表。静态站点输出，可部署 GitHub Pages。

## 本地开发

```bash
npm install
npm run dev        # 启 Vite dev server (默认 http://localhost:5173)
npm run typecheck  # tsc --noEmit
npm run build      # 生产构建
```

## 验证

```bash
npm run regress    # 全绿门：typecheck + 全部 playthrough + 数据/边界校验门 + 生产构建
```

`node scripts/regress.mjs --list` 列全部检查；迭代用 `--only <子串>` 跑子集。每次改完代码/数据跑一遍。

## 目录结构

```
src/
├── types/     TypeScript 类型（state/events/enemies/items/npcs/dive/combat）
├── engine/    纯函数游戏逻辑（state/events/dialog/zones/mapgen/dive/ascent/combat/death）
├── ui/        React 组件（每个 GamePhase 一个视图）
├── data/      JSON 配表（events/、enemies/、items/npcs/zones/upgrades/actions）
└── App.tsx    顶层 phase 路由
```

## 旧版开发记录

完整进度史见 [`docs/archive/CHANGELOG.md`](docs/archive/CHANGELOG.md)。

## License

未定。
