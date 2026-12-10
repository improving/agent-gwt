import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect } from "vitest";
import test from "vitest-gwt";

import { AgentAbortError } from "./abort-error.js";
import { CONTAINER_OUTPUT } from "./base/constants.js";
import { runBoundAgent } from "./run-bound.js";
import { CONTAINER_TRAJECTORY_PATH, TRAJECTORY_FILE } from "./trajectory/index.js";
import type { AgentBinding, AgentRunResult, DockerRunOptions, DockerRunner } from "./types.js";

type Context = {
  binding: AgentBinding;
  dockerRunner: DockerRunner;
  dockerArgs?: string[];
  dockerEnv?: Record<string, string>;
  dockerOptions?: DockerRunOptions;
  outputHost?: string;
  parsedTrajectory?: string;
  result?: Awaited<ReturnType<typeof runBoundAgent>>;
  error?: Error;
  abortError?: AgentAbortError;
  signal?: AbortSignal;
  controller?: AbortController;
};

describe("runBoundAgent", () => {
  test("mounts workspace, redirects trajectory, and returns parseResult from the file", {
    given: {
      stub_binding,
      output_host_dir,
      docker_succeeds_writing_trajectory,
    },
    when: {
      running_bound_agent,
    },
    then: {
      docker_received_workspace_mount,
      docker_command_redirects_to_trajectory,
      parse_result_received_trajectory_file,
      result_from_parse,
      docker_received_container_name,
    },
  });

  test("mounts io volumes after workspace and before credentials", {
    given: {
      stub_binding,
      output_host_dir,
      docker_succeeds_writing_trajectory,
    },
    when: {
      running_bound_agent,
    },
    then: {
      docker_received_io_mounts_in_order,
    },
  });

  test("throws agentRunError when docker exits non-zero", {
    given: {
      stub_binding,
      output_host_dir,
      docker_fails,
    },
    when: {
      running_bound_agent_catching,
    },
    then: {
      error_names_agent,
    },
  });

  test("requires an output volume for trajectory capture", {
    given: {
      stub_binding,
      docker_succeeds_without_writing,
    },
    when: {
      running_bound_agent_without_io_catching,
    },
    then: {
      error_requires_output_volume,
    },
  });

  test("forwards runtime to docker run", {
    given: {
      stub_binding,
      output_host_dir,
      docker_succeeds_writing_trajectory,
    },
    when: {
      running_bound_agent_with_runtime,
    },
    then: {
      docker_received_runtime,
    },
  });

  test("rejects with AgentAbortError and parsed metrics when aborted mid-run", {
    given: {
      stub_binding,
      output_host_dir,
      abort_controller,
      docker_aborts_after_writing_result_trajectory,
    },
    when: {
      running_bound_agent_with_signal_catching,
    },
    then: {
      abort_error_with_parsed_result,
    },
  });

  test("rejects with wall-clock metrics when abort has no result event", {
    given: {
      stub_binding,
      output_host_dir,
      abort_controller,
      docker_aborts_without_trajectory,
    },
    when: {
      running_bound_agent_with_signal_catching,
    },
    then: {
      abort_error_with_fallback_metrics,
    },
  });
});

function stub_binding(this: Context) {
  this.binding = {
    image: "test/image",
    displayName: "TestAgent",
    trajectoryKind: "test",
    adaptEvents: () => [],
    command: ({ prompt }) => ["tool", "--", prompt],
    prepare: async () => ({
      volumes: [{ host: "/tmp/secret", container: "/secret", mode: "ro" }],
      env: { SECRET: "value" },
    }),
    parseResult: (trajectory) => {
      this.parsedTrajectory = trajectory;
      if (trajectory.trim() === "") {
        throw new Error("empty trajectory");
      }
      return {
        durationMs: 42,
        costUsd: 0.01,
        usage: {
          inputTokens: 1,
          outputTokens: 2,
          cacheReadTokens: null,
          cacheWriteTokens: null,
        },
      };
    },
  };
}

async function output_host_dir(this: Context) {
  this.outputHost = await mkdtemp(join(tmpdir(), "clanker-out-"));
}

