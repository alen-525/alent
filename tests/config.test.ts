import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadConfig, resolveConfigPath } from "../src/config/index.ts";

const tempDirs: string[] = [];

function makeHome(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "alent-config-"));
  tempDirs.push(dir);
  return dir;
}

function writeConfig(home: string, parts: string[], contents: string): string {
  const file = path.join(home, "alent", ...parts);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, contents);
  return file;
}

function envFor(home: string): NodeJS.ProcessEnv {
  return { XDG_CONFIG_HOME: home };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("resolveConfigPath", () => {
  it("points at the default profile config", () => {
    const home = makeHome();

    expect(resolveConfigPath(envFor(home))).toBe(
      path.join(home, "alent", "profiles", "default", "config.json"),
    );
  });
});

describe("loadConfig", () => {
  it("returns an empty config when nothing exists", () => {
    const config = loadConfig({ env: envFor(makeHome()) });

    expect(config.profile).toBe("default");
    expect(config.fileExists).toBe(false);
    expect(config.values).toEqual({});
  });

  it("reads the default profile config", () => {
    const home = makeHome();
    const file = writeConfig(
      home,
      ["profiles", "default", "config.json"],
      '{"region":"cn"}',
    );
    const config = loadConfig({ env: envFor(home) });

    expect(config.filePath).toBe(file);
    expect(config.values).toEqual({ region: "cn" });
    expect(config.sources).toEqual({ region: "file" });
  });

  it("falls back to the legacy config path for default", () => {
    const home = makeHome();
    const file = writeConfig(home, ["config.json"], '{"region":"legacy"}');
    const config = loadConfig({ env: envFor(home) });

    expect(config.filePath).toBe(file);
    expect(config.values).toEqual({ region: "legacy" });
  });

  it("prefers the new default path over the legacy file", () => {
    const home = makeHome();
    writeConfig(home, ["config.json"], '{"region":"legacy"}');
    writeConfig(
      home,
      ["profiles", "default", "config.json"],
      '{"region":"new"}',
    );

    expect(loadConfig({ env: envFor(home) }).values.region).toBe("new");
  });

  it("reads a named profile", () => {
    const home = makeHome();
    writeConfig(home, ["profiles", "work", "config.json"], '{"region":"work"}');

    const config = loadConfig({ env: envFor(home), profile: "work" });

    expect(config.profile).toBe("work");
    expect(config.values).toEqual({ region: "work" });
  });

  it("lets ALENT_* override file values and skips control keys", () => {
    const home = makeHome();
    writeConfig(
      home,
      ["profiles", "work", "config.json"],
      '{"apiKey":"file-key","region":"cn"}',
    );

    const config = loadConfig({
      env: {
        XDG_CONFIG_HOME: home,
        ALENT_PROFILE: "work",
        ALENT_LOG_LEVEL: "debug",
        ALENT_API_KEY: "env-key",
      },
      profile: "work",
    });

    expect(config.values).toEqual({ apiKey: "env-key", region: "cn" });
    expect(config.sources.apiKey).toBe("env");
  });

  it("rejects malformed JSON", () => {
    const home = makeHome();
    writeConfig(home, ["profiles", "default", "config.json"], "{not json");

    expect(() => loadConfig({ env: envFor(home) })).toThrow(/不是合法 JSON/);
  });

  it("rejects non-string values", () => {
    const home = makeHome();
    writeConfig(home, ["profiles", "default", "config.json"], '{"apiKey":42}');

    expect(() => loadConfig({ env: envFor(home) })).toThrow(/必须是字符串/);
  });
});
