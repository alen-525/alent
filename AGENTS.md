# AGENTS.md — alent 编码与架构护栏

本文件是 agent 与人类协作者的**强制约束**。动手写代码之前先读完本文；提交之前按
「§9 交付检查清单」逐条自查。

**事实来源（按优先级）**：`package.json` / `tsconfig.json` / `biome.json` /
`.github/workflows/ci.yml` / 现有 `src/` 代码 > 本文件 > `README.md`。
配置与本文冲突时以配置和 CI 为准，并在同一次改动里修正本文；**不要**为了迁就代码去放宽配置。

---

## 修改授权（最高优先级）

**没有用户明确的修改指令，不得修改项目内容。**

- 「明确」指用户命令里包含对项目文件 / 目录的修改意图（新增、修改、删除、重命名、
  格式化、生成文件等），且对象可识别（文件、目录或明确的范围）。
- 以下都不构成修改授权，只能读取、分析、回答：提问、调研、评审、解释、比较、复述、
  给建议或方案；「看看 / 分析一下 / 写个方案」但未指定项目内文件时，结论与方案直接在
  对话中输出，不落盘。
- 未授权时：不写文件、不运行会改写工作区的命令（格式化、生成、迁移等）、不申请更高
  权限或审批来绕过限制；直接结束对话，并说明「本次没有修改授权，未改动任何文件；
  如需修改请明确要改的文件与内容」。
- 授权只覆盖用户明确指定的范围。顺手重构、补文档、改配置、扩展其他文件，都必须再次
  获得明确的修改指令。
- 用户明确要求修改时，仍须遵守本文其余全部护栏与门禁。

---

## 0. 项目形态（不可擅自改变）

`alent` 是一个**个人本地 CLI 工具**：单包、无构建、由 Node 直接执行 `.ts` 源码。

| 事实   | 值                                                                                                     |
| ------ | ------------------------------------------------------------------------------------------------------ |
| 包管理 | pnpm 11.21.0（`packageManager` 固定，禁止改包管理器）                                                  |
| 运行时 | Node >= 24（`engines.node`；`.nvmrc` = 26）                                                            |
| 模块制 | ESM（`"type": "module"`），`module`/`moduleResolution` = `nodenext`                                    |
| 构建   | **没有**。`bin` 直接指向 `./src/cli.ts`，`noEmit: true`                                                |
| 类型   | `strict` + `noUncheckedIndexedAccess` + `erasableSyntaxOnly` + `verbatimModuleSyntax`                  |
| 依赖   | `commander` 一个运行时依赖；`@biomejs/biome`、`typescript`、`vitest`、`@types/node` 为 devDependencies |
| CI     | GitHub Actions，Node **24 与 26** 双版本矩阵                                                           |

由此推出三条不可协商的推论：

1. **Node 就是编译器**。它只做类型擦除，不做语法转换 → 只能用「可擦除」的 TypeScript。
2. **没有打包/解析层**。Node 不读 `tsconfig`，不认路径别名，不做目录索引解析 → 所有相对导入必须是**带 `.ts` 后缀的精确文件路径**。
3. **不能依赖 Node 26 独有 API**。CI 会跑 Node 24；要提级必须同时改 `engines`、CI 矩阵、`.nvmrc` 并在同一个 PR 说明。

---

## 1. 运行时契约：Node 原生执行 TypeScript

### R1 — 相对导入必须带 `.ts` 后缀，且指向文件而非目录

```ts
// ✅ 正确
import { loadConfig } from "../config/index.ts";
import { createLogger } from "../core/logger.ts";
import pkg from "../package.json" with { type: "json" };

// ❌ 错误：ERR_UNSUPPORTED_DIR_IMPORT
//    Node ESM 不做目录索引解析（这是 ESM 与 CJS 的关键差异）
import { loadConfig } from "../config";
// ❌ 错误：ERR_MODULE_NOT_FOUND
//    扩展名缺失，Node 不会像 tsc/bundler 那样补 .ts
import { loadConfig } from "../config/index";
```

