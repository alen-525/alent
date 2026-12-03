import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import pkg from "../package.json" with { type: "json" };

const cliPath = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const tempDirs: string[] = [];

function makeHome(contents?: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "alent-cli-"));
  tempDirs.push(dir);
  if (contents !== undefined) {
    const file = path.join(dir, "alent", "config.json");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, contents);
  }
  return dir;
}

function cleanEnv(
  configHome: string,
  extra: NodeJS.ProcessEnv = {},
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("ALENT_")) {
      env[key] = value;
    }
  }
  return { ...env, XDG_CONFIG_HOME: configHome, ...extra };
}

interface RunOptions {
  env?: NodeJS.ProcessEnv;
  cwd?: string;
}

function run(
  args: string[],
  configHome: string,
  options: RunOptions = {},
): string {
  return execFileSync(process.execPath, [cliPath, ...args], {
    encoding: "utf8",
    env: cleanEnv(configHome, options.env),
    cwd: options.cwd,
  });
}

function runFail(
  args: string[],
  configHome: string,
  options: RunOptions = {},
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    encoding: "utf8",
    env: cleanEnv(configHome, options.env),
    cwd: options.cwd,
  });
  return {
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function runWithInput(
  input: string,
  args: string[],
  configHome: string,
  options: RunOptions = {},
): string {
  const result = spawnSync(process.execPath, [cliPath, ...args], {
    encoding: "utf8",
    input,
    env: cleanEnv(configHome, options.env),
    cwd: options.cwd,
    timeout: 10_000,
  });
  return result.stdout ?? "";
}

function profilePath(home: string, name: string, ...parts: string[]): string {
  return path.join(home, "alent", "profiles", name, ...parts);
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("alent CLI", () => {
  it("prints the package version", () => {
    expect(run(["--version"], makeHome())).toBe(`${pkg.version}\n`);
  });

  it("lists the doctor and profile commands in help", () => {
    const output = run(["--help"], makeHome());

    expect(output).toContain("doctor");
    expect(output).toContain("profile");
  });

  it("reports config entries resolved from the legacy file", () => {
    const output = run(["doctor"], makeHome('{"region":"cn"}'));

    expect(output).toContain("Node:");
    expect(output).toContain("region = cn (file)");
    expect(output).toContain("(legacy)");
    expect(output).not.toContain("(missing)");
  });

  it("marks a missing config file", () => {
    expect(run(["doctor"], makeHome())).toContain("(missing)");
  });

  it("creates a profile with only config.json and data/", () => {
    const home = makeHome();

    expect(run(["profile", "create", "work"], home)).toContain(
      "已创建 profile: work",
    );
    expect(readdirSync(profilePath(home, "work")).sort()).toEqual([
      "config.json",
      "data",
    ]);
  });

  it("rejects duplicate profiles", () => {
    const home = makeHome();
    run(["profile", "create", "work"], home);

    const result = runFail(["profile", "create", "work"], home);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("已存在");
  });

  it("lists default and created profiles", () => {
    const home = makeHome();
    run(["profile", "create", "work"], home);

    const output = run(["profile", "list"], home);

    expect(output).toContain("default");
    expect(output).toContain("work");
    expect(output).toContain(
      path.join(home, "alent", "profiles", "default", "config.json"),
    );
  });

  it("masks sensitive values in profile show", () => {
    const home = makeHome();
    run(["profile", "create", "work"], home);
    writeFileSync(
      profilePath(home, "work", "config.json"),
      '{"apiKey":"sk-1234567890abcd"}',
    );

    expect(run(["profile", "show", "work"], home)).toContain(
      "apiKey = sk-1****abcd (file)",
    );
  });

  it("requires --force to remove a profile", () => {
    const home = makeHome();
    run(["profile", "create", "work"], home);

    const refused = runFail(["profile", "remove", "work"], home);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain("--force");
    expect(existsSync(profilePath(home, "work"))).toBe(true);

    run(["profile", "remove", "work", "--force"], home);
    expect(existsSync(profilePath(home, "work"))).toBe(false);
  });

  it("keeps list working when one profile config is broken", () => {
    const home = makeHome();
    run(["profile", "create", "work"], home);
    writeFileSync(profilePath(home, "work", "config.json"), "{not json");

    expect(run(["profile", "list"], home)).toContain("work");

    const shown = runFail(["profile", "show", "work"], home);
    expect(shown.status).toBe(1);
    expect(shown.stderr).toContain("不是合法 JSON");
  });

  it("resolves a named profile and uses the launch directory", () => {
    const home = makeHome();
    const cwd = makeHome();
    run(["profile", "create", "work"], home);

    const output = runWithInput("/exit\n", ["work"], home, { cwd });

    expect(output).toContain("Profile: work (cli)");
    expect(output).toContain(`Working dir: ${realpathSync(cwd)} (启动目录)`);
  });

  it("falls back to the legacy config for default", () => {
    const home = makeHome('{"region":"cn"}');

    const output = runWithInput("/exit\n", [], home);

    expect(output).toContain("Profile: default (default)");
    expect(output).toContain(
      `${path.join(home, "alent", "config.json")} (legacy)`,
    );
  });

  it("checks a specific profile with doctor", () => {
    const home = makeHome();
    run(["profile", "create", "work"], home);
    writeFileSync(profilePath(home, "work", "config.json"), '{"region":"cn"}');

    const output = run(["doctor", "--profile", "work"], home);

    expect(output).toContain("Profile: work (cli)");
    expect(output).toContain("region = cn (file)");
  });

  it("reads the profile selected by ALENT_PROFILE", () => {
    const home = makeHome();
    run(["profile", "create", "work"], home);

    const output = run(["doctor"], home, { env: { ALENT_PROFILE: "work" } });

    expect(output).toContain("Profile: work (env)");
  });

  it("rejects unknown profiles", () => {
    const result = runFail(["missing"], makeHome());

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("不存在");
  });

  it("rejects extra arguments", () => {
    const result = runFail(["work", "foo"], makeHome());

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("不接受额外参数");
  });

  it("enters the interactive demo and exits on /exit", () => {
    const home = makeHome();
    const cwd = makeHome();
    run(["profile", "create", "work"], home);

    const output = runWithInput("/exit\n", ["work"], home, { cwd });

    expect(output).toContain("alent M2 Demo");
    expect(output).toContain("再见");
  });

  it("streams a demo reply", () => {
    const home = makeHome();
    run(["profile", "create", "work"], home);

    const output = runWithInput("hello\n/exit\n", ["work"], home, {
      cwd: makeHome(),
    });

    expect(output).toContain("收到：「hello」");
    expect(output).toContain("M2 的 Demo 回复");
  });

  it("handles /help and /clear", () => {
    const home = makeHome();
    run(["profile", "create", "work"], home);

    const output = runWithInput(
      "/help\nhello\n/clear\n/exit\n",
      ["work"],
      home,
      {
        cwd: makeHome(),
      },
    );

    expect(output).toContain("/clear");
    expect(output).toContain("上下文已清空");
  });

  it("reports unknown slash commands", () => {
    const home = makeHome();
    run(["profile", "create", "work"], home);

    const output = runWithInput("/nope\n/exit\n", ["work"], home, {
      cwd: makeHome(),
    });

    expect(output).toContain("未知命令：/nope");
  });

  it("asks before writing the demo file", () => {
    const home = makeHome();
    const cwd = makeHome();
    run(["profile", "create", "work"], home);

    const denied = runWithInput("写文件\nn\n/exit\n", ["work"], home, { cwd });
    expect(denied).toContain("已取消，未写入任何文件");
    expect(existsSync(path.join(cwd, "alent-demo.txt"))).toBe(false);

    const approved = runWithInput("写文件\ny\n/exit\n", ["work"], home, {
      cwd,
    });
    expect(approved).toContain("已写入。");
    expect(readFileSync(path.join(cwd, "alent-demo.txt"), "utf8")).toContain(
      "alent M2 Demo",
    );
  });
});
