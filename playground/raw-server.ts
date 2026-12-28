import http, {
  IncomingMessage,
  ServerResponse,
  type OutgoingHttpHeaders,
} from "node:http";
import { HttpError } from "./error.js";
import type { Socket } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

type Handler = (
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
) => void | Promise<void>;

let nextId = 1;
const socketIds = new WeakMap<Socket, number>();

function readJsonBody(
  req: IncomingMessage,
  limitBytes: number,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const contentTypeHeader = (req.headers["content-type"] ?? "").toLowerCase();
    if (!contentTypeHeader.startsWith("application/json")) {
      reject(
        new HttpError(
          415,
          "UNSUPPORTED_MEDIA_TYPE",
          "Content-Type must be application/json",
        ),
      );
      return;
    }

    const chunks: Buffer[] = [];
    let received = 0;

    const onData = (chunk: Buffer) => {
      received += chunk.length;

      if (received > limitBytes) {
        req.off("data", onData);
        req.off("end", onEnd);
        req.pause();
        reject(
          new HttpError(
            413,
            "PAYLOAD_TOO_LARGE",
            `Request body exceeds ${limitBytes} bytes`,
          ),
        );

        return;
      }

      chunks.push(chunk);
    };

    const onEnd = () => {
      const body = Buffer.concat(chunks).toString("utf8");
      if (body === "") {
        reject(new HttpError(400, "EMPTY_BODY", "Request body is empty"));
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(new HttpError(400, "INVALID_JSON", "Request body is not json"));
        return;
      }
    };

    req.on("data", onData);
    req.on("end", onEnd);
    req.on("error", reject);
  });
}

function sendJson(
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

const health: Handler = (
  _req: IncomingMessage,
  res: ServerResponse,
  _url: URL,
) => {
  sendJson(res, 200, { status: "ok" });
};

const echo: Handler = async (
  req: IncomingMessage,
  res: ServerResponse,
  _url: URL,
) => {
  const body = await readJsonBody(req, 1_000_000);
  sendJson(res, 200, { received: body });
};

const block: Handler = (
  _req: IncomingMessage,
  res: ServerResponse,
  url: URL,
) => {
  const ms: number = Number(url.searchParams.get("ms")) || 5000;
  const end = Date.now() + ms;
  while (Date.now() < end) {}
  sendJson(res, 200, { blockedMs: ms });
};

const wait: Handler = async (
  _req: IncomingMessage,
  res: ServerResponse,
  url: URL,
) => {
  const ms = Number(url.searchParams.get("ms") ?? 5000);
  await sleep(ms); // hands the thread back to the event loop
  sendJson(res, 200, { waitedMs: ms });
};

const routes: Record<string, Partial<Record<string, Handler>>> = {
  "/health": { GET: health },
  "/echo": { POST: echo },
  "/block": { GET: block },
  "/wait": { GET: wait },
};


const server = http.createServer(
  async (req: IncomingMessage, res: ServerResponse) => {
    try {
      const start = performance.now();

      res.on("finish", () => {
        const durationMs = (performance.now() - start).toFixed(1);
        console.log(
          `${req.method} ${req.url} ${res.statusCode} ${durationMs}ms socket=${socketIds.get(req.socket)}`,
        );
      });

      const url = new URL(req.url ?? "/", "http://localhost");

      const route = routes[url.pathname];

      if (!route) {
        return sendJson(res, 404, {
          error: {
            code: "NOT_FOUND",
            message: "Route not found",
          },
        });
      }

      const handler = route[req.method ?? ""];

      if (!handler) {
        const allowedMethods: string = Object.keys(route).join(", ");

        return sendJson(
          res,
          405,
          {
            error: {
              code: "METHOD_NOT_ALLOWED",
              message: "Method not allowed",
            },
          },
          { Allow: allowedMethods },
        );
      }

      await handler(req, res, url);
    } catch (error) {
      if (error instanceof HttpError) {
        const headers =
          error.status === 413 ? { Connection: "close" } : undefined;
        sendJson(
          res,
          error.status,
          { error: { code: error.code, message: error.message } },
          headers,
        );
        return;
      }
      return sendJson(res, 500, {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
        },
      });
    }
  },
);
/* A load balancer keeps its connection to my server open for 60 seconds when idle.
If my server closes it after 5 seconds, the load balancer doesn't know and sends the next user's request into a closed connection, so that user gets a 502.
So my server's idle timeout must be longer than the load balancer's (65 seconds), and headersTimeout slightly longer than that.
*/
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

server.on("connection", (socket) => {
  const id = nextId++;
  socketIds.set(socket, id);
  const openedAt = performance.now();
  socket.on("close", () => {
    console.log(
      `socket=${id} closed after ${((performance.now() - openedAt) / 1000).toFixed(1)}s`,
    );
  });
});


server.listen(3000, () => {
  console.log("server is listening on port 3000");
});
