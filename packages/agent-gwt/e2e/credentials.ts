import { existsSync } from "node:fs";
import { homedir } from "node:os";

import {
  CLAUDE_API_KEY_ENV,
  CLAUDE_OAUTH_TOKEN_ENV,
  defaultClaudeHostCredentialsFile,
} from "@clanker-cleanroom/claude";
import { CURSOR_API_KEY_ENV, defaultHostAuthFile } from "@clanker-cleanroom/cursor";

/** Same sources as resolveClaudeCredentials(), as a sync yes/no for skip decisions. */
export function hasClaudeCredential(env: NodeJS.ProcessEnv = process.env): boolean {
  const token = env[CLAUDE_OAUTH_TOKEN_ENV];
  const apiKey = env[CLAUDE_API_KEY_ENV];

  return (
    (token !== undefined && token !== "") ||
    (apiKey !== undefined && apiKey !== "") ||
    existsSync(defaultClaudeHostCredentialsFile(homedir()))
  );
}

/** Same sources as resolveCursorCredentials(), as a sync yes/no for skip decisions. */
export function hasCursorCredential(env: NodeJS.ProcessEnv = process.env): boolean {
  const apiKey = env[CURSOR_API_KEY_ENV];

  return (apiKey !== undefined && apiKey !== "") || existsSync(defaultHostAuthFile(homedir()));
}
