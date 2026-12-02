import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

function run(args: string[], configHome: string): string {
  return execFileSync(process.execPath, [cliPath, ...args], {
    encoding: "utf8",
    env: { ...process.env, XDG_CONFIG_HOME: configHome },
  });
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

  it("lists the doctor command in help", () => {
    expect(run(["--help"], makeHome())).toContain("doctor");
  });

  it("reports config entries resolved from the file", () => {
    const output = run(["doctor"], makeHome('{"region":"cn"}'));

    expect(output).toContain("Node:");
    expect(output).toContain("region = cn (file)");
    expect(output).not.toContain("(missing)");
  });

  it("marks a missing config file", () => {
    expect(run(["doctor"], makeHome())).toContain("(missing)");
  });
});
