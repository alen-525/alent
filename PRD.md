# alent PRD

## 1. 背景与目标

alent 是一个个人本地 CLI Agent 工具。当前仓库只有 `doctor` 命令和一份全局配置
（`$XDG_CONFIG_HOME/alent/config.json`），所有场景共用同一份配置，无法同时隔离
「工作 / 个人 / 实验」等用途的密钥、模型与会话。

本轮把 **profile** 引入为隔离单元：

- `alent` 使用默认 profile 启动。
- `alent <profile>` 使用指定 profile 启动。启动器（M2）会进入独立的交互界面，
  类似 Claude Code；alent 不接受额外参数，也不接管该界面的输入输出。
- 每个 profile **只保存两样东西**：配置（`config.json`）和数据（`data/`）。
- 提供 profile 的创建、列表、查看、删除。

一句话验收：`alent profile create work` 之后，`alent` 与 `alent work` 读取到完全不同的
配置与数据目录，且两个 profile 目录下都只有 `config.json` 和 `data/`。

## 2. 范围

### 2.1 本轮做（M1）

- profile 的目录布局与路径解析
- `alent profile create / list / show / remove`
- `alent <profile>` 的 profile 选择与解析（启动器留接缝，只输出解析结果）
- `doctor` 支持 `--profile`，显示当前 profile，并对敏感值打码
- 单元测试、CLI 测试、README

### 2.2 本轮不做

- 真正启动 Agent 进程 / 会话（M2）
- 会话历史读写（M3）
- `alent use` 持久化「当前 profile」（M3）
- profile 导入导出、加密、多机同步

### 2.3 不属于 profile 的东西

profile 不保存工作目录、日志、缓存、锁、运行状态。工作目录永远是启动命令时的当前目录；
日志只走 stdout / stderr；M1 不落任何运行状态。后续新增状态时先决定归属，默认进
`data/`，**不得**在 profile 根目录新增第三项。

启动后的交互界面属于被启动的 Agent：alent 只做 profile 选择与进程启动，不转发参数、
不解析该界面的输入输出。

## 3. Profile 模型

### 3.1 只保存配置和数据

一个 profile 就是 `$ALENT_HOME/profiles/<name>` 下的一个目录，根目录下只有：

| 条目          | 内容                                            |
| ------------- | ----------------------------------------------- |
| `config.json` | 配置，JSON 对象，值必须是字符串，与现有契约一致 |
| `data/`       | 运行数据目录，M1 创建空目录，M3 起放会话历史    |

### 3.2 目录布局

```text
$XDG_CONFIG_HOME/alent/          # 未设置时为 ~/.config/alent，下称 $ALENT_HOME
├── profiles/
│   ├── default/
│   │   ├── config.json
│   │   └── data/
│   └── work/
│       ├── config.json
│       └── data/
└── config.json                  # 旧路径：仅 default 兼容读取，迁移后可删
```

约定：

- **所有 profile 一视同仁**：root = `$ALENT_HOME/profiles/<name>`，根下严格只有
  `config.json` 和 `data/`；没有「配置目录」这一层。
- **default 的读取顺序**：`profiles/default/config.json` → 旧 `$ALENT_HOME/config.json`
  （仅当新文件不存在）→ 空配置。旧文件只读，alent 绝不写入。
- `doctor` 命中旧文件时把路径标注为 `(legacy)` 并提示迁移；一旦新文件出现，旧文件被忽略。
- 路径只由 `resolveProfilePaths()` 计算，其他任何位置不得手拼（AGENTS.md R6）。
- default 始终可用；命名 profile 必须存在，未知名称直接报错，不自动创建。

### 3.3 名称规则

- 正则：`^[a-z][a-z0-9-]{0,31}$`（小写字母开头，仅小写字母 / 数字 / 连字符，1–32 字符）。
- 保留字：`help`，以及全部顶层命令名（当前为 `doctor`、`profile`），避免与命令分发冲突。
  `default` 是合法名称，也是未指定 profile 时的回退值。
- 强制小写：macOS APFS 大小写不敏感，`Work` 与 `work` 会落到同一目录却产生两套逻辑身份。
- 正则本身已排除 `.`、`..`、`/`、空格、以 `-` 开头的写法。

## 4. CLI 设计

### 4.1 命令总览

```text
alent                              # 选择 default profile（M1 打印解析结果）
alent <profile>                    # 选择指定 profile（M2 进入交互界面）
alent doctor [--profile <name>]    # 环境与配置检查，按 profile 解析
alent profile create <name> [--from <name>]
alent profile list
alent profile show <name>
alent profile remove <name> --force
```

