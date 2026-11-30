import { CONTAINER_HOME } from "clanker-cleanroom";

export const CURSOR_IMAGE = "clanker-cleanroom/cursor";
export const CONTAINER_AUTH_PATH = `${CONTAINER_HOME}/.config/cursor/auth.json`;
/** Agent CLI resume store (not the desktop IDE's `~/.config/cursor/chats`). */
export const CONTAINER_SESSION_PATH = `${CONTAINER_HOME}/.cursor/chats`;

/** Cursor API key; the CLI reads it from the environment in place of a login file. */
export const CURSOR_API_KEY_ENV = "CURSOR_API_KEY";

/** Linux hosts persist `agent login` here; macOS uses the Keychain instead. */
export const defaultHostAuthFile = (home: string): string => `${home}/.config/cursor/auth.json`;
