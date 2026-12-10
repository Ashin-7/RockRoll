
export function dataResponse(data: unknown, status = 200): Response {
  return Response.json({ data }, { status });
}

export function errorResponse(status: number, code: string, message = 'API error'): Response {
  return Response.json({ error: { code, message } }, { status });
}
