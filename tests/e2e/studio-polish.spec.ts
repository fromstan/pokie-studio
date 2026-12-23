import {expect, test, type Page} from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

async function openDeveloperTools(page: Page) {
    const more = page.getByRole("button", {name: "More actions"});
    if (await more.count() > 0) {
        await more.click();
        await page.getByRole("menuitem", {name: "Developer tools", exact: true}).click();
        return;
    }
    await page.getByRole("button", {name: "Developer tools", exact: true}).click();
}

async function openMathTools(page: Page, waitForExactMath = true) {
    // The guided creation page keeps the checks in the final Overview step and runs both previews as
    // soon as that step is selected. The saved project's Game design tab still uses its own
    // disclosure and explicit Preview action, so fall back to that when no Overview tab exists.
    const reviewTab = page.locator(".studio-design-tabs").getByRole("tab", {name: /Overview/});
    if (await reviewTab.count() > 0) {
        if (await reviewTab.getAttribute("aria-selected") !== "true") await reviewTab.click();
        await page.locator("[data-pokie-math-preview]").waitFor({state: "visible", timeout: 60_000});
        if (waitForExactMath) {
            await page.locator('[data-pokie-calculate-math="true"]').click();
            await expect(page.locator("[data-pokie-exact-math-state]")).toHaveAttribute("data-pokie-exact-math-state", "ok", {timeout: 120_000});
        }
        return;
    }
    if (await page.getByRole("button", {name: "Hide Math & model details"}).count() > 0) return;
    const show = page.getByRole("button", {name: "Show Math & model details"});
    const preview = page.getByRole("button", {name: "Preview exact math"});
    await show.or(preview).first().waitFor({state: "visible", timeout: 60_000});
    if (await show.isVisible().catch(() => false)) await show.click();
}

test("a payline card is edited directly on its paint grid", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    const firstCard = page.locator(".studio-payline-card").first();
    const top = firstCard.getByRole("button", {name: "Set payline 1 reel 1 to row 1"});
    const middle = firstCard.getByRole("button", {name: "Set payline 1 reel 1 to row 2"});
    await expect(top).toHaveAttribute("aria-pressed", "true");
    await middle.click();
    await expect(middle).toHaveAttribute("aria-pressed", "true");
    await expect(top).toHaveAttribute("aria-pressed", "false");
    await expect(firstCard.getByRole("textbox")).toHaveCount(0);
    await expect(firstCard.getByText(/^Rows:/)).toHaveCount(0);
    const grid = await firstCard.getByRole("group", {name: "Payline 1 row picker"}).boundingBox();
    const actions = await firstCard.locator(".studio-row-actions").boundingBox();
    expect(grid).not.toBeNull();
    expect(actions).not.toBeNull();
    expect(actions!.x).toBeGreaterThanOrEqual(grid!.x - 1);
    expect(actions!.x).toBeLessThan(grid!.x + 48);
    const remove = await firstCard.getByRole("button", {name: "Remove payline 1"}).boundingBox();
    expect(remove).not.toBeNull();
    expect(remove!.x + remove!.width).toBeGreaterThanOrEqual(grid!.x + grid!.width - 2);
    expect(remove!.x + remove!.width).toBeLessThanOrEqual(grid!.x + grid!.width + 2);
});

test("dragging a payline's handle reorders its card", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    const cards = page.locator(".studio-payline-card");
    await expect(cards).toHaveCount(5);
    await cards.nth(1).scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await cards.nth(0).getByRole("button", {name: "Reorder payline 1"}).dragTo(cards.nth(1));
    await expect(cards.nth(0).getByRole("button", {name: "Set payline 1 reel 1 to row 2"})).toHaveAttribute("aria-pressed", "true");
    await expect(cards.nth(0).getByRole("button", {name: "Set payline 1 reel 1 to row 1"})).toHaveAttribute("aria-pressed", "false");
});

test("a payline handle can be moved with the keyboard", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    const cards = page.locator(".studio-payline-card");
    await cards.nth(0).getByRole("button", {name: "Reorder payline 1"}).focus();
    await page.keyboard.press("ArrowDown");
    await expect(cards.nth(0).getByRole("button", {name: "Set payline 1 reel 1 to row 2"})).toHaveAttribute("aria-pressed", "true");
    await expect(cards.nth(1).getByRole("button", {name: "Set payline 2 reel 1 to row 1"})).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", {name: "Reorder payline 2"})).toBeFocused();
});

test("the Classic 20 payline preset opens a paintable grid", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    await page.getByRole("button", {name: "Apply preset…"}).click();
    const presets = page.getByRole("dialog", {name: "Apply payline preset"});
    const classic = presets.getByRole("row").filter({hasText: "Classic 20"});
    await expect(classic.locator(".studio-board-line")).toHaveCount(20);
    await expect(classic.locator(".board-cell")).toHaveCount(15);
    await classic.getByRole("button", {name: "Replace all lines"}).click();
    await page.getByRole("dialog", {name: "Replace all paylines"}).getByRole("button", {name: "Confirm", exact: true}).click();
    await expect(page.getByText(/20 authored lines/)).toBeVisible({timeout: 30_000});

    const firstCard = page.locator(".studio-payline-card").first();
    const painted = firstCard.getByRole("button", {name: "Set payline 1 reel 1 to row 3"});
    await painted.click();
    await expect(painted).toHaveAttribute("aria-pressed", "true");
    await expect(firstCard.getByText(/^Rows:/)).toHaveCount(0);
});

test("standard 5×3 ways shape drops the dormant line table", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Ways Slot"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    await expect(page.getByRole("button", {name: "Add payline"})).toHaveCount(0);
    await expect(page.getByText(/paylines.*has no effect/i)).toHaveCount(0);
});

test("the primary save waits for a running paytable scale", async ({page}) => {
    test.setTimeout(180_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: /Select Ways Slot/}).click();
    const create = page.locator("#blueprint-create-game");
    await page.getByRole("button", {name: "Scale to 96%"}).click();
    // Saving during the asynchronous scale used to persist the pre-scale paytable while the page
    // showed the scaled one.
    await expect(create).toBeDisabled();
    await expect(page.locator('[data-pokie-balanced-shape-result="true"]')).toBeVisible({timeout: 90_000});
    await expect(create).toBeEnabled();

    await page.getByLabel("Game id").fill(`save-race-${Date.now()}`);
    await page.getByLabel("Game name").fill("Save Race");
    await create.click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    await page.getByRole("button", {name: "Game design", exact: true}).click();
    // The Design page mounts with its own starter before initialPath's saved source finishes loading.
    // Assert the loaded source identity first so this check always inspects the saved project's paytable.
    const projectPath = page.locator("[data-pokie-project-path]");
    await expect(projectPath).toBeVisible({timeout: 90_000});
    await expect(projectPath).toContainText(/blueprint\.json$/);
    await page.getByRole("tab", {name: /Paytable/}).click();
    const a3 = page.getByRole("textbox", {name: "A, 3 symbols payout"});
    expect(Number(await a3.inputValue())).toBeLessThan(2);
});

test("the balanced 243-ways demo scales the paytable to about 96% RTP", async ({page}) => {
    test.setTimeout(120_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: /Select Ways Slot/}).click();
    await page.getByRole("button", {name: "Scale to 96%"}).click();
    const result = page.locator('[data-pokie-balanced-shape-result="true"]');
    await expect(result).toBeVisible({timeout: 60_000});
    await expect(result).toContainText(/9[5-6]\.\d{4}%/);
    await page.getByRole("tab", {name: /Paytable/}).click();
    const a3 = page.getByRole("textbox", {name: "A, 3 symbols payout"});
    expect(Number(await a3.inputValue())).toBeLessThan(2);
});

test("the balanced clusters demo scales the converted paytable to about 96% RTP", async ({page}) => {
    test.setTimeout(120_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: /Select Clusters Slot/}).click();
    await page.getByRole("button", {name: "Scale to 96%"}).click();
    const result = page.locator('[data-pokie-balanced-shape-result="true"]');
    await expect(result).toBeVisible({timeout: 60_000});
    await expect(result).toContainText(/9[5-6]\.\d{4}%/);
    await page.getByRole("tab", {name: /Paytable/}).click();
    const a5 = page.getByRole("textbox", {name: "A, 5 symbols payout"});
    expect(Number(await a5.inputValue())).toBeGreaterThan(0);
    expect(Number(await a5.inputValue())).not.toBe(19.2);
    await expect(page.getByRole("textbox", {name: "A, 15 symbols payout"})).toBeVisible();
});

test("a large optimization search is disclosed before running", async ({page}) => {
    test.setTimeout(180_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill(`optimizer-large-${Date.now()}`);
    await page.getByLabel("Game name").fill("Optimizer Large Search");
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    await page.getByRole("button", {name: "Optimize", exact: true}).click();
    const run = page.getByRole("button", {name: "Run optimization"});
    await expect(run).toBeEnabled({timeout: 60_000});
    await page.getByText("Show field list", {exact: true}).click();
    for (const label of [
        "Tune A, 3 symbols payout",
        "Tune A, 4 symbols payout",
        "Tune A, 5 symbols payout",
        "Tune K, 3 symbols payout",
        "Tune K, 4 symbols payout",
        "Tune K, 5 symbols payout",
    ]) {
        const checkbox = page.getByLabel(label);
        if (!(await checkbox.isChecked())) await checkbox.check();
    }
    await expect(page.getByText(/Large search space:/)).toBeVisible();
    await expect(page.getByText(/This run evaluates at most 1,000/)).toBeVisible();
    await expect(page.getByLabel(/I understand/)).toHaveCount(0);
    await expect(run).toBeEnabled();
});

test("a math snapshot survives tabs and feeds optimization candidates", async ({page}) => {
    test.setTimeout(300_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("polish-cache-e2e");
    await page.getByLabel("Game name").fill("Polish Cache E2E");
    await openMathTools(page);
    await expect(page.getByText("96.7680%", {exact: true}).first()).toBeVisible({timeout: 60_000});
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    await page.getByRole("button", {name: "Overview", exact: true}).click();
    await expect(page.locator("[data-pokie-math-preview]")).toBeVisible({timeout: 60_000});
    await page.getByRole("button", {name: "Calculate", exact: true}).click();
    await expect(page.getByText("96.7680%", {exact: true}).first()).toBeVisible({timeout: 120_000});

    await page.getByRole("button", {name: "Game design", exact: true}).click();
    await page.getByRole("button", {name: "Overview", exact: true}).click();
    // The mounted snapshot survives the top-level tab switch instead of blanking behind a recalculation.
    await expect(page.getByText("96.7680%", {exact: true}).first()).toBeVisible({timeout: 2_000});
    await expect(page.getByText(/Preparing the calculation/)).toHaveCount(0);

    await page.getByRole("button", {name: "Optimize", exact: true}).click();
    await expect(page.getByRole("button", {name: "Run optimization"})).toBeEnabled({timeout: 60_000});
    await page.getByText("Show field list", {exact: true}).click();
    await expect(page.getByRole("radiogroup", {name: "Round suggested values"})).toBeVisible();
    await page.getByRole("textbox", {name: "Target (%)"}).fill("90");
    const candidates = page.getByRole("textbox", {name: /Candidate values for/}).first();
    await expect(candidates).toBeVisible();
    const before = await candidates.inputValue();
    await page.getByRole("button", {name: "Suggest candidates"}).first().click();
    await expect.poll(() => candidates.inputValue()).not.toBe(before);
    const estimate = page.getByRole("button", {name: "Use estimate only"}).first();
    if (await estimate.isVisible().catch(() => false)) {
        await estimate.click();
        await expect.poll(async () => (await candidates.inputValue()).includes(",")).toBe(false);
    }
});

test("a spreadsheet paste replaces the paytable only after validation", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Paytable/}).click();
    await page.getByRole("button", {name: "Paste from spreadsheet"}).click();
    await page.getByLabel("Paytable spreadsheet paste").fill(
        "Symbol\tMatches\tPayout\nA\t3\t7\nA\t4\t14\nA\t5\t28\nK\t3\t5\nK\t4\t10\nK\t5\t20",
    );
    await expect(page.getByText("6 rows ready")).toBeVisible();
    await page.getByRole("button", {name: "Replace paytable"}).click();
    await expect(page.getByRole("textbox", {name: "A, 3 symbols payout"})).toHaveValue("7");
    await expect(page.getByRole("textbox", {name: "K, 5 symbols payout"})).toHaveValue("20");
    await expect(page.getByRole("textbox", {name: "Q, 3 symbols payout"})).toHaveCount(0);
});

test("Symbols does not offer the Place on all reels shortcut for wild or scatter", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Symbols/}).click();
    await page.getByLabel("New symbol id").fill("W");
    await page.getByRole("button", {name: "Add symbol"}).click();
    await page.getByLabel("New symbol id").fill("S");
    await page.getByRole("button", {name: "Add symbol"}).click();
    const wild = page.getByRole("checkbox", {name: "Symbol 5 is wild"});
    const scatter = page.getByRole("checkbox", {name: "Symbol 6 is scatter"});
    await wild.check();
    await scatter.check();
    await expect(wild).toBeChecked();
    await expect(scatter).toBeChecked();
    await expect(page.getByRole("button", {name: "Place on all reels"})).toHaveCount(0);
});

test("an unsaved Design Game draft is restored automatically after a refresh", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game name", {exact: true}).fill("Recovered Design Draft");
    await expect(page.getByLabel("Game name", {exact: true})).toHaveValue("Recovered Design Draft");
    await page.waitForTimeout(1000);
    await page.reload();
    // The browser kept this tab's draft; no "Restore / Discard?" question should stand between the
    // author and the design they were just editing.
    await expect(page.getByLabel("Game name", {exact: true})).toHaveValue("Recovered Design Draft", {timeout: 15_000});
    const notice = page.locator('[data-pokie-draft-restored="true"]');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText("Unsaved draft restored");
    await expect(notice).toBeInViewport();
    await expect(page.locator('[data-pokie-draft-recovery="true"]')).toHaveCount(0);
    await notice.getByRole("button", {name: "Dismiss", exact: true}).click();
    await expect(notice).toHaveCount(0);
});

test("ordinary bets are distinguished from optional bet modes", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Bets/}).click();
    await expect(page.getByText(/These are the ordinary bet levels/)).toBeVisible();
    await expect(page.getByText(/No separate bet modes are configured/)).toBeVisible();
});

