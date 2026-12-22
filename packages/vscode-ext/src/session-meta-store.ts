import type * as vscode from "vscode";
import type { SessionId } from "@session-hub/core";

export interface SessionMetaFlags {
  pinned?: boolean;
  hidden?: boolean;
}

const STORAGE_KEY = "sessionHub.sessionMeta";

export class SessionMetaStore {
  constructor(private readonly workspaceState: vscode.Memento) {}

  get(sessionId: SessionId): SessionMetaFlags {
    const all = this.workspaceState.get<Record<string, SessionMetaFlags>>(
      STORAGE_KEY,
      {},
    );
    return all[sessionId] ?? {};
  }

  async patch(sessionId: SessionId, patch: SessionMetaFlags): Promise<void> {
    const all = {
      ...this.workspaceState.get<Record<string, SessionMetaFlags>>(
        STORAGE_KEY,
        {},
      ),
    };
    all[sessionId] = { ...all[sessionId], ...patch };
    await this.workspaceState.update(STORAGE_KEY, all);
  }
}