- 覆盖范围包括 `src/`、`tests/`、`scripts/`——所有 `.ts` 文件一视同仁。
- 裸模块（`commander`、`node:fs`）**不带**后缀。
- 目录入口统一命名为 `index.ts`，但导入时要写全 `./x/index.ts`。
- `tsconfig` 的 `allowImportingTsExtensions` 就是为此开的；不要改成「让 vitest 能跑就行」——测试能跑不代表 `node src/cli.ts` 能跑。

### R2 — 只用可擦除语法（`erasableSyntaxOnly: true`）

| 禁止                                              | 替代写法                                         |
| ------------------------------------------------- | ------------------------------------------------ |
| `enum` / `const enum`                             | `as const` 数组或对象 + 派生联合类型             |
| `namespace` / `module` 块（含运行时语句）         | 普通模块文件 + 命名导出                          |
| 构造函数参数属性 `constructor(private x: string)` | 显式字段声明 + 构造函数内赋值（可用 `#private`） |
| `import x = require("...")` / `export =`          | 标准 ESM `import` / `export`                     |
| 装饰器（含 `experimentalDecorators`）             | 普通函数包装 / 显式调用                          |
| `declare` 之外的运行时「类型魔法」                | —                                                |

这些写法**不是风格问题**，而是 `node src/cli.ts` 在加载阶段就崩（实测 Node 26，strip-only 模式）：

```
enum                      → SyntaxError [ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX]:
                            TypeScript enum is not supported in strip-only mode
namespace                 → SyntaxError [ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX]:
                            TypeScript namespace declaration is not supported in strip-only mode
import x = require(...)   → SyntaxError [ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX]:
                            TypeScript import equals declaration is not supported in strip-only mode
constructor(private x)    → SyntaxError [ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX]:
                            TypeScript parameter property is not supported in strip-only mode
@decorator                → SyntaxError: Invalid or unexpected token
```

`tsc --noEmit` 也只能拦下其中一部分（例如装饰器在 TS 侧是合法语法，只会被 Node 拒绝），所以**类型检查通过 ≠ 能跑**。

```ts
// ❌ 会让 node src/cli.ts 在解析阶段直接报错
enum LogLevel {
  Debug = "debug",
}

// ✅ 现状写法
const LEVELS = ["debug", "info", "warn", "error"] as const;
type LogLevel = (typeof LEVELS)[number];
```

```ts
// ❌ 参数属性
class Client {
  constructor(private readonly apiKey: string) {}
}

// ✅ 显式字段
class Client {
  readonly #apiKey: string;
  constructor(apiKey: string) {
    this.#apiKey = apiKey;
  }
}
```

`type`、`interface`、`as const`、`satisfies`、泛型、类型断言（`as`）都是可擦除的，随便用。

### R3 — 类型导入必须显式标注（`verbatimModuleSyntax: true`）

```ts
// ✅
import type { Command } from "commander";
import { createLogger, type Logger } from "../core/logger.ts";
export type { ConfigSource } from "../config/index.ts";

// ❌ 同一行里把仅类型导出当成值导入，Node 会去模块里找真实绑定：
//    SyntaxError: The requested module '../core/logger.ts'
//    does not provide an export named 'Logger'
import { Logger } from "../core/logger.ts";
```

注意 `import type` 写在包名上时不需要管该包是否真有值导出（`commander` 恰好也导出 `Command` 值，
所以写成值导入不会立刻报错，但这会让「类型 vs 值」的边界变得靠运气）；判断标准只有一条：
**这个标识符在运行时会被用到吗？不会就必须 `import type`。**

- 一个导入里混用值/类型时用行内修饰符：`import { createLogger, type Logger } from "../core/logger.ts";`
- 只导出类型用 `export type`，不要用 `export {}` 兜类型。

### R4 — 类型严格度只升不降

- `noUncheckedIndexedAccess` 下 `record[key]` 是 `T | undefined`，**模板字符串会静默渲染 `undefined`**，必须先收窄：

```ts
const value = config.values[key]; // string | undefined
const source = config.sources[key] ?? "unknown";
log.info(`  ${key} = ${value ?? ""} (${source})`);
```

- 禁止新增 `any` / `@ts-ignore` / `@ts-expect-error`（除非紧跟一行注释说明为什么必须，且无法用类型收窄替代）。
- 禁止修改 `tsconfig.json` 放宽 `strict`、`noUncheckedIndexedAccess`、`erasableSyntaxOnly`、`verbatimModuleSyntax`、`allowImportingTsExtensions`。
- 禁止引入 `baseUrl` / `paths` 别名：Node 不认，运行时会炸。