test("an authored max-win cap is saved and works in exact math and the preview", async ({page}) => {
    test.setTimeout(240_000);
    const id = `cap-model-${Date.now()}`;
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill(id);
    await page.getByLabel("Game name").fill("Cap Model");
    await page.getByLabel("Max win cap").fill("10");
    await page.getByLabel("Max win cap").press("Tab");
    await expect(page.getByLabel("Max win cap")).toHaveValue("10");
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    await page.getByRole("button", {name: "Overview", exact: true}).click();
    await page.getByRole("button", {name: "Calculate", exact: true}).click();
    await expect(page.getByText("Exact RTP", {exact: true})).toBeVisible({timeout: 180_000});
    const metrics = page.locator("[data-pokie-summary-metrics]");
    await expect(metrics).toContainText("Max win (× bet)");
    await expect(metrics).toContainText("10.0000");
    // A game without free games must not label its exact figure as a whole-round-with-free-games number.
    await expect(page.getByText("Whole round (incl. free games)", {exact: true})).toHaveCount(0);

    // The generated runtime must load the max-win decorator, not just cap exact math. Before that
    // export/outcome inspection failed with "VideoSlotWithMaxWinSession is not a constructor".
    await page.getByRole("button", {name: "Build/Export", exact: true}).click();
    await expect(page.getByText("Outcome table", {exact: true}).first()).toBeVisible({timeout: 60_000});
    await expect(page.getByText("Unavailable for this project", {exact: true})).toHaveCount(0);

    // The same generated runtime must open and spin in the design Preview. The game-level schema and
    // the composed max-win session schema have to agree, or the session fails as "corrupt-state".
    await page.getByRole("button", {name: "Preview", exact: true}).click();
    await expect(page.locator('[data-pokie-preview-player="true"]')).toBeVisible({timeout: 120_000});
    await page.locator('[data-pokie-preview-spin="true"]').click();
    await expect(page.getByText(/couldn't be completed/i)).toHaveCount(0);
    await expect(page.locator('[data-pokie-preview-credits="true"]')).not.toHaveText("1000.00", {timeout: 30_000});
});

test("Create keeps the first click that blurs an edited field", async ({page}) => {
    test.setTimeout(180_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill(`blur-create-${Date.now()}`);
    await page.getByLabel("Game name").fill("Blur Create");
    // Deliberately do not press Tab or wait for the debounce: the click itself commits the blur
    // and used to be swallowed when the primary action re-rendered as disabled before mouseup.
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
});

test("a saved structural ways design can be scaled to about 96% from Overview", async ({page}) => {
    test.setTimeout(300_000);
    const id = `saved-scale-${Date.now()}`;
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: /Select Ways Slot/}).click();
    await page.getByLabel("Game id").fill(id);
    await page.getByLabel("Game name").fill("Saved Scale");
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 120_000});
    await page.getByRole("button", {name: "Overview", exact: true}).click();
    await page.getByRole("button", {name: "Calculate", exact: true}).click();
    await expect(page.getByText("Exact RTP", {exact: true})).toBeVisible({timeout: 180_000});
    await page.getByRole("button", {name: "Scale paytable to 96% RTP"}).click();
    const result = page.locator('[data-pokie-balance-paytable-result="true"]');
    await expect(result).toBeVisible({timeout: 120_000});
    await expect(result).toContainText(/9[5-6]\.\d{4}%/);
});

test("the scatter/free-games wizard keeps its primary actions visible", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Mechanics/}).click();
    await page.getByRole("button", {name: "Set up scatter + free games"}).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(600);
    await expect(page.locator('[data-pokie-free-games-actions="true"]')).toBeInViewport();
    await expect(page.getByRole("button", {name: "Add scatter and free games"})).toBeInViewport();
});

test("a free-games design can be scaled to a whole-round target and saved as a separate project", async ({page}) => {
    test.setTimeout(360_000);
    const id = `feature-scale-${Date.now()}`;
    const variantId = `${id}-variant`;
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill(id);
    await page.getByLabel("Game name").fill("Feature Scale E2E");
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 120_000});
    await page.getByRole("button", {name: "Game design", exact: true}).click();
    await page.waitForTimeout(1500);
    await page.getByRole("tab", {name: /Mechanics/}).click();
    await page.getByRole("button", {name: "Set up scatter + free games"}).click();
    const wizard = page.getByRole("dialog");
    await expect(wizard.getByRole("switch", {name: /Also add .* as a Wild/})).toBeChecked();
    await wizard.getByRole("button", {name: "Add scatter and free games"}).click();
    await page.getByRole("button", {name: "Save"}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 120_000});
    await page.getByRole("button", {name: "Overview", exact: true}).click();
    await page.getByRole("button", {name: "Calculate", exact: true}).click();
    await expect(page.locator("[data-pokie-summary-metrics]")).toBeVisible({timeout: 240_000});
    const scope = page.getByRole("combobox", {name: "Paytable scale RTP scope"});
    await expect(scope).toBeVisible({timeout: 60_000});
    await scope.click();
    await page.getByRole("option", {name: /Whole paid round/}).click();
    await expect(scope).toHaveValue(/Whole paid round/);
    await page.getByRole("button", {name: "Scale paytable to 96% RTP"}).click();
    const result = page.locator('[data-pokie-balance-paytable-result="true"]');
    await expect(result).toBeVisible({timeout: 240_000});
    await expect(result).toContainText(/Target Whole paid round .*96\.0000%/);
    await expect(result).toContainText("Hit frequency (paid spins)");
    await result.getByRole("button", {name: "Save as new project"}).click();
    const saveDialog = page.getByRole("dialog");
    await expect(saveDialog).toBeVisible();
    await saveDialog.getByLabel("New Game id").fill(variantId);
    await saveDialog.getByLabel("New Game name").fill("Feature Scale Variant");
    await saveDialog.getByRole("button", {name: "Create new project"}).click();
    await expect(saveDialog.getByText("New project created")).toBeVisible({timeout: 60_000});
    await expect(saveDialog).toContainText("The original is unchanged");
});

test("a non-numeric bet draft stays visible, explains itself, and blocks saving until fixed", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Bets/}).click();
    const bet = page.getByRole("textbox", {name: "Bet 1", exact: true});
    const create = page.getByRole("button", {name: /^(Create|Checking design…)$/});
    await expect(bet).toHaveValue("1");

    // The old behavior restored the committed value but still let Save succeed, so the author never
    // saw that their edit had been discarded. Keep the exact draft visible and block Save instead.
    await bet.fill("abc");
    await bet.blur();
    await expect(bet).toHaveValue("abc");
    await expect(bet).toHaveAttribute("data-error", "true");
    await expect(page.locator("[data-pokie-field-issues]")).toBeVisible();
    await expect(create).toBeEnabled();

    await bet.fill("");
    await bet.blur();
    await expect(bet).toHaveValue("");
    await expect(page.locator("[data-pokie-field-issues]")).toBeVisible();
    await expect(create).toBeEnabled();

    await bet.fill("-5");
    await bet.blur();
    await expect(bet).toHaveValue("-5");
    await expect(page.getByText("Enter a bet amount greater than 0.").first()).toBeVisible();
    await expect(create).toBeEnabled();

    await bet.fill("0");
    await bet.blur();
    await expect(bet).toHaveValue("0");
    await expect(page.getByText("Enter a bet amount greater than 0.").first()).toBeVisible();
    await expect(create).toBeEnabled();

    await bet.fill("1");
    await bet.blur();
    await expect(bet).toHaveValue("1");
    await expect(page.locator("[data-pokie-field-issues]")).toHaveCount(0);
    await expect(page.locator("#blueprint-create-game")).toHaveAttribute("data-pokie-validation-state", "ok", {timeout: 60_000});
});

test("adding a duplicate available bet explains itself instead of creating a second level", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Bets/}).click();
    const betInputs = page.getByLabel(/^Bet \d+$/);
    const newBet = page.getByLabel("New bet amount");
    const add = page.getByRole("button", {name: "Add bet", exact: true});
    await expect(betInputs).toHaveCount(3);

    await newBet.fill("1");
    await add.click();
    await expect(page.getByText("1 is already an available bet. Edit that level instead.")).toBeVisible();
    await expect(betInputs).toHaveCount(3);

    await newBet.fill("10");
    await add.click();
    await expect(betInputs).toHaveCount(4);
    await expect(page.getByLabel("Bet 4", {exact: true})).toHaveValue("10");
});

test("a negative max-win cap stays visible, explains itself, and blocks saving", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    const maxWin = page.getByLabel("Max win cap");
    const create = page.getByRole("button", {name: /^(Create|Checking design…)$/});
    await expect(maxWin).toHaveValue("");

    await maxWin.fill("-5");
    await maxWin.blur();
    await expect(maxWin).toHaveValue("-5");
    await expect(page.getByText("Enter a max win cap greater than 0.").first()).toBeVisible();
    await expect(page.locator("[data-pokie-field-issues]")).toBeVisible();
    await expect(create).toBeEnabled();

    await maxWin.fill("10");
    await maxWin.blur();
    await expect(maxWin).toHaveValue("10");
    await expect(page.locator("[data-pokie-field-issues]")).toHaveCount(0);
    await expect(page.locator("#blueprint-create-game")).toHaveAttribute("data-pokie-validation-state", "ok", {timeout: 60_000});
});

test("a non-numeric payout draft stays visible, explains itself, and blocks saving", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Paytable/}).click();
    const payout = page.getByRole("textbox", {name: "A, 3 symbols payout"});
    const create = page.getByRole("button", {name: /^(Create|Checking design…)$/});
    await expect(payout).toHaveValue("4.8");

    await payout.fill("abc");
    await payout.blur();
    await expect(payout).toHaveValue("abc");
    await expect(page.getByText("Payout must be a number.").first()).toBeVisible();
    await expect(page.locator("[data-pokie-field-issues]")).toBeVisible();
    await expect(create).toBeEnabled();

    await payout.fill("4.8");
    await payout.blur();
    await expect(payout).toHaveValue("4.8");
    await expect(page.locator("[data-pokie-field-issues]")).toHaveCount(0);
    await expect(page.locator("#blueprint-create-game")).toHaveAttribute("data-pokie-validation-state", "ok", {timeout: 60_000});
});

test("Symbols page shows visual cards with payouts, reel placement and role choices", async ({page}) => {
    await page.setViewportSize({width: 1920, height: 1200});
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Symbols/}).click();

    await expect(page.locator(".studio-symbol-card")).toHaveCount(4);
    const first = page.locator(".studio-symbol-card").first();
    const symbolInput = page.getByRole("textbox", {name: "Symbol 1 id"});
    await expect(symbolInput).toBeVisible();
    expect(await symbolInput.evaluate((input) => input.getBoundingClientRect().width)).toBeGreaterThan(140);
    const cardLayout = await first.evaluate((card) => {
        const tile = card.querySelector(".studio-symbol-tile")?.getBoundingClientRect();
        const actions = card.querySelector(".studio-symbol-card-actions")?.getBoundingClientRect();
        return {tileBottom: tile?.bottom ?? 0, actionsTop: actions?.top ?? 0};
    });
    expect(cardLayout.actionsTop).toBeGreaterThanOrEqual(cardLayout.tileBottom - 1);
    await expect(first.locator(".studio-symbol-pay-chip").first()).toContainText(/3×\s*4\.8/);
    await expect(first.locator(".studio-symbol-reel-pill[data-present='true']")).toHaveCount(5);
    await expect(first).toContainText("5 of 5 reels");

    await page.getByRole("checkbox", {name: "Symbol 1 is wild"}).check();
    await expect(first).toHaveAttribute("data-role", "wild");
    await page.getByRole("checkbox", {name: "Symbol 1 is scatter"}).check();
    await expect(first).toHaveAttribute("data-role", "scatter");
    await expect(page.getByRole("checkbox", {name: "Symbol 1 is wild"})).not.toBeChecked();
    await expect(page.locator(".studio-symbol-add-panel")).toBeVisible();
});

test("Symbols pick-for-me picks royals with distinct wild/scatter and Paytable pick-for-me fills it", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /^Symbols/}).click();
    await page.locator("[data-pokie-symbols-random]").click();
    const ids = page.getByRole("textbox", {name: /^Symbol \d+ id$/});
    const symbolCount = await ids.count();
    expect(symbolCount).toBeGreaterThanOrEqual(4);
    expect(symbolCount).toBeLessThanOrEqual(6);
    const royals = ["A", "K", "Q", "J", "10", "9", "8"];
    const wildSymbols: string[] = [];
    const scatterSymbols: string[] = [];
    for (let index = 0; index < symbolCount; index += 1) {
        await expect(ids.nth(index)).toHaveValue(royals[index]!);
        const symbol = (await ids.nth(index).inputValue()) as string;
        const wild = await page.getByRole("checkbox", {name: `Symbol ${index + 1} is wild`}).isChecked();
        const scatter = await page.getByRole("checkbox", {name: `Symbol ${index + 1} is scatter`}).isChecked();
        expect(wild && scatter).toBe(false);
        if (wild) wildSymbols.push(symbol);
        if (scatter) scatterSymbols.push(symbol);
    }
    expect(wildSymbols.length).toBeLessThanOrEqual(1);
    expect(scatterSymbols.length).toBeLessThanOrEqual(1);
    for (const symbol of wildSymbols) expect(scatterSymbols).not.toContain(symbol);

    await page.getByRole("tab", {name: /^Paytable/}).click();
    await page.locator("[data-pokie-paytable-random]").click();
    const payouts = page.getByRole("textbox", {name: /symbols payout$/});
    const expectedRows = (symbolCount - wildSymbols.length - scatterSymbols.length) * 3 + scatterSymbols.length * 4;
    await expect(payouts).toHaveCount(expectedRows);
    const regularSymbol = royals.slice(0, symbolCount).find((symbol) => !wildSymbols.includes(symbol) && !scatterSymbols.includes(symbol));
    expect(regularSymbol).toBeDefined();
    await expect(page.getByRole("textbox", {name: `${regularSymbol}, 3 symbols payout`})).toHaveValue(/^\d+$/);
    if (scatterSymbols.length > 0) {
        await expect(page.getByRole("textbox", {name: `${scatterSymbols[0]}, 2 symbols payout`})).toHaveValue(/^\d+$/);
    }
});

test("Paytable pick-for-me fills whole-number rows and Delete all clears it", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /^Symbols/}).click();
    for (const symbol of ["A", "B"]) {
        await page.getByLabel("New symbol id").fill(symbol);
        await page.getByRole("button", {name: "Add symbol", exact: true}).click();
    }
    await page.getByRole("tab", {name: /^Paytable/}).click();
    const payouts = page.getByRole("textbox", {name: /symbols payout$/});
    await expect(payouts).toHaveCount(0);

    await page.locator("[data-pokie-paytable-random]").click();
    await expect(payouts).toHaveCount(6);
    const values = await payouts.evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
    for (const value of values) {
        expect(value).toMatch(/^\d+$/);
        expect(Number(value)).toBeGreaterThan(0);
    }

    await page.getByRole("button", {name: "Delete all", exact: true}).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Delete every payout row");
    await dialog.getByRole("button", {name: "Confirm", exact: true}).click();
    await expect(payouts).toHaveCount(0);
});

test("Layout Pick size for me leaves lines alone and Pick lines for me rerolls them separately", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /^Layout/}).click();
    await page.locator("[data-pokie-layout-random-size]").click();
    const reels = Number(await page.locator('[data-pokie-layout-count="reels"]').innerText());
    const rows = Number(await page.locator('[data-pokie-layout-count="rows"]').innerText());
    expect([4, 5, 6]).toContain(reels);
    expect([3, 4]).toContain(rows);
    await expect(page.locator("[data-pokie-layout-preview] .board-cell")).toHaveCount(reels * rows);
    const cards = page.locator(".studio-payline-card");
    await expect(cards).toHaveCount(0);

    await page.locator("[data-pokie-paylines-random]").click();
    const generatedCount = await cards.count();
    expect(generatedCount).toBeGreaterThanOrEqual(5);
    expect(generatedCount).toBeLessThanOrEqual(50);
});

