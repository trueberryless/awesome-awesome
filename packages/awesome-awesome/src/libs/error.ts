export function throwAwesomeError(message: string, hint?: string): never {
  throw new AwesomeError(hint ? `${message} ${hint}` : message);
}

/** An error caused by the list's files or usage, reported without a stack trace. */
export class AwesomeError extends Error {
  override name = "AwesomeError";
}
