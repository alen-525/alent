import {
  type Dirent,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { errorMessage } from "../utils/errors.ts";

export const DEFAULT_PROFILE = "default";
export const PROFILE_NAME_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;
export const RESERVED_PROFILE_NAMES: readonly string[] = ["help"];

export type ProfileSource = "cli" | "env" | "default";

export interface ProfilePaths {
  name: string;
  root: string;
  configFile: string;
  dataDir: string;
}

export interface CreateProfileOptions {
  values?: Record<string, string>;
}

export function resolveAlentHome(env: NodeJS.ProcessEnv = process.env): string {
  const configHome =
    env.XDG_CONFIG_HOME?.trim() || path.join(os.homedir(), ".config");
  return path.join(configHome, "alent");
}

export function resolveProfilesRoot(
  env: NodeJS.ProcessEnv = process.env,
): string {
  return path.join(resolveAlentHome(env), "profiles");
}

export function resolveLegacyConfigPath(
  env: NodeJS.ProcessEnv = process.env,
): string {
  return path.join(resolveAlentHome(env), "config.json");
}

export function resolveProfilePaths(
  name: string = DEFAULT_PROFILE,
  env: NodeJS.ProcessEnv = process.env,
): ProfilePaths {
  const root = path.join(resolveProfilesRoot(env), name);
  return {
    name,
    root,
    configFile: path.join(root, "config.json"),
    dataDir: path.join(root, "data"),
  };
}

export function resolveReservedProfileNames(
  commandNames: readonly string[],
): string[] {
  return [...new Set([...RESERVED_PROFILE_NAMES, ...commandNames])];
}

export function isValidProfileName(
  name: string,
  reserved: readonly string[] = RESERVED_PROFILE_NAMES,
): boolean {
  return PROFILE_NAME_PATTERN.test(name) && !reserved.includes(name);
}

export function assertValidProfileName(
  name: string,
  reserved: readonly string[] = RESERVED_PROFILE_NAMES,
): void {
  if (!PROFILE_NAME_PATTERN.test(name)) {
    throw new Error(
      `profile 名称不合法: "${name}"。要求：小写字母开头，仅含小写字母/数字/连字符，最长 32 字符。`,
    );
  }
  if (reserved.includes(name)) {
    throw new Error(`profile 名称 "${name}" 与命令冲突，请换一个。`);
  }
}

export function resolveProfileSelection(
  cliProfile: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
  reserved: readonly string[] = RESERVED_PROFILE_NAMES,
): { name: string; source: ProfileSource } {
  const fromCli = cliProfile?.trim();
  if (fromCli !== undefined && fromCli !== "") {
    assertValidProfileName(fromCli, reserved);
    return { name: fromCli, source: "cli" };
  }

  const fromEnv = env.ALENT_PROFILE?.trim();
  if (fromEnv !== undefined && fromEnv !== "") {
    try {
      assertValidProfileName(fromEnv, reserved);
    } catch (error) {
      throw new Error(
        `ALENT_PROFILE="${fromEnv}" 不是合法 profile 名称：${errorMessage(error)}`,
      );
    }
    return { name: fromEnv, source: "env" };
  }

  return { name: DEFAULT_PROFILE, source: "default" };
}

export function listProfileNames(
  env: NodeJS.ProcessEnv = process.env,
  reserved: readonly string[] = RESERVED_PROFILE_NAMES,
): string[] {
  const root = resolveProfilesRoot(env);
  let entries: Dirent[] = [];
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch (error) {
    if (!isMissingFile(error)) {
      throw error;
    }
  }

  const names: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    if (
      entry.name === DEFAULT_PROFILE ||
      !isValidProfileName(entry.name, reserved)
    ) {
      continue;
    }
    names.push(entry.name);
  }
  names.sort();
  return [DEFAULT_PROFILE, ...names];
}

export function profileExists(paths: ProfilePaths): boolean {
  return existsSync(paths.root);
}

export function profileConfigExists(paths: ProfilePaths): boolean {
  return existsSync(paths.configFile);
}

export function createProfileLayout(
  paths: ProfilePaths,
  options: CreateProfileOptions = {},
): void {
  if (!PROFILE_NAME_PATTERN.test(paths.name)) {
    throw new Error(`profile 名称不合法: "${paths.name}"。`);
  }
  if (existsSync(paths.root)) {
    throw new Error(
      `profile "${paths.name}" 已存在: ${paths.root}。使用 alent profile list 查看。`,
    );
  }

  mkdirSync(paths.root, { recursive: true, mode: 0o700 });
  mkdirSync(paths.dataDir, { recursive: true, mode: 0o700 });

  const values = options.values ?? {};
  writeFileSync(paths.configFile, `${JSON.stringify(values, null, 2)}\n`, {
    mode: 0o600,
  });
}

export function removeProfileLayout(
  paths: ProfilePaths,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const profilesRoot = resolveProfilesRoot(env);
  const relative = path.relative(profilesRoot, paths.root);
  if (
    relative !== paths.name ||
    path.isAbsolute(relative) ||
    relative.startsWith("..")
  ) {
    throw new Error(`拒绝删除越界路径: ${paths.root}`);
  }
  rmSync(paths.root, { recursive: true, force: false });
}

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}
