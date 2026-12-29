import type { OutgoingHttpHeaders, ServerResponse } from "node:http";

export function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders?: OutgoingHttpHeaders,
) {
  const jsonBody = JSON.stringify(body);

  res
    .writeHead(status, {
      "Content-Type": "application/json",
      "Content-Length": Buffer.byteLength(jsonBody),
      ...extraHeaders,
    })
    .end(jsonBody);
}
