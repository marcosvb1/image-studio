import { createServerFn } from "@tanstack/react-start";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import { z } from "zod";
import * as projects from "@/server/projects";
import { memberMiddleware } from "./session";

const refused = (error: unknown): never => {
  if (error instanceof projects.NotAllowedError) {
    throw new Error("You can't change that project.");
  }
  throw error;
};

export const getProjects = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(({ context }) => projects.listProjects(context.user));

export const getProject = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) =>
    z.object({ id: z.string() }).strict().parse(data),
  )
  .handler(({ data, context }) =>
    z.string().uuid().safeParse(data.id).success
      ? projects.getProject(context.user, data.id)
      : null,
  );

export const createProject = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => projects.createProjectInput.parse(data))
  .handler(({ data, context }) => projects.createProject(context.user, data));

export const updateProject = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => projects.updateProjectInput.parse(data))
  .handler(({ data, context }) =>
    projects.updateProject(context.user, data).catch(refused),
  );

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => projects.projectIdInput.parse(data))
  .handler(async ({ data, context }) => {
    await projects.deleteProject(context.user, data).catch(refused);
    return { ok: true };
  });

export const addToProject = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => projects.addAssetsInput.parse(data))
  .handler(({ data, context }) =>
    projects.addAssets(context.user, data).catch(refused),
  );

export const removeFromProject = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => projects.removeAssetInput.parse(data))
  .handler(async ({ data, context }) => {
    await projects.removeAsset(context.user, data).catch(refused);
    return { ok: true };
  });
