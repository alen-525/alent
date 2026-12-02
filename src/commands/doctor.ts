import type { Command } from "commander";
import { loadConfig } from "../config/index.ts";
import { createLogger } from "../core/logger.ts";
import { errorMessage } from "../utils/errors.ts";

export function registerDoctorCommand(program: Command): void {
  program
    .command("doctor")
    .description("显示运行环境与配置的解析结果")
    .action(() => {
      const log = createLogger();

      try {
        const config = loadConfig();
        log.info(`Node: ${process.version}`);
        log.info(`Platform: ${process.platform}/${process.arch}`);
        log.info(
          `Config file: ${config.filePath}${config.fileExists ? "" : " (missing)"}`,
        );

        const keys = Object.keys(config.values).sort();
        if (keys.length === 0) {
          log.info("Config entries: (none)");
          return;
        }

        log.info("Config entries:");
        for (const key of keys) {
          log.info(`  ${key} = ${config.values[key]} (${config.sources[key]})`);
        }
      } catch (error) {
        log.error(`配置读取失败: ${errorMessage(error)}`);
        process.exitCode = 1;
      }
    });
}