工作目录：所有命令都使用运行命令时的当前目录（`process.cwd()`），alent 不做 chdir，
也不把工作目录写进 profile。

参数：`alent <profile>` 之后不接受任何额外参数（包括选项）。启动进入交互界面后，所有
操作都在那个界面里完成；alent 不转发、不解析。

### 4.2 profile 选择优先级

1. CLI 位置参数 `<profile>`
2. 环境变量 `ALENT_PROFILE`
3. 字面量 `default`

来源在 doctor / 启动摘要中标注为 `(cli)` / `(env)` / `(default)`，便于排障。

### 4.3 查看入口的分工

| 入口                  | 覆盖范围                | 是否解析 `config.json` | 回答的问题                                   |
| --------------------- | ----------------------- | ---------------------- | -------------------------------------------- |
| `profile list`        | 全部 profile            | 否，只 stat 目录/文件  | 有哪些 profile、配置文件在哪、哪个还没初始化 |
| `profile show <name>` | 单个 profile            | 是                     | 这个 profile 的路径和配置项                  |
| `doctor [--profile]`  | 运行环境 + 当前 profile | 是                     | 为什么读不到配置、当前跑在什么环境           |

约束：

- `list` 只做存在性检查，**不解析** `config.json`：单个 profile 配置损坏不能让 `list` 失败；
  `show` 才解析，并在坏配置时报错。CLI 测试必须覆盖「坏配置下 `list` 仍成功」。
- `show` 与 `doctor` 的配置项输出必须共用 `src/core/format.ts` 的
  `formatConfigEntries(values, sources)`（内部调用 `maskValue`），禁止各写一套导致输出漂移。

### 4.4 输出样例

创建（`--from` 复制源 profile 的配置）：

```text
已创建 profile: work
  配置: /Users/alen/.config/alent/profiles/work/config.json
  数据: /Users/alen/.config/alent/profiles/work/data
下一步: alent work
```

列表（只做目录枚举，不解析配置）：

```text
NAME     CONFIG
default  /Users/alen/.config/alent/profiles/default/config.json (missing)
work     /Users/alen/.config/alent/profiles/work/config.json
```

`list` 只看新路径；旧路径是否被 default 读取由 `doctor` 说明。

查看：

```text
Profile: work
Config: /Users/alen/.config/alent/profiles/work/config.json
Data: /Users/alen/.config/alent/profiles/work/data
Config entries:
  apiKey = sk-****abcd (file)
```

启动摘要（M1 占位，M2 替换为真正启动）：

```text
Profile: work (cli)
Config: /Users/alen/.config/alent/profiles/work/config.json
Data: /Users/alen/.config/alent/profiles/work/data
Working dir: /Users/alen/Documents/alent (启动目录)
启动器尚未接入：已解析 profile；M2 在此进入交互界面，alent 不转发参数。
```

`doctor` 在现有输出前增加一行 `Profile: work (cli)`，其余格式不变——现有测试断言的
`region = cn (file)`、`(missing)` 必须继续成立。default 命中旧路径时，`Config file`
行追加 `(legacy)`。

### 4.5 与 commander 的兼容实现

- 子命令用 `program.command(...)` 注册。
- `alent <profile>` 用 program 级
  `program.arguments("[profile] [args...]").allowUnknownOption().usage("[options] [profile]")`
  加 action 实现；不手写 `process.argv` 解析（AGENTS.md §5）。`[args...]` 只用于拦截：
  action 里发现多余 token 就报中文错误，不转发给任何人。
- 已在 commander 15.1.0 实测：`alent work` 落到 program action，`alent doctor` 仍命中子命令，
  `alent profile create work` 正常分发；`alent work foo` / `alent work --foo` 能被 action 拦截。
- `--help` / `--version` 是 alent 自己的选项：`alent --help` 显示帮助，`alent work --help`
  也显示帮助、不进入交互界面，这是有意行为。

### 4.6 退出码与错误文案

成功为 0；以下情况统一 `process.exitCode = 1`（不调用 `process.exit`）：