test("Bets pick-for-me, Add bet suggestion and Delete all work together", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /^Bets/}).click();
    const newBet = page.getByRole("textbox", {name: "New bet amount"});
    await expect(newBet).toHaveValue("2");
    await page.locator("[data-pokie-bets-random]").click();
    const bets = page.getByRole("textbox", {name: /^Bet \d+$/});
    const count = await bets.count();
    expect(count).toBeGreaterThanOrEqual(6);
    expect(count).toBeLessThanOrEqual(9);
    const values = await bets.evaluateAll((inputs) => inputs.map((input) => Number((input as HTMLInputElement).value)));
    expect(values).toEqual([...values].sort((left, right) => left - right));
    expect(values[0]).toBeLessThanOrEqual(5);
    expect(values[values.length - 1]).toBeGreaterThanOrEqual(10);
    for (const value of values) {
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThan(0);
    }
    const suggested = Number(await newBet.inputValue());
    expect(Number.isInteger(suggested)).toBe(true);
    expect(suggested).toBeGreaterThan(values[values.length - 1]);

    await page.locator("[data-pokie-bets-delete-all]").click();
    await page.getByRole("dialog").getByRole("button", {name: "Confirm", exact: true}).click();
    await expect(bets).toHaveCount(0);
    await expect(newBet).toHaveValue("1");
    await page.getByRole("button", {name: "Add bet", exact: true}).click();
    await expect(bets).toHaveCount(1);
    await expect(bets.nth(0)).toHaveValue("1");
    await expect(newBet).toHaveValue("2");
});

test("every pick-for-me action shares the sparkle face and secondary style", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    for (const tab of [/^Symbols/, /^Paytable/, /^Bets/, /^Layout/, /^Reels/]) {
        await page.getByRole("tab", {name: tab}).click();
        const button = page.locator("[data-pokie-pick-for-me]:visible").first();
        await expect(button).toBeVisible();
        await expect(button).toHaveAttribute("data-variant", "light");
        await expect(button).toContainText(/Pick.* for me/);
        await expect(button.locator("svg")).toHaveCount(1);
    }
    await expect(page.getByRole("button", {name: /^Random/})).toHaveCount(1);
    await expect(page.getByRole("button", {name: "Random stop", exact: true})).toBeVisible();
});

test("adding a payout suggests the next tier from the symbol's own progression", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /^Symbols/}).click();
    await page.getByLabel("New symbol id").fill("A");
    await page.getByRole("button", {name: "Add symbol", exact: true}).click();
    await page.getByLabel("New symbol id").fill("B");
    await page.getByRole("button", {name: "Add symbol", exact: true}).click();
    await page.waitForFunction(() => {
        const state = document.getElementById("blueprint-create-game")?.getAttribute("data-pokie-validation-state");
        return state === "invalid" || state === "ok";
    });
    await expect(page.getByRole("tab", {name: /^Symbols/})).toHaveAttribute("aria-selected", "true");

    await page.getByRole("tab", {name: /^Paytable/}).click();
    await page.getByRole("combobox", {name: "Symbol"}).click();
    await page.getByRole("option", {name: "A", exact: true}).click();
    const matchCount = page.getByRole("textbox", {name: "Match count", exact: true});
    const payout = page.getByRole("textbox", {name: "Payout", exact: true});
    await expect(matchCount).toHaveValue("3");
    await expect(payout).toHaveValue("1");

    await matchCount.fill("2");
    await payout.fill("1");
    await page.getByRole("button", {name: "Add payout", exact: true}).click();
    await expect(page.getByRole("textbox", {name: "A, 2 symbols payout"})).toHaveValue("1");
    await expect(matchCount).toHaveValue("3");
    await expect(payout).toHaveValue("2");
    await expect(page.locator("[data-pokie-paytable-suggestion=true]")).toContainText("A 3 → 2× bet");

    await page.getByRole("button", {name: "Add payout", exact: true}).click();
    await expect(page.getByRole("textbox", {name: "A, 3 symbols payout"})).toHaveValue("2");
    await expect(matchCount).toHaveValue("4");
    await expect(payout).toHaveValue("4");
    await expect(page.locator("[data-pokie-paytable-suggestion=true]")).toContainText("A 4 → 4× bet");

    await page.getByRole("button", {name: "Add payout", exact: true}).click();
    await expect(page.getByRole("textbox", {name: "A, 4 symbols payout"})).toHaveValue("4");
    await expect(matchCount).toHaveValue("5");
    await expect(payout).toHaveValue("8");
    await page.getByRole("button", {name: "Add payout", exact: true}).click();
    await expect(page.getByRole("textbox", {name: "A, 5 symbols payout"})).toHaveValue("8");

    // A is complete; the add row advances to the next symbol that still has a free tier.
    await expect(page.getByRole("combobox", {name: "Symbol"})).toHaveValue("B");
    await expect(matchCount).toHaveValue("3");
    await expect(payout).toHaveValue("2");
    await expect(page.locator("[data-pokie-paytable-suggestion=true]")).toContainText("B 3 → 2× bet");
});

test("a 3/4/5 progression advances to the next symbol instead of backfilling a 2-of-a-kind tier", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /^Symbols/}).click();
    for (const symbol of ["A", "B"]) {
        await page.getByLabel("New symbol id").fill(symbol);
        await page.getByRole("button", {name: "Add symbol", exact: true}).click();
    }

    await page.getByRole("tab", {name: /^Paytable/}).click();
    await page.getByRole("combobox", {name: "Symbol"}).click();
    await page.getByRole("option", {name: "A", exact: true}).click();
    const matchCount = page.getByRole("textbox", {name: "Match count", exact: true});
    const payout = page.getByRole("textbox", {name: "Payout", exact: true});
    await expect(matchCount).toHaveValue("3");
    await expect(payout).toHaveValue("1");
    const add = page.getByRole("button", {name: "Add payout", exact: true});
    for (const [tier, award] of [["3", "1"], ["4", "2"], ["5", "4"]] as const) {
        await expect(matchCount).toHaveValue(tier);
        await expect(payout).toHaveValue(award);
        await add.click();
    }

    await expect(page.getByRole("textbox", {name: "A, 5 symbols payout"})).toHaveValue("4");
    await expect(page.getByRole("textbox", {name: "A, 2 symbols payout"})).toHaveCount(0);
    await expect(page.getByRole("combobox", {name: "Symbol"})).toHaveValue("B");
    await expect(matchCount).toHaveValue("3");
    await expect(payout).toHaveValue("1");
});

test("adding an impossible or duplicate paytable row explains itself without changing the table", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Paytable/}).click();
    const payouts = page.getByRole("textbox", {name: /symbols payout$/});
    const matchCount = page.getByLabel("Match count");
    const payout = page.getByLabel("Payout", {exact: true});
    const add = page.getByRole("button", {name: "Add payout"});
    const error = page.locator("[data-pokie-paytable-add-error='true']");
    await expect(payouts).toHaveCount(12);

    await page.getByRole("combobox", {name: "Symbol"}).click();
    await page.getByRole("option", {name: "A", exact: true}).click();

    // A fractional or out-of-range match count used to be added as an invalid row, leaving the author
    // to discover the problem only after validation had already blocked saving.
    await matchCount.fill("3.5");
    await payout.fill("5");
    await add.click();
    await expect(error).toContainText("Enter a whole match count between 2 and 5.");
    await expect(payouts).toHaveCount(12);
    await matchCount.fill("99");
    await add.click();
    await expect(error).toContainText("Enter a whole match count between 2 and 5.");
    await expect(payouts).toHaveCount(12);

    // The same symbol/match pair must not silently replace an existing payout.
    await matchCount.fill("3");
    await add.click();
    await expect(error).toContainText("A, 3 already has a payout. Edit that row instead.");
    await expect(page.getByRole("textbox", {name: "A, 3 symbols payout"})).toHaveValue("4.8");
    await expect(payouts).toHaveCount(12);

    await payout.fill("abc");
    await add.click();
    await expect(error).toContainText("Enter a payout of 0 or more.");
    await expect(payouts).toHaveCount(12);

    await page.getByRole("combobox", {name: "Symbol"}).click();
    await page.getByRole("option", {name: "K", exact: true}).click();
    await matchCount.fill("2");
    await payout.fill("0.5");
    await add.click();
    await expect(error).toHaveCount(0);
    await expect(payouts).toHaveCount(13);
    await expect(page.getByRole("textbox", {name: "K, 2 symbols payout"})).toHaveValue("0.5");
});

test("a relative build output path previews the same destination the path hint reports", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await openDeveloperTools(page);
    await page.getByRole("tab", {name: "Build", exact: true}).click();
    const outDir = page.getByRole("textbox", {name: "Output directory (optional)"});
    await outDir.fill("qa-relative-path-check");
    const hint = page.getByText(/^Resolves to: /);
    await expect(hint).toBeVisible({timeout: 30_000});
    const hintDestination = (await hint.textContent())!.replace(/^Resolves to: /, "");

    await page.getByRole("button", {name: "Build Preview"}).click();
    const previewDestination = page.getByText(/^Destination: /);
    await expect(previewDestination).toBeVisible({timeout: 60_000});
    const destination = (await previewDestination.textContent())!
        .replace(/^Destination: /, "")
        .replace(/ \((?:new or empty directory|new directory|existing empty directory|unavailable)\)$/, "");
    expect(destination).toBe(hintDestination);
});

test("Browse uses the browser's native file dialog and uploads when the server is headless", async ({page}) => {
    await page.route("**/api/home/fs/native-browse", (route) => route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({status: "unavailable", reason: "No graphical display was detected on the machine running Studio's server."}),
    }));
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-upload-picker-e2e-"));
    const design = path.join(folder, "uploaded.json");
    fs.writeFileSync(design, "{}");
    try {
        await page.goto("/#/home/projects");
        await page.getByRole("button", {name: "Add project", exact: true}).first().click();
        const location = page.getByRole("textbox", {name: "Game location"});
        const field = page.locator("[data-pokie-path-input]").filter({has: location});
        await field.getByRole("button", {name: "Browse…"}).click();
        const chooserPromise = page.waitForEvent("filechooser");
        await page.getByRole("menuitem", {name: "Choose a file…"}).click();
        const chooser = await chooserPromise;
        await chooser.setFiles(design);
        await expect(location).toHaveValue(/pokie-studio-uploads\/.*uploaded\.json$/);
        await expect(page.getByRole("dialog")).toHaveCount(1);
        await expect(page.getByText("Studio file browser")).toHaveCount(0);
    } finally {
        fs.rmSync(folder, {recursive: true, force: true});
    }
});

test("Browse uploads a browser-picked folder when the server is headless", async ({page}) => {
    await page.route("**/api/home/fs/native-browse", (route) => route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({status: "unavailable", reason: "No graphical display was detected on the machine running Studio's server."}),
    }));
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-folder-upload-e2e-"));
    const project = path.join(root, "my-game");
    fs.mkdirSync(path.join(project, "assets"), {recursive: true});
    fs.writeFileSync(path.join(project, "index.html"), "<!doctype html>");
    fs.writeFileSync(path.join(project, "assets", "note.txt"), "hello");
    try {
        await page.goto("/#/home/projects");
        await page.getByRole("button", {name: "Add project", exact: true}).first().click();
        const location = page.getByRole("textbox", {name: "Game location"});
        const field = page.locator("[data-pokie-path-input]").filter({has: location});
        await field.getByRole("button", {name: "Browse…"}).click();
        const chooserPromise = page.waitForEvent("filechooser");
        await page.getByRole("menuitem", {name: "Choose a folder…"}).click();
        const chooser = await chooserPromise;
        await chooser.setFiles(project);
        await expect(location).toHaveValue(/pokie-studio-uploads\/.*\/my-game$/);
        const uploaded = await location.inputValue();
        const response = await page.request.get(`/api/home/fs/browse?path=${encodeURIComponent(uploaded)}`);
        expect(response.ok()).toBe(true);
        const view = await response.json() as {entries: Array<{name: string; isDirectory: boolean}>};
        expect(view.entries.map((entry) => entry.name)).toContain("assets");
        expect(view.entries.map((entry) => entry.name)).toContain("index.html");
    } finally {
        fs.rmSync(root, {recursive: true, force: true});
    }
});

test("the game design form has no custom edit-history controls", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Paytable/}).click();
    const payout = page.getByRole("textbox", {name: "A, 3 symbols payout"});
    await payout.fill("9");
    await payout.blur();
    await expect(payout).toHaveValue("9");
    await expect(page.locator("[data-pokie-edit-history]")).toHaveCount(0);
    await expect(page.getByRole("button", {name: "Undo edit", exact: true})).toHaveCount(0);
    await expect(page.getByRole("button", {name: "Redo edit", exact: true})).toHaveCount(0);
});

test("reordering bet modes moves their displayed values with them", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Bets/}).click();
    await page.getByRole("button", {name: "Add bet mode"}).click();
    await page.getByRole("button", {name: "Add bet mode"}).click();
    const fill = async (name: string, value: string): Promise<void> => {
        const field = page.getByRole("textbox", {name, exact: true});
        await field.fill(value);
        await field.blur();
    };
    await fill("Bet mode 1 id", "alpha");
    await fill("Bet mode 1 label", "Alpha");
    await fill("Bet mode 1 cost multiplier", "1");
    await fill("Bet mode 2 id", "beta");
    await fill("Bet mode 2 label", "Beta");
    await fill("Bet mode 2 cost multiplier", "2");

    const values = (suffix: string): Promise<string[]> =>
        page.getByRole("textbox", {name: new RegExp(`^Bet mode \\d+ ${suffix}$`)}).evaluateAll((els) =>
            els.map((element) => (element as HTMLInputElement).value),
        );

    await page.getByRole("button", {name: "Move bet mode 2 up"}).click();
    // The old uncontrolled rows kept showing alpha/beta after the array became beta/alpha, so the
    // next edit silently changed the wrong mode. Controlled buffered inputs must follow the reorder.
    await expect.poll(() => values("id")).toEqual(["beta", "alpha"]);
    await expect.poll(() => values("label")).toEqual(["Beta", "Alpha"]);
    await expect.poll(() => values("cost multiplier")).toEqual(["2", "1"]);

    await fill("Bet mode 1 id", "edited-first");
    await expect.poll(() => values("id")).toEqual(["edited-first", "alpha"]);
    await expect.poll(() => values("label")).toEqual(["Beta", "Alpha"]);
});

