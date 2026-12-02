#!/usr/bin/env node
import { Command } from "commander";
import pkg from "../package.json" with { type: "json" };
import { registerCommands } from "./commands/index.ts";

const program = new Command();

program.name("alent").description("个人本地命令行工具").version(pkg.version);

registerCommands(program);

await program.parseAsync(process.argv);