function docker_succeeds_writing_trajectory(this: Context) {
  this.dockerRunner = async (args, options = {}) => {
    this.dockerArgs = args;
    this.dockerEnv = options.env ?? {};
    this.dockerOptions = options;
    await mkdir(this.outputHost!, { recursive: true });
    await writeFile(
      join(this.outputHost!, TRAJECTORY_FILE),
      `${JSON.stringify({ type: "result", result: "ok" })}\n`,
    );
    return { exitCode: 0, stdout: "", stderr: "" };
  };
}

function docker_succeeds_without_writing(this: Context) {
  this.dockerRunner = async (args, options = {}) => {
    this.dockerArgs = args;
    this.dockerEnv = options.env ?? {};
    this.dockerOptions = options;
    return { exitCode: 0, stdout: "", stderr: "" };
  };
}

function docker_fails(this: Context) {
  this.dockerRunner = async () => ({
    exitCode: 1,
    stdout: "",
    stderr: "boom",
  });
}

function abort_controller(this: Context) {
  this.controller = new AbortController();
  this.signal = this.controller.signal;
}

function docker_aborts_after_writing_result_trajectory(this: Context) {
  this.dockerRunner = async (args, options = {}) => {
    this.dockerArgs = args;
    this.dockerEnv = options.env ?? {};
    this.dockerOptions = options;
    await mkdir(this.outputHost!, { recursive: true });
    await writeFile(
      join(this.outputHost!, TRAJECTORY_FILE),
      `${JSON.stringify({
        type: "result",
        result: "partial",
        duration_ms: 77,
        total_cost_usd: 0.5,
      })}\n`,
    );
    const error = new Error("aborted");
    error.name = "AbortError";
    throw error;
  };
}

function docker_aborts_without_trajectory(this: Context) {
  this.dockerRunner = async (args, options = {}) => {
    this.dockerArgs = args;
    this.dockerEnv = options.env ?? {};
    this.dockerOptions = options;
    const error = new Error("aborted");
    error.name = "AbortError";
    throw error;
  };
}

async function running_bound_agent(this: Context) {
  this.result = await runBoundAgent(
    this.binding,
    {
      workspace: "/tmp/ws",
      prompt: "hi",
      image: "test/image",
      uid: 1,
      gid: 1,
      ioVolumes: [
        { host: "/tmp/in", container: "/agent/input", mode: "ro" },
        { host: this.outputHost!, container: CONTAINER_OUTPUT },
      ],
    },
    this.dockerRunner,
  );
}

async function running_bound_agent_with_runtime(this: Context) {
  this.result = await runBoundAgent(
    this.binding,
    {
      workspace: "/tmp/ws",
      prompt: "hi",
      image: "test/image",
      uid: 1,
      gid: 1,
      runtime: "sysbox-runc",
      ioVolumes: [
        { host: "/tmp/in", container: "/agent/input", mode: "ro" },
        { host: this.outputHost!, container: CONTAINER_OUTPUT },
      ],
    },
    this.dockerRunner,
  );
}

function docker_received_runtime(this: Context) {
  expect(this.dockerArgs).toContain("--runtime");
  expect(this.dockerArgs?.[this.dockerArgs.indexOf("--runtime") + 1]).toBe("sysbox-runc");
}

async function running_bound_agent_with_signal_catching(this: Context) {
  try {
    await runBoundAgent(
      this.binding,
      {
        workspace: "/tmp/ws",
        prompt: "hi",
        image: "test/image",
        uid: 1,
        gid: 1,
        ...(this.signal !== undefined ? { signal: this.signal } : {}),
        ioVolumes: [
          { host: "/tmp/in", container: "/agent/input", mode: "ro" },
          { host: this.outputHost!, container: CONTAINER_OUTPUT },
        ],
      },
      this.dockerRunner,
    );
  } catch (error) {
    this.error = error as Error;
    if (error instanceof AgentAbortError) {
      this.abortError = error;
    }
  }
}