### R5 — ESM 约定

- 统一**命名导出**，禁止 `export default`（唯一例外：JSON 导入的默认绑定）。
- 允许顶层 `await`，但只在 `src/cli.ts` 这类入口使用；库模块保持无副作用。
- 不使用 `require` / `module.exports` / `__dirname`；路径用 `import.meta.dirname`（见 `scripts/check-env.ts`）或 `fileURLToPath(import.meta.url)`。
- 不允许副作用导入（`import "./x.ts"`）做初始化，除非该文件被明确设计为注册表。

---

## 2. 目录分层与依赖方向

单包分层，**不要**引入 monorepo / workspaces / 多包结构。

```
src/cli.ts            入口：创建 commander program、注册命令、parseAsync。不放业务逻辑
src/commands/         命令层：一个命令一个文件；index.ts 是唯一的注册表
src/core/             基础能力（logger 等），不依赖上层
src/config/           配置读取的唯一入口
src/utils/            无副作用通用工具（errors.ts 等）
scripts/              仓库运维脚本（check-env.ts），不参与 CLI 运行时
tests/                Vitest 测试，目录结构与 src 对应
```

依赖方向（箭头 = 允许 import）：

```
src/cli.ts ──► src/commands/* ──► src/core/ | src/config/ | src/utils/
                                   src/core/ ──► src/utils/（可选）
                                   src/config/ ──► src/utils/（可选）
```

硬性规则：

- `core/`、`config/`、`utils/` **禁止** import `commands/` 或 `cli.ts`。
- 禁止循环依赖；跨层共享的数据结构放 `core/` 或 `utils/`，不放回命令文件。
- `utils/` 只放纯函数与无副作用工具；有 I/O 的放 `core/` 或 `config/`。
- 新增文件必须落进上述目录之一，**不允许**新增根级源码目录或 `src/lib/`、`src/services/` 之类新层。
- `commands/index.ts` 是唯一的 barrel，且只做注册，不做再导出。
- 测试文件只能放 `tests/`，禁止 `src/**/*.test.ts`、`__tests__/`。

命名约定：

- 文件名 kebab-case（`check-env.ts`）；目录入口 `index.ts`。
- 导出函数 camelCase、动词开头（`registerDoctorCommand`、`loadConfig`、`createLogger`、`resolveConfigPath`）。
- 类型/接口 PascalCase（`ResolvedConfig`、`ConfigSource`）。
- 模块级常量 `UPPER_SNAKE_CASE`（`ENV_PREFIX`、`LEVEL_ORDER`）。
- 布尔值用 `is`/`has`/`should` 前缀（`fileExists`、`isMissingFile`）。
- 私有成员用 `#`，不用 `private` 语义上的假私有（可读性优先，但不要暴露到公开类型上）。

---

## 3. 配置机制（唯一入口，禁止旁路）

### R6 — 一切配置走 `src/config/index.ts`

优先级：**`ALENT_*` 环境变量 > 配置文件**。实现细节不许在别处重写。

- 文件路径：`$XDG_CONFIG_HOME/alent/profiles/<profile>/config.json`（default 是 `profiles/default/config.json`）；旧 `$XDG_CONFIG_HOME/alent/config.json` 只作 default 的只读兼容回退。路径只能由 `resolveProfilePaths()` / `resolveConfigPath()` 计算，**禁止**手拼字符串。
- 文件必须是 JSON **对象**，值必须是**字符串**（当前契约）；解析失败要给中文可读错误。
- 环境变量键映射：`ALENT_FOO_BAR` → `fooBar`（去前缀、转小写、`_x` 转大写）。不要自己发明第二套映射。
- 读取结果统一是 `ResolvedConfig { profile, filePath, fileExists, values, sources }`；需要「值来自 env 还是 file」时用 `sources`。

```ts
// ✅ 命令里这样取值
const config = loadConfig();
const region = config.values.region;
if (region === undefined || region === "") {
  log.error("缺少配置项 region：设置 ALENT_REGION 或写入配置文件");
  process.exitCode = 1;
  return;
}

// ❌ 绕过配置层直接读环境变量
const region = process.env.REGION ?? "cn";
// ❌ 绕过配置层直接读文件
readFileSync(path.join(os.homedir(), ".config/alent/config.json"));
```

