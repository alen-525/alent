import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig, resolveConfigPath } from "../src/config/index.ts";

const tempDirs: string[] = [];

function makeHome(contents?: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "alent-config-"));
  tempDirs.push(dir);
  if (contents !== undefined) {
    const file = path.join(dir, "alent", "config.json");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, contents);
  }
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("resolveConfigPath", () => {
  it("uses XDG_CONFIG_HOME when it is set", () => {
    const home = makeHome();
    expect(resolveConfigPath({ XDG_CONFIG_HOME: home })).toBe(
      path.join(home, "alent", "config.json"),
    );
  });
});

describe("loadConfig", () => {
  it("returns an empty config when the file is missing", () => {
    const config = loadConfig({ env: { XDG_CONFIG_HOME: makeHome() } });

    expect(config.fileExists).toBe(false);
    expect(config.values).toEqual({});
  });

  it("reads string values from the config file", () => {
    const config = loadConfig({
      env: { XDG_CONFIG_HOME: makeHome('{"apiKey":"file-key","region":"cn"}') },
    });

    expect(config.fileExists).toBe(true);
    expect(config.values).toEqual({ apiKey: "file-key", region: "cn" });
    expect(config.sources).toEqual({ apiKey: "file", region: "file" });
  });

  it("lets ALENT_* environment variables override file values", () => {
    const config = loadConfig({
      env: {
        XDG_CONFIG_HOME: makeHome('{"apiKey":"file-key","region":"cn"}'),
        ALENT_API_KEY: "env-key",
        ALENT_FOO_BAR: "baz",
      },
    });

    expect(config.values).toEqual({
      apiKey: "env-key",
      region: "cn",
      fooBar: "baz",
    });
    expect(config.sources.apiKey).toBe("env");
    expect(config.sources.fooBar).toBe("env");
  });

  it("rejects malformed JSON", () => {
    expect(() =>
      loadConfig({ env: { XDG_CONFIG_HOME: makeHome("{not json") } }),
    ).toThrow(/不是合法 JSON/);
  });

  it("rejects non-string values", () => {
    expect(() =>
      loadConfig({ env: { XDG_CONFIG_HOME: makeHome('{"apiKey":42}') } }),
    ).toThrow(/必须是字符串/);
  });
});
