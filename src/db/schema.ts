import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

const createdAt = () =>
  text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`);

/** Members the app has seen, keyed by the Gateway's user id. */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  createdAt: createdAt(),
});

export const assets = sqliteTable(
  "assets",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    width: integer("width"),
    height: integer("height"),
    source: text("source", {
      enum: ["uploaded", "generated", "upscaled", "cutout"],
    }).notNull(),
    // No foreign key: a derived asset stays when its parent is deleted.
    parentId: text("parent_id"),
    createdAt: createdAt(),
  },
  (t) => [index("assets_user_idx").on(t.userId, t.createdAt)],
);

export const generations = sqliteTable(
  "generations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    prompt: text("prompt").notNull(),
    model: text("model", { enum: ["auto", "fast", "quality"] }).notNull(),
    aspectRatio: text("aspect_ratio").notNull(),
    style: text("style"),
    referenceAssetId: text("reference_asset_id"),
    strength: real("strength"),
    status: text("status", { enum: ["pending", "succeeded", "failed"] })
      .notNull()
      .default("pending"),
    error: text("error"),
    assetId: text("asset_id"),
    createdAt: createdAt(),
  },
  (t) => [index("generations_user_idx").on(t.userId, t.createdAt)],
);

export const jobs = sqliteTable(
  "jobs",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    kind: text("kind", { enum: ["upscale", "cutout"] }).notNull(),
    sourceAssetId: text("source_asset_id").notNull(),
    model: text("model", { enum: ["classic", "creative"] }),
    scale: integer("scale"),
    creativity: integer("creativity"),
    resemblance: integer("resemblance"),
    status: text("status", {
      enum: ["queued", "processing", "succeeded", "failed"],
    })
      .notNull()
      .default("queued"),
    error: text("error"),
    resultAssetId: text("result_asset_id"),
    createdAt: createdAt(),
  },
  (t) => [index("jobs_user_idx").on(t.userId, t.kind, t.createdAt)],
);

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  visibility: text("visibility", { enum: ["private", "team"] }).notNull(),
  createdAt: createdAt(),
});

export const projectAssets = sqliteTable(
  "project_assets",
  {
    projectId: text("project_id").notNull(),
    assetId: text("asset_id").notNull(),
    addedBy: text("added_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.assetId] }),
    index("project_assets_asset_idx").on(t.assetId),
  ],
);