| 场景                 | 文案                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------ |
| 名称非法             | `profile 名称不合法: "Work"。要求：小写字母开头，仅含小写字母/数字/连字符，最长 32 字符。` |
| 保留字               | `profile 名称 "doctor" 与命令冲突，请换一个。`                                             |
| 已存在               | `profile "work" 已存在: <path>。使用 alent profile list 查看。`                            |
| 不存在               | `profile "work" 不存在: <path>。先运行 alent profile create work。`                        |
| `--from` 源不存在    | `源 profile "base" 不存在: <path>。`                                                       |
| 未确认删除           | `删除 profile "work" 会同时删除 <dataDir>；确认请加 --force。`                             |
| 配置损坏             | 沿用 `配置文件不是合法 JSON: <path> (...)` / `配置项 x 必须是字符串`                       |
| `ALENT_PROFILE` 非法 | `ALENT_PROFILE="..." 不是合法 profile 名称：...`                                           |
| 额外参数             | `alent 不接受额外参数；启动交互界面后再操作。`                                             |

## 5. 配置层改造

### 5.1 唯一入口与优先级

仍由 `src/config/` 唯一负责路径与读取：

```text
ALENT_* 环境变量  >  profile 的 config.json  >  空配置
```

profile 选择独立于配置值：`ALENT_PROFILE` 只决定读哪个文件，不进入 `values`。

### 5.2 保留键

现有 `loadConfig()` 会把所有 `ALENT_*` 映射进 `values`（包括 `ALENT_LOG_LEVEL`）。
本轮把两个「控制类」变量排除出 `values`：

- `ALENT_PROFILE`：profile 选择器
- `ALENT_LOG_LEVEL`：logger 级别（logger 直接读 env，是既有约定）

影响：`doctor` 不再把 `logLevel` 当作配置项打印（仅当用户设置过该变量时可见）。
现有测试未断言该行为，补一条用例锁定。

### 5.3 数据契约

- `config.json` 仍是「字符串键值对」的 JSON 对象，不引入 schema、不升级格式。
- M1 **不定义任何特殊键**：`config.json` 里的键就是配置项，原样读取、原样展示
  （敏感键按 5.4 打码）。后续里程碑需要约定键时，按 R8 补文档、测试与打码。
- `data/` 在 M1 只创建空目录，内容由 M3 定义。
- 兼容读取：default 的新路径缺失且旧 `$ALENT_HOME/config.json` 存在时，按旧文件读取
  （`ResolvedConfig.filePath` 指向旧路径）；旧文件只读不写。新路径出现后旧文件被忽略。

### 5.4 敏感值打码

新增 `src/utils/mask.ts`：键名匹配 `/key|token|secret|password|credential/i` 时，
值长度 ≤ 8 输出 `***`，否则输出「前 4 字符 + `****` + 后 4 字符」。
`doctor`、`profile show` 以及后续任何打印 `values` 的位置必须复用，禁止各自实现（R7）。

### 5.5 接口签名（示意，均为命名导出）

```ts
// src/config/profiles.ts
export const DEFAULT_PROFILE = "default";
export const PROFILE_NAME_PATTERN: RegExp;
export const RESERVED_PROFILE_NAMES: readonly string[];

export type ProfileSource = "cli" | "env" | "default";

export interface ProfilePaths {
  name: string;
  root: string;
  configFile: string;
  dataDir: string;
}

export function resolveAlentHome(env?: NodeJS.ProcessEnv): string;
export function resolveLegacyConfigPath(env?: NodeJS.ProcessEnv): string;
export function resolveProfilePaths(
  name?: string,
  env?: NodeJS.ProcessEnv,
): ProfilePaths;
export function resolveProfileSelection(
  cliProfile: string | undefined,
  env?: NodeJS.ProcessEnv,
  reserved?: readonly string[],
): { name: string; source: ProfileSource };
export function isValidProfileName(
  name: string,
  reserved?: readonly string[],
): boolean;
export function listProfileNames(
  env?: NodeJS.ProcessEnv,
  reserved?: readonly string[],
): string[];
export function profileExists(paths: ProfilePaths): boolean;
export function createProfileLayout(
  paths: ProfilePaths,
  options: { values?: Record<string, string> },
): void;
export function removeProfileLayout(paths: ProfilePaths): void;
```

```ts
// src/config/index.ts
export function resolveConfigPath(
  env?: NodeJS.ProcessEnv,
  profile?: string,
): string;

export interface LoadConfigOptions {
  env?: NodeJS.ProcessEnv;
  configPath?: string;
  profile?: string;
}

export interface ResolvedConfig {
  profile: string;
  filePath: string;
  fileExists: boolean;
  values: Record<string, string>;
  sources: Record<string, ConfigSource>;
}
```