test("Overview groups the design into visual cards with a board, paylines and reels", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Overview/}).click();

    const board = page.locator("[data-pokie-summary-board] [data-pokie-board-preview]");
    await expect(board).toBeVisible();
    await expect(board.locator(".board-cell")).toHaveCount(15);
    await expect(page.locator(".studio-summary-payline")).toHaveCount(5);
    await expect(page.locator(".studio-summary-payline").first()).toContainText("Payline 1: 1 → 1 → 1 → 1 → 1");
    await page.locator(".studio-summary-payline").nth(3).click();
    await expect(page.locator(".studio-summary-payline").nth(3)).toHaveAttribute("data-active", "true");
    await expect(page.locator(".studio-summary-symbol-card")).toHaveCount(4);
    await expect(page.locator(".studio-summary-window-grid")).toBeVisible();
    await expect(page.locator(".studio-summary-strip-card")).toHaveCount(5);
    await expect(page.locator(".studio-summary-paytable-symbol")).toHaveCount(4);
    await page.getByRole("button", {name: "Calculate", exact: true}).click();
    await expect(page.locator("[data-pokie-summary-metrics]").first()).toBeVisible({timeout: 120_000});
    await expect(page.locator(".studio-summary-card:not(.studio-summary-combination-explorer)")).toHaveCount(9);
    const sectionBorders = await page.locator(".studio-summary-card").evaluateAll((cards) => cards.map((card) => {
        const style = getComputedStyle(card);
        return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth];
    }));
    expect(sectionBorders.flat().every((width) => width === "0px")).toBe(true);
});

test("Overview cards open the editor for their own section", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Overview/}).click();
    await expect(page.locator("[data-pokie-summary-edit]")).toHaveCount(8);
    await page.locator('.studio-summary-card[aria-label="Layout"]').getByRole("button", {name: "Edit Layout"}).click();
    await expect(page.getByRole("tab", {name: /^Layout/})).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", {name: /^Overview/}).click();
    await page.locator('.studio-summary-card[aria-label="Mechanics"]').getByRole("button", {name: "Edit Mechanics"}).click();
    await expect(page.getByRole("tab", {name: /^Mechanics/})).toHaveAttribute("aria-selected", "true");
});

test("a saved project's Overview cards open their own design section", async ({page}) => {
    test.setTimeout(180_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill(`overview-edit-${Date.now()}`);
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    await page.getByRole("button", {name: "Overview", exact: true}).click();

    const symbolsCard = page.locator('.studio-summary-card[aria-label="Symbols"]');
    await expect(symbolsCard.getByRole("button", {name: "Edit Symbols"})).toBeVisible({timeout: 60_000});
    await symbolsCard.getByRole("button", {name: "Edit Symbols"}).click();
    // The shell leaves its single-section Overview, so the request must survive that switch.
    await expect(page.getByRole("tab", {name: /^Symbols/})).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-pokie-symbols-toolbar="true"]')).toBeVisible();
    await expect(page).toHaveURL(/\/gameModel$/);

    await page.getByRole("button", {name: "Overview", exact: true}).click();
    await page.locator('.studio-summary-card[aria-label="Paytable"]').getByRole("button", {name: "Edit Paytable"}).click();
    await expect(page.getByRole("tab", {name: /^Paytable/})).toHaveAttribute("aria-selected", "true");
});

test("Create a random game works on a blank draft and asks before replacing a filled one", async ({page}) => {
    test.setTimeout(60_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await expect(page.getByRole("tab", {name: /^Overview/})).toHaveAttribute("aria-selected", "true");
    const createRandom = page.locator('[data-pokie-create-random-game="true"]');
    await expect(createRandom).toHaveText(/Create a random game/);
    await createRandom.click();
    await expect(page.getByText("Random game created", {exact: true})).toBeVisible({timeout: 30_000});
    await expect(createRandom).toBeEnabled({timeout: 30_000});
    await expect(page.getByRole("tab", {name: /^Overview/})).toHaveAttribute("aria-selected", "true");
    await createRandom.click();
    await expect(page.getByRole("dialog")).toContainText("Create a random game? Every section in this draft will be overwritten.");
});

test("Create a random game keeps a saved project tied to its source", async ({page}) => {
    test.setTimeout(180_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill(`random-source-${Date.now()}`);
    await page.getByLabel("Game name").fill("Random Source Project");
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 120_000});
    await page.getByRole("button", {name: "Overview", exact: true}).click();
    await expect(page.locator("[data-pokie-summary]")).toBeVisible({timeout: 120_000});

    const createRandom = page.locator('[data-pokie-create-random-game="true"]');
    await createRandom.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({timeout: 10_000});
    await dialog.getByRole("button", {name: "Confirm", exact: true}).click();
    await expect(page.getByText("Random game created", {exact: true})).toBeVisible({timeout: 60_000});
    await expect(page.locator("[data-pokie-project-path]")).toBeVisible();
    await expect(page.getByText("Draft · not saved", {exact: true})).toHaveCount(0);
});

test("Preview plays the current draft and restarts with a fresh balance", async ({page}) => {
    test.setTimeout(180_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Preview/}).click();

    await expect(page.locator('[data-pokie-preview-player="true"]')).toBeVisible({timeout: 120_000});
    await expect(page.locator(".studio-preview-player .player-cell")).toHaveCount(15);
    await expect(page.locator('[data-pokie-preview-finish="true"]')).toHaveCount(0);
    const credits = page.locator(".studio-preview-player .player-round-total").first().locator("dd");
    await expect(credits).toHaveText("1000.00");
    const normalizeBox = (box: {x: number; y: number; width: number; height: number} | null) =>
        box === null ? null : [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)];
    const spin = page.locator('[data-pokie-preview-spin="true"]');
    const grid = page.locator(".studio-preview-player .pokie-player-grid-scroll");
    const spinBefore = normalizeBox(await spin.boundingBox());
    const gridBefore = normalizeBox(await grid.boundingBox());

    await spin.click();
    await expect(credits).not.toHaveText("1000.00", {timeout: 30_000});
    await page.waitForFunction(() => !document.querySelector('[data-pokie-preview-spin="true"]')?.hasAttribute("data-loading"));
    expect(normalizeBox(await spin.boundingBox())).toEqual(spinBefore);
    expect(normalizeBox(await grid.boundingBox())).toEqual(gridBefore);
    await expect(page.locator(".studio-preview-player .player-cell").first()).toHaveCSS("animation-name", "none");
    await expect(page.locator(".studio-preview-player .player-cell").first()).toHaveCSS("transition-duration", "0s");
    await expect(page.locator(".studio-preview-player .player-bet-option")).toHaveCount(3);

    await page.locator('[data-pokie-preview-scenarios="true"]').click();
    const scenariosPanel = page.locator('[data-pokie-preview-scenarios-panel="true"]');
    await expect(scenariosPanel).toBeVisible();
    await expect(scenariosPanel.getByRole("button", {name: "Any win", exact: true})).toBeVisible();
    await expect(scenariosPanel.getByRole("button", {name: "A × 3", exact: true})).toBeVisible();
    const panelFits = await page.evaluate(() => {
        const panel = document.querySelector('[data-pokie-preview-scenarios-panel="true"]');
        const box = panel?.getBoundingClientRect();
        const card = document.querySelector(".studio-preview-card")?.getBoundingClientRect();
        return box !== undefined && card !== undefined && box.left >= card.left && box.right <= card.right + 1;
    });
    expect(panelFits).toBe(true);
    await scenariosPanel.getByRole("button", {name: "Any win", exact: true}).click();
    await expect(scenariosPanel).toHaveCount(0);
    await expect(page.locator('[data-pokie-preview-scenarios="true"]')).toBeEnabled({timeout: 60_000});
    await expect(page.locator('[data-pokie-preview-status="true"]')).toHaveText("", {timeout: 30_000});
    expect(normalizeBox(await spin.boundingBox())).toEqual(spinBefore);

    const winningBadge = page.locator(".player-wins-list .player-highlight-button").first();
    await expect(winningBadge).toBeVisible();
    await winningBadge.click();
    await expect(winningBadge).toHaveAttribute("data-studio-selected", "true");
    await expect(page.locator(".player-cell[data-studio-trace]").first()).toBeVisible();
    await winningBadge.click();
    await expect(page.locator(".player-cell[data-studio-trace]")).toHaveCount(0);

    await page.locator(".player-lines-details summary").click();
    const lineBadge = page.locator(".player-lines-list .player-highlight-button").first();
    await lineBadge.click();
    await expect(lineBadge).toHaveAttribute("data-studio-selected", "true");
    await expect(page.locator(".player-cell[data-studio-trace]")).toHaveCount(5);

    await page.getByRole("button", {name: "Restart preview"}).click();
    await expect(page.locator('[data-pokie-preview-player="true"]')).toBeVisible({timeout: 120_000});
    await expect(page.locator(".studio-preview-player .player-round-total").first().locator("dd")).toHaveText("1000.00", {timeout: 120_000});
});

test("Preview asks for a complete design before it unlocks play", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /^Preview/}).click();
    const blocked = page.locator("[data-pokie-preview-blocked]");
    await expect(blocked).toBeVisible();
    const openSummary = blocked.getByRole("button", {name: "Open Overview"});
    await expect(openSummary).toBeVisible({timeout: 30_000});
    await expect(blocked).toContainText("Finish the design first");
    const issues = blocked.locator('[data-pokie-preview-issues="true"] li');
    await expect(issues.first()).toBeVisible();
    await expect(blocked).toContainText("Add at least one symbol.");
    await expect(blocked).toContainText("Add at least one payout.");
    await expect(blocked.locator(".studio-preview-issue-section").first()).toBeVisible();
    await openSummary.click();
    await expect(page.getByRole("tab", {name: /^Overview/})).toHaveAttribute("aria-selected", "true");
});

test("Reels starts clean and whole sequences begin from the current strips without an error wall", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    await expect(page.locator("[data-pokie-reels-issues]")).toHaveCount(0);
    await expect(page.getByRole("button", {name: /Reel 1/})).toBeVisible();

    await page.getByRole("radio", {name: "Whole-sequence variants (advanced)", exact: true}).check({force: true});
    const exact = page.getByLabel("Exact ordered symbols (one per line)");
    await expect(exact).toHaveValue("A\nK\nQ\nJ\nJ");
    await expect(page.locator("[data-pokie-reel-sequence-errors]")).toHaveCount(0);
    await expect(page.getByText("Invalid whole sequences")).toHaveCount(0);

    await exact.fill("A\nUNKNOWN");
    await expect(page.locator("[data-pokie-reel-sequence-errors]")).toHaveCount(0);
    await page.getByRole("button", {name: "Preview whole sequences"}).click();
    await expect(page.locator("[data-pokie-reel-sequence-errors]")).toContainText("Reel 1");
    await expect(page.locator("[data-pokie-reel-sequence-errors]")).toContainText("known symbol");

    await exact.fill("A\nK\nQ");
    await page.getByRole("button", {name: "Preview whole sequences"}).click();
    await expect(page.getByText("Sequences ready")).toBeVisible({timeout: 30_000});
});

