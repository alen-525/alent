import type { Command } from "commander";
import { loadConfig } from "../config/index.ts";
import {
  assertValidProfileName,
  createProfileLayout,
  DEFAULT_PROFILE,
  listProfileNames,
  profileConfigExists,
  profileExists,
  removeProfileLayout,
  resolveProfilePaths,
  resolveReservedProfileNames,
} from "../config/profiles.ts";
import { formatConfigEntries } from "../core/format.ts";
import { createLogger } from "../core/logger.ts";
import { errorMessage } from "../utils/errors.ts";

interface CreateOptions {
  from?: string;
}

interface RemoveOptions {
  force?: boolean;
}

export function registerProfileCommand(program: Command): void {
  const profile = program
    .command("profile")
    .description("管理 profile（创建、列表、查看、删除）");

  const reserved = (): string[] =>
    resolveReservedProfileNames(
      program.commands.map((command) => command.name()),
    );

  profile
    .command("create <name>")
    .description("创建 profile")
    .option("--from <name>", "复制已有 profile 的配置")
    .action((name: string, options: CreateOptions) => {
      const log = createLogger();

      try {
        assertValidProfileName(name, reserved());
        const paths = resolveProfilePaths(name);
        if (profileExists(paths)) {
          throw new Error(
            `profile "${name}" 已存在: ${paths.root}。使用 alent profile list 查看。`,
          );
        }

        let values: Record<string, string> | undefined;
        if (options.from !== undefined) {
          assertValidProfileName(options.from, reserved());
          const fromPaths = resolveProfilePaths(options.from);
          if (!profileExists(fromPaths)) {
            throw new Error(
              `源 profile "${options.from}" 不存在: ${fromPaths.root}。`,
            );
          }
          values = loadConfig({ profile: options.from }).values;
        }

        createProfileLayout(paths, { values });
        log.info(`已创建 profile: ${name}`);
        log.info(`  配置: ${paths.configFile}`);
        log.info(`  数据: ${paths.dataDir}`);
        log.info(`下一步: alent ${name}`);
      } catch (error) {
        log.error(errorMessage(error));
        process.exitCode = 1;
      }
    });

  profile
    .command("list")
    .description("列出所有 profile")
    .action(() => {
      const log = createLogger();

      try {
        const names = listProfileNames(process.env, reserved());
        const width = Math.max(4, ...names.map((name) => name.length));
        log.info(`${"NAME".padEnd(width)}  CONFIG`);
        for (const name of names) {
          const paths = resolveProfilePaths(name);
          const suffix = profileConfigExists(paths) ? "" : " (missing)";
          log.info(`${name.padEnd(width)}  ${paths.configFile}${suffix}`);
        }
      } catch (error) {
        log.error(errorMessage(error));
        process.exitCode = 1;
      }
    });

  profile
    .command("show <name>")
    .description("查看 profile 详情")
    .action((name: string) => {
      const log = createLogger();

      try {
        assertValidProfileName(name, reserved());
        const paths = resolveProfilePaths(name);
        if (name !== DEFAULT_PROFILE && !profileExists(paths)) {
          throw new Error(
            `profile "${name}" 不存在: ${paths.root}。先运行 alent profile create ${name}。`,
          );
        }

        const config = loadConfig({ profile: name });
        const legacy = config.filePath === paths.configFile ? "" : " (legacy)";
        log.info(`Profile: ${name}`);
        log.info(`Config: ${config.filePath}${legacy}`);
        log.info(`Data: ${paths.dataDir}`);

        if (!config.fileExists) {
          log.info("Config entries: (none)");
          return;
        }

        log.info("Config entries:");
        for (const line of formatConfigEntries(config.values, config.sources)) {
          log.info(line);
        }
      } catch (error) {
        log.error(errorMessage(error));
        process.exitCode = 1;
      }
    });

  profile
    .command("remove <name>")
    .description("删除 profile（需要 --force）")
    .option("--force", "确认删除，连同 data 目录")
    .action((name: string, options: RemoveOptions) => {
      const log = createLogger();

      try {
        assertValidProfileName(name, reserved());
        const paths = resolveProfilePaths(name);
        if (!profileExists(paths)) {
          throw new Error(`profile "${name}" 不存在: ${paths.root}。`);
        }
        if (options.force !== true) {
          throw new Error(
            `删除 profile "${name}" 会同时删除 ${paths.dataDir}；确认请加 --force。`,
          );
        }

        removeProfileLayout(paths);
        log.info(`已删除 profile: ${name}`);
      } catch (error) {
        log.error(errorMessage(error));
        process.exitCode = 1;
      }
    });
}
