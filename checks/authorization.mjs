import {
  startRuntime,
  expect,
} from "/home/user/oss-new/control/runtime/index.mjs";
import { makePng, services, upload } from "./lib.mjs";

/** Runs `action` and returns the server-function POST it made, without letting it through. */
async function capture(page, action) {
  let resolveCaptured;
  const captured = new Promise((resolve) => (resolveCaptured = resolve));
  await page.route("**/_serverFn/**", async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    const url = new URL(request.url());
    resolveCaptured({
      path: url.pathname + url.search,
      body: request.postData(),
      headers: await request.allHeaders(),
    });
    await route.abort();
  });
  const [call] = await Promise.all([captured, action()]);
  await page.unroute("**/_serverFn/**");
  return call;
}

/** Sends a captured server-function call again as `role`. */
function replay(runtime, role, call, body = call.body) {
  const headers = {};
  for (const [name, value] of Object.entries(call.headers)) {
    if (
      !["cookie", "authorization", "host", "content-length"].includes(
        name.toLowerCase(),
      ) &&
      !name.startsWith(":")
    )
      headers[name] = value;
  }
  return runtime.fetch(call.path, { role, method: "POST", headers, body });
}

const runtime = await startRuntime(services({ imageService: false }));
try {
  await runtime.assertPrivateAccess([
    "/",
    "/upscale",
    "/remove-background",
    "/library",
    "/projects",
    "/health",
  ]);

  // The app has no sign-in of its own.
  for (const path of [
    "/login",
    "/signin",
    "/sign-in",
    "/signup",
    "/register",
    "/logout",
    "/auth/callback",
  ]) {
    expect((await runtime.fetch(path, { role: "member" })).status, path).toBe(
      404,
    );
  }
  const home = await (await runtime.fetch("/", { role: "member" })).text();
  expect(home).not.toMatch(/type="password"/);

  const db = await runtime.database();
  const [ownerAsset] = (
    await (
      await upload(runtime, "owner", [
        {
          name: "owner-private.png",
          type: "image/png",
          bytes: makePng(64, 48),
        },
      ])
    ).json()
  ).assets;
  const [memberAsset] = (
    await (
      await upload(runtime, "member", [
        {
          name: "member-shot.png",
          type: "image/png",
          bytes: makePng(64, 48, { from: [10, 160, 90] }),
        },
      ])
    ).json()
  ).assets;

  // Uploads and files refuse anonymous visitors and outsiders.
  for (const role of [undefined, "outsider"]) {
    expect(
      (
        await upload(runtime, role, [
          { name: "x.png", type: "image/png", bytes: makePng(8, 8) },
        ])
      ).status,
    ).not.toBe(201);
    expect(
      (await runtime.fetch(`/files/${ownerAsset.id}`, { role })).status,
    ).not.toBe(200);
  }
  // One member never reads another's private file.
  expect(
    (await runtime.fetch(`/files/${ownerAsset.id}`, { role: "owner" })).status,
  ).toBe(200);
  expect(
    (await runtime.fetch(`/files/${ownerAsset.id}`, { role: "member" })).status,
  ).toBe(404);
  expect(
    (
      await runtime.fetch(`/files/${memberAsset.id}?download=1`, {
        role: "owner",
      })
    ).status,
  ).toBe(404);

  const owner = await (await runtime.context("owner")).newPage();
  const member = await (await runtime.context("member")).newPage();

  // Library: a member's own grid only.
  await member.goto("/library");
  await expect(member.getByTestId("asset")).toHaveCount(1);
  await expect(member.getByTestId("asset")).toContainText("member-shot.png");

  // Renaming and deleting another member's asset are refused by the server.
  await owner.goto("/library");
  const ownerCard = owner
    .getByTestId("asset")
    .filter({ hasText: "owner-private.png" });
  await ownerCard.getByTestId("rename").click();
  await owner.getByTestId("rename-input").fill("Renamed by someone else");
  const rename = await capture(owner, () =>
    owner.getByTestId("rename-save").click(),
  );
  await replay(runtime, "member", rename);
  expect(
    (
      await db
        .prepare("select name from assets where id = ?")
        .bind(ownerAsset.id)
        .first()
    ).name,
  ).toBe("owner-private.png");
  expect((await replay(runtime, "owner", rename)).status).toBe(200);
  expect(
    (
      await db
        .prepare("select name from assets where id = ?")
        .bind(ownerAsset.id)
        .first()
    ).name,
  ).toBe("Renamed by someone else");

  await owner.goto("/library");
  await owner.getByTestId("asset").first().getByTestId("delete").click();
  const del = await capture(owner, () =>
    owner.getByTestId("confirm-delete").click(),
  );
  await replay(runtime, "member", del);
  expect(
    await db
      .prepare("select id from assets where id = ?")
      .bind(ownerAsset.id)
      .first(),
  ).not.toBeNull();
  expect(
    (await runtime.fetch(`/files/${ownerAsset.id}`, { role: "owner" })).status,
  ).toBe(200);

  // Generations are private to their creator.
  await owner.goto("/");
  await owner
    .getByTestId("prompt")
    .fill("Owner-only concept art of a desert observatory");
  await owner.getByTestId("generate").click();
  await expect(owner.getByTestId("generation").first()).toHaveAttribute(
    "data-status",
    "succeeded",
  );
  await member.goto("/");
  await expect(member.getByText("Owner-only concept art")).toHaveCount(0);

  // A private project is the owner's alone.
  async function createProject(page, name, visibility) {
    await page.goto("/projects");
    await page.getByTestId("new-project").click();
    await page.getByTestId("project-name").fill(name);
    await page.getByTestId(`visibility-${visibility}`).click();
    await page.getByTestId("project-save").click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    return page.url().split("/projects/")[1];
  }
  const privateId = await createProject(
    owner,
    "Owner private board",
    "private",
  );
  await member.goto("/projects");
  await expect(member.getByText("Owner private board")).toHaveCount(0);
  await member.goto(`/projects/${privateId}`);
  await expect(member.getByText("Project not found")).toBeVisible();

  // Adding to a project someone can't see is refused, even with their own asset.
  await owner.getByTestId("add-assets").click();
  await owner.getByTestId(`pick-${ownerAsset.id}`).click();
  const add = await capture(owner, () =>
    owner.getByTestId("pick-done").click(),
  );
  await replay(
    runtime,
    "member",
    add,
    add.body.replaceAll(ownerAsset.id, memberAsset.id),
  );
  expect(
    await db
      .prepare("select * from project_assets where project_id = ?")
      .bind(privateId)
      .first(),
  ).toBeNull();
  // Nor can anyone add an asset they don't own.
  expect(
    await db
      .prepare("select * from project_assets where asset_id = ?")
      .bind(memberAsset.id)
      .first(),
  ).toBeNull();
  await replay(
    runtime,
    "owner",
    add,
    add.body.replaceAll(ownerAsset.id, memberAsset.id),
  );
  expect(
    await db
      .prepare("select * from project_assets where asset_id = ?")
      .bind(memberAsset.id)
      .first(),
  ).toBeNull();

  // A team project: members see it and its files, but only the owner or an admin manage it.
  const teamId = await createProject(owner, "Shared moodboard", "team");
  await owner.getByTestId("add-assets").click();
  await owner.getByTestId(`pick-${ownerAsset.id}`).click();
  await owner.getByTestId("pick-done").click();
  await expect(owner.getByTestId("project-asset")).toHaveCount(1);

  await member.goto(`/projects/${teamId}`);
  await expect(member.getByTestId("project-asset")).toHaveCount(1);
  await expect(member.getByTestId("edit-project")).toHaveCount(0);
  await expect(member.getByTestId("delete-project")).toHaveCount(0);
  await expect(
    member.getByTestId("project-asset").getByTestId("remove-from-project"),
  ).toHaveCount(0);
  expect(
    (await runtime.fetch(`/files/${ownerAsset.id}`, { role: "member" })).status,
  ).toBe(200);
  // ...and members still can't rename or delete the owner's asset.
  await replay(
    runtime,
    "member",
    rename,
    rename.body.replace("Renamed by someone else", "Hijacked"),
  );
  await replay(runtime, "member", del);
  expect(
    (
      await db
        .prepare("select name from assets where id = ?")
        .bind(ownerAsset.id)
        .first()
    ).name,
  ).toBe("Renamed by someone else");

  // Members add their own assets to a team project.
  await member.getByTestId("add-assets").click();
  await member.getByTestId(`pick-${memberAsset.id}`).click();
  await member.getByTestId("pick-done").click();
  await expect(member.getByTestId("project-asset")).toHaveCount(2);
  await expect(
    member
      .getByTestId("project-asset")
      .filter({ hasText: "member-shot.png" })
      .getByTestId("remove-from-project"),
  ).toBeVisible();

  // The owner's project settings and removals are refused to the member.
  await owner.goto(`/projects/${teamId}`);
  await owner.getByTestId("edit-project").click();
  await owner.getByTestId("project-name").fill("Taken over");
  const editProject = await capture(owner, () =>
    owner.getByTestId("project-save").click(),
  );
  await replay(runtime, "member", editProject);
  expect(
    (
      await db
        .prepare("select name from projects where id = ?")
        .bind(teamId)
        .first()
    ).name,
  ).toBe("Shared moodboard");
  await owner.goto(`/projects/${teamId}`);
  const remove = await capture(owner, () =>
    owner
      .getByTestId("project-asset")
      .filter({ hasText: "Renamed by someone else" })
      .getByTestId("remove-from-project")
      .click(),
  );
  await replay(runtime, "member", remove);
  expect(
    await db
      .prepare(
        "select * from project_assets where project_id = ? and asset_id = ?",
      )
      .bind(teamId, ownerAsset.id)
      .first(),
  ).not.toBeNull();
  await owner.goto(`/projects/${teamId}`);
  await owner.getByTestId("delete-project").click();
  const deleteProject = await capture(owner, () =>
    owner.getByTestId("confirm-delete").click(),
  );
  await replay(runtime, "member", deleteProject);
  expect(
    await db
      .prepare("select id from projects where id = ?")
      .bind(teamId)
      .first(),
  ).not.toBeNull();

  // An admin manages a member's team project; a member can't touch it otherwise.
  const memberTeamId = await createProject(
    member,
    "Member launch visuals",
    "team",
  );
  await owner.goto(`/projects/${memberTeamId}`);
  await owner.getByTestId("edit-project").click();
  await owner.getByTestId("project-name").fill("Launch visuals (reviewed)");
  await owner.getByTestId("project-save").click();
  await expect(
    owner.getByRole("heading", { name: "Launch visuals (reviewed)" }),
  ).toBeVisible();
  expect(
    (
      await db
        .prepare("select name from projects where id = ?")
        .bind(memberTeamId)
        .first()
    ).name,
  ).toBe("Launch visuals (reviewed)");
  // The admin can take a member's asset out of a team project.
  await owner.goto(`/projects/${teamId}`);
  await owner
    .getByTestId("project-asset")
    .filter({ hasText: "member-shot.png" })
    .getByTestId("remove-from-project")
    .click();
  await expect(owner.getByTestId("project-asset")).toHaveCount(1);
} finally {
  await runtime.close();
}
