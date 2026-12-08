import { and, desc, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { assets, projectAssets, projects, users } from "@/db/schema";
import {
  canAddToProject,
  canManageProject,
  canRemoveFromProject,
  canViewProject,
  type Actor,
} from "./policy";
import { getOwnAssets } from "./assets";

export type Project = typeof projects.$inferSelect;

const fields = {
  name: z.string().trim().min(1, "Enter a name.").max(120),
  description: z.string().trim().max(1000).default(""),
  visibility: z.enum(["private", "team"]),
};
export const createProjectInput = z.object(fields).strict();
export const updateProjectInput = z
  .object({ id: z.string().uuid(), ...fields })
  .strict();
export const projectIdInput = z.object({ id: z.string().uuid() }).strict();
export const addAssetsInput = z
  .object({
    projectId: z.string().uuid(),
    assetIds: z.array(z.string().uuid()).min(1).max(100),
  })
  .strict();
export const removeAssetInput = z
  .object({ projectId: z.string().uuid(), assetId: z.string().uuid() })
  .strict();

export class NotAllowedError extends Error {}

/** Projects the member can see: their own and every team project. */
export async function listProjects(actor: Actor) {
  const rows = await db
    .select({ project: projects, ownerEmail: users.email })
    .from(projects)
    .leftJoin(users, eq(users.id, projects.userId))
    .where(or(eq(projects.userId, actor.id), eq(projects.visibility, "team")))
    .orderBy(desc(projects.createdAt));
  const ids = rows.map((r) => r.project.id);
  const covers = ids.length
    ? await db
        .select({
          projectId: projectAssets.projectId,
          assetId: projectAssets.assetId,
        })
        .from(projectAssets)
        .where(inArray(projectAssets.projectId, ids))
        .orderBy(desc(projectAssets.createdAt))
    : [];
  return rows.map(({ project, ownerEmail }) => {
    const inProject = covers.filter((c) => c.projectId === project.id);
    return {
      ...project,
      ownerEmail,
      mine: project.userId === actor.id,
      assetCount: inProject.length,
      coverIds: inProject.slice(0, 3).map((c) => c.assetId),
    };
  });
}

async function findProject(id: string): Promise<Project | null> {
  const [project] = await db.select().from(projects).where(eq(projects.id, id));
  return project ?? null;
}

/** A project with its assets and what the member may do, or null when they can't see it. */
export async function getProject(actor: Actor, id: string) {
  const project = await findProject(id);
  if (!project || !canViewProject(actor, project)) return null;
  const [owner] = await db
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, project.userId));
  const rows = await db
    .select({ asset: assets, ownerEmail: users.email })
    .from(projectAssets)
    .innerJoin(assets, eq(assets.id, projectAssets.assetId))
    .leftJoin(users, eq(users.id, assets.userId))
    .where(eq(projectAssets.projectId, id))
    .orderBy(desc(projectAssets.createdAt));
  return {
    project: { ...project, ownerEmail: owner?.email ?? null },
    canManage: canManageProject(actor, project),
    canAdd: canViewProject(actor, project),
    assets: rows.map(({ asset, ownerEmail }) => ({
      ...asset,
      ownerEmail,
      mine: asset.userId === actor.id,
      canRemove: canRemoveFromProject(actor, project, asset),
    })),
  };
}

export async function createProject(
  actor: Actor,
  input: z.infer<typeof createProjectInput>,
): Promise<Project> {
  const [project] = await db
    .insert(projects)
    .values({ id: crypto.randomUUID(), userId: actor.id, ...input })
    .returning();
  return project!;
}

export async function updateProject(
  actor: Actor,
  { id, ...change }: z.infer<typeof updateProjectInput>,
): Promise<Project> {
  const project = await findProject(id);
  if (!project || !canManageProject(actor, project))
    throw new NotAllowedError();
  const [updated] = await db
    .update(projects)
    .set(change)
    .where(eq(projects.id, id))
    .returning();
  return updated!;
}

/** Deletes the project; its assets stay in their owners' libraries. */
export async function deleteProject(
  actor: Actor,
  { id }: z.infer<typeof projectIdInput>,
): Promise<void> {
  const project = await findProject(id);
  if (!project || !canManageProject(actor, project))
    throw new NotAllowedError();
  await db.batch([
    db.delete(projectAssets).where(eq(projectAssets.projectId, id)),
    db.delete(projects).where(eq(projects.id, id)),
  ]);
}

export async function addAssets(
  actor: Actor,
  { projectId, assetIds }: z.infer<typeof addAssetsInput>,
): Promise<number> {
  const project = await findProject(projectId);
  if (!project || !canViewProject(actor, project)) throw new NotAllowedError();
  const own = (await getOwnAssets(actor.id, assetIds)).filter((asset) =>
    canAddToProject(actor, project, asset),
  );
  if (own.length !== new Set(assetIds).size) throw new NotAllowedError();
  await db
    .insert(projectAssets)
    .values(own.map((a) => ({ projectId, assetId: a.id, addedBy: actor.id })))
    .onConflictDoNothing();
  return own.length;
}

export async function removeAsset(
  actor: Actor,
  { projectId, assetId }: z.infer<typeof removeAssetInput>,
): Promise<void> {
  const project = await findProject(projectId);
  const [asset] = await db.select().from(assets).where(eq(assets.id, assetId));
  if (!project || !asset || !canRemoveFromProject(actor, project, asset)) {
    throw new NotAllowedError();
  }
  await db
    .delete(projectAssets)
    .where(
      and(
        eq(projectAssets.projectId, projectId),
        eq(projectAssets.assetId, assetId),
      ),
    );
}
