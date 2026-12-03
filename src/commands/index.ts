import type { Command } from "commander";
import { registerDoctorCommand } from "./doctor.ts";
import { registerProfileCommand } from "./profile.ts";
import { registerStartCommand } from "./start.ts";

export function registerCommands(program: Command): void {
  registerDoctorCommand(program);
  registerProfileCommand(program);
  registerStartCommand(program);
}
