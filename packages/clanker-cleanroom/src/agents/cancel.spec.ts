import { describe, expect } from "vitest";
import test from "vitest-gwt";

import { forceRemoveContainer, type DockerCli } from "./cancel.js";

type Context = {
  dockerCli: DockerCli;
  calls: string[][];
};

describe("forceRemoveContainer", () => {
  test("force-removes the named container", {
    given: {
      stub_docker,
    },
    when: {
      removing_container,
    },
    then: {
      issued_rm_force,
    },
  });
});

function stub_docker(this: Context) {
  this.calls = [];
  this.dockerCli = async (args) => {
    this.calls.push(args);
    return { exitCode: 0, stdout: "", stderr: "" };
  };
}

async function removing_container(this: Context) {
  await forceRemoveContainer("leaf", this.dockerCli);
}

function issued_rm_force(this: Context) {
  expect(this.calls).toEqual([["rm", "-f", "leaf"]]);
}
