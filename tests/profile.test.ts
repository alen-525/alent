import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertValidProfileName,
  createProfileLayout,
  DEFAULT_PROFILE,
  isValidProfileName,
  listProfileNames,
  profileExists,
  removeProfileLayout,
  resolveProfilePaths,
  resolveProfileSelection,
} from "../src/config/profiles.ts";

const tempDirs: string[] = [];

function makeHome(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "alent-profile-"));
  tempDirs.push(dir);
  return dir;
}

function envFor(home: string): NodeJS.ProcessEnv {
  return { XDG_CONFIG_HOME: home };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("resolveProfilePaths", () => {
  it("puts every profile under profiles/", () => {
    const home = makeHome();
    expect(resolveProfilePaths("work", envFor(home))).toEqual({
      name: "work",
      root: path.join(home, "alent", "profiles", "work"),
      configFile: path.join(home, "alent", "profiles", "work", "config.json"),
      dataDir: path.join(home, "alent", "profiles", "work", "data"),
    });
    expect(resolveProfilePaths(undefined, envFor(home)).name).toBe(
      DEFAULT_PROFILE,
    );
  });
});

describe("profile names", () => {
  it("accepts lowercase kebab names and default", () => {
    for (const name of ["a", "work", "work-2", "default", "a".repeat(32)]) {
      expect(isValidProfileName(name)).toBe(true);
    }
  });

  it("rejects invalid and reserved names", () => {
    for (const name of [
      "Work",
      "1work",
      "-work",
      "work_",
      "a".repeat(33),
      "工作",
      "..",
      "",
    ]) {
      expect(isValidProfileName(name)).toBe(false);
    }
    expect(isValidProfileName("doctor", ["doctor", "profile", "help"])).toBe(
      false,
    );
    expect(isValidProfileName("help")).toBe(false);
  });

  it("throws readable errors", () => {
    expect(() => assertValidProfileName("Work")).toThrow(/名称不合法/);
    expect(() => assertValidProfileName("doctor", ["doctor"])).toThrow(
      /与命令冲突/,
    );
  });
});

describe("resolveProfileSelection", () => {
  it("prefers cli over env over default", () => {
    const env = { ALENT_PROFILE: "env-profile" };

    expect(resolveProfileSelection("cli-profile", env)).toEqual({
      name: "cli-profile",
      source: "cli",
    });
    expect(resolveProfileSelection(undefined, env)).toEqual({
      name: "env-profile",
      source: "env",
    });
    expect(resolveProfileSelection(undefined, {})).toEqual({
      name: "default",
      source: "default",
    });
  });

  it("wraps invalid ALENT_PROFILE errors", () => {
    expect(() =>
      resolveProfileSelection(undefined, { ALENT_PROFILE: "Bad" }),
    ).toThrow(/ALENT_PROFILE/);
  });
});

describe("profile layout", () => {
  it("creates exactly config.json and data/", () => {
    const home = makeHome();
    const paths = resolveProfilePaths("work", envFor(home));

    createProfileLayout(paths);

    expect(readdirSync(paths.root).sort()).toEqual(["config.json", "data"]);
    expect(profileExists(paths)).toBe(true);
  });

  it("writes provided values", () => {
    const home = makeHome();
    const paths = resolveProfilePaths("work", envFor(home));

    createProfileLayout(paths, { values: { region: "cn" } });

    expect(readFileSync(paths.configFile, "utf8")).toBe(
      '{\n  "region": "cn"\n}\n',
    );
  });

  it("rejects duplicate creation", () => {
    const home = makeHome();
    const paths = resolveProfilePaths("work", envFor(home));

    createProfileLayout(paths);

    expect(() => createProfileLayout(paths)).toThrow(/已存在/);
  });

  it("removes default and guards out-of-root paths", () => {
    const home = makeHome();
    const env = envFor(home);
    const defaultPaths = resolveProfilePaths(DEFAULT_PROFILE, env);

    createProfileLayout(defaultPaths);
    removeProfileLayout(defaultPaths, env);
    expect(profileExists(defaultPaths)).toBe(false);

    const evil = {
      ...resolveProfilePaths("work", env),
      root: path.join(home, "evil"),
    };
    mkdirSync(evil.root, { recursive: true });
    expect(() => removeProfileLayout(evil, env)).toThrow(/越界/);
  });
});

describe("listProfileNames", () => {
  it("lists default plus valid profile directories", () => {
    const home = makeHome();
    const env = envFor(home);
    createProfileLayout(resolveProfilePaths("work", env));
    createProfileLayout(resolveProfilePaths("zeta", env));

    const profilesRoot = path.join(home, "alent", "profiles");
    mkdirSync(path.join(profilesRoot, "Bad"), { recursive: true });
    mkdirSync(path.join(profilesRoot, "doctor"), { recursive: true });
    writeFileSync(path.join(profilesRoot, "file"), "");

    expect(listProfileNames(env, ["doctor"])).toEqual([
      "default",
      "work",
      "zeta",
    ]);
  });
});