test("every Reels source shows a visual guide or live strip preview", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();

    await expect(page.locator(".studio-reel-manual-preview .studio-reel-token")).toHaveCount(5);

    await page.getByRole("radio", {name: "Per-reel modeler", exact: true}).check({force: true});
    await expect(page.locator(".studio-reel-picker-item .studio-reel-token")).toHaveCount(25);
    await page.getByRole("button", {name: "Select reel 1"}).click();
    await expect(page.locator(".studio-reel-inline-preview .studio-reel-token")).toHaveCount(5);

    await page.getByRole("radio", {name: "Symbol weights", exact: true}).check({force: true});
    await expect(page.locator(".studio-reel-weight-stack .studio-reel-weight-segment")).toHaveCount(4);
    await expect(page.locator(".studio-reel-weight-share .studio-reel-weight-bar")).toHaveCount(4);

    await page.getByRole("radio", {name: "Whole-sequence variants (advanced)", exact: true}).check({force: true});
    await expect(page.locator(".studio-reel-inline-preview .studio-reel-token").first()).toBeVisible();

    await page.getByRole("radio", {name: "Default (recommended)", exact: true}).check({force: true});
    await expect(page.getByRole("heading", {name: "Engine default reels"})).toBeVisible();
    await expect(page.locator(".studio-reel-default-column")).toHaveCount(5);
    await expect(page.getByText(/Illustrative sample only/)).toBeVisible();
    const sample = await page.locator(".studio-reel-default-column").evaluateAll((columns) =>
        columns.map((column) => [...column.querySelectorAll(".studio-reel-token")].map((token) => token.textContent?.trim() ?? "")),
    );
    const cyclic = Array.from({length: 5}, (_, reelIndex) =>
        Array.from({length: 3}, (_, rowIndex) => ["A", "K", "Q", "J"][(reelIndex + rowIndex) % 4]),
    );
    expect(sample).not.toEqual(cyclic);
    expect(new Set(sample.map((column) => column.join(""))).size).toBeGreaterThan(1);

    const viewer = page.locator(".studio-reel-default-viewer");
    await expect(viewer.locator(".studio-stop-preview [data-pokie-stop-window-cell]")).toHaveCount(3);
    await expect(viewer.locator('[data-pokie-strip-reel="0"] [data-pokie-strip-row]')).toHaveCount(60);
    await expect(viewer.getByRole("button", {name: /Reel 1/})).toHaveAttribute("aria-pressed", "true");
    await viewer.getByRole("button", {name: /Reel 1/}).click();
    await viewer.locator(".studio-stop-preview").getByRole("button", {name: "Next stop"}).click();
    await expect(viewer.locator(".studio-stop-window-caption")).toContainText("Stop 1");
    await viewer.getByRole("button", {name: /Reel 2/}).click();
    await expect(viewer.getByRole("button", {name: /Reel 2/})).toHaveAttribute("aria-pressed", "true");
    await expect(viewer.locator(".studio-stop-window-caption")).toContainText("Stop 0");
    await expect(viewer.locator('[data-pokie-strip-reel="0"] [data-pokie-strip-row]').first()).toContainText("Q");

    // A manual wheel scroll must not snap back to the selected stop.
    const scroller = viewer.locator('[data-pokie-strip-reel="0"] .studio-strip-column-scroll');
    const windowBand = viewer.locator('[data-pokie-strip-reel="0"] [data-pokie-strip-window-band]');
    await scroller.scrollIntoViewIfNeeded();
    const scrollBox = await scroller.boundingBox();
    expect(scrollBox).not.toBeNull();
    const bandTopBefore = (await windowBand.boundingBox())?.y ?? 0;
    await page.mouse.move(scrollBox!.x + scrollBox!.width / 2, scrollBox!.y + scrollBox!.height / 2);
    await page.mouse.wheel(0, 600);
    await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await page.waitForTimeout(400);
    expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    // Scrolling moves the symbols through the window band; the band itself stays put.
    expect(Math.abs((await windowBand.boundingBox())?.y ?? 0 - bandTopBefore)).toBeLessThan(2);

    // Drag scrolling spins the strip with momentum and never selects a stop by accident.
    const beforeDrag = await scroller.evaluate((element) => element.scrollTop);
    await page.mouse.move(scrollBox!.x + scrollBox!.width / 2, scrollBox!.y + scrollBox!.height * 0.75);
    await page.mouse.down();
    for (let step = 1; step <= 6; step += 1) {
        await page.mouse.move(scrollBox!.x + scrollBox!.width / 2, scrollBox!.y + scrollBox!.height * 0.75 - step * 22);
        await page.waitForTimeout(16);
    }
    await page.mouse.up();
    await expect.poll(() => scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(beforeDrag);
    const afterRelease = await scroller.evaluate((element) => element.scrollTop);
    await page.waitForTimeout(250);
    expect(await scroller.evaluate((element) => element.scrollTop)).toBeGreaterThan(afterRelease);
    await expect(viewer.locator(".studio-strip-window-caption")).toContainText("Stop 0");

    // Center in the full-screen view centers every reel, not only the selected one.
    await viewer.getByRole("button", {name: "Open full screen"}).click();
    const modal = page.getByRole("dialog");
    await expect(modal).toBeVisible();
    const secondColumn = modal.locator('[data-pokie-strip-reel="1"] .studio-strip-column-scroll');
    await secondColumn.scrollIntoViewIfNeeded();
    const secondBox = await secondColumn.boundingBox();
    expect(secondBox).not.toBeNull();
    await page.mouse.move(secondBox!.x + secondBox!.width / 2, secondBox!.y + secondBox!.height / 2);
    await page.mouse.wheel(0, 700);
    await expect.poll(() => secondColumn.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await modal.getByRole("button", {name: "Center"}).click();
    // Center snaps every reel so a row sits exactly on the frame edge and becomes its window start.
    await expect.poll(async () => secondColumn.evaluate((element) => {
        const column = element.closest(".studio-strip-column");
        const band = column?.querySelector("[data-pokie-strip-window-band]")?.getBoundingClientRect();
        if (column === null || column === undefined || band === undefined) return Number.POSITIVE_INFINITY;
        let best = Number.POSITIVE_INFINITY;
        for (const row of column.querySelectorAll(".studio-strip-row")) {
            const rect = row.getBoundingClientRect();
            if (rect.top >= band.top - 1 && rect.top < band.bottom) best = Math.min(best, Math.abs(rect.top - band.top));
        }
        return best;
    })).toBeLessThan(2);
    const adoptedStop = await secondColumn.evaluate((element) =>
        element.closest(".studio-strip-column")?.querySelector(".studio-strip-row.is-start .studio-strip-row-index")?.textContent ?? "0");
    expect(adoptedStop).not.toBe("0");
    await modal.getByRole("button", {name: "Close", exact: true}).click();
});

test("Stop window preview works as a visual reel window for Manual and Generated reels", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();

    const windowCells = page.locator(".studio-stop-preview [data-pokie-stop-window-cell]");
    await expect(windowCells).toHaveCount(3);
    await expect(windowCells.first()).toHaveText("A");
    await expect(page.locator('.studio-strip-panel [data-pokie-strip-reel="0"] [data-pokie-strip-row]')).toHaveCount(5);
    // The stop window spins the same drag-and-momentum reel as the combination explorer.
    const stopReel = page.locator(".studio-stop-preview .studio-stop-window-reel");
    await expect(stopReel).toBeVisible();
    await page.locator(".studio-stop-preview").getByRole("button", {name: "Next stop"}).click();
    await expect(windowCells.first()).toContainText("K");
    await page.getByRole("button", {name: "Set stop to 4: J"}).first().click();
    await expect(page.locator('.studio-strip-panel [data-pokie-strip-reel="0"] .studio-strip-row.is-start')).toContainText("J");
    const stopBadge = page.locator(".studio-stop-preview .studio-stop-window-caption .mantine-Badge-root");
    const beforeRandom = (await stopBadge.textContent()) ?? "";
    await page.locator(".studio-stop-preview").getByRole("button", {name: "Random stop"}).click();
    await expect(stopBadge).not.toHaveText(beforeRandom);

    // Changing between a normal window and one that wraps must not move the Prev/Next controls,
    // especially in the single-column mobile layout where the caption sits above the controls.
    await page.setViewportSize({width: 390, height: 844});
    const stopPreview = page.locator(".studio-stop-preview");
    await stopPreview.getByRole("button", {name: "Back to stop 0"}).click();
    const nextStop = stopPreview.getByRole("button", {name: "Next stop"});
    const documentPosition = () => nextStop.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {x: rect.left + window.scrollX, y: rect.top + window.scrollY};
    });
    const beforeCycle = await documentPosition();
    for (let step = 0; step < 3; step += 1) await nextStop.click();
    await expect(page.locator(".studio-stop-window-wrap")).toHaveText("Wraps to stop 0");
    const afterCycle = await documentPosition();
    expect(Math.abs(afterCycle.x - beforeCycle.x)).toBeLessThan(1);
    expect(Math.abs(afterCycle.y - beforeCycle.y)).toBeLessThan(1);
    await page.setViewportSize({width: 1440, height: 1000});

    await page.getByRole("radio", {name: "Per-reel modeler", exact: true}).check({force: true});
    await page.getByRole("button", {name: "Select reel 1"}).click();
    await page.getByRole("radio", {name: "Generated", exact: true}).check({force: true});
    await page.getByRole("button", {name: "Add missing"}).click();
    await page.getByRole("button", {name: "Check & preview"}).click();
    await expect(page.locator(".studio-reel-resolved-preview")).toBeVisible({timeout: 30_000});
    await expect(windowCells).toHaveCount(3);
    await expect(page.locator('.studio-strip-panel [data-pokie-strip-reel="0"] [data-pokie-strip-row]')).toHaveCount(4);
    await page.locator(".studio-stop-preview").getByRole("button", {name: "Next stop"}).click();
    await expect(page.locator(".studio-stop-preview .studio-stop-window-caption")).toContainText("Stop 1");
});

test("strip explorer shows every reel, selects on click and opens full screen", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    const explorer = page.locator("[data-pokie-strip-positions]").first();
    await expect(explorer.locator("[data-pokie-strip-reel]")).toHaveCount(5, {timeout: 30_000});
    await expect(explorer.locator('[data-pokie-strip-reel="0"] [data-pokie-strip-row]')).toHaveCount(5);

    // The window band is pinned over each reel viewport until toggled off.
    await expect(explorer.locator("[data-pokie-strip-window-band]")).toHaveCount(5);
    const windowToggle = explorer.getByRole("button", {name: "Window"});
    await windowToggle.click();
    await expect(explorer.locator("[data-pokie-strip-window-band]")).toHaveCount(0);
    await windowToggle.click();
    await expect(explorer.locator("[data-pokie-strip-window-band]")).toHaveCount(5);

    // Positions can be hidden: numbers disappear and the tiles stay readable on their own.
    const positionsToggle = explorer.getByRole("checkbox", {name: "Positions"});
    await positionsToggle.uncheck({force: true});
    await expect(explorer.locator(".studio-strip-columns").first()).toHaveAttribute("data-positions", "false");
    await expect(explorer.locator(".studio-strip-row-index").first()).toBeHidden();
    await positionsToggle.check({force: true});
    await expect(explorer.locator(".studio-strip-columns").first()).toHaveAttribute("data-positions", "true");

    // Hovering never changes the window; only a click selects a stop.
    await explorer.locator('[data-pokie-strip-reel="0"] [data-pokie-strip-row="3"]').hover();
    await expect(explorer.locator(".studio-strip-window-caption")).toContainText("Reel 1 · 3 rows");
    await expect(explorer.locator(".studio-strip-window-caption")).toContainText("Stop 0");
    await explorer.locator('[data-pokie-strip-reel="0"] [data-pokie-strip-row="3"]').click();
    await expect(explorer.locator(".studio-strip-window-caption")).toContainText("Stop 3");
    // The sibling Stop window preview stays untouched by explorer clicks.
    await expect(page.locator(".studio-stop-preview .studio-stop-window-caption")).toContainText("Stop 0");
    await explorer.locator('[data-pokie-strip-reel="0"] [data-pokie-strip-row="0"]').click();

    await explorer.getByRole("button", {name: "Open full screen"}).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".studio-strip-window-reel")).toBeVisible();
    await expect(dialog.locator("[data-pokie-strip-reel]")).toHaveCount(5);

    // Filtering dims every stop that is not a match instead of changing the strip layout.
    await dialog.getByRole("textbox", {name: "Filter strip symbols"}).fill("Q");
    await expect(dialog.locator('[data-pokie-strip-reel="0"] [data-pokie-strip-row="2"]')).not.toHaveAttribute("data-dimmed", "true");
    await expect(dialog.locator('[data-pokie-strip-reel="0"] [data-pokie-strip-row="0"]')).toHaveAttribute("data-dimmed", "true");

    // Picking a stop on another reel selects that reel and jumps to that stop.
    await dialog.locator('[data-pokie-strip-reel="1"] [data-pokie-strip-row="2"]').click();
    await expect(dialog.locator(".studio-strip-window-caption")).toContainText("Reel 2");
    await expect(dialog.locator(".studio-strip-window-caption")).toContainText("Stop 2");
    await expect(page.locator(".studio-stop-preview .studio-stop-window-caption")).toContainText("Stop 0");
    await expect(dialog.locator('[data-pokie-strip-reel="1"]')).toHaveAttribute("data-selected", "true");

    await dialog.getByRole("textbox", {name: "Filter strip symbols"}).fill("");
    await dialog.getByRole("button", {name: "Close", exact: true}).click();
    await expect(explorer.locator(".studio-strip-window-caption")).toContainText("Reel 2");
    await expect(explorer.locator(".studio-strip-window-caption")).toContainText("Stop 2");
    await expect(explorer.locator('[data-pokie-strip-reel="1"] .studio-strip-row.is-start .studio-strip-row-index')).toHaveText("2");
});

test("holding Next stop and Next combination keeps stepping without interruption", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();

    const stopBadge = page.locator(".studio-stop-preview .studio-stop-window-caption .mantine-Badge-root");
    await expect(stopBadge).toContainText("Stop 0", {timeout: 30_000});
    const nextStop = page.locator(".studio-stop-preview").getByRole("button", {name: "Next stop"});
    await nextStop.scrollIntoViewIfNeeded();
    const stopBox = await nextStop.boundingBox();
    expect(stopBox).not.toBeNull();
    await page.mouse.move(stopBox!.x + stopBox!.width / 2, stopBox!.y + stopBox!.height / 2);
    await page.mouse.down();
    const stopSamples = new Set<string>();
    for (let tick = 0; tick < 12; tick += 1) {
        stopSamples.add((await stopBadge.textContent()) ?? "");
        await page.waitForTimeout(80);
    }
    await page.mouse.up();
    expect(stopSamples.size).toBeGreaterThanOrEqual(3);

    const explorer = page.locator('[data-pokie-combination-explorer="true"]');
    await expect(explorer).toHaveAttribute("data-pokie-combination-total", "3125", {timeout: 30_000});
    await explorer.scrollIntoViewIfNeeded();
    const nextCombination = page.getByRole("button", {name: "Next combination"});
    await nextCombination.scrollIntoViewIfNeeded();
    const combinationBox = await nextCombination.boundingBox();
    expect(combinationBox).not.toBeNull();
    await page.mouse.move(combinationBox!.x + combinationBox!.width / 2, combinationBox!.y + combinationBox!.height / 2);
    await page.mouse.down();
    const indexSamples = new Set<string>();
    for (let tick = 0; tick < 12; tick += 1) {
        indexSamples.add((await explorer.getAttribute("data-pokie-combination-index")) ?? "");
        await page.waitForTimeout(80);
    }
    await page.mouse.up();
    expect(indexSamples.size).toBeGreaterThanOrEqual(3);
});

test("Manual reel strips offer bulk fill, shuffle, counts builder and copy tools", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    const preview = page.locator(".studio-reel-manual-preview .studio-reel-token");

    await expect(preview).toHaveCount(5);
    await page.getByRole("button", {name: "Add all symbols"}).click();
    await expect(preview).toHaveCount(9);

    const beforeShuffle = await preview.allInnerTexts();
    await page.getByRole("button", {name: "Shuffle order"}).click();
    await expect.poll(() => preview.allInnerTexts()).not.toEqual(beforeShuffle);

    await page.getByRole("button", {name: /Counts builder/}).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", {name: "Build Reel 1 from counts"})).toBeVisible();
    await dialog.getByRole("button", {name: "Set 1 each"}).click();
    await dialog.getByRole("button", {name: "Build strip"}).click();
    await expect(dialog).toHaveCount(0);
    await expect(preview).toHaveCount(4);
    expect((await preview.allInnerTexts()).sort()).toEqual(["A", "J", "K", "Q"]);

    await page.getByRole("button", {name: /^Reel 2/}).click();
    await expect(preview).toHaveCount(5);
    await page.getByRole("combobox", {name: "Copy strip from reel"}).click();
    await page.getByRole("option", {name: "Reel 1 · 4 stops"}).click();
    await expect(page.locator(".studio-reel-copy-preview .studio-reel-token")).toHaveCount(4);
    await page.getByRole("button", {name: "Copy to this reel"}).click();
    await expect(preview).toHaveCount(4);

    await page.getByRole("button", {name: "Copy to all reels"}).click();
    await page.getByRole("dialog").getByRole("button", {name: "Confirm", exact: true}).click();
    const reelButtons = page.locator(".studio-reel-selector button");
    await expect(reelButtons).toHaveCount(5);
    for (const text of await reelButtons.allInnerTexts()) expect(text).toContain("4 stops");
});

test("Generated reel tools fill, pick for me, bulk fill and reshuffle the seed", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    await page.getByRole("radio", {name: "Per-reel modeler", exact: true}).check({force: true});
    await page.getByRole("button", {name: "Select reel 1"}).click();
    await page.getByRole("radio", {name: "Generated", exact: true}).check({force: true});

    await expect(page.locator(".studio-reel-generated-tools")).toBeVisible();
    await page.getByRole("button", {name: "Add missing"}).click();
    await expect(page.getByRole("textbox", {name: "A count"})).toHaveValue("1");
    await expect(page.locator(".studio-reel-length-row")).toContainText("4 stops");

    await page.getByRole("button", {name: "Double counts"}).click();
    await expect(page.getByRole("textbox", {name: "A count"})).toHaveValue("2");
    await expect(page.locator(".studio-reel-length-row")).toContainText("8 stops");

    const beforeRandom = await page.getByRole("textbox", {name: / count$/}).evaluateAll((inputs) =>
        inputs.map((input) => (input as HTMLInputElement).value),
    );
    await page.getByRole("button", {name: "Pick counts for me"}).click();
    await expect.poll(() => page.getByRole("textbox", {name: / count$/}).evaluateAll((inputs) =>
        inputs.map((input) => (input as HTMLInputElement).value),
    )).not.toEqual(beforeRandom);

    const seedChip = page.locator(".studio-reel-seed-chip");
    const beforeSeed = await seedChip.innerText();
    await page.getByRole("button", {name: "New seed"}).click();
    await expect(seedChip).not.toHaveText(beforeSeed);

    await page.getByRole("button", {name: /Bulk fill/}).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", {name: "Bulk fill counts for Reel 1"})).toBeVisible();
    await dialog.getByRole("button", {name: "Set 2 each"}).click();
    await expect(dialog.locator(".studio-reel-counts-preview .studio-reel-token")).toHaveCount(8);
    await dialog.getByRole("button", {name: "Apply counts"}).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("textbox", {name: "A count"})).toHaveValue("2");
    await expect(page.locator(".studio-reel-length-row")).toContainText("8 stops");

    await page.getByRole("radio", {name: "Weights", exact: true}).click();
    await expect(page.getByRole("button", {name: "Equal weights"})).toBeVisible();
    await expect(page.getByRole("button", {name: "Pick weights for me"})).toBeVisible();
});

