export function requestErrorMessage(error: unknown): string {
  const status = error instanceof Error ? /^HTTP (\d+)$/.exec(error.message)?.[1] : undefined;
  if (status === "429") return "Too many requests. Wait a moment, then try again.";
  if (status && Number(status) >= 500) return "The backend could not complete the request. Try again shortly.";
  if (status) return "The backend rejected the request. Check the inputs and try again.";
  return "Could not reach the backend. Check that it is running, then try again.";
}
