import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { AgentAbortError, isAbortError, tryParseAbortedResult } from "./abort-error.js";
import { CONTAINER_HOME, CONTAINER_OUTPUT, CONTAINER_WORKSPACE } from "./base/constants.js";
import { buildDockerRunArgs, runDocker } from "./docker.js";
import { agentRunError } from "./run-error.js";
import { TRAJECTORY_FILE, wrapCommandWithTrajectoryRedirect } from "./trajectory/index.js";
import type {
  AgentBinding,
  AgentRunBindingsOptions,
  AgentRunResult,
  DockerRunner,
  DockerVolumeMount,
} from "./types.js";

export type RunBoundAgentOptions = AgentRunBindingsOptions & {
  uid?: number;
  gid?: number;
  /** Staged `/agent/input` (ro) and `/agent/output` mounts; inserted after workspace. */
  ioVolumes?: readonly DockerVolumeMount[];
  /** Resume a prior CLI session when the binding supports it. */
  sessionId?: string;
};

export async function runBoundAgent(
  binding: AgentBinding,
  options: RunBoundAgentOptions,
  dockerRunner: DockerRunner = runDocker,
): Promise<AgentRunResult> {
  const startedAtMs = Date.now();
  const signal = options.signal;

  const uid = options.uid ?? process.getuid?.() ?? 0;
  const gid = options.gid ?? process.getgid?.() ?? 0;
  const prepared = await binding.prepare({ workspace: options.workspace });

  const volumes: DockerVolumeMount[] = [
    { host: options.workspace, container: CONTAINER_WORKSPACE },
    ...(options.ioVolumes ?? []),
    ...(prepared.volumes ?? []),
  ];

  const outputHost = hostPathForContainer(volumes, CONTAINER_OUTPUT);
  if (outputHost === undefined) {
    throw new Error(
      `runBoundAgent requires an ioVolume mounted at ${CONTAINER_OUTPUT} to capture trajectory`,
    );
  }

  if (isSignalAborted(signal)) {
    throw await abortWithMetrics(binding, outputHost, startedAtMs);
  }

  const containerName = `clanker-${randomUUID()}`;
  const env = prepared.env ?? {};
  const args = buildDockerRunArgs({
    image: options.image,
    uid,
    gid,
    workdir: CONTAINER_WORKSPACE,
    env: { HOME: CONTAINER_HOME },
    envPassthrough: Object.keys(env),
    volumes,
    name: containerName,
    ...(options.runtime !== undefined ? { runtime: options.runtime } : {}),
    command: wrapCommandWithTrajectoryRedirect(
      binding.command({
        prompt: options.prompt,
        ...(options.model !== undefined ? { model: options.model } : {}),
        ...(options.sessionId !== undefined ? { sessionId: options.sessionId } : {}),
      }),
    ),
  });

  let result;
  try {
    result = await dockerRunner(args, {
      env,
      input: options.prompt,
      ...(signal !== undefined ? { signal } : {}),
      containerName,
    });
  } catch (error) {
    if (isAbortError(error) || isSignalAborted(signal)) {
      throw await abortWithMetrics(binding, outputHost, startedAtMs);
    }
    throw error;
  }

  if (isSignalAborted(signal)) {
    throw await abortWithMetrics(binding, outputHost, startedAtMs);
  }

  const trajectory = await readTrajectoryFile(outputHost);

  if (result.exitCode !== 0) {
    throw agentRunError({
      agent: binding.displayName,
      image: options.image,
      result,
      detail: binding.describeFailure?.(trajectory),
    });
  }

  return binding.parseResult(trajectory);
}

async function abortWithMetrics(
  binding: AgentBinding,
  outputHost: string,
  startedAtMs: number,
): Promise<AgentAbortError> {
  const trajectory = await readTrajectoryFile(outputHost);
  return new AgentAbortError(tryParseAbortedResult(binding.parseResult, trajectory, startedAtMs));
}

function isSignalAborted(signal: AbortSignal | undefined): boolean {
  return signal !== undefined && signal.aborted;
}

function hostPathForContainer(
  volumes: readonly DockerVolumeMount[],
  containerPath: string,
): string | undefined {
  return volumes.find((volume) => volume.container === containerPath)?.host;
}

async function readTrajectoryFile(outputHost: string): Promise<string> {
  try {
    return await readFile(join(outputHost, TRAJECTORY_FILE), "utf8");
  } catch (error) {
    if (isNotFound(error)) {
      return "";
    }
    throw error;
  }
}

function isNotFound(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}
