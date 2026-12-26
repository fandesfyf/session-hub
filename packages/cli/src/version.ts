import {
  readNearestPackageVersion,
  SESSION_HUB_CORE_VERSION,
} from "@session-hub/core";

export const CLI_VERSION = readNearestPackageVersion(import.meta.url);

export function printVersionLine(): string {
  return `shub ${CLI_VERSION} (core ${SESSION_HUB_CORE_VERSION})`;
}