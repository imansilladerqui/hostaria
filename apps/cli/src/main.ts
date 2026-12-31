#!/usr/bin/env node
import { BASE_URL, CliError } from "./kernel/auth.js";
import { PLATFORM_USAGE, platformCommand } from "./modules/platform/commands.js";

try {
  if (!(await platformCommand(process.argv.slice(2)))) {
    console.log(`Usage: hostaria <command>\n${PLATFORM_USAGE}`);
  }
} catch (error) {
  console.error(error instanceof CliError ? error.message : `Could not connect to ${BASE_URL}`);
  process.exitCode = 1;
}