`resolveConfigPath(env)` 不传 profile 时返回 default 的新路径（行为不变）；`loadConfig`
在 default 新路径缺失时回退读取 `resolveLegacyConfigPath(env)`。旧测试与 `doctor` 保持兼容。

### 5.6 目录创建与权限

- `createProfileLayout` 用 `mkdirSync(..., { recursive: true, mode: 0o700 })` 建
  root 与 `data/`；root 下只写 `config.json`，不创建其他条目。
- 写 `config.json` 用 `writeFileSync(..., { mode: 0o600 })`，内容
  `JSON.stringify(values, null, 2) + "\n"`；无 `--from` 时写 `{}`。
- 权限是 best-effort（受 umask 影响），文档说明而非承诺。

## 6. 模块与文件改动

| 文件                      | 动作 | 内容                                                     |
| ------------------------- | ---- | -------------------------------------------------------- |
| `src/config/profiles.ts`  | 新增 | 路径、选择、校验、layout 增删查                          |
| `src/config/index.ts`     | 修改 | 保留键过滤、profile 感知的路径与读取                     |
| `src/utils/mask.ts`       | 新增 | 敏感值打码（纯函数）                                     |
| `src/core/format.ts`      | 新增 | `formatConfigEntries()`，供 `show` 与 `doctor` 复用      |
| `src/commands/profile.ts` | 新增 | create / list / show / remove 的注册与薄 action          |
| `src/commands/start.ts`   | 新增 | program 级 action：解析 profile + M1 摘要（M2 启动接缝） |
| `src/commands/doctor.ts`  | 修改 | `--profile`、Profile 行、打码                            |
| `src/commands/index.ts`   | 修改 | 注册 profile 与 start                                    |
| `tests/config.test.ts`    | 修改 | profile 路径、保留键、profile 读取                       |
| `tests/profile.test.ts`   | 新增 | 校验 / layout / 删除保护                                 |
| `tests/cli.test.ts`       | 修改 | 真实 Node 跑 CLI 的用例                                  |
| `README.md`               | 修改 | 使用、配置、目录结构                                     |

分层说明：profile 的路径与目录布局归 `src/config/`（路径只能由配置层计算，R6）；
命令 action 只做参数校验、调用、日志与退出码。`start.ts` 不是 commander 子命令，
命名上按「注册 program action」处理，文件内注释说明。

## 7. 安全与健壮性

- 敏感值打码，覆盖 `doctor`、`profile show`、启动摘要（摘要 M2 起展示配置项）。
- 删除保护：
  - 必须显式 `--force` 才真正 `rmSync`；
  - 删除前校验 root 位于 `$ALENT_HOME/profiles/` 之下且不等于 `profiles/` 本身
    （`path.relative`，不以 `..` 开头）；不满足直接报错；
  - `default` 与命名 profile 同一套规则；删除 `profiles/default` 后若旧路径仍存在，
    default 会回退读取旧配置，彻底清理需同时删除旧文件。
- 创建目录 0700、配置文件 0600。
- 未知 profile 不自动创建（避免拼写错误静默生成目录）。
- 不跟随符号链接建目录；`remove` 只删 `profiles/<name>` 这一层，不递归越界。
- 配置 JSON 损坏时命令失败，但错误文案必须包含文件路径与修复方向。
- profile 根目录只允许 `config.json` 与 `data/`：`create` 后测试断言目录内容恰好这两项。

## 8. 测试计划

### 8.1 单元测试（`tests/config.test.ts`、`tests/profile.test.ts`）

1. default 路径 = `profiles/default/...`；`work` 路径 = `profiles/work/...`。
2. 名称校验：合法 / 大写 / 超长 / 连字符开头 / 保留字 / `..`；`default` 合法。
3. 选择优先级：CLI > env > default；`ALENT_PROFILE` 非法时报错。
4. 保留键不进入 `values`：`ALENT_PROFILE`、`ALENT_LOG_LEVEL`。
5. profile 的 `config.json` 读取与 `ALENT_*` 覆盖。
6. `createProfileLayout` 生成 `config.json` 与 `data/`，根目录**恰好**这两项；
   `--from` 复制源配置。
7. 重复创建报错；`default` 可以创建。
8. `remove` 无 `--force` 不删除、越界路径拒绝；`default` 可删除。
9. default 新路径缺失时读取旧 `$ALENT_HOME/config.json`；新路径出现后旧文件被忽略。
10. 打码：`apiKey` / `token` 短值与长值、非敏感键原样。

