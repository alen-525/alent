# alent

个人本地命令行工具，Node + TypeScript 编写。不做构建，直接由 Node 原生执行 TypeScript。

## 环境要求

- Node >= 24（本机开发版本见 `.nvmrc`）
- pnpm 11（版本由 `packageManager` 字段固定）

```bash
pnpm check:env   # 校验 Node / pnpm 版本
```

## 安装

```bash
pnpm install
pnpm link --global   # 之后全局可用 alent
```

`pnpm link --global` 要求 pnpm 的全局 bin 目录在 `PATH` 里，用
`pnpm config get global-bin-dir` 检查；本机已指到 `~/.local/bin`。

## 使用

```bash
alent --help
alent doctor   # 查看运行环境与配置解析结果
```

## 配置

优先级：环境变量 > 配置文件。

- 配置文件：`$XDG_CONFIG_HOME/alent/config.json`，未设置时用 `~/.config/alent/config.json`。
  必须是 JSON 对象，值必须是字符串。
- 环境变量：`ALENT_` 前缀，例如 `ALENT_FOO_BAR` 映射为配置项 `fooBar`。
- `ALENT_LOG_LEVEL` 控制日志级别：`debug` / `info` / `warn` / `error`。

## 目录结构

```
src/cli.ts          入口，注册命令
src/commands/       命令注册
src/config/         配置读取
src/core/           日志等基础能力
src/utils/          通用工具
scripts/check-env.ts 环境校验
tests/              Vitest 测试
```

## 开发

编码与架构护栏（导入后缀、可擦除语法、配置与日志复用、交付门禁）详见 [AGENTS.md](AGENTS.md)。

```bash
pnpm dev        # node --watch src/cli.ts
pnpm test       # Vitest
pnpm lint       # Biome check
pnpm typecheck  # tsc --noEmit
pnpm check      # lint + typecheck + test
```

CI 在 GitHub Actions 上跑 Node 24 与 26 两个版本。

## 许可

[MIT](LICENSE)
