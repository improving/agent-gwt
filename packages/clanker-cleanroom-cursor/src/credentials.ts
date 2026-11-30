import { access } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import { homedir } from "node:os";

import { CURSOR_API_KEY_ENV, defaultHostAuthFile } from "./constants.js";

/**
 * How the Cursor CLI authenticates inside the container. The API key is forwarded
 * to `docker run` by name (never on argv); the auth file is bind-mounted read-only.
 */
export type CursorCredentials =
  | { kind: "api-key"; apiKey: string }
  | { kind: "auth-file"; file: string };

/** Env API key, then a readable host `auth.json` from `agent login`. */
export async function resolveCursorCredentials(
  options: { env?: NodeJS.ProcessEnv; home?: string } = {},
): Promise<CursorCredentials> {
  const env = options.env ?? process.env;
  const home = options.home ?? homedir();

  const apiKey = env[CURSOR_API_KEY_ENV];
  if (apiKey !== undefined && apiKey !== "") {
    return { kind: "api-key", apiKey };
  }

  const file = defaultHostAuthFile(home);
  try {
    await access(file, fsConstants.R_OK);
  } catch {
    throw new Error(
      `Cursor credentials not found at ${file}. Run \`agent login\` on the host first, ` +
        `or set ${CURSOR_API_KEY_ENV} (macOS keeps \`agent login\` in the Keychain).`,
    );
  }

  return { kind: "auth-file", file };
}

/** Secret values for the docker CLI process, keyed by env names forwarded via envPassthrough. */
export function credentialsEnv(credentials: CursorCredentials): Record<string, string> {
  switch (credentials.kind) {
    case "api-key":
      return { [CURSOR_API_KEY_ENV]: credentials.apiKey };
    case "auth-file":
      return {};
  }
}
