import {
  startRuntime,
  expect,
} from "/home/user/oss-new/control/runtime/index.mjs";
import { makePng, services, upload } from "./lib.mjs";

const runtime = await startRuntime(services({ imageService: true }));
try {
  // F001-F004 server routes: upload, file serving, rejection of other types.
  const health = await runtime.fetch("/health", { role: "member" });
  expect(health.status).toBe(200);

  const photo = makePng(120, 80, { from: [200, 80, 60], to: [60, 120, 200] });
  const uploaded = await upload(runtime, "owner", [
    { name: "harbor-sketch.png", type: "image/png", bytes: photo },
  ]);
  expect(uploaded.status).toBe(201);
  const [asset] = (await uploaded.json()).assets;
  expect(asset).toMatchObject({
    name: "harbor-sketch.png",
    width: 120,
    height: 80,
    source: "uploaded",
  });

  const file = await runtime.fetch(`/files/${asset.id}`, { role: "owner" });
  expect(file.status).toBe(200);
  expect(file.headers.get("content-type")).toBe("image/png");
  expect(Buffer.from(await file.arrayBuffer()).equals(photo)).toBe(true);
  const download = await runtime.fetch(`/files/${asset.id}?download=1`, {
    role: "owner",
  });
  expect(download.headers.get("content-disposition")).toContain("attachment");

  const rejected = await upload(runtime, "owner", [
    { name: "notes.txt", type: "text/plain", bytes: Buffer.from("hello") },
  ]);
  expect(rejected.status).toBe(415);
  expect((await rejected.json()).error).toMatch(/PNG, JPEG or WebP/);
  const tooBig = await upload(runtime, "owner", [
    {
      name: "huge.png",
      type: "image/png",
      bytes: Buffer.concat([photo, Buffer.alloc(10 * 1024 * 1024)]),
    },
  ]);
  expect(tooBig.status).toBe(413);

  const context = await runtime.context("owner");
  const page = await context.newPage();

  // F001: generate.
  await page.goto("/");
  await runtime.assertBackLink(page);
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("form-error")).toContainText("Enter a prompt");

  await page
    .getByTestId("reference-file")
    .setInputFiles({
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("x"),
    });
  await expect(page.getByTestId("form-error")).toContainText(
    "PNG, JPEG or WebP",
  );

  const prompt =
    "A lighthouse on a rocky coast at dusk, waves catching the last light";
  await page.getByTestId("prompt").fill(prompt);
  await page.getByTestId("model-auto").click();
  await page.getByTestId("ratio-16:9").click();
  await page.getByTestId("style-watercolor").click();
  await page.getByTestId("generate").click();
  const first = page.getByTestId("generation").first();
  await expect(first).toHaveAttribute("data-status", "succeeded");
  await expect(first).toContainText(prompt);
  await expect(first).toContainText("16:9");
  await expect(first).toContainText("Watercolor");
  await expect(first.getByTestId("generation-image")).toBeVisible();

  const db = await runtime.database();
  const gen = await db
    .prepare("select * from generations order by created_at desc limit 1")
    .first();
  expect(gen.status).toBe("succeeded");
  expect(gen.aspect_ratio).toBe("16:9");
  expect(gen.model).toBe("auto");
  expect(gen.user_id).toBe("owner");
  const genAsset = await db
    .prepare("select * from assets where id = ?")
    .bind(gen.asset_id)
    .first();
  expect(genAsset.source).toBe("generated");

  // Reference image from the library switches to image-to-image.
  await first.getByRole("button", { name: "Reuse prompt" }).click();
  await expect(page.getByTestId("prompt")).toHaveValue(prompt);
  await page
    .getByTestId("prompt")
    .fill("The same coastline in early morning fog, muted colors");
  await page.getByTestId("reference-library").click();
  await page.getByTestId(`pick-${asset.id}`).click();
  await page.getByTestId("pick-done").click();
  await expect(page.getByTestId("strength")).toBeVisible();
  await page.getByTestId("model-quality").click();
  await page.getByTestId("ratio-1:1").click();
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("generation")).toHaveCount(2);
  await expect(page.getByTestId("generation").first()).toHaveAttribute(
    "data-status",
    "succeeded",
  );
  const img2img = await db
    .prepare("select * from generations order by created_at desc limit 1")
    .first();
  expect(img2img.reference_asset_id).toBe(asset.id);
  expect(img2img.model).toBe("quality");
  expect(img2img.strength).toBeGreaterThan(0);

  // F002: upscale two images at once from the history action.
  await page
    .getByTestId("generation")
    .nth(1)
    .getByRole("link", { name: "Upscale" })
    .click();
  await expect(page).toHaveURL(/\/upscale/);
  await expect(page.getByTestId("selected-image")).toHaveCount(1);
  await page
    .getByTestId("upload-files")
    .setInputFiles({
      name: "street-photo.png",
      mimeType: "image/png",
      buffer: makePng(90, 60),
    });
  await expect(page.getByTestId("selected-image")).toHaveCount(2);
  await page.getByTestId("model-creative").click();
  await expect(page.getByTestId("creativity")).toBeVisible();
  await expect(page.getByTestId("resemblance")).toBeVisible();
  await page.getByTestId("scale-4").click();
  await page.getByTestId("run").click();
  await expect(page.getByTestId("job")).toHaveCount(2);
  for (const job of await page.getByTestId("job").all()) {
    await expect(job).toHaveAttribute("data-status", "succeeded", {
      timeout: 20000,
    });
  }
  const upscaled = page.getByTestId("job").filter({ hasText: "A lighthouse" });
  await expect(upscaled).toHaveCount(1);
  await expect(upscaled).toContainText("Creative · 4x");
  await expect(upscaled).toContainText("1344 × 768");
  await expect(upscaled.getByTestId("job-source")).toBeVisible();
  await expect(upscaled.getByTestId("job-result")).toBeVisible();
  await expect(
    upscaled.getByRole("link", { name: "Download" }),
  ).toHaveAttribute("href", /\/files\/.+download=1/);
  const upRow = await db
    .prepare("select * from assets where source = 'upscaled' and parent_id = ?")
    .bind(gen.asset_id)
    .first();
  expect(upRow.width).toBe(1344);
  expect(upRow.height).toBe(768);
  const upJob = await db
    .prepare(
      "select * from jobs where kind = 'upscale' and source_asset_id = ?",
    )
    .bind(gen.asset_id)
    .first();
  expect(upJob.model).toBe("creative");
  expect(upJob.scale).toBe(4);

  // F003: remove a background.
  await page.goto(`/remove-background?assets=${gen.asset_id}`);
  await expect(page.getByTestId("selected-image")).toHaveCount(1);
  await page.getByTestId("run").click();
  const cut = page.getByTestId("job").first();
  await expect(cut).toHaveAttribute("data-status", "succeeded", {
    timeout: 20000,
  });
  await expect(cut.getByTestId("job-result")).toBeVisible();
  const cutRow = await db
    .prepare("select * from assets where source = 'cutout' and parent_id = ?")
    .bind(gen.asset_id)
    .first();
  expect(cutRow.content_type).toBe("image/png");

  // F004: library filter, search, rename, delete.
  await page.goto("/library");
  await page.getByTestId("filter-upscaled").click();
  await expect(page.getByTestId("asset")).toHaveCount(2);
  await page.getByTestId("filter-all").click();
  await page.getByTestId("search").fill("harbor");
  await expect(page.getByTestId("asset")).toHaveCount(1);
  await page.getByTestId("asset").first().getByTestId("rename").click();
  await page.getByTestId("rename-input").fill("Harbor study");
  await page.getByTestId("rename-save").click();
  await expect(page.getByTestId("asset").first()).toContainText("Harbor study");
  await page.getByTestId("search").fill("");

  await page
    .getByTestId("upload-files")
    .setInputFiles({
      name: "scrap.png",
      mimeType: "image/png",
      buffer: makePng(40, 40),
    });
  const scrap = page.getByTestId("asset").filter({ hasText: "scrap.png" });
  await expect(scrap).toHaveCount(1);
  await scrap.getByTestId("delete").click();
  await page.getByTestId("confirm-delete").click();
  await expect(
    page.getByTestId("asset").filter({ hasText: "scrap.png" }),
  ).toHaveCount(0);

  // Projects: create a team project and add images to it.
  await page.goto("/projects");
  await page.getByTestId("new-project").click();
  await page.getByTestId("project-name").fill("Coastal campaign");
  await page
    .getByTestId("project-description")
    .fill("Key visuals for the spring coastal tourism push");
  await page.getByTestId("visibility-team").click();
  await page.getByTestId("project-save").click();
  await expect(
    page.getByRole("heading", { name: "Coastal campaign" }),
  ).toBeVisible();
  await page.getByTestId("add-assets").click();
  await page.getByTestId(`pick-${gen.asset_id}`).click();
  await page.getByTestId(`pick-${upRow.id}`).click();
  await page.getByTestId(`pick-${cutRow.id}`).click();
  await page.getByTestId("pick-done").click();
  await expect(page.getByTestId("project-asset")).toHaveCount(3);

  // From the history page, add the second generation to the project.
  await page.goto("/");
  await page
    .getByTestId("generation")
    .first()
    .getByRole("button", { name: "Add to project" })
    .click();
  await page
    .getByTestId("project-option")
    .filter({ hasText: "Coastal campaign" })
    .click();
  await page.goto("/projects");
  await page
    .getByTestId("project")
    .filter({ hasText: "Coastal campaign" })
    .click();
  await expect(page.getByTestId("project-asset")).toHaveCount(4);

  // A teammate sees the team project and its images.
  const member = await (await runtime.context("member")).newPage();
  await member.goto("/projects");
  await member
    .getByTestId("project")
    .filter({ hasText: "Coastal campaign" })
    .click();
  await expect(member.getByTestId("project-asset")).toHaveCount(4);
  await expect(member.getByTestId("edit-project")).toHaveCount(0);

  // Remove one from the project; the asset stays in the library.
  const last = page.getByTestId("project-asset").last();
  await last.getByTestId("remove-from-project").click();
  await expect(page.getByTestId("project-asset")).toHaveCount(3);
  const kept = await db
    .prepare("select count(*) as n from assets where user_id = 'owner'")
    .first();
  expect(kept.n).toBe(7);
  await runtime.screenshot(page);

  // Phone-sized smoke.
  const phone = await (
    await runtime.context("member", {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
  ).newPage();
  await phone.goto("/");
  await expect(phone.getByTestId("prompt")).toBeVisible();
  await expect(phone.getByTestId("generate")).toBeVisible();
  await phone.goto("/library");
  await expect(phone.getByRole("heading", { name: "Library" })).toBeVisible();
} finally {
  await runtime.close();
}
