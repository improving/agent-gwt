import { spawn } from "node:child_process";

export type DockerCliResult = {
  exitCode: number | null;
  stdout: string;
  stderr: string;
};

export type DockerCli = (args: string[]) => Promise<DockerCliResult>;

const defaultDockerCli: DockerCli = (args) =>
  new Promise((resolve, reject) => {
    const child = spawn("docker", args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });
    child.on("error", (error: Error) => {
      reject(error);
    });
    child.on("close", (exitCode: number | null) => {
      resolve({ exitCode, stdout, stderr });
    });
  });

/** Force-remove a named container (`docker rm -f`). */
export async function forceRemoveContainer(
  name: string,
  dockerCli: DockerCli = defaultDockerCli,
): Promise<void> {
  await dockerCli(["rm", "-f", name]);
}
