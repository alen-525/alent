import type { Command } from "commander";
import { loadConfig } from "../config/index.ts";
import {
  DEFAULT_PROFILE,
  profileExists,
  resolveProfilePaths,
  resolveProfileSelection,
  resolveReservedProfileNames,
} from "../config/profiles.ts";
import { createLogger } from "../core/logger.ts";
import { errorMessage } from "../utils/errors.ts";

export function registerStartCommand(program: Command): void {
  program
    .arguments("[profile] [args...]")
    .allowUnknownOption()
    .usage("[options] [profile]")
    .action((cliProfile: string | undefined, args: string[]) => {
      const log = createLogger();

      try {
        if (args.length > 0) {
          throw new Error("alent 不接受额外参数；启动交互界面后再操作。");
        }

        const reserved = resolveReservedProfileNames(
          program.commands.map((command) => command.name()),
        );
        const selection = resolveProfileSelection(
          cliProfile,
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

        log.info(`Profile: ${selection.name} (${selection.source})`);
        log.info(`Config: ${config.filePath}${legacy}`);
        log.info(`Data: ${paths.dataDir}`);
        log.info(`Working dir: ${process.cwd()} (启动目录)`);
        log.info(
          "启动器尚未接入：已解析 profile；M2 在此进入交互界面，alent 不转发参数。",
        );
      } catch (error) {
        log.error(errorMessage(error));
        process.exitCode = 1;
      }
    });
}
