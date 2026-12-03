import type { Command } from "commander";
import { loadConfig } from "../config/index.ts";
import {
  DEFAULT_PROFILE,
  profileExists,
  resolveProfilePaths,
  resolveProfileSelection,
  resolveReservedProfileNames,
} from "../config/profiles.ts";
import { formatConfigEntries } from "../core/format.ts";
import { createLogger } from "../core/logger.ts";
import { errorMessage } from "../utils/errors.ts";

export function registerDoctorCommand(program: Command): void {
  program
    .command("doctor")
    .description("显示运行环境与配置的解析结果")
    .option("--profile <name>", "指定要检查的 profile")
    .action((options: { profile?: string }) => {
      const log = createLogger();

      try {
        const reserved = resolveReservedProfileNames(
          program.commands.map((command) => command.name()),
        );
        const selection = resolveProfileSelection(
          options.profile,
          process.env,
          reserved,
        );
        const paths = resolveProfilePaths(selection.name);

        if (selection.name !== DEFAULT_PROFILE && !profileExists(paths)) {
          throw new Error(
            `profile "${selection.name}" 不存在: ${paths.root}。先运行 alent profile create ${selection.name}。`,
          );
        }

        const config = loadConfig({ profile: selection.name });
        const legacy = config.filePath === paths.configFile ? "" : " (legacy)";
        const missing = config.fileExists ? "" : " (missing)";

        log.info(`Profile: ${selection.name} (${selection.source})`);
        log.info(`Node: ${process.version}`);
        log.info(`Platform: ${process.platform}/${process.arch}`);
        log.info(`Config file: ${config.filePath}${legacy}${missing}`);

        const lines = formatConfigEntries(config.values, config.sources);
        if (lines.length === 0) {
          log.info("Config entries: (none)");
          return;
        }

        log.info("Config entries:");
        for (const line of lines) {
          log.info(line);
        }
      } catch (error) {
        log.error(errorMessage(error));
        process.exitCode = 1;
      }
    });
}
