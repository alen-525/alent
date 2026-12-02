import type { Command } from "commander";
import { registerDoctorCommand } from "./doctor.ts";

export function registerCommands(program: Command): void {
  registerDoctorCommand(program);
}
