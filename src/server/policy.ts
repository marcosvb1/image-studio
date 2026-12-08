import { isAdmin } from "@every-app/sdk/server";

/** Who is acting: the Gateway's user, as the rules need it. */
export interface Actor {
  id: string;
  orgRole: string;
}

export interface ProjectRef {
  userId: string;
  visibility: "private" | "team";
}

const admin = (actor: Actor) => isAdmin({ orgRole: actor.orgRole });

/** A private project is its owner's; a team project is every member's to view. */
export function canViewProject(actor: Actor, project: ProjectRef): boolean {
  return project.userId === actor.id || project.visibility === "team";
}

/** Rename, change visibility, delete: the owner, or an admin. */
export function canManageProject(actor: Actor, project: ProjectRef): boolean {
  return (
    canViewProject(actor, project) &&
    (project.userId === actor.id || admin(actor))
  );
}

/** Members add only their own assets, to projects they can see. */
export function canAddToProject(
  actor: Actor,
  project: ProjectRef,
  asset: { userId: string },
): boolean {
  return canViewProject(actor, project) && asset.userId === actor.id;
}

/** The asset's owner, the project's owner or an admin take an asset out. */
export function canRemoveFromProject(
  actor: Actor,
  project: ProjectRef,
  asset: { userId: string },
): boolean {
  return (
    canViewProject(actor, project) &&
    (asset.userId === actor.id || project.userId === actor.id || admin(actor))
  );
}
