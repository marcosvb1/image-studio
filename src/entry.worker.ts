import tanstackEntry from "@tanstack/react-start/server-entry";
import { everyApp } from "@every-app/sdk/server";
import { runJob, type JobMessage } from "./server/jobs";

// everyApp() verifies the identity the Gateway sent before any request reaches
// the app (a request from anywhere else is a 401).
const app = everyApp<Env>(async (request) => tanstackEntry.fetch(request));

export default {
  ...app,
  // Upscaling and background-removal jobs, one message per image.
  async queue(batch: MessageBatch<JobMessage>) {
    for (const message of batch.messages) {
      await runJob(message.body);
      message.ack();
    }
  },
};