async function running_bound_agent_without_io_catching(this: Context) {
  try {
    await runBoundAgent(
      this.binding,
      { workspace: "/tmp/ws", prompt: "hi", image: "test/image", uid: 1, gid: 1 },
      this.dockerRunner,
    );
  } catch (error) {
    this.error = error as Error;
  }
}

async function running_bound_agent_catching(this: Context) {
  try {
    await running_bound_agent.call(this);
  } catch (error) {
    this.error = error as Error;
  }
}

function docker_received_workspace_mount(this: Context) {
  expect(this.dockerArgs).toContain("/tmp/ws:/workspace");
  expect(this.dockerArgs).toContain("/tmp/secret:/secret:ro");
  expect(this.dockerEnv).toEqual({ SECRET: "value" });
  expect(this.dockerArgs).toContain("SECRET");
}

function docker_command_redirects_to_trajectory(this: Context) {
  expect(this.dockerArgs).toContain("sh");
  expect(this.dockerArgs).toContain("-c");
  expect(this.dockerArgs).toContain(`exec "$@" > ${CONTAINER_TRAJECTORY_PATH}`);
  expect(this.dockerArgs).toContain("tool");
  expect(this.dockerArgs?.at(-1)).toBe("hi");
}

function parse_result_received_trajectory_file(this: Context) {
  expect(this.parsedTrajectory).toContain('"type":"result"');
}

function docker_received_io_mounts_in_order(this: Context) {
  const args = this.dockerArgs ?? [];
  const workspaceIndex = args.indexOf("/tmp/ws:/workspace");
  const inputIndex = args.indexOf("/tmp/in:/agent/input:ro");
  const outputIndex = args.indexOf(`${this.outputHost}:${CONTAINER_OUTPUT}`);
  const secretIndex = args.indexOf("/tmp/secret:/secret:ro");

  expect(workspaceIndex).toBeGreaterThan(-1);
  expect(inputIndex).toBeGreaterThan(workspaceIndex);
  expect(outputIndex).toBeGreaterThan(inputIndex);
  expect(secretIndex).toBeGreaterThan(outputIndex);
}

function result_from_parse(this: Context) {
  expect(this.result).toEqual({
    durationMs: 42,
    costUsd: 0.01,
    usage: {
      inputTokens: 1,
      outputTokens: 2,
      cacheReadTokens: null,
      cacheWriteTokens: null,
    },
  });
}

function error_names_agent(this: Context) {
  expect(this.error?.message).toContain("TestAgent agent exited with code 1");
}

function error_requires_output_volume(this: Context) {
  expect(this.error?.message).toContain(CONTAINER_OUTPUT);
}

function docker_received_container_name(this: Context) {
  const nameIndex = this.dockerArgs?.indexOf("--name") ?? -1;
  expect(nameIndex).toBeGreaterThan(-1);
  const containerName = this.dockerArgs?.[nameIndex + 1];
  expect(containerName).toMatch(/^clanker-/);
  expect(this.dockerOptions?.containerName).toBe(containerName);
  expect(this.dockerArgs?.some((arg) => arg.startsWith("clanker."))).toBe(false);
}

function abort_error_with_parsed_result(this: Context) {
  expect(this.abortError).toBeInstanceOf(AgentAbortError);
  expect(this.abortError?.name).toBe("AbortError");
  expect(this.abortError?.result).toEqual({
    durationMs: 42,
    costUsd: 0.01,
    usage: {
      inputTokens: 1,
      outputTokens: 2,
      cacheReadTokens: null,
      cacheWriteTokens: null,
    },
  } satisfies AgentRunResult);
  expect(this.parsedTrajectory).toContain('"type":"result"');
  expect(this.dockerOptions?.signal).toBe(this.signal);
}

function abort_error_with_fallback_metrics(this: Context) {
  expect(this.abortError).toBeInstanceOf(AgentAbortError);
  expect(this.abortError?.result.costUsd).toBeNull();
  expect(this.abortError?.result.usage).toEqual({
    inputTokens: null,
    outputTokens: null,
    cacheReadTokens: null,
    cacheWriteTokens: null,
  });
  expect(this.abortError?.result.durationMs).toBeGreaterThanOrEqual(0);
}
