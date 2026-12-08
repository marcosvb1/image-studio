import { createServerFn } from "@tanstack/react-start";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import * as generations from "@/server/generations";
import * as jobs from "@/server/jobs";
import { processingReady } from "@/server/processing";
import { memberMiddleware } from "./session";

export const getGenerations = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(({ context }) => generations.listGenerations(context.user.id));

export const generateImage = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => generations.generateInput.parse(data))
  .handler(({ data, context }) => generations.generate(context.user.id, data));

export const getJobs = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => jobs.listJobsInput.parse(data))
  .handler(async ({ data, context }) => ({
    ready: await processingReady(),
    jobs: await jobs.listJobs(context.user.id, data.kind),
  }));

export const startJobs = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => jobs.startJobsInput.parse(data))
  .handler(async ({ data, context }) => {
    if (!(await processingReady())) {
      throw new Error("The image service isn't set up.");
    }
    return jobs.startJobs(context.user.id, data);
  });
