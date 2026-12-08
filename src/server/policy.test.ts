import { describe, expect, it } from "vitest";
import {
  canAddToProject,
  canManageProject,
  canRemoveFromProject,
  canViewProject,
} from "./policy";

const owner = { id: "a", orgRole: "member" };
const other = { id: "b", orgRole: "member" };
const admin = { id: "c", orgRole: "admin" };
const priv = { userId: "a", visibility: "private" as const };
const team = { userId: "a", visibility: "team" as const };

describe("project rules", () => {
  it("keeps private projects to their owner", () => {
    expect(canViewProject(owner, priv)).toBe(true);
    expect(canViewProject(other, priv)).toBe(false);
    expect(canManageProject(admin, priv)).toBe(false);
  });
  it("lets members view team projects and add only their own assets", () => {
    expect(canViewProject(other, team)).toBe(true);
    expect(canAddToProject(other, team, { userId: "b" })).toBe(true);
    expect(canAddToProject(other, team, { userId: "a" })).toBe(false);
    expect(canAddToProject(other, priv, { userId: "b" })).toBe(false);
  });
  it("leaves management to the owner or an admin", () => {
    expect(canManageProject(owner, team)).toBe(true);
    expect(canManageProject(other, team)).toBe(false);
    expect(canManageProject(admin, team)).toBe(true);
  });
  it("lets the asset owner, project owner or an admin take assets out", () => {
    expect(canRemoveFromProject(other, team, { userId: "b" })).toBe(true);
    expect(canRemoveFromProject(other, team, { userId: "a" })).toBe(false);
    expect(canRemoveFromProject(owner, team, { userId: "b" })).toBe(true);
    expect(canRemoveFromProject(admin, team, { userId: "b" })).toBe(true);
  });
});
