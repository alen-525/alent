import { existsSync, readFileSync } from "node:fs";
import { errorMessage } from "../utils/errors.ts";
import {
  DEFAULT_PROFILE,
  resolveLegacyConfigPath,
  resolveProfilePaths,
} from "./profiles.ts";

export type ConfigSource = "env" | "file";

export interface ResolvedConfig {
  profile: string;
  filePath: string;
  fileExists: boolean;
  values: Record<string, string>;
  sources: Record<string, ConfigSource>;
}

export interface LoadConfigOptions {
  env?: NodeJS.ProcessEnv;
  configPath?: string;
  profile?: string;
}

const ENV_PREFIX = "ALENT_";
const RESERVED_ENV_KEYS = new Set(["PROFILE", "LOG_LEVEL"]);

export function resolveConfigPath(
  env: NodeJS.ProcessEnv = process.env,
  profile: string = DEFAULT_PROFILE,
): string {
  return resolveProfilePaths(profile, env).configFile;
}

export function loadConfig(options: LoadConfigOptions = {}): ResolvedConfig {
  const env = options.env ?? process.env;
  const profile = options.profile ?? DEFAULT_PROFILE;
  let filePath = options.configPath ?? resolveConfigPath(env, profile);

  if (
    options.configPath === undefined &&
    profile === DEFAULT_PROFILE &&
    !existsSync(filePath)
  ) {
    const legacyPath = resolveLegacyConfigPath(env);
    if (existsSync(legacyPath)) {
      filePath = legacyPath;
    }
  }

  const values: Record<string, string> = {};
  const sources: Record<string, ConfigSource> = {};

  let fileExists = false;
  try {
    const raw = readFileSync(filePath, "utf8");
    fileExists = true;
    valuesFromFile(raw, filePath, values);
    for (const key of Object.keys(values)) {
      sources[key] = "file";
    }
  } catch (error) {
    if (!isMissingFile(error)) {
      throw error;
    }
  }

  for (const [name, value] of Object.entries(env)) {
    if (value === undefined || !name.startsWith(ENV_PREFIX)) {
      continue;
    }

    const envKey = name.slice(ENV_PREFIX.length);
    if (RESERVED_ENV_KEYS.has(envKey)) {
      continue;
    }

    const key = toConfigKey(envKey);
    if (key === "") {
      continue;
    }

    values[key] = value;
    sources[key] = "env";
  }

  return { profile, filePath, fileExists, values, sources };
}

function valuesFromFile(
  raw: string,
  filePath: string,
  values: Record<string, string>,
): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(
      `配置文件不是合法 JSON: ${filePath} (${errorMessage(error)})`,
    );
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`配置文件必须是 JSON 对象: ${filePath}`);
  }

  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value !== "string") {
      throw new Error(`配置项 ${key} 必须是字符串: ${filePath}`);
    }
    values[key] = value;
  }
}

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

function toConfigKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/_([a-z0-9])/g, (_match, char: string) => char.toUpperCase());
}