test("Per-reel copy between reels matches the Manual copy flow", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    await page.getByRole("radio", {name: "Per-reel modeler", exact: true}).check({force: true});
    await page.getByRole("button", {name: "Select reel 1"}).click();

    await page.getByRole("combobox", {name: "Copy configuration from reel"}).click();
    await page.getByRole("option", {name: /Reel 2/}).click();
    const copyPreview = page.locator(".studio-reel-copy-preview .studio-reel-token");
    await expect(copyPreview).toHaveCount(5);
    const sourceTokens = await copyPreview.allInnerTexts();
    await page.getByRole("button", {name: "Copy to this reel"}).click();
    await expect.poll(() => page.locator(".studio-reel-inline-preview .studio-reel-token").allInnerTexts()).toEqual(sourceTokens);

    await page.getByRole("radio", {name: "Generated", exact: true}).click();
    await page.getByRole("button", {name: "Add missing"}).click();
    await page.getByRole("button", {name: "Copy to all reels"}).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("unapplied changes");
    await dialog.getByRole("button", {name: "Confirm", exact: true}).click();

    await page.getByRole("button", {name: "Select reel 3"}).click();
    await expect(page.getByRole("radio", {name: "Generated", exact: true})).toBeChecked();
    await expect(page.locator(".studio-reel-length-row")).toContainText("4 stops");
});

test("a generated reel keeps counts and weights tables independent when switching modes", async ({page}) => {
    test.setTimeout(180_000);
    const source = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), "utf8"),
    ) as Record<string, unknown> & {info: {id: string; name: string}; reels: number; symbols: string[]};
    Reflect.deleteProperty(source, "reelStrips");
    Reflect.deleteProperty(source, "scatters");
    Reflect.deleteProperty(source, "mechanics");
    source.info.id = `generated-mode-${Date.now()}`;
    source.info.name = "Generated Mode E2E";
    source.reelStripGeneration = Array.from({length: source.reels}, (_, index) => ({
        type: "generated",
        length: 10,
        seed: 1000 + index,
        symbolWeights: Object.fromEntries(source.symbols.map((symbol) => [symbol, symbol === "J" ? 1 : 2])),
    }));
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-generated-mode-e2e-"));
    const projectPath = path.join(workDir, "generated-mode.json");
    fs.writeFileSync(projectPath, JSON.stringify(source, null, 2));
    try {
        await page.goto("/#/home/design");
        await openDeveloperTools(page);
        await page.getByLabel("Load from path").fill(projectPath);
        await page.getByRole("button", {name: "Load", exact: true}).first().click();
        const save = page.locator("#blueprint-create-game");
        await expect(save).toBeEnabled({timeout: 60_000});
        await save.click();
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});

        await page.getByRole("button", {name: "Game design", exact: true}).click();
        await page.getByRole("tab", {name: /Reels/}).click();
        await page.getByRole("button", {name: "Select reel 1"}).click();
        await expect(page.getByRole("radio", {name: "Generated"})).toBeChecked();
        const weightA = page.getByRole("textbox", {name: "A weight"});
        await expect(weightA).toHaveValue("2");
        await expect(page.locator(".studio-reel-generated-guide")).toBeVisible();
        await expect(page.locator(".studio-reel-generated-guide .studio-reel-flow-node").first()).toContainText("Weights");
        await expect(page.locator(".studio-reel-weight-stack .studio-reel-weight-segment")).toHaveCount(source.symbols.length);

        await page.getByRole("radio", {name: "Counts", exact: true}).click();
        await expect(page.locator(".studio-reel-generated-guide .studio-reel-flow-node").first()).toContainText("Counts");
        await expect(page.locator(".studio-reel-length-row")).toContainText("Length (derived from counts)");
        await page.getByRole("combobox", {name: "Symbol", exact: true}).click();
        await page.getByRole("option", {name: "A", exact: true}).click();
        await page.getByRole("textbox", {name: "Count", exact: true}).fill("3");
        await page.getByRole("textbox", {name: "Count", exact: true}).blur();
        await page.getByRole("button", {name: "Add count", exact: true}).click();
        await expect(page.getByRole("textbox", {name: "A count"})).toHaveValue("3");

        // Switching back used to leave the count (3) in the uncontrolled weight input while the model
        // still held the original weight (2), so a later blur could silently overwrite the design.
        await page.getByRole("radio", {name: "Weights", exact: true}).click();
        await expect(weightA).toHaveValue("2");
        await weightA.click();
        await weightA.blur();
        await expect(weightA).toHaveValue("2");
        await page.getByRole("radio", {name: "Counts", exact: true}).click();
        await expect(page.getByRole("textbox", {name: "A count"})).toHaveValue("3");
    } finally {
        fs.rmSync(workDir, {recursive: true, force: true});
    }
});

test("the whole Reel source card is a click target", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();

    const weightsCard = page.locator(".studio-reel-source-option").filter({hasText: "Symbol weights"});
    await weightsCard.locator(".studio-reel-source-description").click();
    await expect(page.getByRole("radio", {name: "Symbol weights", exact: true})).toBeChecked();

    const manualCard = page.locator(".studio-reel-source-option").filter({hasText: "Manual reel strips"});
    await manualCard.click({position: {x: 8, y: 8}});
    await expect(page.getByRole("radio", {name: "Manual reel strips", exact: true})).toBeChecked();
});

test("Combination explorer browses every stop, filters wins and draws the winning line", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();

    const explorer = page.locator('[data-pokie-combination-explorer="true"]');
    await expect(explorer).toHaveAttribute("data-pokie-combination-total", "3125", {timeout: 30_000});
    const lineWin = page.locator('[data-pokie-combination-win="line:4"]');
    await expect(lineWin).toContainText("Line 5");
    await expect(lineWin).toContainText("Q × 3");
    await expect(page.locator(".studio-combination-lines polyline")).toHaveCount(1);
    await lineWin.click();
    await expect(page.locator(".studio-combination-lines polyline")).toHaveCount(0);
    await expect(lineWin).toHaveAttribute("aria-pressed", "false");
    await lineWin.click();
    await expect(page.locator(".studio-combination-lines polyline")).toHaveCount(1);

    const linesBadge = page.locator('[data-pokie-combination-kind="line"]');
    await expect(linesBadge).toContainText("Lines 1");
    await linesBadge.click();
    await expect(page.locator(".studio-combination-lines polyline")).toHaveCount(0);
    await linesBadge.click();
    await expect(page.locator(".studio-combination-lines polyline")).toHaveCount(1);

    await page.getByRole("button", {name: "Hide all"}).click();
    await expect(page.locator(".studio-combination-lines polyline")).toHaveCount(0);
    await page.getByRole("button", {name: "Show all"}).click();
    await expect(page.locator(".studio-combination-lines polyline")).toHaveCount(1);

    await page.getByRole("button", {name: "Next combination"}).click();
    await expect(explorer).toHaveAttribute("data-pokie-combination-index", "1");

    const firstReelStop = page.getByRole("textbox", {name: "Reel 1 stop"});
    await firstReelStop.fill("1");
    await firstReelStop.blur();
    const firstCell = page.locator('[data-pokie-combination-cell="0:0"]');
    await expect(firstCell).toHaveAttribute("data-symbol", "K");

    const firstReelWindow = page.locator('[data-pokie-combination-drag-reel="0"]');
    await page.locator('[data-pokie-combination-step="down"][data-pokie-combination-step-reel="0"]').click();
    await expect(firstReelWindow).toHaveAttribute("data-pokie-combination-moving", "true");
    await expect(firstCell).toHaveAttribute("data-symbol", "Q");
    await expect(firstReelWindow).not.toHaveAttribute("data-pokie-combination-moving", "true");
    await page.locator('[data-pokie-combination-step="up"][data-pokie-combination-step-reel="0"]').click();
    await expect(firstCell).toHaveAttribute("data-symbol", "K");

    const lastReelWindow = page.locator('[data-pokie-combination-drag-reel="4"]');
    await page.getByRole("button", {name: "Next combination"}).click();
    await expect(lastReelWindow).toHaveAttribute("data-pokie-combination-moving", "true");
    // Next changes only the last stop in this odometer, so the first reel stays still.
    await expect(firstReelWindow).not.toHaveAttribute("data-pokie-combination-moving", "true");
    await expect(lastReelWindow).not.toHaveAttribute("data-pokie-combination-moving", "true");

    await expect(page.getByText("Find combinations", {exact: true})).toHaveCount(0);
    await page.getByRole("button", {name: "Advanced", exact: true}).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radiogroup", {name: "Outcome"}).getByText("Winning", {exact: true}).click();
    const find = dialog.getByRole("button", {name: "Find matches"});
    await expect(find).toBeEnabled();
    await find.click();
    await expect(dialog.locator("[data-pokie-combination-scan]")).toContainText(/matches/);
    await expect(dialog.locator('[data-pokie-combination-wins="true"]')).toBeVisible();
});

test("dragging a reel spins it like a picker", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    const explorer = page.locator('[data-pokie-combination-explorer="true"]');
    await expect(explorer).toHaveAttribute("data-pokie-combination-total", "3125", {timeout: 30_000});
    await explorer.scrollIntoViewIfNeeded();
    const reel = page.locator('[data-pokie-combination-drag-reel="0"]');
    const box = await reel.boundingBox();
    expect(box).not.toBeNull();
    const before = await explorer.getAttribute("data-pokie-combination-index");
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height - 24);
    await page.mouse.down();
    for (let step = 1; step <= 5; step += 1) {
        await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height - 24 - step * 14);
        await page.waitForTimeout(25);
    }
    await page.mouse.up();
    await expect.poll(() => explorer.getAttribute("data-pokie-combination-index")).not.toBe(before);
});

test("holding a reel arrow keeps spinning until release", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    const explorer = page.locator('[data-pokie-combination-explorer="true"]');
    await expect(explorer).toHaveAttribute("data-pokie-combination-total", "3125", {timeout: 30_000});
    await explorer.scrollIntoViewIfNeeded();
    const before = await explorer.getAttribute("data-pokie-combination-index");
    const button = page.locator('[data-pokie-combination-step="down"][data-pokie-combination-step-reel="0"]');
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(900);
    await page.mouse.up();
    await expect.poll(() => explorer.getAttribute("data-pokie-combination-index")).not.toBe(before);
});

test("a winning line stays hidden while the reel columns roll", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    const lines = page.locator(".studio-combination-lines polyline");
    await expect(lines).toHaveCount(1);
    await page.getByRole("button", {name: "Next combination"}).click();
    // The new combination also wins, but the line must not paint over the moving symbols.
    await expect(lines).toHaveCount(0);
    await expect(lines).toHaveCount(1, {timeout: 1_000});
});

test("Overview shows the same combination explorer in its Reels section", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Overview/}).click();

    const explorer = page.locator('[data-pokie-combination-explorer="true"]');
    await expect(explorer).toHaveCount(1);
    await expect(explorer).toHaveAttribute("data-pokie-combination-total", "3125", {timeout: 60_000});
    const lineWin = explorer.locator('[data-pokie-combination-win="line:4"]');
    await expect(lineWin).toContainText("Line 5");
    await expect(explorer.locator(".studio-combination-lines polyline")).toHaveCount(1);
    await lineWin.click();
    await expect(explorer.locator(".studio-combination-lines polyline")).toHaveCount(0);
});

test("Combination explorer resolves generated reel strips", async ({page}) => {
    test.setTimeout(120_000);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-combo-generated-"));
    const file = path.join(folder, "generated.blueprint.json");
    fs.writeFileSync(file, JSON.stringify({
        info: {id: `generated-combo-${Date.now()}`, name: "Generated Combo E2E", version: "0.1.0"},
        reels: 3,
        rows: 3,
        symbols: ["A", "K"],
        paylines: [[0, 0, 0], [1, 1, 1]],
        paytable: {A: {"3": 10}, K: {"3": 5}},
        availableBets: [1],
        reelStripGeneration: [1, 2, 3].map((seed) => ({
            type: "generated",
            length: 3,
            symbolWeights: {A: 1, K: 2},
            seed,
        })),
    }, null, 2));
    try {
        await page.goto("/#/home/design");
        await openDeveloperTools(page);
        await page.getByLabel("Load from path").fill(file);
        await page.getByRole("button", {name: "Load", exact: true}).first().click();
        await page.waitForTimeout(300);
        const loadConfirm = page.getByRole("button", {name: "Confirm", exact: true});
        if (await loadConfirm.isVisible().catch(() => false)) await loadConfirm.click();
        await page.getByRole("tab", {name: /^Reels/}).click();

        const explorer = page.locator('[data-pokie-combination-explorer="true"]');
        await expect(explorer).toHaveAttribute("data-pokie-combination-total", "27", {timeout: 30_000});
        await expect(page.locator('[data-pokie-combination-error="true"]')).toHaveCount(0);
        await expect(page.locator("[data-pokie-combination-cell]")).toHaveCount(9);
    } finally {
        fs.rmSync(folder, {recursive: true, force: true});
    }
});

test("Default reels guide switches directly to manual strips or symbol weights", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    await page.getByRole("radio", {name: "Default (recommended)", exact: true}).check({force: true});
    await expect(page.getByRole("heading", {name: "Engine default reels"})).toBeVisible();

    await page.locator('[data-pokie-switch-reel-source="symbolWeights"]').click();
    await expect(page.getByRole("radio", {name: "Symbol weights", exact: true})).toBeChecked();
    await expect(page.getByRole("heading", {name: "Symbol weights", exact: true})).toBeVisible();

    await page.getByRole("radio", {name: "Default (recommended)", exact: true}).check({force: true});
    await page.locator('[data-pokie-switch-reel-source="reelStrips"]').click();
    await expect(page.getByRole("radio", {name: "Manual reel strips", exact: true})).toBeChecked();
    await expect(page.locator(".studio-reel-manual-preview .studio-reel-token")).not.toHaveCount(0);
});

test("Symbol weights tools add missing values, pick for me, equalize, bulk fill and clear", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    await page.getByRole("radio", {name: "Symbol weights", exact: true}).check({force: true});

    await expect(page.getByRole("textbox", {name: "A weight", exact: true})).toHaveValue("5");
    await page.getByRole("button", {name: "Remove K weight"}).click();
    const missing = page.locator("[data-pokie-symbol-weights-missing]");
    await expect(missing).toContainText("K");
    const addMissing = page.locator("[data-pokie-symbol-weights-add-missing]");
    await expect(addMissing).toBeEnabled();
    await addMissing.click();
    await expect(page.getByRole("textbox", {name: "K weight", exact: true})).toHaveValue("1");
    await expect(missing).toHaveCount(0);
    await expect(addMissing).toBeDisabled();

    const readWeights = () => page.getByRole("textbox", {name: / weight$/}).evaluateAll((inputs) =>
        inputs.map((input) => (input as HTMLInputElement).value),
    );
    const beforeRandom = await readWeights();
    await page.locator("[data-pokie-symbol-weights-randomize]").click();
    await expect.poll(readWeights).not.toEqual(beforeRandom);
    for (const raw of await readWeights()) {
        const value = Number(raw);
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(1);
        expect(value).toBeLessThanOrEqual(5);
    }

    await page.locator("[data-pokie-symbol-weights-equalize]").click();
    await expect.poll(async () => new Set(await readWeights()).size).toBe(1);

    await page.locator("[data-pokie-symbol-weights-bulk]").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", {name: "Bulk fill symbol weights"})).toBeVisible();
    await dialog.getByRole("button", {name: "Set 2 each"}).click();
    await dialog.getByRole("button", {name: "Apply weights"}).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(readWeights).toEqual(["2", "2", "2", "2"]);
    await expect(page.locator(".studio-reel-flow-node").filter({hasText: "8 stops / reel"})).toBeVisible();

    await page.locator("[data-pokie-symbol-weights-clear]").click();
    await page.getByRole("dialog").getByRole("button", {name: "Confirm", exact: true}).click();
    await expect.poll(async () => (await readWeights()).length).toBe(0);
    await expect(page.getByText(/No symbol weights yet/)).toBeVisible();
    await expect(missing).toContainText("A, K, Q, J");
});

