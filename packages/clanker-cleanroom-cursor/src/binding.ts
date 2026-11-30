import {
  asRecord,
  parseAgentJsonOutput,
  readTokenCount,
  type AgentBinding,
  type AgentRunResult,
  type DockerVolumeMount,
} from "clanker-cleanroom";

import { CONTAINER_AUTH_PATH, CONTAINER_SESSION_PATH, CURSOR_IMAGE } from "./constants.js";
import { credentialsEnv, resolveCursorCredentials } from "./credentials.js";
import { adaptCursorEvents } from "./trajectory.js";

export const cursorBinding: AgentBinding = {
  image: CURSOR_IMAGE,
  displayName: "Cursor",
  trajectoryKind: "cursor",
  adaptEvents: adaptCursorEvents,
  sessionDataPath: CONTAINER_SESSION_PATH,
  command: ({ prompt, model, sessionId }) => {
    const agentArgs = ["agent", "-p", "--force", "--output-format", "stream-json"];
    if (sessionId !== undefined && sessionId !== "") {
      agentArgs.push("--resume", sessionId);
    }
    if (model !== undefined && model !== "") {
      agentArgs.push("--model", model);
    }
    agentArgs.push("--", prompt);
    return agentArgs;
  },
  prepare: async () => {
    const credentials = await resolveCursorCredentials();
    const volumes: DockerVolumeMount[] = [];
    if (credentials.kind === "auth-file") {
      volumes.push({ host: credentials.file, container: CONTAINER_AUTH_PATH, mode: "ro" });
    }
    return {
      volumes,
      env: credentialsEnv(credentials),
    };
  },
  parseResult: parseCursorResult,
};

function parseCursorResult(trajectory: string): AgentRunResult {
  const parsed = parseAgentJsonOutput(trajectory);
  const record = asRecord(parsed);
  const usage = asRecord(record?.usage);

  return {
    durationMs: readTokenCount(record?.duration_ms),
    costUsd: null,
    usage: {
      inputTokens: readTokenCount(usage?.inputTokens),
      outputTokens: readTokenCount(usage?.outputTokens),
      cacheReadTokens: readTokenCount(usage?.cacheReadTokens),
      cacheWriteTokens: readTokenCount(usage?.cacheWriteTokens),
    },
  };
}
