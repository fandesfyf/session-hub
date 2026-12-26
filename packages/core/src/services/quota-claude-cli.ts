import { spawn } from "node:child_process";

export async function fetchClaudeUsageViaCli(): Promise<unknown | undefined> {
  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(
        "claude",
        [
          "-p",
          "--input-format",
          "stream-json",
          "--output-format",
          "stream-json",
        ],
        { stdio: ["pipe", "pipe", "pipe"] },
      );
    } catch {
      resolve(undefined);
      return;
    }
    const timer = setTimeout(() => {
      child.kill();
      resolve(undefined);
    }, 12_000);
    let stdout = "";
    child.stdout?.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stdin?.write(
      `${JSON.stringify({
        type: "control_request",
        request: { kind: "get_usage" },
      })}\n`,
    );
    child.on("close", () => {
      clearTimeout(timer);
      for (const line of stdout.split("\n")) {
        if (!line.trim()) {
          continue;
        }
        try {
          const msg = JSON.parse(line) as {
            type?: string;
            response?: unknown;
            result?: unknown;
          };
          if (msg.type === "control_response" || msg.response != null) {
            resolve(msg.response ?? msg.result);
            return;
          }
        } catch {
          /* continue */
        }
      }
      resolve(undefined);
    });
  });
}