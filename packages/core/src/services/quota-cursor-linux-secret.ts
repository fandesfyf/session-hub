import { execFileSync } from "node:child_process";

/** Attribute sets Chromium/Electron uses for Cursor on Linux (case-sensitive). */
export const CURSOR_LINUX_SECRET_ATTR_CANDIDATES: ReadonlyArray<
  Readonly<Record<string, string>>
> = [
  { application: "Cursor" },
  { application: "cursor" },
  {
    service: "chrome_libsecret_os_crypt_password_v2",
    application: "Cursor",
  },
  {
    service: "chrome_libsecret_os_crypt_password_v2",
    application: "cursor",
  },
  {
    "xdg:schema": "chrome_libsecret_os_crypt_password_v2",
    application: "Cursor",
  },
  {
    "xdg:schema": "chrome_libsecret_os_crypt_password_v2",
    application: "cursor",
  },
];

export type SecretExecFn = typeof execFileSync;

export interface LinuxSecretLookupDeps {
  execFile?: SecretExecFn;
  platform?: NodeJS.Platform;
}

/** Embedded Python helpers (exported for unit tests — must not log secrets). */
export const PYTHON_OPEN_PLAIN_SESSION_HELPER = `
def _open_plain_session(svc):
    import dbus
    try:
        return svc.OpenSession("plain", b"")[1]
    except Exception:
        return svc.OpenSession("plain", dbus.String(""))[1]
`.trim();

export function secretToolLookupSync(
  attrs: Record<string, string>,
  execFile: SecretExecFn = execFileSync,
): string | undefined {
  try {
    const args = ["lookup"];
    for (const [k, v] of Object.entries(attrs)) {
      args.push(k, v);
    }
    const out = execFile("secret-tool", args, {
      encoding: "utf8",
      timeout: 5000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const trimmed = out.trim();
    return trimmed || undefined;
  } catch {
    return undefined;
  }
}

export const PYTHON_DBUS_LOOKUP_SCRIPT = `
import json, sys
attrs = json.loads(sys.argv[1])
${PYTHON_OPEN_PLAIN_SESSION_HELPER}

def via_dbus(a):
    import dbus
    bus = dbus.SessionBus()
    svc = dbus.Interface(
        bus.get_object("org.freedesktop.secrets", "/org/freedesktop/secrets"),
        "org.freedesktop.Secret.Service",
    )
    session = _open_plain_session(svc)
    search = {str(k): dbus.String(str(v)) for k, v in a.items()}
    paths, _locked = svc.SearchItems(search)
    if not paths:
        return False
    secrets = svc.GetSecrets(paths, session)
    for _path, secret in secrets.items():
        val = secret[2]
        if val:
            sys.stdout.write(bytes(val).decode("utf-8"))
            sys.exit(0)
    return False

try:
    via_dbus(attrs)
except Exception:
    pass
sys.exit(1)
`.trim();

export const PYTHON_LABEL_LOOKUP_SCRIPT = `
import json, sys
labels = set(json.loads(sys.argv[1]))
application = sys.argv[2]
try:
    import dbus
except ImportError:
    sys.exit(1)
${PYTHON_OPEN_PLAIN_SESSION_HELPER}
bus = dbus.SessionBus()
svc = dbus.Interface(
    bus.get_object("org.freedesktop.secrets", "/org/freedesktop/secrets"),
    "org.freedesktop.Secret.Service",
)
session = _open_plain_session(svc)
paths, _ = svc.SearchItems({"application": dbus.String(application)})
if not paths:
    paths, _ = svc.SearchItems({"application": dbus.String(application.swapcase())})
if not paths:
    sys.exit(1)
secrets = svc.GetSecrets(paths, session)
for path, secret in secrets.items():
    attrs, label, _ctype, value, _prop = secret
    if str(label) in labels and value:
        sys.stdout.write(bytes(value).decode("utf-8"))
        sys.exit(0)
sys.exit(1)
`.trim();

/** Best-effort Secret Service read without secret-tool (stdout only, no disk). */
export function pythonLibsecretLookupSync(
  attrs: Record<string, string>,
  execFile: SecretExecFn = execFileSync,
): string | undefined {
  try {
    const out = execFile(
      "python3",
      ["-c", PYTHON_DBUS_LOOKUP_SCRIPT, JSON.stringify(attrs)],
      {
        encoding: "utf8",
        timeout: 8000,
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
    const trimmed = out.trim();
    return trimmed || undefined;
  } catch {
    return undefined;
  }
}

/** Label-based search when attribute lookup misses (Chromium Safe Storage). */
export function pythonSecretServiceLookupByLabels(
  labels: string[],
  application: string,
  execFile: SecretExecFn = execFileSync,
): string | undefined {
  for (const app of [application, application === "Cursor" ? "cursor" : "Cursor"]) {
    try {
      const out = execFile(
        "python3",
        ["-c", PYTHON_LABEL_LOOKUP_SCRIPT, JSON.stringify(labels), app],
        {
          encoding: "utf8",
          timeout: 8000,
          stdio: ["ignore", "pipe", "ignore"],
        },
      );
      const trimmed = out.trim();
      if (trimmed) {
        return trimmed;
      }
    } catch {
      /* try next */
    }
  }
  return undefined;
}

export function linuxSecretPasswordLookup(
  attrs: Record<string, string>,
  deps: LinuxSecretLookupDeps = {},
): string | undefined {
  const execFile = deps.execFile ?? execFileSync;
  const platform = deps.platform ?? process.platform;
  if (platform !== "linux") {
    return undefined;
  }
  return (
    secretToolLookupSync(attrs, execFile) ??
    pythonLibsecretLookupSync(attrs, execFile)
  );
}

export function lookupCursorLinuxSafeStoragePassword(
  deps: LinuxSecretLookupDeps = {},
): string | undefined {
  const execFile = deps.execFile ?? execFileSync;
  const platform = deps.platform ?? process.platform;
  if (platform !== "linux") {
    return undefined;
  }
  for (const attrs of CURSOR_LINUX_SECRET_ATTR_CANDIDATES) {
    const pass = linuxSecretPasswordLookup(attrs, { execFile, platform });
    if (pass) {
      return pass;
    }
  }
  const byLabel = pythonSecretServiceLookupByLabels(
    ["Chromium Safe Storage", "Cursor Safe Storage"],
    "Cursor",
    execFile,
  );
  return byLabel;
}

export function createDefaultLinuxSecretToolLookup(
  deps: LinuxSecretLookupDeps = {},
): (attrs: Record<string, string>) => string | undefined {
  return (attrs) => linuxSecretPasswordLookup(attrs, deps);
}