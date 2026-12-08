import {
  startRuntime,
  expect,
} from "/home/user/oss-new/control/runtime/index.mjs";
import { makePng, services, upload } from "./lib.mjs";

const runtime = await startRuntime(services({ imageService: false }));
try {
  const bytes = makePng(100, 70, { from: [90, 30, 120], to: [250, 220, 140] });
  const [asset] = (
    await (
      await upload(runtime, "owner", [
        { name: "poster-draft.png", type: "image/png", bytes },
      ])
    ).json()
  ).assets;

  let page = await (await runtime.context("owner")).newPage();
  await page.goto("/");
  await page
    .getByTestId("prompt")
    .fill("Retro travel poster of a mountain railway");
  await page.getByTestId("ratio-3:4").click();
  await page.getByTestId("generate").click();
  await expect(page.getByTestId("generation").first()).toHaveAttribute(
    "data-status",
    "succeeded",
  );

  await page.goto("/projects");
  await page.getByTestId("new-project").click();
  await page.getByTestId("project-name").fill("Travel posters");
  await page.getByTestId("visibility-team").click();
  await page.getByTestId("project-save").click();
  await page.getByTestId("add-assets").click();
  await page.getByTestId(`pick-${asset.id}`).click();
  await page.getByTestId("pick-done").click();
  await expect(page.getByTestId("project-asset")).toHaveCount(1);
  const projectUrl = new URL(page.url()).pathname;

  // Without the image-processing service, upscaling and background removal say so and don't run.
  for (const path of ["/upscale", "/remove-background"]) {
    await page.goto(`${path}?assets=${asset.id}`);
    await expect(page.getByTestId("service-off")).toBeVisible();
    await expect(page.getByTestId("run")).toBeDisabled();
  }

  await page.close();
  await runtime.restart();

  const file = await runtime.fetch(`/files/${asset.id}`, { role: "owner" });
  expect(file.status).toBe(200);
  expect(Buffer.from(await file.arrayBuffer()).equals(bytes)).toBe(true);

  page = await (await runtime.context("owner")).newPage();
  await page.goto("/");
  await expect(page.getByTestId("generation").first()).toContainText(
    "Retro travel poster of a mountain railway",
  );
  await expect(page.getByTestId("generation").first()).toContainText("3:4");
  await page.goto("/library");
  await expect(page.getByTestId("asset")).toHaveCount(2);
  await page.goto(projectUrl);
  await expect(
    page.getByRole("heading", { name: "Travel posters" }),
  ).toBeVisible();
  await expect(page.getByTestId("project-asset")).toContainText(
    "poster-draft.png",
  );

  // Deleting a project leaves its assets.
  await page.getByTestId("delete-project").click();
  await page.getByTestId("confirm-delete").click();
  await expect(page).toHaveURL(/\/projects$/);
  await page.close();
  await runtime.restart();
  page = await (await runtime.context("owner")).newPage();
  await page.goto("/projects");
  await expect(page.getByText("Travel posters")).toHaveCount(0);
  await page.goto("/library");
  await expect(
    page.getByTestId("asset").filter({ hasText: "poster-draft.png" }),
  ).toHaveCount(1);
} finally {
  await runtime.close();
}
