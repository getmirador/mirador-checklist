import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { helpers, startHostWithThisPlugin, type TestHost } from "./mirador.ts";

/** Opt-in because it is not a test: MIRADOR_SCREENSHOTS=1 scripts/e2e.sh e2e/screenshots.spec.ts */
test.skip(process.env.MIRADOR_SCREENSHOTS !== "1", "set MIRADOR_SCREENSHOTS=1 to retake the plugin's screenshots");

const screenshotsDirectory = process.env.SCREENSHOTS_DIR ?? join(import.meta.dirname, "..", "screenshots");
test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: "light" });

let host: TestHost;
test.beforeAll(async () => {
  ({ host } = await startHostWithThisPlugin());
});
test.afterAll(async () => {
  await host?.stop();
  await host?.cleanUp();
});

const profileName = "release-helper";
const toggle = (page: Page) => page.locator(".checklist-toggle:visible");
const canvasPane = (page: Page) => page.locator(".canvas-panel:visible");
const checklistView = (page: Page) => page.frameLocator(".checklist:visible .canvas-frame.plugin iframe");

async function startConversationWithoutModel(page: Page) {
  const previousUrl = page.url();
  await page.getByRole("button", { name: "+ New conversation" }).click();
  await expect(page).not.toHaveURL(previousUrl);
  return page.url().match(/#\/c\/(.+)$/)![1]!;
}

async function takeScreenshot(page: Page, name: string) {
  mkdirSync(screenshotsDirectory, { recursive: true });
  await page.mouse.move(0, 0);
  const pane = (await canvasPane(page).boundingBox())!;
  await page.screenshot({ path: join(screenshotsDirectory, `${name}.png`), clip: { ...pane, height: Math.min(pane.height, 420) } });
}

const release = {
  title: "Release 2.0",
  sections: [
    {
      title: "Prepare",
      items: [
        { id: "tests", text: "Run the full test suite", detail: "All 412 tests pass on Linux and macOS." },
        { id: "changelog", text: "Write the changelog", detail: "Group the entries under **Added**, **Changed** and **Fixed**." },
        { id: "migration", text: "Check the migration guide", detail: "Walk through it on a fresh install." },
      ],
    },
    {
      title: "Ship",
      items: [
        { id: "tag", text: "Tag the release", detail: "```\ngit tag v2.0.0 && git push origin v2.0.0\n```" },
        { id: "publish", text: "Publish the packages", owner: "user", detail: "Needs your two-factor code, so this one is yours." },
        { id: "announce", text: "Post the announcement", owner: "user" },
      ],
    },
  ],
};

test("screenshots of the checklist at work", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await helpers().signIn(page, host);
  await helpers().addWorkspace(page, host.projectDir);
  const profiles = await helpers().createProfile(page, profileName, "", "", "opencode");
  await profiles.getByRole("button", { name: "Close" }).click();
  await page.getByLabel("Agent", { exact: true }).selectOption({ label: `${profileName} · opencode` });
  const conversationId = await startConversationWithoutModel(page);
  const callTool = (name: string, input: object) => helpers().callCanvasTool(host, conversationId, name, input);

  await callTool("checklist", release);
  await callTool("update_checklist", { items: [{ id: "tests", done: true }, { id: "changelog", done: true }] });
  await expect(toggle(page)).toHaveText("Checklist 2/6");
  await expect(checklistView(page).locator(".checklist-item")).toHaveCount(6);
  await page.waitForTimeout(2500);
  await takeScreenshot(page, "release-checklist-half-done");

  await callTool("update_checklist", { items: [{ id: "migration", done: true }, { id: "tag", done: true }] });
  await expect(toggle(page)).toHaveText("Checklist 4/6");
  await page.waitForTimeout(2500);
  await takeScreenshot(page, "release-checklist-waiting-on-you");
});