### R7 — 严禁硬编码凭据

- 任何 API Key / Token / Secret / Cookie / 账号密码**不得**出现在源码、测试、文档、注释、提交信息里。
- 也不得写进默认值或 fallback（`?? "sk-xxx"` 一律禁止）。
- 只在运行时从 `loadConfig()` 取；缺失时给出可操作的报错（见上例）。
- `.env` / `.env.*` 已被 gitignore；除 `.env.example` 外不允许提交任何环境文件；不要引入 `dotenv`（隐式加载会绕过配置层）。
- **日志脱敏**：配置键名匹配 `/key|token|secret|password|credential/i` 时，输出前必须打码（`sk-****abcd` 或整体 `***`）。统一走 `src/utils/mask.ts` 的 `maskValue()`（`doctor` / `profile show` 已接入），**禁止**在命令里各写一套。

### R8 — 新增一个配置项的标准动作

1. 必要时扩展 `src/config/index.ts`（类型、校验、映射），保持「字符串值」契约；确需非字符串时升级 `loadConfig` 并同步所有调用点。
2. `README.md`「配置」一节补一行（键名、来源、含义、是否敏感）。
3. `tests/config.test.ts` 至少两条用例：从文件读取、`ALENT_*` 覆盖文件。
4. 若敏感：按 R7 打码。
5. 走 §9 门禁。

---

## 4. 日志与错误处理

### R9 — 只通过 `src/core/logger.ts` 输出

```ts
import { createLogger } from "../core/logger.ts";
const log = createLogger(); // 级别来自 ALENT_LOG_LEVEL，默认 info
log.debug("..."); // stdout
log.error("配置读取失败: ..."); // stderr
```

- `src/` 内**禁止** `console.log/debug/info/warn/error`、`process.stdout.write`、直接 `stream.write`。
- 级别语义：`debug` 诊断细节；`info` 正常结果；`warn` 可继续但异常；`error` 失败原因。级别过滤交给 logger，不要在业务代码里写 `if (level === ...)`。
- 例外：`scripts/check-env.ts` 是独立环境校验脚本（在 CLI 之外运行，输出 ✓/✗），允许直接 `console.*`。**不要**把这个例外扩散到 `src/`。
- 面向用户的输出保持可解析：人类信息走 logger；将来若加 `--json`，JSON 必须独占 stdout，日志走 stderr。
- 日志语言：用户可见的**错误/提示用中文**；标识符、字段名、技术细节用英文。现有错误信息（`配置文件不是合法 JSON: ...`）已是被测试断言的用户契约，改动需同步 `tests/`。

### R10 — 错误处理纪律

- `catch` 后必须处理：要么记录并通过 `errorMessage(error)` 转成可读文本，要么重新抛出。禁止空 `catch {}`。
- 统一用 `src/utils/errors.ts` 的 `errorMessage()`；不要在命令或配置层重复 `error instanceof Error ? ... : String(...)`。
- 失败时设 `process.exitCode = 1`，**不要** `process.exit(1)`：让输出 flush、让测试能拿到完整 stdout。
- 错误信息要包含「哪个文件/哪个配置项/怎么修」，不要只抛 `Failed`。

---

## 5. 命令开发契约（commander）

- 一个命令一个文件：`src/commands/<name>.ts`，导出 `register<Name>Command(program: Command): void`。
- 在 `src/commands/index.ts` 的 `registerCommands()` 里注册；这是新增命令的唯一挂载点。
- 命令名 kebab-case；`.description()` 用一句中文（与 `doctor` 风格一致）。
- 参数与选项必须用 commander 声明（`.argument()` / `.option()`），禁止手写 `process.argv` 解析。
- 命令 action 保持薄：解析输入 → 调 `core/`/`config/`/`utils/` → 用 logger 输出 → 设置退出码。业务逻辑（可测的纯逻辑）下沉到 `core/` 或 `utils/`。
- 不在命令里做进程级副作用（改全局状态、注册 signal handler），除非该命令的职责就是如此并在注释里说明。
- 新命令必须在 `README.md`「使用」一节加一行示例。

---

