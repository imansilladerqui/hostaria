import { createInterface } from "node:readline/promises";
import { CliError } from "./auth.js";

/** Strips what could mess with the terminal: app names are chosen by whoever registers them. */
export const clean = (value: string) => value.replace(/[\p{Cc}\p{Cf}]/gu, "");

export const confirm = async (question: string) => {
  if (!process.stdin.isTTY) throw new CliError("This change has to be confirmed from a terminal");
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await reader.question(`${question} (y/N) `);
  reader.close();
  return answer.trim().toLowerCase() === "y";
};
