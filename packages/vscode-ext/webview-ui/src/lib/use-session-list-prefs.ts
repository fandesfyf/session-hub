import { useCallback, useEffect, useState } from "react";

import {
  readSessionListPrefs,
  SESSION_LIST_PREFS_EVENT,
  writeSessionListPrefs,
  type SessionListPrefs,
} from "./session-list-prefs.js";

export function useSessionListPrefs(): [
  SessionListPrefs,
  (patch: Partial<SessionListPrefs>) => void,
] {
  const [prefs, setPrefs] = useState<SessionListPrefs>(() => readSessionListPrefs());

  useEffect(() => {
    const sync = () => setPrefs(readSessionListPrefs());
    window.addEventListener(SESSION_LIST_PREFS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SESSION_LIST_PREFS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const update = useCallback((patch: Partial<SessionListPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeSessionListPrefs(next);
      return next;
    });
  }, []);

  return [prefs, update];
}