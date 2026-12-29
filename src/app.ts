import express, { Router, type Express, type NextFunction, type RequestHandler } from "express";
import { errorHandler, notFound } from "./middleware/error-handler.js";
import { ForbiddenError, NotFoundError } from "./lib/errors.js";
import { env } from "./config/env.js";

export const createApp = () => {
  const app = express();

  app.use(express.json({ limit: "100kb" }));

  // Admin router: its middleware only runs for /admin/* requests
  const adminRouter = express.Router();

  const requireAdminKey: RequestHandler = (req, _res, next) => {
    if (req.headers["x-admin-key"] !== env.ADMIN_KEY) {
      throw new ForbiddenError("Invalid admin key");
    }
    next();
  };

  adminRouter.use(requireAdminKey);
  adminRouter.get("/ping", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Routes
  app.use("/admin", adminRouter);

  app.get("/boom", async () => {
    throw new NotFoundError();
  });

  app.post("/echo", (req, res) => {
    res.json(req.body);
  });

  // Always last, in this order
  app.use(notFound);
  app.use(errorHandler);

  return app;
};