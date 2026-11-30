import { afterEach, describe, expect, vi } from "vitest";
import test, { withAspect } from "vitest-gwt";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  CONTAINER_OUTPUT,
  runBoundAgent,
  type AgentPrepareResult,
  type DockerRunOptions,
} from "clanker-cleanroom";

import { cursorBinding } from "./binding.js";
import { CONTAINER_AUTH_PATH, CURSOR_API_KEY_ENV } from "./constants.js";

const SECRET = "key_cursor-super-secret";

type Context = {
  home: string;
  prepared: AgentPrepareResult;
  dockerArgs: string[];
  dockerOptions: DockerRunOptions | undefined;
};

describe("cursorBinding.prepare", () => {
  withAspect(a_temp_home, remove_temp_home);

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  test("forwards CURSOR_API_KEY by name and mounts nothing", {
    given: {
      host_env_with_api_key,
    },
    when: {
      preparing,
    },
    then: {
      api_key_forwarded_without_mounts,
    },
  });

  test("hands the API key to the docker CLI by name, never on argv", {
    given: {
      host_env_with_api_key,
    },
    when: {
      running_the_bound_agent,
    },
    then: {
      api_key_passed_through_docker_env,
    },
  });

  test("mounts the host auth file read-only when no API key is set", {
    given: {
      an_auth_file_in_home,
      no_api_key,
    },
    when: {
      preparing,
    },
    then: {
      auth_file_mounted,
    },
  });
});

async function a_temp_home(this: Context) {
  this.home = await mkdtemp(join(tmpdir(), "clanker-cursor-home-"));
  vi.stubEnv("HOME", this.home);
}

async function remove_temp_home(this: Context) {
  if (this.home === undefined || this.home === "") {
    return;
  }

  await rm(this.home, { recursive: true, force: true });
}

async function an_auth_file_in_home(this: Context) {
  await mkdir(join(this.home, ".config", "cursor"), { recursive: true });
  await writeFile(join(this.home, ".config", "cursor", "auth.json"), "{}\n");
}

function host_env_with_api_key() {
  vi.stubEnv(CURSOR_API_KEY_ENV, SECRET);
}

function no_api_key() {
  vi.stubEnv(CURSOR_API_KEY_ENV, "");
}

async function preparing(this: Context) {
  this.prepared = await cursorBinding.prepare({ workspace: join(this.home, "ws") });
}

async function running_the_bound_agent(this: Context) {
  const workspace = join(this.home, "ws");
  const output = join(this.home, "out");
  await mkdir(workspace, { recursive: true });
  await mkdir(output, { recursive: true });

  await expect(
    runBoundAgent(
      cursorBinding,
      {
        workspace,
        prompt: "Create a README",
        image: "clanker-cleanroom/cursor",
        ioVolumes: [{ host: output, container: CONTAINER_OUTPUT }],
      },
      async (args, options) => {
        this.dockerArgs = args;
        this.dockerOptions = options;
        throw new Error("stop after capturing docker invocation");
      },
    ),
  ).rejects.toThrow("stop after capturing docker invocation");
}

function api_key_passed_through_docker_env(this: Context) {
  const envFlags = this.dockerArgs.flatMap((arg, i) =>
    this.dockerArgs[i - 1] === "-e" ? [arg] : [],
  );
  expect(envFlags).toContain(CURSOR_API_KEY_ENV);
  expect(this.dockerArgs.join(" ")).not.toContain(SECRET);
  expect(this.dockerArgs).not.toContain(CONTAINER_AUTH_PATH);
  expect(this.dockerOptions?.env).toEqual({ [CURSOR_API_KEY_ENV]: SECRET });
}

function api_key_forwarded_without_mounts(this: Context) {
  expect(this.prepared).toEqual({
    volumes: [],
    env: { [CURSOR_API_KEY_ENV]: SECRET },
  });
}

function auth_file_mounted(this: Context) {
  expect(this.prepared.volumes).toEqual([
    {
      host: join(this.home, ".config", "cursor", "auth.json"),
      container: CONTAINER_AUTH_PATH,
      mode: "ro",
    },
  ]);
  expect(this.prepared.env ?? {}).toEqual({});
}
