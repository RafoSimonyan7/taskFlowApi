import { createApp } from "./app.js";
import { env } from "./config/env.js";

const server = createApp().listen(env.PORT, () => {
  console.log(`Server listening on port ${env.PORT}`);
});
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