test("Manual and per-reel literal tools pick for me, fill and shuffle strips", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();

    const manualPreview = page.locator(".studio-reel-manual-preview .studio-reel-token");
    const beforeManual = await manualPreview.allInnerTexts();
    await page.locator("[data-pokie-manual-randomize]").click();
    await expect.poll(() => manualPreview.allInnerTexts()).not.toEqual(beforeManual);

    await page.getByRole("button", {name: /Counts builder/}).click();
    const builder = page.getByRole("dialog");
    const beforeBuilder = await builder.locator(".studio-reel-counts-preview .studio-reel-token").allInnerTexts();
    await builder.getByRole("button", {name: "Pick counts for me"}).click();
    await expect.poll(() => builder.locator(".studio-reel-counts-preview .studio-reel-token").allInnerTexts()).not.toEqual(beforeBuilder);
    await builder.getByRole("button", {name: "Cancel"}).click();
    await expect(builder).toHaveCount(0);

    await page.getByRole("radio", {name: "Per-reel modeler", exact: true}).check({force: true});
    await page.getByRole("button", {name: "Select reel 1"}).click();
    await page.getByRole("button", {name: "Clear", exact: true}).click();
    await page.getByRole("dialog").getByRole("button", {name: "Confirm", exact: true}).click();
    await expect(page.getByText("No stops on this literal reel yet. Add a symbol below.")).toBeVisible();

    const literalPreview = page.locator(".studio-reel-inline-preview .studio-reel-token");
    await page.getByRole("button", {name: "Add missing"}).click();
    await expect(literalPreview).toHaveCount(4);
    const beforeShuffle = await literalPreview.allInnerTexts();
    await page.getByRole("button", {name: "Shuffle order"}).click();
    await expect.poll(() => literalPreview.allInnerTexts()).not.toEqual(beforeShuffle);

    await page.getByRole("button", {name: /paste a whole strip/}).click();
    const paste = page.getByRole("textbox", {name: "Paste reel 1 symbols"});
    await paste.fill("A, K, Q");
    await page.getByRole("button", {name: "Replace strip"}).click();
    await expect(literalPreview).toHaveCount(3);
    expect(await literalPreview.allInnerTexts()).toEqual(["A", "K", "Q"]);
});

test("Whole sequences offer exact and weighted variant tools", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    await page.getByRole("radio", {name: "Whole-sequence variants (advanced)", exact: true}).check({force: true});

    const exactPreview = page.locator(".studio-reel-inline-preview .studio-reel-token");
    const beforeExact = await exactPreview.allInnerTexts();
    expect(beforeExact.length).toBeGreaterThan(1);
    await page.getByRole("button", {name: "Shuffle order"}).click();
    await expect.poll(() => exactPreview.allInnerTexts()).not.toEqual(beforeExact);

    await page.getByRole("button", {name: "Clear", exact: true}).click();
    await page.getByRole("dialog").getByRole("button", {name: "Confirm", exact: true}).click();
    await expect(exactPreview).toHaveCount(0);
    await page.getByRole("button", {name: "Add missing"}).click();
    await expect(exactPreview).toHaveCount(4);
    await page.getByRole("button", {name: "Cancel sequence changes"}).click();
    await expect(exactPreview).toHaveCount(5);

    await page.getByRole("combobox", {name: "Sequence type"}).click();
    await page.getByRole("option", {name: "Weighted whole sequences"}).click();
    await page.getByRole("dialog").getByRole("button", {name: "Confirm", exact: true}).click();
    await expect(page.getByText(/No variants on this reel yet/)).toBeVisible();
    await page.getByRole("button", {name: "Add first variant"}).click();
    await page.getByLabel(/Variant 1 ordered symbols/).fill("A\nK\nQ\nJ");
    await page.getByRole("button", {name: "Add variant"}).click();
    await page.getByLabel(/Variant 2 ID/).fill("alt");
    await page.getByLabel(/Variant 2 relative weight/).fill("3");
    await page.getByLabel(/Variant 2 ordered symbols/).fill("K\nQ\nJ\nA");
    await expect(page.getByText("25% chance")).toBeVisible();
    await expect(page.getByText("75% chance")).toBeVisible();

    await page.getByRole("button", {name: "Duplicate variant 1"}).click();
    await expect(page.getByLabel(/Variant 2 ID/)).toHaveValue("variant-1-copy");
    await page.getByRole("button", {name: "Equal weights"}).click();
    const weights = () => Promise.all([1, 2, 3].map((index) => page.getByLabel(`Variant ${index} relative weight`).inputValue()));
    await expect.poll(weights).toEqual(["1", "1", "1"]);
    const beforeRandom = await weights();
    await page.getByRole("button", {name: "Pick weights for me"}).click();
    await expect.poll(weights).not.toEqual(beforeRandom);
});

test("every Reels source fits a phone viewport", async ({page}) => {
    await page.setViewportSize({width: 390, height: 844});
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Reels/}).click();
    for (const name of [
        "Manual reel strips",
        "Per-reel modeler",
        "Symbol weights",
        "Whole-sequence variants (advanced)",
        "Default (recommended)",
    ]) {
        await page.getByRole("radio", {name, exact: true}).check({force: true});
        await expect(page.getByRole("heading", {name: "Reel source", exact: true})).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    }
});

test("an external source edit is surfaced before the guided Save can silently do nothing", async ({page}) => {
    test.setTimeout(180_000);
    const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-source-drift-e2e-"));
    const projectPath = path.join(fixtureDir, "source-drift.json");
    const fixture = JSON.parse(
        fs.readFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), "utf8"),
    ) as {info: {id: string; name: string}};
    fixture.info.id = `source-drift-${Date.now()}`;
    fixture.info.name = "Source Drift E2E";
    fs.writeFileSync(projectPath, JSON.stringify(fixture, null, 2));
    try {
        await page.goto("/#/home/design");
        await openDeveloperTools(page);
        await page.getByLabel("Load from path").fill(projectPath);
        await page.getByRole("button", {name: "Load", exact: true}).first().click();
        const save = page.locator("#blueprint-create-game");
        await expect(save).toBeEnabled({timeout: 60_000});
        await save.click();
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});

        await page.getByRole("button", {name: "Game design", exact: true}).click();
        await expect(page.getByRole("button", {name: "Save", exact: true})).toBeVisible({timeout: 60_000});

        const changed = JSON.parse(fs.readFileSync(projectPath, "utf8")) as {info: {name: string}};
        changed.info.name = "Changed Outside Studio";
        // Write the way an external editor saves a completed document, rather than exposing the
        // background source check to a half-written JSON file and testing that unrelated race.
        const changedPath = `${projectPath}.tmp`;
        fs.writeFileSync(changedPath, JSON.stringify(changed, null, 2));
        fs.renameSync(changedPath, projectPath);

        const drift = page.locator('[data-pokie-source-drift="true"]');
        await expect(drift).toBeVisible({timeout: 20_000});
        await expect(drift).toContainText(/changed on disk/i);
        // The guided Save must not look actionable while the source it would overwrite has moved.
        const primary = page.locator("#blueprint-create-game");
        await expect(primary).toBeDisabled();
        await expect(primary).toHaveAttribute("title", /Reload the changed saved version/i);

        await drift.getByRole("button", {name: "Reload saved version", exact: true}).click();
        await expect(page.getByLabel("Game name", {exact: true})).toHaveValue("Changed Outside Studio", {timeout: 60_000});
        await expect(drift).toHaveCount(0);
    } finally {
        fs.rmSync(fixtureDir, {recursive: true, force: true});
    }
});

test("Bet modes explain their fields", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Bets/}).click();
    await page.getByRole("button", {name: "Add bet mode"}).click();
    const help = page.locator(".studio-bet-modes-help");
    await help.getByText("What each field means", {exact: true}).click();
    await expect(help.getByText(/short unique name used by the game code/i)).toBeVisible();
    await expect(help.getByText(/how many times the base bet this mode costs/i)).toBeVisible();
    await expect(help.getByText(/Required for a Buy feature mode/)).toBeVisible();
});

test("Save and tune RTP opens the Optimize tab with the optimizer in view", async ({page}) => {
    test.setTimeout(240_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("tune-rtp-port-e2e");
    await page.getByLabel("Game name").fill("Tune RTP Port E2E");
    await page.getByLabel("Game name").press("Tab");
    await openMathTools(page);
    await expect(page.getByText("Exact RTP", {exact: true}).first()).toBeVisible({timeout: 60_000});
    const tune = page.getByRole("button", {name: "Save and tune RTP"});
    await expect(tune).toBeEnabled({timeout: 60_000});
    await tune.click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 120_000});
    await expect(page.locator("[data-pokie-optimize-math]")).toBeInViewport({timeout: 120_000});
});

test("unsaved changes are visible next to the design title", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game name", {exact: true}).fill("Dirty Draft");
    await expect(page.locator('[data-pokie-unsaved-indicator="true"]')).toContainText("Unsaved");
});

test("a built-in symbol artwork pack applies to matching symbols", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Symbols/}).click();
    await page.getByRole("button", {name: "Artwork pack", exact: true}).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator(".studio-symbol-pack-item img")).toHaveCount(21, {timeout: 30_000});
    await dialog.getByRole("button", {name: /Apply 4 matched/}).click();
    await expect(page.locator(".studio-symbol-card img")).toHaveCount(4, {timeout: 30_000});
    await expect(page.locator(".studio-symbol-card img").first()).toHaveAttribute("src", /\/api\/project\/symbol-artwork\?path=/);
});

test("any built-in pack asset can be attached to a single symbol", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Symbols/}).click();
    const firstCard = page.locator(".studio-symbol-card").first();
    const symbolId = await firstCard.getAttribute("data-symbol-id");
    await firstCard.locator("[data-pokie-symbol-pack-picker]").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator(".studio-symbol-pack-item img")).toHaveCount(21, {timeout: 30_000});
    await dialog.locator('[data-pokie-symbol-pack-pick="glossy-slot-set:DIAMOND"]').click();
    await expect(dialog).toBeHidden();
    const artwork = page.locator(`.studio-symbol-card[data-symbol-id="${symbolId}"] img`);
    await expect(artwork).toHaveCount(1);
    await expect(artwork).toHaveAttribute("src", /\/api\/project\/symbol-artwork\?path=/);
});

test("reel artwork fills its cell and does not swallow drag-to-spin", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Symbols/}).click();
    await page.getByRole("button", {name: "Artwork pack", exact: true}).click();
    const packDialog = page.getByRole("dialog");
    await expect(packDialog.locator(".studio-symbol-pack-item img")).toHaveCount(21, {timeout: 30_000});
    await packDialog.getByRole("button", {name: /Apply 4 matched/}).click();
    await expect(page.locator(".studio-symbol-card img")).toHaveCount(4, {timeout: 30_000});

    await page.getByRole("tab", {name: /^Reels/}).click();
    const explorer = page.locator('[data-pokie-combination-explorer="true"]');
    await expect(explorer).toHaveAttribute("data-pokie-combination-total", "3125", {timeout: 30_000});
    const cell = page.locator('[data-pokie-combination-cell="0:0"]');
    const artwork = cell.locator("img.studio-symbol-artwork-fill");
    await expect(artwork).toBeVisible();
    const cellBox = await cell.boundingBox();
    const artworkBox = await artwork.boundingBox();
    expect(cellBox).not.toBeNull();
    expect(artworkBox).not.toBeNull();
    expect(Math.abs(artworkBox!.width - cellBox!.width)).toBeLessThan(2);
    expect(Math.abs(artworkBox!.height - cellBox!.height)).toBeLessThan(2);
    // Artwork has square corners: no rounded cell or picture edges.
    await expect(artwork).toHaveCSS("border-top-left-radius", "0px");
    await expect(cell.locator(".studio-combination-cell-inner")).toHaveCSS("border-top-left-radius", "0px");

    // A drag that starts on an artwork image must still spin the reel instead of dragging the image.
    await explorer.scrollIntoViewIfNeeded();
    const reel = page.locator('[data-pokie-combination-drag-reel="0"]');
    const box = await reel.boundingBox();
    expect(box).not.toBeNull();
    const before = await explorer.getAttribute("data-pokie-combination-index");
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height - 24);
    await page.mouse.down();
    for (let step = 1; step <= 5; step += 1) {
        await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height - 24 - step * 14);
        await page.waitForTimeout(25);
    }
    await page.mouse.up();
    await expect.poll(() => explorer.getAttribute("data-pokie-combination-index")).not.toBe(before);
});

test("adding a managed project folder uses its authored game name", async ({page}) => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-folder-import-"));
    fs.copyFileSync(
        path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"),
        path.join(folder, "blueprint.json"),
    );
    try {
        await page.goto("/#/home/projects");
        await page.getByRole("button", {name: "Add project", exact: true}).first().click();
        await page.getByLabel("Game location").fill(folder);
        await page.getByRole("button", {name: "Check game"}).click();
        await expect(page.getByText(/Found a Game design at/)).toBeVisible({timeout: 30_000});
        await expect(page.getByLabel("Name", {exact: true})).toHaveValue("Free Games Scope");
        await page.getByRole("button", {name: "Add to projects"}).click();
        await expect(page.locator(".project-registry-entry").filter({hasText: "Free Games Scope"})).toBeVisible({timeout: 30_000});
    } finally {
        fs.rmSync(folder, {recursive: true, force: true});
    }
});

test("a taken Game id offers a free sibling that actually saves", async ({page}) => {
    test.setTimeout(180_000);
    const baseId = `collision-e2e-${Date.now()}`;
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill(baseId);
    await page.getByLabel("Game name").fill("Collision E2E");
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});

    // Start a second design with the same id. The server, not a client-side guess, must name a free
    // sibling; accepting it must save successfully instead of colliding again.
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill(baseId);
    await page.getByRole("button", {name: "Create", exact: true}).click();
    const suggestion = page.getByRole("button", {name: new RegExp(`^Use ${baseId}-\\d+$`)}).first();
    await expect(suggestion).toBeVisible({timeout: 30_000});
    await suggestion.click();
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
});