### 8.2 CLI 测试（`tests/cli.test.ts`）

`execFileSync(process.execPath, [cliPath, ...args])` 真跑 Node；临时 `XDG_CONFIG_HOME`；
`afterEach` 清理；helper 先剥离继承环境里的 `ALENT_*`，避免本机变量影响结果。

- `profile create work` → 0，输出含「已创建」，目录下只有 `config.json` 与 `data/`。
- 重复创建 → 1，含「已存在」。
- `profile list` → 含 `default` 与 `work`。
- 某 profile 的 `config.json` 损坏时，`profile list` 仍返回 0 并列出该 profile；
  `profile show` 对同一 profile 返回 1，报「不是合法 JSON」（验证 list 与 show 的边界）。
- `profile show work` → 敏感值已打码。
- `profile remove work --force` → 目录消失；不带 `--force` → 1 且目录仍在。
- `alent work` → 含 `Profile: work`，读到的是 work 的配置。
- 在临时目录里以该目录为 `cwd` 运行 `alent work` → 摘要里的 `Working dir` 等于该临时
  目录并标注 `(启动目录)`。
- `alent` → default，旧路径配置仍生效（兼容回归）；doctor 显示 `(legacy)` 并提示迁移。
- 新布局下 `profile list` 的 default 路径是 `profiles/default/config.json`。
- `alent work foo` / `alent work --foo` → 1，含「不接受额外参数」。
- `doctor --profile work` → 打印 work 的配置与 `Profile: work (cli)`。
- `ALENT_PROFILE=work alent doctor` → 命中 work，显示 `(env)`。
- 未知 profile → 1，含「不存在」。

## 9. 里程碑

| 阶段       | 内容                                                                                                                  | 交付                       |
| ---------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| M1（本轮） | profile 模型 / 选择 / create / list / show / remove、doctor 改造、打码、测试、文档                                    | 第 10 节验收标准全绿       |
| M2         | 启动器：进入 Agent 的交互界面（类似 Claude Code），cwd = 启动目录，env 合并，stdio 继承，不转发参数，退出码与信号转发 | `alent <profile>` 真正启动 |
| M3         | `data/` 落地会话历史；可选 `alent use` 持久化当前 profile（`state.json`，届时先定归属）                               | 会话隔离可验证             |
| M4         | profile 导出 / 导入、评估数据迁移到 `XDG_DATA_HOME`                                                                   | 按需                       |

M2 需要先定：交互界面是「外部 Agent 命令」还是「内置 TUI」。外部命令场景下，profile
配置键为 `command` / `env`（不需要 `args`：alent 不转发参数），仍受「值为字符串」契约限制。

## 10. 验收标准（M1）

- [ ] `profiles/default/` 与 `profiles/work/` 并排；`create` 后根目录恰好是
      `config.json` + `data/`（default 也一样）。
- [ ] `alent` 与 `alent work` 解析到不同的 config / data；工作目录始终是启动目录。
- [ ] 旧 `$ALENT_HOME/config.json` 仍被 default 读取并在 doctor 标 `(legacy)`；
      新路径出现后旧文件被忽略。
- [ ] `alent <profile>` 传额外参数时报中文错误，退出码为 1。
- [ ] 非法 / 保留 / 重复 / 不存在 / 删除保护均有中文可操作报错，退出码为 1。
- [ ] `doctor` 与 `profile show` 对敏感键打码。
- [ ] README 更新使用、配置、目录结构。
- [ ] `pnpm biome check --write .`、`pnpm tsc --noEmit`、`pnpm vitest run` 全绿。

## 11. 风险与待决

1. **终端接管（M2）**：启动后是独立交互界面，alent 不转发参数、不解析输入；M2 需要
   stdio 继承、信号转发（SIGINT/SIGTERM）与退出码透传，要用真实终端验证。
2. **旧路径兼容**：default 的旧 `$ALENT_HOME/config.json` 是只读回退，长期保留会让人
   困惑；新路径出现即忽略旧文件，M4 提供迁移命令并持续在 doctor 中提示。
3. **环境变量是全局的**（暂不处理）：所有 profile 共享同一组 `ALENT_*`；profile 级
   环境变量需要另设前缀，M3 再议。
4. **数据与配置同目录**：每个 profile 只有 `config.json` 和 `data/`，数据跟着配置走，
   不存在单独的配置目录或数据目录；M4 再评估是否把 `data/` 迁到 `XDG_DATA_HOME`。