## 6. 测试契约（Vitest）

- 位置：`tests/<模块或命令>.test.ts`，与 `src/` 结构对应；禁止散落在 `src/`。
- 导入源码同样带 `.ts` 后缀（`../src/config/index.ts`）。
- 每个新命令至少一条 CLI 级测试：用 `execFileSync(process.execPath, [cliPath, ...args])` 起真实 Node（见 `tests/cli.test.ts`）。**不要**为了好测就 mock 掉入口——这条测试是「Node 直跑 `.ts` 没坏」的守门人。
- 每个新配置项至少两条：文件读取 + env 覆盖（见 §3 R8）。
- 测试必须隔离环境：用 `mkdtempSync` 造临时 `XDG_CONFIG_HOME`，`afterEach` 里 `rmSync(..., { recursive: true, force: true })` 清理；禁止读写真实的 `~/.config/alent`。
- 断言用户可见文本时匹配关键片段（如 `/不是合法 JSON/`），不要断言整段输出格式。
- 提交前不得留下 `.only` / `.skip` / 被注释掉的用例。
- 不追求覆盖率数字；追求「新增分支有对应用例」。

---

## 7. 工具链与依赖

- 格式化与 lint：**只有 Biome**（`biome.json`：空格缩进 2、双引号、LF、organize imports）。风格由 `biome check --write .` 决定，不要手工与之对抗，也不要新增 ESLint/Prettier。
- `.editorconfig` 已定 UTF-8 / LF / 2 空格 / 文件末尾换行；不要产生 CRLF。
- Biome 2.6 也格式化 **Markdown**：表格列宽、列表缩进、围栏代码块里的 TS/JSON 都会被重排。所以 `AGENTS.md`、`README.md` 不用手工对齐表格或示例代码，交给 `pnpm biome check --write .`（本文件即由它格式化）。
- 提交 `pnpm-lock.yaml`，禁止手改；新增/升级依赖必须同步 lockfile。
- 新增运行时依赖前先确认 Node 原生能力能否覆盖（`node:fs`、`node:path`、`node:util` 的 `parseArgs` 等）；能不加就不加。`commander` 是已选定的 CLI 框架，不要并存第二套。
- 禁止引入构建/转译工具：不要 `ts-node`、`tsx`、`esbuild`、`tsup`、`rollup`、`webpack`、`vite`（构建产物）、`swc`、`babel`。项目的前提就是「Node 直跑源码」。
- 禁止新增 `workspaces`、`publishConfig`、构建脚本；`private: true` 保持不变。
- 工具链版本升级单独提交，并同步 CI 矩阵与 `.nvmrc`。

---

## 8. 质量门禁：三条命令，缺一不可

每次修改代码后，**必须按顺序**执行并通过：

```bash
pnpm biome check --write .   # 1) 格式化 + lint（会自动改文件，最先跑）
pnpm tsc --noEmit            # 2) 类型检查（strict 全量）
pnpm vitest run              # 3) 测试
```

- 三条都必须 **exit 0**；任意一条失败就修到通过，**不允许**用「已知失败」「先跳过」「CI 上再修」交付。
- 顺序有意义：先格式化（可能改动文件），再对最终文本做类型检查与测试。
- 一次性串起来：

```bash
pnpm biome check --write . && pnpm tsc --noEmit && pnpm vitest run
```

- `pnpm check`（= `lint` + `typecheck` + `test`，不带 `--write`）只是便捷入口，**不能替代**上面的三道门禁。
- 若改动碰到 `scripts/` 或 Node/pnpm 版本相关逻辑，先跑 `pnpm check:env`。
- CI 会额外跑 `pnpm check:env`，并在 Node 24 / 26 上重复三道门禁——本地只过 26 不算过。

---

## 9. 交付检查清单

**授权**

- [ ] 本次改动有用户明确的修改指令，且未超出其指定范围（见「修改授权」）

**架构**

- [ ] 新文件落在 `src/{commands,core,config,utils}/` 或 `tests/`、`scripts/` 内，未新增层级或根目录
- [ ] 依赖方向正确（下层不 import 上层），无循环依赖
- [ ] 命令在 `commands/index.ts` 注册；业务逻辑已下沉出命令 action

**语法/类型**

