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
alent                            # 用 default profile 进入交互界面
alent work                       # 用 work profile 进入交互界面
alent profile create work        # 创建 profile
alent profile list               # 列出 profile
alent profile show work          # 查看 profile
alent profile remove work --force
alent doctor                     # 查看运行环境与配置解析结果
alent doctor --profile work
```

`alent <profile>` 不接受额外参数，参数不会转发给 Agent。

### M2 Demo 交互界面

`alent` / `alent <profile>` 会进入常驻交互界面。当前是 Demo：内置 mock agent，不调用真实模型。

- 直接输入文本即可对话，回复以流式方式输出；上下文在会话内保持。
- `/help` 显示帮助，`/clear` 清空上下文，`/exit` 退出。
- 输入包含「写文件」时，先展示要写入的内容并询问 `批准写入? [y/N]`，只有输入 `y` 才落盘。
- Ctrl-C：流式回复中取消当前回复；空闲时连按两次退出。
- 支持管道 stdin，便于脚本与测试：`printf '/help\n/exit\n' | alent`。

## 配置

优先级：环境变量 > profile 的 `config.json`。

- profile 目录：`$XDG_CONFIG_HOME/alent/profiles/<name>/`；未设置 `XDG_CONFIG_HOME` 时用
  `~/.config/alent/profiles/<name>/`。
- 每个 profile 只有 `config.json` 和 `data/`。
- default 读取顺序：`profiles/default/config.json` → 旧
  `$XDG_CONFIG_HOME/alent/config.json`（只读兼容）→ 空配置。
- `config.json` 必须是 JSON 对象，值必须是字符串。
- 环境变量：`ALENT_` 前缀，例如 `ALENT_FOO_BAR` 映射为配置项 `fooBar`。
- `ALENT_PROFILE` 选择 profile；`ALENT_LOG_LEVEL` 控制日志级别：`debug` / `info` / `warn` / `error`。
- 敏感键（`key` / `token` / `secret` / `password` / `credential`）输出时自动打码。

## 目录结构

```
src/cli.ts           入口，注册命令
src/commands/        命令注册
src/config/          配置读取与 profile 布局
src/core/            日志、配置项格式化
src/utils/           通用工具
scripts/check-env.ts 环境校验
tests/               Vitest 测试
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
