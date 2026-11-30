# @clanker-cleanroom/cursor

Cursor CLI binding and Docker image for [`clanker-cleanroom`](../clanker-cleanroom).

## Install

```bash
pnpm add -D clanker-cleanroom @clanker-cleanroom/cursor
```

## Usage

```ts
import "@clanker-cleanroom/cursor/register";
import { Agent, buildImages } from "clanker-cleanroom";
import { DOCKER_DIR as cursorDocker, cursorAgent } from "@clanker-cleanroom/cursor";

await buildImages();
await buildImages({ dir: cursorDocker });

await new Agent("cursor").run({ workspace, prompt, model: "auto" });
// or without registration:
await cursorAgent.run({ workspace, prompt, model: "auto" });
```

## Prerequisites

Set `CURSOR_API_KEY` **or** run `agent login` on the host so `~/.config/cursor/auth.json` exists (checked in that order). The key is forwarded to the container by name, never on the `docker run` command line. macOS keeps `agent login` in the Keychain and writes no file — set `CURSOR_API_KEY` on a Mac. Either way the agent can read its own credential from inside the container, so prefer a revocable key.

## Exports

| Export | Role |
| --- | --- |
| `cursorBinding` | Command, prepare, parseResult, adaptEvents |
| `cursorAgent` | `Agent.fromBinding(cursorBinding)` |
| `resolveCursorCredentials` / `credentialsEnv` | Host credential resolution |
| `CURSOR_IMAGE` / `CONTAINER_AUTH_PATH` / `CURSOR_API_KEY_ENV` | Image tag, auth mount path, and API key env name |
| `adaptCursorEvents` | Trajectory adapter |
| `DOCKER_DIR` / `PACKAGE_ROOT` | Dockerfile folder for `buildImages({ dir })` |
| `@clanker-cleanroom/cursor/register` | Side-effect: `registerBinding("cursor", cursorBinding)` |
