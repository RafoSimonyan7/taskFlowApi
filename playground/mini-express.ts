// playground/mini-express.ts
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { HttpError } from "./error.js";
import { sendJson } from "./send-json.js";

// ---------- Types ----------

type Next = (err?: unknown) => void;

type Middleware = (
  req: IncomingMessage,
  res: ServerResponse,
  next: Next,
) => void | Promise<void>;

type ErrorMiddleware = (
  err: unknown,
  req: IncomingMessage,
  res: ServerResponse,
  next: Next,
) => void | Promise<void>;

// ---------- The runner ----------

const stack: Array<Middleware | ErrorMiddleware> = [];

// Two overloads, so TypeScript can type the parameters of an inline function:
// 3 parameters → Middleware, 4 parameters → ErrorMiddleware.
function use(fn: Middleware): void;
function use(fn: ErrorMiddleware): void;
function use(fn: Middleware | ErrorMiddleware): void {
  stack.push(fn);
}

function sendError(res: ServerResponse, err: unknown): void {
  if (err instanceof HttpError) {
    sendJson(res, err.status, { error: { code: err.code, message: err.message } });
    return;
  }
  sendJson(res, 500, {
    error: { code: "INTERNAL_SERVER_ERROR", message: "Internal server error" },
  });
}

function handle(req: IncomingMessage, res: ServerResponse): void {
  let index = 0; // this request's own position in the stack

  const next: Next = (err) => {
    const fn = stack[index++];
    const hasError = err !== undefined;

    // B. End of the chain: nobody answered. Answer here; never throw.
    if (!fn) {
      if (res.headersSent) return; // someone already started a response
      if (hasError) {
        sendError(res, err);
      } else {
        sendJson(res, 404, { error: { code: "NOT_FOUND", message: "Route not found" } });
      }
      return;
    }

    // C. Skip middleware whose kind doesn't match the current state.
    const isErrorMiddleware = fn.length === 4;
    if (hasError !== isErrorMiddleware) {
      next(err);
      return;
    }

    // D + E. Run it; catch sync throws and async rejections.
    try {
      const result = isErrorMiddleware
        ? (fn as ErrorMiddleware)(err, req, res, next)
        : (fn as Middleware)(req, res, next);

      if (result instanceof Promise) {
        result.catch(next);
      }
    } catch (caught) {
      next(caught);
    }
  };

  next(); // start the chain
}

// ---------- The middleware ----------

// 1. Logger: does work, passes on. First, so it sees every response.
use((req, res, next) => {
  const start = performance.now();
  res.on("finish", () => {
    const ms = (performance.now() - start).toFixed(1);
    console.log(`${req.method} ${req.url} ${res.statusCode} ${ms}ms`);
  });
  next();
});

// 2. Health: answers and ends the chain.
use((req, res, next) => {
  if (req.method === "GET" && req.url === "/health") {
    sendJson(res, 200, { status: "ok" });
    return;
  }
  next();
});

// 3. Sync boom: caught by the runner's try/catch.
use((req, _res, next) => {
  if (req.url === "/sync-boom") {
    throw new Error("sync boom");
  }
  next();
});

// 4. Async boom: the error happens after try has finished; caught by .catch(next).
use(async (req, _res, next) => {
  if (req.url === "/async-boom") {
    await sleep(10);
    throw new Error("async boom");
  }
  next();
});

// 5. Forbidden: reports an error with next(err), no throw.
use((req, _res, next) => {
  if (req.url === "/forbidden") {
    next(new HttpError(403, "FORBIDDEN", "You shall not pass"));
    return;
  }
  next();
});

// 6. Hang: neither answers nor calls next. The request waits forever.
use((req, _res, next) => {
  if (req.url === "/hang") {
    return;
  }
  next();
});

// 7. Error middleware: 4 parameters, registered last.
// Declared with its type, because TypeScript can't infer 4 parameters from an inline function here.
const errorHandler: ErrorMiddleware = (err, _req, res, _next) => {
  console.error(err);
  sendError(res, err);
};
use(errorHandler);

// ---------- Server ----------

http.createServer((req, res) => handle(req, res)).listen(3001, () => {
  console.log("mini-express listening on port 3001");
});