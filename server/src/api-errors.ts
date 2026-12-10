export function createErrorPayload(requestId: string, code: string, message: string) {
  return { error: { code, message, requestId } };
}