- [ ] 所有相对导入带 `.ts` 后缀，且指向具体文件（无目录导入）
- [ ] 无 `enum`、`namespace`、参数属性、装饰器、`require`
- [ ] 类型导入用 `import type` / 行内 `type`；无 `export default`
- [ ] 无新增 `any` / `@ts-ignore`；索引访问已收窄（无 `undefined` 泄漏到输出）
- [ ] 未修改 `tsconfig.json` 放宽严格度，未新增别名

**配置与安全**

- [ ] 配置只经 `loadConfig()`；无裸 `process.env`、无手拼配置路径
- [ ] 无硬编码 Key/Token/Secret；敏感项输出已打码
- [ ] 未提交 `.env`、密钥、真实用户配置

**日志与错误**

- [ ] `src/` 内无 `console.*`，统一 `createLogger()`
- [ ] 错误经 `errorMessage()` 处理，失败用 `process.exitCode = 1`
- [ ] 用户可见错误为中文且可操作

**测试与文档**

- [ ] 新命令有 CLI 测试；新配置项有 env/文件两种用例
- [ ] 测试隔离（临时 `XDG_CONFIG_HOME`），无 `.only` / `.skip`
- [ ] 新命令/配置项已同步 `README.md`

**门禁**

- [ ] `pnpm biome check --write .` 通过
- [ ] `pnpm tsc --noEmit` 通过
- [ ] `pnpm vitest run` 通过
- [ ] `pnpm-lock.yaml` 与依赖变更一致

---

## 10. 一票否决清单（不要做）

| 反模式                                     | 为什么不行                                 |
| ------------------------------------------ | ------------------------------------------ |
| 无明确修改指令就改文件 / 为落盘申请提权    | 越权修改项目内容，可能覆盖用户工作         |
| 加构建步骤 / 产 `dist/`                    | 破坏「Node 直跑 `.ts`」这一前提            |
| 改 `module` 为 `commonjs` / `bundler`      | 与 `nodenext` + Node 执行模型冲突          |
| 用 `paths` / `baseUrl` 简化导入            | Node 不读 tsconfig，运行时必崩             |
| 去掉 `.ts` 后缀「让 IDE 舒服点」           | `node src/cli.ts` 与 `pnpm start` 直接失败 |
| 用 `enum` 表达状态                         | 不可擦除，Node 解析阶段报错                |
| 引入 `dotenv` / 直接读 `.env`              | 绕过配置层优先级，且诱导提交密钥           |
| 命令里直接 `process.env.XXX`               | 配置来源与 `sources` 失真，测试无法注入    |
| 硬编码 API Key 或默认 Token                | 安全事故，且无法按环境切换                 |
| `src/` 里 `console.log`                    | 无法受 `ALENT_LOG_LEVEL` 控制，污染 stdout |
| `process.exit(1)`                          | 截断输出、破坏测试                         |
| 默认导出                                   | 与现有命名导出风格不一致，重构与 mock 变脆 |
| 放宽 `strict` / `noUncheckedIndexedAccess` | 把类型债转嫁给整个仓库                     |
| 在 `src/` 放测试、或提交 `.only`           | 污染运行时目录 / 静默跳过用例              |
| 引入 ESLint/Prettier/第二套 CLI 框架       | 双工具链互相打架                           |
| 加 `workspaces` / 多包                     | 项目刻意保持单包                           |

---

## 11. 当前基线（用于判断「我是不是弄坏了什么」）

- Node `v26.7.0`（本地）／CI 覆盖 24、26；pnpm `11.21.0`
- TS `7.0.2`、Biome `2.6.9`、Vitest `5.1.2`、commander `15.1.0`
- 现有测试：`tests/config.test.ts`（9 例）、`tests/profile.test.ts`（11 例）、
  `tests/mask.test.ts`（3 例）、`tests/chat.test.ts`（7 例）、`tests/cli.test.ts`（21 例），
  共 51 例，全绿
- 现有命令：`doctor`、`profile create/list/show/remove`、`alent` / `alent <profile>`
  （M2 Demo：mock agent 交互界面）
- 三道门禁当前均通过；任何一次提交前它们也必须通过

改动若让上述任一数字或行为变化，属于**有意变更**：在提交信息里说明，并同步本文件与 `README.md`。
