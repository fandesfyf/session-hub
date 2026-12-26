import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

export interface CodexAppServerDeps {
  spawnCodex?: (args: string[]) => ReturnType<typeof spawn>;
  timeoutMs?: number;
}

function defaultSpawn(args: string[]) {
  return spawn("codex", args, {
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env },
  });
}

type JsonRpcLine = {
  id?: number | string;
  method?: string;
  result?: unknown;
  error?: { message?: string };
};

export async function fetchCodexRateLimitsViaAppServer(
  deps: CodexAppServerDeps = {},
): Promise<unknown | undefined> {
  const spawnFn = deps.spawnCodex ?? defaultSpawn;
  const timeoutMs = deps.timeoutMs ?? 4_000;

  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawnFn(["app-server"]);
    } catch {
      resolve(undefined);
      return;
    }

    const finish = (value: unknown | undefined) => {
      clearTimeout(timer);
      rl.close();
      child.kill();
      resolve(value);
    };

    child.on("error", () => finish(undefined));

    if (!child.stdin || !child.stdout) {
      finish(undefined);
      return;
    }

    const rl = createInterface({ input: child.stdout });
    const pending = new Map<
      number,
      { resolve: (v: unknown) => void; reject: (e: Error) => void }
    >();
    let nextId = 1;

    const send = (msg: Record<string, unknown>) => {
      child.stdin!.write(`${JSON.stringify(msg)}\n`);
    };

    const waitFor = (id: number): Promise<unknown> =>
      new Promise((res, rej) => {
        pending.set(id, { resolve: res, reject: rej });
      });

    const timer = setTimeout(() => finish(undefined), timeoutMs);

    rl.on("line", (line) => {
      let msg: JsonRpcLine;
      try {
        msg = JSON.parse(line) as JsonRpcLine;
      } catch {
        return;
      }
      if (msg.method === "initialized") {
        return;
      }
      if (msg.id != null && pending.has(Number(msg.id))) {
        const waiter = pending.get(Number(msg.id))!;
        pending.delete(Number(msg.id));
        if (msg.error) {
          waiter.reject(new Error(msg.error.message ?? "rpc error"));
        } else {
          waiter.resolve(msg.result);
        }
      }
    });

    void (async () => {
      try {
        const initId = nextId++;
        send({ jsonrpc: "2.0", id: initId, method: "initialize", params: {} });
        await waitFor(initId);
        send({ jsonrpc: "2.0", method: "initialized", params: {} });

        const readId = nextId++;
        send({
          jsonrpc: "2.0",
          id: readId,
          method: "account/rateLimits/read",
          params: {},
        });
        const result = await waitFor(readId);
        finish(result);
      } catch {
        finish(undefined);
      }
    })();
  });
}