let cliJsonMode = false;

export function setCliJsonMode(enabled: boolean): void {
  cliJsonMode = enabled;
}

export function wantsJson(argv: string[]): boolean {
  return argv.includes("--json");
}

export function emit(
  data: unknown,
  json: boolean,
  formatHuman?: (data: unknown) => string,
): void {
  if (json) {
    process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }
  if (formatHuman) {
    process.stdout.write(`${formatHuman(data)}\n`);
    return;
  }
  process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
}

export function fail(message: string, code = 1): never {
  if (cliJsonMode) {
    process.stdout.write(`${JSON.stringify({ ok: false, error: message })}\n`);
  } else {
    process.stderr.write(`shub: ${message}\n`);
  }
  process.exit(code);
}

export function takeFlag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i === -1) {
    return undefined;
  }
  const next = args[i + 1];
  if (next === undefined || next.startsWith("-")) {
    return "";
  }
  args.splice(i, 2);
  return next;
}

export function hasFlag(args: string[], name: string): boolean {
  const i = args.indexOf(name);
  if (i === -1) {
    return false;
  }
  args.splice(i, 1);
  return true;
}

export function takeOptionalNumber(args: string[], name: string): number | undefined {
  const v = takeFlag(args, name);
  if (v === undefined) {
    return undefined;
  }
  if (v === "") {
    fail(`missing value for ${name}`);
  }
  const n = Number.parseInt(v, 10);
  if (Number.isNaN(n)) {
    fail(`invalid number for ${name}: ${v}`);
  }
  return n;
}