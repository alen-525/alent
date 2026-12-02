import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export type ConfigSource = "env" | "file";

export interface ResolvedConfig {
  filePath: string;
  fileExists: boolean;
  values: Record<string, string>;
  sources: Record<string, ConfigSource>;
}

export interface LoadConfigOptions {
  env?: NodeJS.ProcessEnv;
  configPath?: string;
}

const ENV_PREFIX = "ALENT_";

export function resolveConfigPath(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const configHome =
    env.XDG_CONFIG_HOME?.trim() || path.join(os.homedir(), ".config");
  return path.join(configHome, "alent", "config.json");
}

export function loadConfig(options: LoadConfigOptions = {}): ResolvedConfig {
  const env = options.env ?? process.env;
  const filePath = options.configPath ?? resolveConfigPath(env);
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

    const key = toConfigKey(name.slice(ENV_PREFIX.length));
    if (key === "") {
      continue;
    }

    values[key] = value;
    sources[key] = "env";
  }

  return { filePath, fileExists, values, sources };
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
