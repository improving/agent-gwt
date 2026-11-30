import { describe, expect } from "vitest";
import test, { withAspect } from "vitest-gwt";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { credentialsEnv, type CursorCredentials, resolveCursorCredentials } from "./credentials.js";
import { CURSOR_API_KEY_ENV } from "./constants.js";

const SECRET = "key_cursor-super-secret";

type Context = {
  home: string;
  hostEnv: NodeJS.ProcessEnv;
  resolved: CursorCredentials;
};

describe("resolveCursorCredentials", () => {
  withAspect(a_temp_home, remove_temp_home);

  test("prefers an API key over an auth file", {
    given: {
      an_auth_file_in_home,
      host_env_with_api_key,
    },
    when: {
      resolving_credentials,
    },
    then: {
      resolves_api_key,
      api_key_is_forwarded_by_name,
    },
  });

  test("resolves an API key when no auth file exists (macOS Keychain login)", {
    given: {
      host_env_with_api_key,
    },
    when: {
      resolving_credentials,
    },
    then: {
      resolves_api_key,
    },
  });

  test("falls back to a readable auth file", {
    given: {
      an_auth_file_in_home,
      empty_host_env,
    },
    when: {
      resolving_credentials,
    },
    then: {
      resolves_auth_file,
      nothing_is_forwarded,
    },
  });

  test("ignores an empty API key", {
    given: {
      an_auth_file_in_home,
      host_env_with_empty_api_key,
    },
    when: {
      resolving_credentials,
    },
    then: {
      resolves_auth_file,
    },
  });

  test("throws with guidance when nothing is configured", {
    given: {
      empty_host_env,
    },
    when: {
      resolving_credentials,
    },
    then: {
      expect_error: error_explains_how_to_authenticate,
    },
  });
});

async function a_temp_home(this: Context) {
  this.home = await mkdtemp(join(tmpdir(), "clanker-cursor-home-"));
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

function host_env_with_api_key(this: Context) {
  this.hostEnv = { [CURSOR_API_KEY_ENV]: SECRET };
}

function host_env_with_empty_api_key(this: Context) {
  this.hostEnv = { [CURSOR_API_KEY_ENV]: "" };
}

function empty_host_env(this: Context) {
  this.hostEnv = {};
}

async function resolving_credentials(this: Context) {
  this.resolved = await resolveCursorCredentials({ env: this.hostEnv, home: this.home });
}

function resolves_api_key(this: Context) {
  expect(this.resolved).toEqual({ kind: "api-key", apiKey: SECRET });
}

function api_key_is_forwarded_by_name(this: Context) {
  expect(credentialsEnv(this.resolved)).toEqual({ [CURSOR_API_KEY_ENV]: SECRET });
}

function resolves_auth_file(this: Context) {
  expect(this.resolved).toEqual({
    kind: "auth-file",
    file: join(this.home, ".config", "cursor", "auth.json"),
  });
}

function nothing_is_forwarded(this: Context) {
  expect(credentialsEnv(this.resolved)).toEqual({});
}

function error_explains_how_to_authenticate(this: Context, error: Error) {
  expect(error.message).toContain("agent login");
  expect(error.message).toContain(CURSOR_API_KEY_ENV);
}
