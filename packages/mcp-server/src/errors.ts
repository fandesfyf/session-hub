/** User-facing tool input / resolution failures (not internal bugs). */
export class ToolInputError extends Error {
  readonly details: Record<string, unknown> | undefined;

  constructor(message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = "ToolInputError";
    this.details = details;
  }
}

export function toolErrorPayload(err: ToolInputError): Record<string, unknown> {
  return {
    error: err.message,
    ...err.details,
  };
}