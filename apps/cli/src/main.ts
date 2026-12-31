#!/usr/bin/env node
import { BASE_URL, CliError } from "./kernel/auth.js";
import { HOTELS_USAGE, hotelsCommand } from "./modules/hotels/commands.js";
import { PLATFORM_USAGE, platformCommand } from "./modules/platform/commands.js";

try {
  const args = process.argv.slice(2);
  if (!(await platformCommand(args)) && !(await hotelsCommand(args))) {
    console.log(`Usage: hostaria <command>\n${PLATFORM_USAGE}\n${HOTELS_USAGE}`);
  }
} catch (error) {
  console.error(error instanceof CliError ? error.message : `Could not connect to ${BASE_URL}`);
  process.exitCode = 1;
}