test("an overlong Game id reports a length fix instead of a generic save failure", async ({page}) => {
    test.setTimeout(120_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("a".repeat(300));
    await page.getByLabel("Game name").fill("Long Id E2E");
    const create = page.getByRole("button", {name: /^(Create|Checking design…)$/});
    await expect(create).toBeEnabled({timeout: 60_000});
    await create.click();
    await expect(
        page.getByText("That project name or Game id is too long. Use 255 characters or fewer, then try again."),
    ).toBeVisible({timeout: 30_000});
    await expect(page.getByText(/could not be completed\. Try again/i)).toHaveCount(0);
});

test("a Play session can start with preview credits", async ({page, request}) => {
    // Play is hidden for editable blueprint projects, while an outcome library uses its artifact's
    // fixed stake and exposes no starting-credit control. No reachable project offers this field now.
    test.skip(true, "Play with user-set starting credits is unreachable: blueprints use Preview, outcome libraries use a fixed stake.");
    test.setTimeout(120_000);
    const root = path.join(process.cwd(), "tests/e2e/fixtures/outcomelibrary");
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: root, confirmActiveJobs: true}})).ok()).toBe(true);
        await page.goto(`/#/project/${encodeURIComponent(root)}/play`);
        const startingCredits = page.getByRole("textbox", {name: "Starting credits (optional)"});
        await expect(startingCredits).toBeVisible({timeout: 60_000});
        await startingCredits.fill("5000");
        await page.getByRole("button", {name: "Start playing"}).click();
        await expect(page.getByText("5000.00", {exact: true})).toBeVisible({timeout: 30_000});

        await startingCredits.fill("8000");
        await page.getByRole("button", {name: "Reset Play session"}).click();
        await expect(page.getByText("8000.00", {exact: true})).toBeVisible({timeout: 30_000});
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
    }
});

test("an outcome-table Play session disables Spin when credits are below its fixed stake", async ({page, request}) => {
    // Play is hidden for editable blueprint projects, while an outcome library uses its artifact's
    // fixed stake and exposes no starting-credit control. No reachable project offers this field now.
    test.skip(true, "Play with user-set starting credits is unreachable: blueprints use Preview, outcome libraries use a fixed stake.");
    test.setTimeout(120_000);
    const root = path.join(process.cwd(), "tests/e2e/fixtures/outcomelibrary");
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: root, confirmActiveJobs: true}})).ok()).toBe(true);
        await page.goto(`/#/project/${encodeURIComponent(root)}/play`);
        const startingCredits = page.getByRole("textbox", {name: "Starting credits (optional)"});
        await expect(startingCredits).toBeVisible({timeout: 60_000});
        await startingCredits.fill("0.01");
        await page.getByRole("button", {name: "Start playing"}).click();

        const spin = page.getByRole("button", {name: /^Spin/}).first();
        await expect(spin).toBeDisabled({timeout: 30_000});
        const notice = page.locator('[data-pokie-insufficient-credits="spin"]');
        await expect(notice).toContainText(/Not enough Play credits for this spin/);
        await expect(notice).toContainText(/session has 0\.01/);

        // The refusal belongs to the current balance, not the session: a reset with enough credits plays.
        await startingCredits.fill("1000");
        await page.getByRole("button", {name: "Reset Play session"}).click();
        await expect(page.getByRole("button", {name: /^Spin/}).first()).toBeEnabled({timeout: 30_000});
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
    }
});

test("a pending paid round keeps its own bet instead of showing a next-round selection", async ({page}) => {
    // Play is intentionally hidden for editable blueprint projects; this Play-only workflow has no
    // equivalent control in the design Preview. Re-enable it on a Play-capable package fixture.
    test.skip(true, "Play is hidden for editable blueprint projects; use the design Preview or a Play-capable fixture.");
    test.setTimeout(240_000);
    const source = path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json");
    const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-midfeature-bet-e2e-"));
    const projectPath = path.join(fixtureDir, "free-games-scope.json");
    fs.copyFileSync(source, projectPath);
    const fixture = JSON.parse(fs.readFileSync(projectPath, "utf8")) as {info: {id: string; name: string}};
    fixture.info.id = `midfeature-bet-${Date.now()}`;
    fixture.info.name = "Midfeature Bet E2E";
    fs.writeFileSync(projectPath, JSON.stringify(fixture, null, 2));
    try {
        await page.goto("/#/home/design");
        await openDeveloperTools(page);
        await page.getByLabel("Load from path").fill(projectPath);
        await page.getByRole("button", {name: "Load", exact: true}).first().click();
        const save = page.locator("#blueprint-create-game");
        await expect(save).toBeEnabled({timeout: 60_000});
        await save.click();
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});

        await page.getByRole("button", {name: "Play", exact: true}).click();
        await page.getByRole("button", {name: "Start playing"}).click();
        await page.getByRole("button", {name: "Find free games"}).click();
        const finish = page.getByRole("button", {name: "Finish whole round", exact: true});
        await expect(finish).toBeVisible({timeout: 120_000});

        // The paid round was staked at 1. Its free spins are not charged again, so a pending round must
        // not offer (or display) a next-round bet as though the feature were running at that stake.
        await expect(page.getByText("Total bet: 1", {exact: true})).toBeVisible();
        await expect(page.getByRole("button", {name: "Select bet 2", exact: true})).toHaveCount(0);

        await finish.click();
        await expect(page.getByText(/This paid round is complete:/).first()).toBeVisible({timeout: 60_000});
        await expect(page.getByText("Total bet: 1", {exact: true})).toBeVisible();
        const nextBet = page.getByRole("button", {name: "Select bet 2", exact: true});
        await expect(nextBet).toBeVisible();
        await nextBet.click();
        await expect(page.getByText("Total bet: 2", {exact: true})).toBeVisible();
    } finally {
        fs.rmSync(fixtureDir, {recursive: true, force: true});
    }
});

test("symbol artwork uploads from the browser file picker when the server is headless", async ({page}) => {
    test.setTimeout(120_000);
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-artwork-picker-e2e-"));
    const artworkPath = path.join(folder, "symbol.png");
    // 16×16 solid PNG, enough for the real symbol-artwork importer.
    fs.writeFileSync(artworkPath, Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQAQMAAAAlPW0iAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1MAAA6mAAADqYAAAXcJy6UTwAAAAGUExURTNmmf////ENxh0AAAABYktHRAH/Ai3eAAAAB3RJTUUH6gsdDBo5SJqnoAAAACV0RVh0ZGF0ZTpjcmVhdGUAMjAyNi0xMS0yOVQxMjoyNjo1NyswMDowMODJtCQAAAAldEVYdGRhdGU6bW9kaWZ5ADIwMjYtMTEtMjlUMTI6MjY6NTcrMDA6MDCRlAyYAAAAKHRFWHRkYXRlOnRpbWVzdGFtcAAyMDI2LTExLTI5VDEyOjI2OjU3KzAwOjAwxoEtRwAAAAxJREFUCNdjYCANAAAAMAABx6qFjgAAAABJRU5ErkJggg==",
        "base64",
    ));
    try {
        await page.route("**/api/home/fs/native-browse", (route) => route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({status: "unavailable", reason: "No graphical display was detected on the machine running Studio's server."}),
        }));
        await page.goto("/#/home/design");
        await page.getByRole("button", {name: "Select Classic Slot"}).click();
        await page.getByRole("tab", {name: /Symbols/}).click();
        const chooserPromise = page.waitForEvent("filechooser");
        await page.getByRole("button", {name: "Select PNG", exact: true}).first().click();
        const chooser = await chooserPromise;
        await chooser.setFiles(artworkPath);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByRole("button", {name: "Change", exact: true}).first()).toBeVisible({timeout: 30_000});
    } finally {
        fs.rmSync(folder, {recursive: true, force: true});
    }
});

test("Find winning free games returns a settled feature with a payout", async ({page}) => {
    // Play is intentionally hidden for editable blueprint projects; this Play-only workflow has no
    // equivalent control in the design Preview. Re-enable it on a Play-capable package fixture.
    test.skip(true, "Play is hidden for editable blueprint projects; use the design Preview or a Play-capable fixture.");
    test.setTimeout(240_000);
    const source = path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json");
    const projectPath = path.join(
        fs.mkdtempSync(path.join(os.tmpdir(), "pokie-free-games-win-e2e-")),
        "free-games-scope.json",
    );
    fs.copyFileSync(source, projectPath);
    const fixture = JSON.parse(fs.readFileSync(projectPath, "utf8")) as {
        info: {id: string; name: string};
        mechanics: {freeGames: {maxFreeGames?: number}};
    };
    fixture.info.id = `free-games-win-${Date.now()}`;
    fixture.info.name = "Free Games Win E2E";
    fixture.mechanics.freeGames.maxFreeGames = 15;
    fs.writeFileSync(projectPath, JSON.stringify(fixture, null, 4));

    try {
        await page.goto("/#/home/design");
        await openDeveloperTools(page);
        await page.getByLabel("Load from path").fill(projectPath);
        await page.getByRole("button", {name: "Load", exact: true}).first().click();
        // Loading a path can ask to replace the current draft before the editor changes. That
        // confirmation is unrelated to the later workspace-open guard below; consume it first.
        await page.waitForTimeout(300);
        const loadConfirm = page.getByRole("button", {name: "Confirm", exact: true});
        if (await loadConfirm.isVisible().catch(() => false)) await loadConfirm.click();
        const save = page.locator("#blueprint-create-game");
        await expect(save).toBeEnabled({timeout: 60_000});
        await save.click();
        const overview = page.getByRole("button", {name: "Overview", exact: true});
        const openGuardConfirm = page.getByRole("button", {name: "Confirm", exact: true});
        await expect
            .poll(
                async () => {
                    if (await overview.isVisible().catch(() => false)) return "overview";
                    if (await openGuardConfirm.isVisible().catch(() => false)) {
                        await openGuardConfirm.click();
                        return "confirming";
                    }
                    return "waiting";
                },
                {timeout: 90_000, intervals: [500]},
            )
            .not.toBe("waiting");
        await expect(overview).toBeVisible({timeout: 90_000});

        await page.getByRole("button", {name: "Play", exact: true}).click();
        await page.getByRole("button", {name: "Start playing"}).click();
        await page.getByRole("button", {name: "Find winning free games"}).click();
        await expect(page.getByText(/This paid round is complete:/).first()).toBeVisible({timeout: 90_000});
        await expect(page.getByText(/Found winning free games/i).first()).toBeVisible();
        await expect(page.getByText(/final win [1-9]/i).first()).toBeVisible();
    } finally {
        fs.rmSync(path.dirname(projectPath), {recursive: true, force: true});
    }
});

test("Finish whole round records every screen and inspects the paid trigger", async ({page}) => {
    // Play is intentionally hidden for editable blueprint projects; this Play-only workflow has no
    // equivalent control in the design Preview. Re-enable it on a Play-capable package fixture.
    test.skip(true, "Play is hidden for editable blueprint projects; use the design Preview or a Play-capable fixture.");
    test.setTimeout(360_000);
    const source = path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json");
    const projectPath = path.join(
        fs.mkdtempSync(path.join(os.tmpdir(), "pokie-oneclick-replay-e2e-")),
        "free-games-scope.json",
    );
    fs.copyFileSync(source, projectPath);
    const fixture = JSON.parse(fs.readFileSync(projectPath, "utf8")) as {
        info: {id: string; name: string};
        mechanics: {freeGames: {maxFreeGames?: number}};
    };
    fixture.info.id = `oneclick-replay-${Date.now()}`;
    fixture.info.name = "One-click Replay E2E";
    fixture.mechanics.freeGames.maxFreeGames = 15;
    fs.writeFileSync(projectPath, JSON.stringify(fixture, null, 4));

    try {
        await page.goto("/#/home/design");
        await openDeveloperTools(page);
        await page.getByLabel("Load from path").fill(projectPath);
        await page.getByRole("button", {name: "Load", exact: true}).first().click();
        // Loading a path can ask to replace the current draft before the editor changes. That
        // confirmation is unrelated to the later workspace-open guard below; consume it first.
        await page.waitForTimeout(300);
        const loadConfirm = page.getByRole("button", {name: "Confirm", exact: true});
        if (await loadConfirm.isVisible().catch(() => false)) await loadConfirm.click();
        const save = page.locator("#blueprint-create-game");
        await expect(save).toBeEnabled({timeout: 60_000});
        await save.click();
        const overview = page.getByRole("button", {name: "Overview", exact: true});
        const openGuardConfirm = page.getByRole("button", {name: "Confirm", exact: true});
        await expect
            .poll(
                async () => {
                    if (await overview.isVisible().catch(() => false)) return "overview";
                    if (await openGuardConfirm.isVisible().catch(() => false)) {
                        await openGuardConfirm.click();
                        return "confirming";
                    }
                    return "waiting";
                },
                {timeout: 90_000, intervals: [500]},
            )
            .not.toBe("waiting");
        await expect(overview).toBeVisible({timeout: 90_000});

        await page.getByRole("button", {name: "Play", exact: true}).click();
        await page.getByRole("button", {name: "Start playing"}).click();
        await page.getByRole("button", {name: "Find free games"}).click();
        const finish = page.getByRole("button", {name: "Finish whole round", exact: true});
        await expect(finish).toBeVisible({timeout: 60_000});
        await finish.click();
        await expect(page.getByText(/This paid round is complete:/).first()).toBeVisible({timeout: 60_000});

        await page.getByRole("button", {name: "Replay", exact: true}).click();
        await page.getByText("Played rounds", {exact: true}).click();
        const multiSpinHeader = page.locator('[data-pokie-paid-round-spins]:not([data-pokie-paid-round-spins="1"])').first();
        await expect(multiSpinHeader).toBeVisible({timeout: 30_000});
        const roundId = await multiSpinHeader.getAttribute("data-pokie-paid-round-id");
        const recordedSpins = Number(await multiSpinHeader.getAttribute("data-pokie-paid-round-spins"));
        expect(roundId).toBeTruthy();
        expect(recordedSpins).toBeGreaterThan(1);

        // The default view hides free-game steps, but the paid trigger must still be the one visible
        // row (and Open spin inspector must select it, not the final free spin).
        await expect(page.locator(`[data-pokie-recorded-spin-round-id="${roundId}"]`)).toHaveCount(1);
        await expect(page.locator(`[data-pokie-recorded-spin-round-id="${roundId}"][data-pokie-recorded-spin-stake="1"]`)).toHaveCount(1);
        await multiSpinHeader.getByRole("button", {name: "Open spin inspector"}).click();
        await expect(page.locator('[aria-current="true"]')).toHaveAttribute("data-pokie-recorded-spin-stake", "1");

        // Showing feature steps must reveal every recorded screen, not just the final one.
        await page.getByRole("checkbox", {name: "Show free-game steps"}).check();
        await expect(page.locator(`[data-pokie-recorded-spin-round-id="${roundId}"]`)).toHaveCount(recordedSpins);
        await expect(page.locator(`[data-pokie-recorded-spin-round-id="${roundId}"][data-pokie-recorded-spin-stake="0"]`)).toHaveCount(recordedSpins - 1);
    } finally {
        fs.rmSync(path.dirname(projectPath), {recursive: true, force: true});
    }
});
