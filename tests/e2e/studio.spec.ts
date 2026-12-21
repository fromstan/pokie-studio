import {expect, test, type Page} from "@playwright/test";
import {execFileSync} from "node:child_process";
import {createRequire} from "node:module";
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

async function chooseDifferentStart(page: Page) {
    await page.getByRole("button", {name: "Back to starts"}).click();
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


const require = createRequire(import.meta.url);

function pokieCliEntry(): string {
    return path.join(path.dirname(require.resolve("@fromstan/pokie-cli/package.json")), "dist", "cli", "pokie.js");
}

function writeExactMathProject(label: string, reels: number, stripLength: number, symbolCount: number): string {
    const root = path.join(
        process.env.POKIE_E2E_HOME ?? path.join(os.homedir(), ".pokie-e2e-home"),
        "tmp",
        `exact-${label}-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    );
    fs.mkdirSync(root, {recursive: true});
    const symbols = ["A", "K", "Q", "J", "10", "9", "8"].slice(0, symbolCount);
    const strips = Array.from({length: reels}, (_, reel) =>
        Array.from({length: stripLength}, (_, index) => symbols[(index + reel) % symbols.length]!),
    );
    const paytable = Object.fromEntries(symbols.map((symbol, rank) => [
        symbol,
        Object.fromEntries(Array.from({length: reels - 2}, (_, index) => {
            const matchCount = index + 3;
            return [String(matchCount), (symbolCount - rank) * (matchCount - 2)];
        })),
    ]));
    const file = path.join(root, `${label}.blueprint.json`);
    fs.writeFileSync(file, JSON.stringify({
        info: {id: `exact-${label}-${Date.now()}`, name: `Exact ${label}`, version: "0.1.0"},
        reels,
        rows: 3,
        symbols,
        paytable,
        reelStrips: strips,
        availableBets: [1],
    }, null, 2));
    return file;
}

function writeTwoModeProject(label: string): string {
    const root = path.join(
        process.env.POKIE_E2E_HOME ?? path.join(os.homedir(), ".pokie-e2e-home"),
        "tmp",
        label,
    );
    fs.mkdirSync(root, {recursive: true});
    const symbols = ["A", "K", "Q", "J"];
    const strips = Array.from({length: 5}, (_, reel) =>
        Array.from({length: 4}, (_, index) => symbols[(index + reel) % symbols.length]!),
    );
    const paytable = Object.fromEntries(symbols.map((symbol, rank) => [
        symbol,
        Object.fromEntries([3, 4, 5].map((matchCount) => [String(matchCount), (4 - rank) * (matchCount - 2)])),
    ]));
    const file = path.join(root, `${label}.blueprint.json`);
    fs.writeFileSync(file, JSON.stringify({
        info: {id: label, name: "Two Mode E2E", version: "0.1.0"},
        reels: 5,
        rows: 3,
        symbols,
        paytable,
        reelStrips: strips,
        availableBets: [1, 2],
        paylines: [[0, 0, 0, 0, 0], [1, 1, 1, 1, 1], [2, 2, 2, 2, 2]],
        betModes: [
            {id: "base", label: "Base", isDefault: true, runtimeType: "base"},
            {id: "ante", label: "Ante", costMultiplier: 1.25, runtimeType: "ante"},
        ],
    }, null, 2));
    return file;
}

function exactProgressJob(id: string, durationMs: number, current: number, total: number) {
    return {
        id,
        status: "running" as const,
        cancellationRequested: false,
        lifecycleStage: "generation" as const,
        durationMs,
        progress: {processedRawIndex: String(current), progressTotal: String(total)},
        durableProgress: {stage: "generation", unit: "raw combinations", current: String(current), total: String(total)},
    };
}

test("Home opens at the top with the design intro visible", async ({page}) => {
    await page.goto("/#/home/design");
    await expect(page.getByRole("heading", {name: "Design Your Game"})).toBeVisible();
    await expect(page.getByText("Choose a starting point", {exact: true})).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test("the starting-point launcher keeps every start option visible", async ({page}) => {
    await page.goto("/#/home/design");
    const launcher = page.locator("[data-pokie-starting-point]");
    await expect(launcher).toBeVisible();
    const box = await launcher.boundingBox();
    expect(box).not.toBeNull();
    // All four new-game options are visible at once: one blank start and three ready-made slot
    // structures. Importing a PAR sheet or opening an existing project lives on Projects, not on this
    // new-game launcher.
    const options = page.locator(".studio-start-option");
    await expect(options).toHaveCount(4);
    const lastOption = await options.last().boundingBox();
    const viewport = page.viewportSize();
    expect(lastOption).not.toBeNull();
    expect(viewport).not.toBeNull();
    expect(lastOption!.y + lastOption!.height).toBeLessThanOrEqual(viewport!.height);
    await expect(page.getByRole("button", {name: "Select Classic Slot"})).toBeVisible();
    await expect(page.getByRole("button", {name: "Select start from scratch"})).toBeVisible();
    await expect(page.getByRole("button", {name: "Select random game"})).toHaveCount(0);
    await expect(page.getByRole("button", {name: "Select Ways Slot"})).toBeVisible();
    await expect(page.getByRole("button", {name: "Select Clusters Slot", exact: true})).toBeVisible();
    await expect(page.getByText("Start fresh", {exact: true})).toBeVisible();
    await expect(page.getByText("Ready-made slots", {exact: true})).toBeVisible();
    await expect(options.nth(0)).toContainText("Start from scratch");
    await expect(options.nth(1)).toContainText("Classic Slot");
});

test("the guided landing offers the starting paths before the full form", async ({page}) => {
    await page.goto("/#/home/design");
    await expect(page.getByText("Choose a starting point", {exact: true})).toBeVisible();
    await expect(page.getByRole("button", {name: "Select Classic Slot"})).toBeVisible();
    await expect(page.getByRole("tab", {name: /Game basics/})).toHaveCount(0);
});

test("Game name comes first and auto-fills Game id until the id is edited", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /Game basics/}).click();
    const gameName = page.getByLabel("Game name");
    const gameId = page.getByLabel("Game id");
    await gameName.fill("Lucky Star");
    await expect(gameId).toHaveValue("lucky-star");
    await gameName.fill("Lucky Star Deluxe");
    await expect(gameId).toHaveValue("lucky-star-deluxe");
    await gameId.fill("custom-key");
    await gameName.fill("Another Name");
    await expect(gameId).toHaveValue("custom-key");
});

test("a blank design starts empty and only Pick for me invents basics", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /Game basics/}).click();
    const gameName = page.getByLabel("Game name");
    const gameId = page.getByLabel("Game id");
    await expect(gameName).toHaveValue("");
    await expect(gameId).toHaveValue("");
    await expect(page.locator("#design-game-heading")).toHaveText("Untitled game");

    await page.getByRole("tab", {name: /Bets/}).click();
    await expect(page.getByText("No bet levels yet. Add one below or use Pick for me.")).toBeVisible();
    await page.getByRole("tab", {name: /Game basics/}).click();

    const version = page.getByLabel("Version");
    const initialVersion = await version.inputValue();
    await page.locator("[data-pokie-basics-random]").click();
    await expect(gameName).not.toHaveValue("");
    const rolledName = await gameName.inputValue();
    await expect(gameId).toHaveValue(rolledName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""));
    await expect(version).toHaveValue(initialVersion);
    await page.locator("[data-pokie-basics-random]").click();
    await expect(gameName).not.toHaveValue(rolledName);

    await page.getByRole("button", {name: "Clear the title"}).click();
    await expect(gameName).toHaveValue("");
    await expect(gameId).toHaveValue("");
    await expect(page.locator("#design-game-heading")).toHaveText("Untitled game");
        await expect(page.getByText(/must be a non-empty string/)).toHaveCount(0);

    await gameName.fill("Lucky Star");
    await expect(gameId).toHaveValue("lucky-star");
    await gameId.fill("custom-key");
    await version.fill("2.0.0");
    await page.locator("[data-pokie-basics-random]").click();
    await expect(gameName).not.toHaveValue("Lucky Star");
    const rerolledName = await gameName.inputValue();
    await expect(gameId).toHaveValue(rerolledName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""));
    await expect(gameId).not.toHaveValue("custom-key");
    await expect(version).toHaveValue("2.0.0");
});

test("the starting point opens blank and ready-made starts directly", async ({page}) => {
    await page.goto("/#/home/design");
    await expect(page.getByRole("button", {name: "Select start from scratch"})).toBeVisible();
    await expect(page.getByRole("button", {name: "Select random game"})).toHaveCount(0);
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await expect(page.getByRole("tab", {name: /Overview/})).toHaveAttribute("aria-selected", "false");
    await page.getByRole("button", {name: "Back to starts"}).first().click();
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await expect(page.getByRole("tab", {name: /^Overview/})).toHaveAttribute("aria-selected", "true");
});

test("Create lives at the bottom of the design page", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    const bar = page.locator("[data-pokie-primary-action-bar]");
    const tabs = page.locator(".studio-design-section-tabs");
    await expect(bar).toBeVisible();
    const barBox = await bar.boundingBox();
    const tabsBox = await tabs.boundingBox();
    expect(barBox).not.toBeNull();
    expect(tabsBox).not.toBeNull();
    expect(barBox!.y).toBeGreaterThan(tabsBox!.y);
    const create = page.getByRole("button", {name: /^(Create|Checking design…)$/});
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(create).toBeInViewport();
});

test("Use the starter opens a design whose save action is reachable", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    const create = page.getByRole("button", {name: /^(Create|Checking design…)$/});
    await expect(create).toHaveCount(1);
    await create.scrollIntoViewIfNeeded();
    await expect(create).toBeInViewport();
});

test("an unsaved draft does not show an unavailable source comparison", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await openMathTools(page);
    await expect(page.getByRole("heading", {name: "Mathematical definition comparison"})).toHaveCount(0);
    await expect(page.getByRole("button", {name: "Compare saved versus draft"})).toHaveCount(0);
    await expect(page.getByText(/Load or save a source/)).toHaveCount(0);
});

test("Layout exposes the lines, ways and clusters win model", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    const winModel = page.getByRole("radiogroup", {name: "Win model"});
    await winModel.getByText("Ways", {exact: true}).click();
    await expect(page.getByRole("radio", {name: "Ways"})).toBeChecked();
    await expect(page.getByText("Paylines are not used by this win model", {exact: true})).toBeVisible();
    await winModel.getByText("Clusters", {exact: true}).click();
    await expect(page.getByRole("radio", {name: "Clusters"})).toBeChecked();
    await expect(page.getByLabel("Minimum cluster size")).toBeVisible();
    await expect(page.locator('[data-pokie-win-model-cluster-paytable-warning="true"]')).toBeVisible();
    await page.locator('[data-pokie-extend-cluster-paytable="true"]').click();
    await expect(page.locator('[data-pokie-win-model-cluster-paytable-warning="true"]')).toHaveCount(0);
    await page.getByRole("tab", {name: /Paytable/}).click();
    await expect(page.getByRole("textbox", {name: "A, 15 symbols payout"})).toBeVisible();
    await expect(page.getByRole("textbox", {name: "A, 3 symbols payout"})).toHaveCount(0);
});

test("layout counts use steppers and redraw the board preview", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    const reels = page.locator('[data-pokie-layout-count="reels"]');
    const rows = page.locator('[data-pokie-layout-count="rows"]');
    const board = page.locator("[data-pokie-layout-preview] [data-pokie-board-preview]");
    await expect(reels).toHaveText("5");
    await expect(rows).toHaveText("3");
    await expect(board.locator(".board-cell")).toHaveCount(15);

    await page.getByRole("button", {name: "Increase reels"}).click();
    await expect(reels).toHaveText("6");
    await expect(board.locator(".board-cell")).toHaveCount(18);
    await page.getByRole("button", {name: "Increase rows"}).click();
    await expect(rows).toHaveText("4");
    await expect(board.locator(".board-cell")).toHaveCount(24);

    await page.getByRole("button", {name: "Decrease rows"}).click();
    await expect(rows).toHaveText("3");
    await expect(board.locator(".board-cell")).toHaveCount(18);
    await page.getByRole("button", {name: "Decrease rows"}).click();
    await expect(rows).toHaveText("2");
    await expect(board.locator(".board-cell")).toHaveCount(12);
    await page.getByRole("button", {name: "Decrease rows"}).click();
    await expect(rows).toHaveText("1");
    await expect(board.locator(".board-cell")).toHaveCount(6);
    await expect(page.getByRole("button", {name: "Decrease rows"})).toBeDisabled();

    await page.getByRole("button", {name: "Increase rows"}).click();
    await expect(rows).toHaveText("2");
    await expect(board.locator(".board-cell")).toHaveCount(12);
});

test("reducing reels trims authored paylines without a confirmation", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    const reels = page.locator('[data-pokie-layout-count="reels"]');
    await page.getByRole("button", {name: "Decrease reels"}).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(reels).toHaveText("4");
});

test("the payline overview shows all authored lines and isolates a hovered line", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    const overview = page.locator("[data-pokie-payline-overview]");
    await expect(overview).toBeVisible();
    await expect(overview.locator(".studio-board-line")).toHaveCount(5);
    await expect(overview.locator(".board-cell")).toHaveCount(15);

    const cards = page.locator(".studio-payline-card");
    await expect(cards).toHaveCount(5);
    await cards.nth(2).hover();
    await expect(overview.locator(".studio-board-line--active")).toHaveCount(1);
    await expect(overview.locator(".studio-board-line--dimmed")).toHaveCount(4);
    await expect(overview.locator(".board-cell--on-line")).toHaveCount(5);
});

test("adding a payline opens its full editor without another disclosure", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    await page.getByRole("button", {name: "Add payline"}).click();
    const card = page.locator(".studio-payline-card").first();
    await expect(card).toBeVisible();
    await expect(card.getByRole("group", {name: "Payline 1 row picker"})).toBeVisible();
    await expect(card.getByRole("button", {name: "Set payline 1 reel 1 to row 1"})).toBeVisible();
    await expect(card.getByRole("textbox")).toHaveCount(0);
    await expect(card.getByText(/^Rows:/)).toHaveCount(0);
    await expect(page.getByText("Paint on a grid or edit as numbers")).toHaveCount(0);
});

test("a payline preset saved from the Paylines section appears under Custom presets", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    await page.getByRole("button", {name: "Save as preset", exact: true}).click();
    const saveDialog = page.getByRole("dialog", {name: "Save payline preset"});
    await expect(saveDialog).toBeVisible();
    await saveDialog.getByLabel("Preset name").fill("E2E custom lines");
    await saveDialog.getByRole("button", {name: "Save preset", exact: true}).click();
    await expect(saveDialog).toBeHidden();

    await page.getByRole("button", {name: "Apply preset…"}).click();
    const presets = page.getByRole("dialog", {name: "Apply payline preset"});
    const custom = presets.locator('[data-pokie-custom-preset-name="E2E custom lines"]');
    await expect(custom).toBeVisible();
    await expect(custom.locator(".studio-board-line")).toHaveCount(5);
    await expect(custom.locator(".board-cell")).toHaveCount(15);
    await custom.scrollIntoViewIfNeeded();
    await custom.getByRole("button", {name: "Append lines"}).click();
    await expect(page.getByText(/10 authored lines/)).toBeVisible({timeout: 30_000});
});

test("Create stays active and highlights empty required fields", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game name").fill("");
    await page.getByLabel("Game id").fill("");
    const create = page.getByRole("button", {name: "Create", exact: true});
    await expect(create).toBeEnabled();
    await create.click();
    await expect(page.getByLabel("Game name")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Enter a game name.", {exact: true})).toBeVisible();
    await expect(page.getByLabel("Game id")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Enter a game id.", {exact: true})).toBeVisible();
    await expect(create).toBeEnabled();
    await expect(page).toHaveURL(/#\/home\/design/);
});

test("Create lights every empty required section before validation settles", async ({page}) => {
    // Hold the canonical response long enough to prove the first click already names the empty
    // required sections instead of waiting for the server round trip.
    await page.route("**/api/home/blueprints/validate", async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 2_000));
        await route.continue();
    });
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    const create = page.getByRole("button", {name: "Create", exact: true});
    await create.click();

    const symbols = page.getByRole("tab", {name: /Symbols 1 error/});
    await expect(symbols).toBeVisible({timeout: 1_000});
    await expect(symbols).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tab", {name: /Layout 1 error/})).toBeVisible();
    await expect(page.getByRole("tab", {name: /Paytable 1 error/})).toBeVisible();
    await expect(page.locator("[data-pokie-fresh-blank-required]")).toHaveCount(0);
    await expect(page.locator("[data-pokie-symbols-empty]")).toBeVisible();

    await page.getByRole("tab", {name: /^Paytable/}).click();
    await expect(page.locator("[data-pokie-paytable-empty]")).toBeVisible();

    await page.getByRole("tab", {name: /^Symbols/}).click();
    await expect(page.locator("[data-pokie-symbols-empty]")).toBeVisible();
    await expect(page.getByText("No symbols yet. Add the first symbol id below.", {exact: true})).toBeVisible();

    await page.getByLabel("New symbol id").fill("A");
    await page.getByRole("button", {name: "Add symbol", exact: true}).click();
    await expect(page.locator("[data-pokie-symbols-empty]")).toHaveCount(0);
    await expect(page.getByRole("tab", {name: /Symbols 1 error/})).toHaveCount(0);
    await expect(page.getByRole("tab", {name: /^Symbols/})).toHaveAttribute("aria-selected", "true");
});

test("the Overview tab explains the issues behind its badge", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.locator("#blueprint-create-game").click();

    const review = page.getByRole("tab", {name: /^Overview/});
    await expect(review).toContainText("3 errors");
    await review.click();
    const issues = page.locator("[data-pokie-review-issues]");
    await expect(issues).toBeVisible();
    await expect(issues).toContainText("3 errors to fix before saving");
    await expect(issues).toContainText("Add at least one symbol.");
    await expect(issues).toContainText("Add at least one payout.");
    await expect(issues).toContainText(/At least one payline is required\.|Add at least one payline\./);
    await expect(page.getByText("Engine default paylines", {exact: true})).toHaveCount(0);
    await expect(page.getByText(/^Payline \d+:/)).toHaveCount(0);

    await issues.getByRole("button", {name: "Symbols", exact: true}).click();
    await expect(page.getByRole("tab", {name: /^Symbols/})).toHaveAttribute("aria-selected", "true");
});

test("Save names an empty Symbols section even when the paylines are present", async ({page}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-empty-symbols-"));
    const file = path.join(dir, "empty-symbols.blueprint.json");
    fs.writeFileSync(file, JSON.stringify({
        info: {id: "empty-symbols-save", name: "Empty Symbols Save", version: "0.1.0"},
        reels: 5,
        rows: 3,
        symbols: [],
        paytable: {A: {"3": 1}},
        availableBets: [1],
        paylines: [[1, 1, 1, 1, 1]],
    }, null, 2));
    try {
        await page.goto("/#/home/design");
        await openDeveloperTools(page);
        await page.getByLabel("Load from path").fill(file);
        await page.getByRole("button", {name: "Load", exact: true}).click();
        await page.getByLabel("Game name").waitFor({timeout: 30_000});
        await page.locator("#blueprint-create-game").click();

        await expect(page.getByRole("tab", {name: /Symbols 1 error/})).toBeVisible();
        await expect(page.locator("[data-pokie-symbols-required]")).toBeVisible();
        await expect(page.locator("[data-pokie-symbols-empty]")).toBeVisible();
        await expect(page.getByRole("tab", {name: /Layout 1 error/})).toHaveCount(0);
    } finally {
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("Fix missing fills every empty section from the save action bar", async ({page}) => {
    test.setTimeout(180_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-fix-missing-"));
    const file = path.join(dir, "fix-missing.blueprint.json");
    fs.writeFileSync(file, JSON.stringify({
        info: {id: `fix-missing-${Date.now()}`, name: "Fix Missing E2E", version: "0.1.0"},
        reels: 5,
        rows: 3,
        symbols: [],
        paytable: {},
        availableBets: [],
        paylines: [],
    }, null, 2));
    try {
        await page.goto("/#/home/design");
        await openDeveloperTools(page);
        await page.getByLabel("Load from path").fill(file);
        await page.getByRole("button", {name: "Load", exact: true}).click();
        await expect(page.getByLabel("Game name")).toHaveValue("Fix Missing E2E", {timeout: 30_000});
        await page.locator("#blueprint-create-game").click();

        await expect(page.locator("[data-pokie-symbols-required]")).toBeVisible();
        await expect(page.locator("[data-pokie-paytable-required]")).toBeVisible();
        await expect(page.locator("[data-pokie-paylines-required]")).toBeVisible();
        const fixMissing = page.locator("[data-pokie-fix-missing]");
        await expect(fixMissing).toBeVisible();
        await fixMissing.click();

        await expect(page.locator("[data-pokie-symbols-required]")).toHaveCount(0);
        await expect(page.locator("[data-pokie-paytable-required]")).toHaveCount(0);
        await expect(page.locator("[data-pokie-paylines-required]")).toHaveCount(0);
        await expect(fixMissing).toHaveCount(0);
        await expect(page.getByRole("tab", {name: /Symbols 1 error/})).toHaveCount(0);
        await expect(page.getByRole("tab", {name: /Layout 1 error/})).toHaveCount(0);
        await expect(page.getByRole("tab", {name: /Paytable 1 error/})).toHaveCount(0);
        await expect(page.getByRole("tab", {name: /Bets 1 error/})).toHaveCount(0);
        await expect(page.locator("#blueprint-create-game")).toHaveAttribute("data-pokie-validation-state", "ok", {timeout: 45_000});
    } finally {
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("Overview Fix actions fill an empty paytable and missing paylines", async ({page}) => {
    test.setTimeout(180_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-review-autofix-"));
    const file = path.join(dir, "review-autofix.blueprint.json");
    fs.writeFileSync(file, JSON.stringify({
        info: {id: `review-autofix-${Date.now()}`, name: "Review Autofix E2E", version: "0.1.0"},
        reels: 5,
        rows: 3,
        symbols: ["A", "K"],
        paytable: {},
        availableBets: [1],
        paylines: [],
    }, null, 2));
    try {
        await page.goto("/#/home/design");
        await openDeveloperTools(page);
        await page.getByLabel("Load from path").fill(file);
        await page.getByRole("button", {name: "Load", exact: true}).click();
        await expect(page.getByLabel("Game name")).toHaveValue("Review Autofix E2E", {timeout: 30_000});
        await page.locator("#blueprint-create-game").click();

        await expect(page.locator("#blueprint-paytable-required")).toBeVisible();
        await expect(page.locator("#blueprint-paylines-required")).toBeVisible();
        await page.getByRole("tab", {name: /^Overview/}).click();
        const review = page.locator("[data-pokie-review-issues]");
        await expect(review).toBeVisible();
        await expect(review.locator('[data-pokie-review-fix-group="paytable"]')).toBeVisible();
        await expect(review.locator('[data-pokie-review-fix-group="layout"]')).toBeVisible();
        await expect(review.locator("[data-pokie-review-fix-all]")).toBeVisible();

        await review.locator('[data-pokie-review-fix-group="paytable"]').click();
        await expect(page.locator("#blueprint-paytable-required")).toHaveCount(0);
        await expect(page.getByRole("tab", {name: /Paytable 1 error/})).toHaveCount(0);
        await review.locator("[data-pokie-review-fix-all]").click();
        await expect(page.locator("#blueprint-paylines-required")).toHaveCount(0);
        await expect(page.getByRole("tab", {name: /Layout 1 error/})).toHaveCount(0);
        await expect(page.locator("#blueprint-create-game")).toHaveAttribute("data-pokie-validation-state", "ok", {timeout: 45_000});
    } finally {
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("Section Fix buttons fill empty Symbols, Paytable and paylines, then Create saves", async ({page}) => {
    test.setTimeout(240_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch"}).click();
    await page.getByRole("tab", {name: /Game basics/}).click();
    await page.getByLabel("Game name").fill("Section Fix E2E");
    const create = page.getByRole("button", {name: "Create", exact: true});
    await create.click();
    await expect(page.locator("[data-pokie-fix-missing]")).toBeVisible();

    await page.getByRole("tab", {name: /^Symbols/}).click();
    const symbolsAlert = page.locator("[data-pokie-symbols-empty]");
    await expect(symbolsAlert).toBeVisible();
    await symbolsAlert.locator("[data-pokie-fix-symbols]").click();
    await expect(symbolsAlert).toHaveCount(0);
    await expect(page.getByRole("tab", {name: /Symbols 1 error/})).toHaveCount(0);

    await page.getByRole("tab", {name: /^Paytable/}).click();
    const paytableAlert = page.locator("[data-pokie-paytable-empty]");
    await expect(paytableAlert).toBeVisible();
    await paytableAlert.locator("[data-pokie-fix-paytable]").click();
    await expect(paytableAlert).toHaveCount(0);
    await expect(page.getByRole("tab", {name: /Paytable 1 error/})).toHaveCount(0);

    await page.getByRole("tab", {name: /^Layout/}).click();
    await expect(page.getByText("No paylines yet", {exact: true})).toBeVisible();
    const paylinesFix = page.locator(".studio-payline-overview [data-pokie-fix-paylines]");
    await expect(paylinesFix).toBeVisible();
    await paylinesFix.click();
    await expect(page.getByText("No paylines yet", {exact: true})).toHaveCount(0);
    await expect(page.getByRole("tab", {name: /Layout 1 error/})).toHaveCount(0);

    // A blank design intentionally has no bets; add the first level explicitly.
    await page.getByRole("tab", {name: /^Bets/}).click();
    await page.getByLabel("New bet amount").fill("1");
    await page.getByRole("button", {name: "Add bet", exact: true}).click();
    await expect(page.locator("[data-pokie-fix-missing]")).toHaveCount(0);
    await expect(page.locator("#blueprint-create-game")).toHaveAttribute("data-pokie-validation-state", "ok", {timeout: 45_000});

    await create.click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
});

test("Studio refuses an empty paytable even though the shared validator only warns", async ({page}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-empty-paytable-"));
    const file = path.join(dir, "empty-paytable.blueprint.json");
    fs.writeFileSync(file, JSON.stringify({
        info: {id: "empty-paytable-save", name: "Empty Paytable Save", version: "0.1.0"},
        reels: 5,
        rows: 3,
        symbols: ["A"],
        paytable: {},
        availableBets: [1],
        paylines: [[1, 1, 1, 1, 1]],
    }, null, 2));
    try {
        await page.goto("/#/home/design");
        await openDeveloperTools(page);
        await page.getByLabel("Load from path").fill(file);
        await page.getByRole("button", {name: "Load", exact: true}).click();
        await page.getByLabel("Game name").waitFor({timeout: 30_000});
        const save = page.locator("#blueprint-create-game");
        await expect(save).toBeEnabled();
        await save.click();

        await expect(page.getByRole("tab", {name: /Paytable 1 error/})).toBeVisible();
        await expect(page.locator("#blueprint-paytable-required")).toBeVisible();
        await expect(page.locator("[data-pokie-paytable-empty]")).toBeVisible();
        await expect(page.getByText("Add at least one payout", {exact: true}).first()).toBeVisible();
        await expect(page).toHaveURL(/#\/home\/design/);
    } finally {
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("a line-model design requires at least one payline before saving", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Layout/}).click();
    for (let index = 0; index < 5; index += 1) {
        await page.getByRole("button", {name: "Remove payline 1"}).click();
    }
    const required = page.getByText("At least one payline is required before this line-model game can be saved.", {exact: true});
    await expect(page.getByText("No paylines yet", {exact: true})).toBeVisible();
    await expect(required).toHaveCount(0);
    await expect(page.locator("[data-pokie-paylines-required]")).toHaveCount(0);
    await expect(page.getByRole("tab", {name: /Layout 1 error/})).toHaveCount(0);
    const save = page.getByRole("button", {name: "Create", exact: true});
    await expect(save).toBeEnabled();

    await save.click();
    await expect(required).toBeVisible();
    await expect(page.locator("[data-pokie-paylines-required]")).toBeVisible();
    await expect(page.getByRole("tab", {name: /Layout 1 error/})).toBeVisible();
    await expect(save).toBeEnabled();

    await page.getByRole("button", {name: "Add payline"}).click();
    await expect(page.getByText("No paylines yet", {exact: true})).toHaveCount(0);
    await expect(save).toBeEnabled({timeout: 60_000});
});

test("switching to symbol weights fills a valid table from the current reels", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Reels/}).click();
    await page.getByRole("radio", {name: "Symbol weights"}).check({force: true});
    await expect(page.getByText(/Symbol weights were filled from the reels/)).toBeVisible();
    await expect(page.getByRole("textbox", {name: "A weight"})).toBeVisible({timeout: 30_000});
    await expect(page.getByRole("textbox", {name: "K weight"})).toBeVisible();
    await expect(page.getByRole("textbox", {name: "Q weight"})).toBeVisible();
    await expect(page.getByRole("textbox", {name: "J weight"})).toBeVisible();
    await expect(page.getByText(/never appears in "symbolWeights"/)).toHaveCount(0);
    await expect(page.locator("#blueprint-create-game")).toHaveAttribute("data-pokie-validation-state", "ok", {timeout: 45_000});
});

test("mechanic presets start the other mechanics with explicit values", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Mechanics/}).click();

    await page.getByRole("tab", {name: /^Cascades/}).click();
    const cascadePreset = page.locator('[data-pokie-mechanic-preset="cascade"]');
    await cascadePreset.getByText("Conservative", {exact: true}).click();
    await page.getByRole("button", {name: "Add cascade", exact: true}).click();
    await expect(page.getByLabel("Maximum winning cascades")).toHaveValue("10");

    await page.getByRole("tab", {name: /^Respins/}).click();
    const respinsPreset = page.locator('[data-pokie-mechanic-preset="respins"]');
    await respinsPreset.getByText("Generous", {exact: true}).click();
    await page.getByRole("button", {name: "Add respins", exact: true}).click();
    await expect(page.getByLabel("Respin grant")).toHaveValue("5");
    await expect(page.getByLabel("Maximum executed respins")).toHaveValue("50");

    await page.getByRole("tab", {name: /^Lock & Spin/}).click();
    const holdPreset = page.locator('[data-pokie-mechanic-preset="lock-and-spin"]');
    await holdPreset.getByText("Generous", {exact: true}).click();
    await page.getByRole("button", {name: "Add Lock & Spin", exact: true}).click();
    await expect(page.getByLabel("Initial and reset respins")).toHaveValue("5");
    await expect(page.getByText(/Lock & Spin minimum count/)).toBeVisible();

    await page.getByRole("tab", {name: /^Bonus outcomes/}).click();
    const bonusPreset = page.locator('[data-pokie-mechanic-preset="weighted-bonus"]');
    await bonusPreset.getByText("Conservative", {exact: true}).click();
    await page.getByRole("button", {name: "Add weighted bonus", exact: true}).click();
    await expect(page.getByRole("textbox", {name: "Outcome 1 weight"})).toHaveValue("5");
    await expect(page.getByRole("textbox", {name: "Outcome 2 payout"})).toHaveValue("3");

    await page.getByRole("tab", {name: /^Jackpot/}).click();
    const jackpotPreset = page.locator('[data-pokie-mechanic-preset="jackpot"]');
    await jackpotPreset.getByText("Generous", {exact: true}).click();
    await page.getByRole("button", {name: "Add jackpot", exact: true}).click();
    await expect(page.getByLabel("Jackpot amount or seed")).toHaveValue("100");
});

test("Mechanics shows one focused editor and each preset says what it writes", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Mechanics/}).click();

    await expect(page.getByRole("tab", {name: /^Free games/})).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Scatters award free spins", {exact: false})).toBeVisible();

    await page.getByRole("tab", {name: /^Respins/}).click();
    const respinsPresets = page.locator('[data-pokie-mechanic-preset="respins"]');
    await expect(respinsPresets.getByText("3 respins · cap 30")).toBeVisible();
    await expect(respinsPresets.getByText("2 respins · cap 15")).toBeVisible();
    await expect(respinsPresets.getByText("5 respins · cap 50")).toBeVisible();
    await respinsPresets.getByText("Generous", {exact: true}).click();
    await page.getByRole("button", {name: "Add respins", exact: true}).click();
    await expect(page.getByLabel("Respin grant")).toHaveValue("5");

    await page.getByRole("tab", {name: /^Bonus outcomes/}).click();
    await page.getByRole("button", {name: "Add weighted bonus", exact: true}).click();
    await expect(page.getByRole("textbox", {name: "Outcome 1 weight"})).toHaveValue("1");
    await expect(page.getByText("Outcome 2", {exact: false}).first()).toBeVisible();
    const overflow = await page.locator(".studio-mechanic-editor:visible").evaluate((editor) => editor.scrollWidth - editor.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);

    await page.setViewportSize({width: 390, height: 844});
    await expect(page.getByText("Outcome 1", {exact: false}).first()).toBeVisible();
    await expect(page.getByRole("tab", {name: /^Bonus outcomes/})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const mobileOverflow = await page.locator(".studio-mechanic-editor:visible").evaluate((editor) => editor.scrollWidth - editor.clientWidth);
    expect(mobileOverflow).toBeLessThanOrEqual(1);
});

test("the starter can open directly in ways or clusters mode", async ({page}) => {
    await page.goto("/#/home/design");
    await expect(page.getByRole("button", {name: "Select Classic Slot"})).toBeVisible();
    await page.getByRole("button", {name: "Select Clusters Slot", exact: true}).click();
    const notice = page.locator('[data-pokie-starter-mode-notice="clusters"]');
    await expect(notice).toContainText("layout applied");
    await expect(notice).toContainText("paytable was extended to connected groups from 5 to 15 symbols");
    await expect(notice).not.toContainText("paytable and reel weights are unchanged");
    await expect(notice).toBeInViewport();
    await expect(page.locator('[data-pokie-balance-standard-shape="true"]')).toBeVisible();
    await page.getByRole("tab", {name: /Layout/}).click();
    await expect(page.getByRole("radio", {name: "Clusters"})).toBeChecked();
    await expect(page.getByLabel("Minimum cluster size")).toBeVisible();
    await page.getByRole("tab", {name: /Paytable/}).click();
    await expect(page.getByRole("textbox", {name: "A, 5 symbols payout"})).toHaveValue("19.2");
    await expect(page.getByRole("textbox", {name: "A, 6 symbols payout"})).toHaveValue("28.8");
    await expect(page.getByRole("textbox", {name: "A, 15 symbols payout"})).toBeVisible();
    await expect(page.getByRole("textbox", {name: "A, 3 symbols payout"})).toHaveCount(0);

    const back = page.getByRole("button", {name: "Back to starts"}).first();
    await back.click();
    await page.getByRole("dialog").getByRole("button", {name: "Confirm", exact: true}).click();
    await expect(page.getByText("Choose a starting point", {exact: true})).toBeVisible();
    await expect(page.locator("[data-pokie-starter-mode-notice]")).toHaveCount(0);
});

test("Glossary opens the bundled local documentation inside Studio", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("link", {name: "Glossary"}).click();
    await expect(page.getByText("Bundled with this installation", {exact: false})).toBeVisible();
    await expect(page.getByRole("heading", {name: "Glossary"})).toBeVisible();
    await expect(page.getByText(/RTP \(Return to Player\)/)).toBeVisible();
    await expect(page.getByText(/table of every possible outcome of one paid entry spin/)).toBeVisible();
    await expect(page.getByText(/Retrigger factor/)).toBeVisible();
    await expect(page.getByText(/Accepted spin \(API\)/)).toBeVisible();
});

test("documentation in-page links stay in the guide and scroll to their heading", async ({page}) => {
    await page.goto("/#/docs/round-records");
    const link = page.getByRole("link", {name: "canonical JSON + hash"}).first();
    await expect(link).toHaveAttribute("href", "#canonical-json--hash");
    await link.click();
    await expect(page).toHaveURL(/#\/docs\/round-records#canonical-json--hash$/);
    await expect(page.getByRole("heading", {name: "Canonical JSON + hash"})).toBeInViewport();

    // A copied URL with the section hash must land on the same heading after a fresh load.
    await page.reload();
    await expect(page.getByRole("heading", {name: "Canonical JSON + hash"})).toBeInViewport();
});

test("the Home CLI reference opens the external CLI guide instead of the docs index", async ({page}) => {
    await page.goto("/#/home/design");
    const link = page.getByRole("link", {name: "CLI reference"});
    await expect(link).toHaveAttribute("href", "https://github.com/fromstan/pokie-cli/blob/master/docs/cli.md");
    await expect(link).toHaveAttribute("target", "_blank");
});

test("an unknown documentation page explains that it is not bundled", async ({page}) => {
    await page.goto("/#/docs/not-a-real-doc");
    await expect(page.getByRole("heading", {name: "Documentation not found"})).toBeVisible();
    await expect(page.getByText('The bundled documentation doesn\'t include "not-a-real-doc".')).toBeVisible();
    await page.getByRole("link", {name: "Open the documentation index"}).click();
    await expect(page.getByRole("heading", {name: "POKIE documentation"})).toBeVisible();
});

test("documentation pages do not widen a phone viewport", async ({page}) => {
    await page.setViewportSize({width: 375, height: 812});
    await page.goto("/#/docs/simulation");
    await expect(page.getByRole("heading", {name: "Simulation", exact: true}).first()).toBeVisible();
    const overflow = await page.evaluate(() =>
        document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(overflow).toBe(false);
});

test("the bare documentation route opens the index", async ({page}) => {
    await page.goto("/#/docs");
    await expect(page).toHaveURL(/#\/docs\/README$/);
    await expect(page.getByRole("heading", {name: "POKIE documentation"})).toBeVisible();
});

test("loading a malformed game-design file explains the JSON syntax problem", async ({page}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-broken-design-"));
    const file = path.join(dir, "broken.blueprint.json");
    fs.writeFileSync(file, "{bad json");
    try {
        await page.goto("/#/home/design");
        await openDeveloperTools(page);
        await page.getByLabel("Load from path").fill(file);
        await page.getByRole("button", {name: "Load", exact: true}).click();
        await expect(page.getByText("The game design file isn't valid JSON. Fix the JSON syntax, then try again.")).toBeVisible();
    } finally {
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("importing an invalid game design warns before registration and offers the editor", async ({page}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-invalid-import-"));
    const file = path.join(dir, "invalid.blueprint.json");
    fs.writeFileSync(file, JSON.stringify({
        info: {id: "invalid-import", name: "Invalid Import", version: "0.1.0"},
        reels: -3,
        rows: 3,
        symbols: ["A", "A"],
        paytable: {A: {"3": 1}},
        availableBets: [1],
    }, null, 2));
    try {
        await page.goto("/#/home/projects");
        await page.getByRole("button", {name: "Add project", exact: true}).first().click();
        await page.getByLabel("Game location").fill(file);
        await page.getByRole("button", {name: "Check game"}).click();
        const warning = page.locator('[data-pokie-import-design-errors="true"]');
        await expect(warning).toBeVisible({timeout: 30_000});
        await expect(warning).toContainText("structural errors");
        await expect(warning).toContainText('"reels" must be a positive integer.');
        await expect(page.getByRole("button", {name: "Add to projects"})).toBeEnabled();
        await page.getByRole("button", {name: "Fix in design editor"}).click();
        await expect(page.getByRole("heading", {name: "Invalid Import"})).toBeVisible({timeout: 30_000});
        await expect(page.locator("#blueprint-create-game")).toHaveAttribute("data-pokie-validation-state", "invalid", {timeout: 30_000});
    } finally {
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("Design Game previews exact math from the draft without saving a project", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await openMathTools(page);
    await expect(page.getByText("Exact RTP", {exact: true})).toBeVisible({timeout: 60_000});
    await expect(page.getByText("96.7680%", {exact: true}).first()).toBeVisible();
    await expect(page.getByText(/Nothing was saved; editing the design clears this result/)).toBeVisible();
    await expect(page.locator("[data-pokie-summary-metrics]")).toBeVisible();
});

test("an origin-blocked check explains the local address instead of blaming the design", async ({page}) => {
    await page.route("**/api/home/blueprints/validate", (route) => route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({error: "Studio API requests must come from the same Studio origin."}),
    }));
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.locator("#blueprint-create-game").click();
    await expect(page.getByText("Address blocked", {exact: true})).toBeVisible({timeout: 30_000});
    await expect(page.getByText("This Studio address can't run design actions.", {exact: true})).toBeVisible();
    await expect(page.getByText(/Open the local address printed in the Studio terminal/)).toBeVisible();
    await expect(page.getByText(/Check the game design/)).toHaveCount(0);
});

test("a transient validation failure retries once instead of disabling Create permanently", async ({page}) => {
    let failedOnce = false;
    await page.route("**/api/home/blueprints/validate", async (route) => {
        if (!failedOnce) {
            failedOnce = true;
            await route.fulfill({
                status: 500,
                contentType: "application/json",
                body: JSON.stringify({error: "Simulated transient validation failure"}),
            });
            return;
        }
        await route.continue();
    });
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    // The primary action is enabled even while the first automatic check is still running, so waiting
    // for it alone would race the retry assertion below. Wait for the retried check's visible result.
    await expect(page.locator("#blueprint-create-game")).toHaveAttribute("data-pokie-validation-state", "ok", {timeout: 45_000});
    expect(failedOnce).toBe(true);
});

test("a transient exact-math preview failure retries once", async ({page}) => {
    let failedOnce = false;
    await page.route("**/api/home/blueprints/math-snapshot", async (route) => {
        if (!failedOnce) {
            failedOnce = true;
            await route.fulfill({
                status: 500,
                contentType: "application/json",
                body: JSON.stringify({error: "Simulated transient exact-math failure"}),
            });
            return;
        }
        await route.continue();
    });
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await openMathTools(page);
    await expect(page.getByText("96.7680%", {exact: true}).first()).toBeVisible({timeout: 60_000});
    expect(failedOnce).toBe(true);
});

test("Math snapshot stays manual and labels sampled results", async ({page}) => {
    let requests = 0;
    await page.route("**/api/home/blueprints/math-snapshot", async (route) => {
        requests += 1;
        await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
                status: "completed",
                jobId: "sample-job",
                progress: {processed: "200000", total: "200000"},
                result: {
                    status: "ok",
                    kind: "sample",
                    outcomeSpaceSize: "85766121",
                    requestedRounds: 200000,
                    rounds: 200000,
                    rtp: 0.9612,
                    hitFrequency: 0.284,
                    volatility: 3.42,
                    maxWin: 88.4,
                    rtpConfidenceInterval95: {low: 0.952, high: 0.9704},
                    stopReason: "maxRounds",
                    note: "The exact reel-stop space is 85,766,121 combinations. These are sampled metrics from 200,000 rounds, not an exact result.",
                },
            }),
        });
    });
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Overview/}).click();
    await expect(page.locator("[data-pokie-math-preview]")).toBeVisible({timeout: 60_000});
    expect(requests).toBe(0);
    await page.getByRole("button", {name: "Calculate", exact: true}).click();
    await expect(page.locator('[data-pokie-math-sample="true"]')).toContainText("Sampled estimate", {timeout: 30_000});
    await expect(page.getByText("Estimated · sampled", {exact: true})).toBeVisible();
    await expect(page.getByText("Sampled RTP", {exact: true})).toBeVisible();
    await expect(page.getByText("Reel-stop space", {exact: true})).toBeVisible();
    expect(requests).toBe(1);
});

test("Math snapshot explains an interrupted request without pretending the design is invalid", async ({page}) => {
    await page.route("**/api/home/blueprints/math-snapshot", (route) => route.abort("failed"));
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /^Overview/}).click();
    await page.getByRole("button", {name: "Calculate", exact: true}).click();
    const interrupted = page.locator('[data-pokie-math-interrupted="true"]');
    await expect(interrupted).toBeVisible({timeout: 30_000});
    await expect(interrupted).toContainText("Check the connection");
    await expect(interrupted.getByRole("button", {name: "Calculate again", exact: true})).toBeVisible();
    await expect(page.getByText(/Unexpected Application Error|design is invalid/i)).toHaveCount(0);
});

test("a running math snapshot resumes after a page reload without starting over", async ({page}) => {
    let createCalls = 0;
    let allowComplete = false;
    const running = {
        status: "running",
        jobId: "resume-job",
        progress: {processed: "40000", total: "200000"},
    };
    const sampleResult = {
        status: "ok",
        kind: "sample",
        outcomeSpaceSize: "85766121",
        requestedRounds: 200000,
        rounds: 200000,
        rtp: 0.9612,
        hitFrequency: 0.284,
        volatility: 3.42,
        maxWin: 88.4,
        rtpConfidenceInterval95: {low: 0.952, high: 0.9704},
        stopReason: "maxRounds",
        note: "The exact reel-stop space is 85,766,121 combinations. These are sampled metrics from 200,000 rounds, not an exact result.",
    };
    await page.route("**/api/home/blueprints/math-snapshot", async (route) => {
        if (route.request().method() !== "POST") {
            await route.fallback();
            return;
        }
        createCalls += 1;
        await route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify(running)});
    });
    await page.route("**/api/home/blueprints/math-snapshot/resume-job", async (route) => {
        if (route.request().method() === "DELETE") {
            await route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({status: "cancelled", jobId: "resume-job"})});
            return;
        }
        await route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify(allowComplete
                ? {status: "completed", jobId: "resume-job", progress: {processed: "200000", total: "200000"}, result: sampleResult}
                : running),
        });
    });

    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game name", {exact: true}).fill("Resume Snapshot");
    await page.getByRole("tab", {name: /^Overview/}).click();
    await expect(page.locator("[data-pokie-math-preview]")).toBeVisible({timeout: 60_000});
    await page.getByRole("button", {name: "Calculate", exact: true}).click();
    await expect(page.getByText(/Calculating the current math/)).toBeVisible({timeout: 30_000});
    // Let the draft autosave settle so the reload restores the exact content the job was started for.
    await page.waitForTimeout(500);

    await page.reload();
    await expect(page.getByLabel("Game name", {exact: true})).toHaveValue("Resume Snapshot", {timeout: 15_000});
    allowComplete = true;
    await page.getByRole("tab", {name: /^Overview/}).click();
    // No second POST: the reloaded page reattaches to the same server job and shows its result.
    await expect(page.getByText("Sampled RTP", {exact: true})).toBeVisible({timeout: 30_000});
    expect(createCalls).toBe(1);
});

test("a running math snapshot survives Home and marks the active project", async ({page, request}) => {
    test.setTimeout(120_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-math-home-"));
    const file = path.join(dir, "math-home.blueprint.json");
    fs.copyFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), file);
    let cancelCalls = 0;
    const running = {status: "running", jobId: "math-home-job", progress: {processed: "1000", total: "200000"}};
    await page.route("**/api/home/blueprints/math-snapshot", async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        await route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify(running)});
    });
    await page.route("**/api/home/blueprints/math-snapshot/math-home-job", async (route) => {
        if (route.request().method() === "DELETE") {
            cancelCalls += 1;
            await route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({status: "cancelled", jobId: "math-home-job"})});
            return;
        }
        await route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify(running)});
    });
    try {
        expect((await request.post("/api/home/projects/registry/register", {data: {location: file}})).ok()).toBe(true);
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file}})).ok()).toBe(true);
        await page.goto(`/#/project/${encodeURIComponent(file)}/overview`);
        await page.getByRole("button", {name: "Calculate", exact: true}).click();
        await expect(page.getByText(/Calculating the current math/)).toBeVisible({timeout: 30_000});

        await page.getByRole("button", {name: /FromStan\/POKIE Studio/}).click();
        await expect(page).toHaveURL(/#\/home\/projects$/);
        await expect(page.locator(".studio-project-card.is-busy")).toHaveCount(1, {timeout: 30_000});
        expect(cancelCalls).toBe(0);

        await page.goto(`/#/project/${encodeURIComponent(file)}/overview`);
        await expect(page.locator('#project-tab\\:overview[aria-busy="true"]')).toHaveCount(1, {timeout: 30_000});
        expect(cancelCalls).toBe(0);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: file}}).catch(() => undefined);
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("an exact metric that overflows the number range is shown as unavailable instead of crashing", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Paytable/}).click();
    const payout = page.getByRole("textbox", {name: "A, 3 symbols payout"});
    await payout.fill("1e308");
    await payout.press("Tab");
    await openMathTools(page);

    await expect(page.getByText("Exact RTP", {exact: true})).toBeVisible({timeout: 60_000});
    // Variance overflows to Infinity for this extreme payout; the JSON transport carries it as null.
    // The preview must stay usable and report that one metric as unavailable.
    await expect(page.getByText("Volatility (σ, bet units)")).toBeVisible();
    await expect(page.getByText("Unexpected Application Error!")).toHaveCount(0);
});

test("Create opens the saved project with a manual math snapshot", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("auto-exact-e2e");
    await openMathTools(page);
    await expect(page.getByText("Exact RTP", {exact: true}).first()).toBeVisible({timeout: 60_000});
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    await page.getByRole("button", {name: "Overview", exact: true}).click();
    await expect(page.getByRole("button", {name: "Calculate", exact: true})).toBeVisible({timeout: 60_000});
    await page.getByRole("button", {name: "Calculate", exact: true}).click();
    await expect(page.getByText("96.7680%", {exact: true}).first()).toBeVisible({timeout: 120_000});
});

test("Game design opens the full saved-project editor with exact math", async ({page}) => {
    test.setTimeout(180_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("game-model-preview-e2e");
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});

    await page.getByRole("button", {name: "Game design", exact: true}).click();
    await expect(page.getByRole("tab", {name: /^Game basics/})).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("button", {name: "Preview", exact: true})).toBeVisible();
    await expect(page.getByRole("button", {name: "Simulation", exact: true})).toBeVisible();
    await expect(page.getByRole("button", {name: "Back to starts", exact: true })).toHaveCount(0);
    await page.getByRole("button", {name: "Overview", exact: true}).click();
    await expect(page.locator("[data-pokie-summary]")).toBeVisible({timeout: 120_000});
    await expect(page.getByText("96.7680%", {exact: true}).first()).toBeVisible({timeout: 120_000});
    await expect(page.getByText(/must be a non-empty string/)).toHaveCount(0);
    await expect(page.getByText(/must be a non-empty array of non-empty strings/)).toHaveCount(0);
});

test("Overview exact math shows a planning estimate, live progress and a measured ETA", async ({page}) => {
    test.setTimeout(120_000);
    const file = writeExactMathProject("progress", 5, 10, 4);
    let cancelled = false;
    let polls = 0;
    try {
        await page.goto(`/#/project/${encodeURIComponent(file)}/overview`);
        const compute = page.getByRole("button", {name: "Save exact outcome table"});
        await expect(compute).toBeVisible({timeout: 90_000});
        await page.route("**/api/project/outcome-libraries/generate/estimate", (route) => route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({
                status: "ok",
                game: {id: "exact-progress-e2e", name: "Exact progress E2E", version: "0.1.0"},
                reelsNumber: 5, reelsSymbolsNumber: 3, reelSizes: [10, 10, 10, 10, 10],
                totalOutcomeSpaceSize: 100_000, maxOutcomeSpaceSize: 20_000_000,
                strategy: "exact", requiresBounded: false, oneClickExactEligible: true, oneClickExactLimit: 100_000,
                expectedRawWork: 100_000, warnings: [],
                estimatedDuration: {rawEnumeration: "about 50 second(s)", fullBuild: "about 4 minute(s)", note: "planning"},
                preflightToken: "exact-progress-e2e-token",
            }),
        }));
        await page.route("**/api/project/outcome-libraries/generate/jobs", (route) => {
            if (route.request().method() !== "POST") return route.continue();
            return route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({job: exactProgressJob("eta-e2e", 1_000, 100, 100_000)}),
            });
        });
        await page.route("**/api/project/outcome-libraries/generate/jobs/eta-e2e", (route) => {
            polls += 1;
            let nextJob;
            if (cancelled) nextJob = {...exactProgressJob("eta-e2e", 9_000, 5_000, 100_000), status: "cancelled", cancellationRequested: true};
            else if (polls < 2) nextJob = exactProgressJob("eta-e2e", 1_000, 100, 100_000);
            else nextJob = exactProgressJob("eta-e2e", 9_000, 5_000, 100_000);
            return route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify(nextJob),
            });
        });
        await page.route("**/api/project/outcome-libraries/generate/jobs/eta-e2e/cancel", (route) => {
            cancelled = true;
            return route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({...exactProgressJob("eta-e2e", 9_000, 5_000, 100_000), status: "cancelled", cancellationRequested: true}),
            });
        });

        await compute.click();
        const progress = page.locator("[data-pokie-exact-progress]");
        await expect(progress).toBeVisible({timeout: 15_000});
        await expect(progress).toContainText("100 / 100,000 raw combinations");
        await expect(page.locator("[data-pokie-exact-eta]")).toContainText("planning ETA about 4 minute(s)");
        await expect(page.locator("[data-pokie-exact-eta]")).toContainText("rough ETA ~", {timeout: 15_000});
        await progress.getByRole("button", {name: "Cancel and recompute later"}).click();
        await expect(progress).toBeHidden({timeout: 15_000});
        await page.getByRole("button", {name: "Close project"}).click();
    } finally {
        try {
            fs.rmSync(path.dirname(file), {recursive: true, force: true});
        } catch {
            // Studio may still hold the just-opened project briefly; the disposable e2e HOME is cleaned next run.
        }
    }
});

test("Overview exact math refuses an unsafe one-click enumeration and points to Build/Export", async ({page}) => {
    test.setTimeout(120_000);
    const file = writeExactMathProject("large", 4, 28, 7);
    try {
        await page.goto(`/#/project/${encodeURIComponent(file)}/overview`);
        await page.getByRole("button", {name: "Save exact outcome table"}).click();
        await expect(page.getByText(/above Studio's one-click exact limit of 100,000/)).toBeVisible({timeout: 30_000});
        await expect(page.getByText(/Build\/Export → Outcome tables/)).toBeVisible();
        await expect(page.locator("[data-pokie-exact-progress]")).toHaveCount(0);
        await page.getByRole("button", {name: "Close project"}).click();
    } finally {
        try {
            fs.rmSync(path.dirname(file), {recursive: true, force: true});
        } catch {
            // Studio may still hold the just-opened project briefly; the disposable e2e HOME is cleaned next run.
        }
    }
});

test("closing a project with an active job does not reopen it", async ({page, request}) => {
    test.setTimeout(120_000);
    const file = writeExactMathProject("close-race", 5, 5, 4);
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file}})).ok()).toBe(true);
        await page.goto(`/#/project/${encodeURIComponent(file)}/overview`);
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});

        // Start work after the dashboard is live, so its own job poll may not know about it yet and
        // the close has to settle the server conflict and cancel the job.
        const started = await request.post("/api/project/simulations", {data: {rounds: 10_000_000, seed: "close-race"}});
        if (!started.ok()) {
            // A prior test can still own an active simulation for this project. That is still an
            // active job, so the close path under test remains valid.
            const active = await started.json() as {activeJobId?: unknown};
            expect(typeof active.activeJobId).toBe("string");
        }
        await page.getByRole("button", {name: "Close project"}).click();
        for (let attempt = 0; attempt < 3; attempt++) {
            const dialog = page.getByRole("dialog");
            const appeared = await dialog.waitFor({state: "visible", timeout: 5_000}).then(() => true).catch(() => false);
            if (!appeared) break;
            // Mantine's confirm modal animates open for a moment. A pointer click can land on the
            // moving backdrop and be lost; activate the already-visible control directly so this
            // test exercises the close transition rather than the animation timing.
            await page.waitForTimeout(300);
            const confirm = dialog.getByRole("button", {name: "Confirm", exact: true});
            await expect(confirm).toBeVisible();
            await confirm.evaluate((element: HTMLButtonElement) => element.click());
            await page.waitForTimeout(500);
        }

        await expect(page).toHaveURL(/#\/home\/projects/, {timeout: 30_000});
        // A late dashboard poll used to see Home and immediately reopen the just-closed project.
        await expect.poll(async () => (await (await request.get("/api/context")).json() as {mode?: string}).mode).toBe("home");
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        try {
            fs.rmSync(path.dirname(file), {recursive: true, force: true});
        } catch {
            // The disposable e2e HOME is cleaned next run if Studio still holds the project briefly.
        }
    }
});

test("closing a project with unsaved design changes asks once and stays closed", async ({page, request}) => {
    test.setTimeout(120_000);
    const file = writeExactMathProject("dirty-close", 5, 5, 4);
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file}})).ok()).toBe(true);
        await page.goto(`/#/project/${encodeURIComponent(file)}/overview`);
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
        await page.getByRole("button", {name: "Game design", exact: true}).click();
        await page.getByRole("tab", {name: /^Game basics/}).click();
        const name = page.getByLabel("Game name", {exact: true});
        await name.fill("Unsaved Close Name");
        await name.press("Tab");

        await page.getByRole("button", {name: "Close project"}).click();
        const dialog = page.getByRole("dialog");
        await dialog.waitFor({state: "visible", timeout: 10_000});
        await expect(dialog).toContainText(/unsaved/i);
        await page.waitForTimeout(300);
        await dialog.getByRole("button", {name: "Confirm", exact: true}).evaluate((element: HTMLButtonElement) => element.click());

        // The Game model tab's own blocker used to ask a second time after the server had already
        // closed the project; choosing Stay there left the page on a dashboard backed by Home.
        await expect(page).toHaveURL(/#\/home\/projects/, {timeout: 15_000});
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect.poll(async () => (await (await request.get("/api/context")).json() as {mode?: string}).mode).toBe("home");
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        try {
            fs.rmSync(path.dirname(file), {recursive: true, force: true});
        } catch {
            // The disposable e2e HOME is cleaned next run if Studio still holds the project briefly.
        }
    }
});

test("a saved project's design draft is restored automatically without leaking the standalone draft", async ({page, request}) => {
    test.setTimeout(150_000);
    const file = writeExactMathProject("draft-restore", 5, 5, 4);
    try {
        // A generic Design Game draft belongs to its own new game, not to whichever project is opened next.
        await page.goto("/#/home/design");
        await page.getByRole("button", {name: "Select Classic Slot"}).click();
        await page.getByLabel("Game name", {exact: true}).fill("Unrelated Standalone Draft");
        await page.waitForTimeout(1_000);

        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file}})).ok()).toBe(true);
        await page.goto(`/#/project/${encodeURIComponent(file)}/gameModel`);
        const name = page.getByLabel("Game name", {exact: true});
        await expect(name).toBeVisible({timeout: 90_000});
        await expect(name).not.toHaveValue("Unrelated Standalone Draft");
        await expect(page.locator('[data-pokie-draft-restored="true"]')).toHaveCount(0);

        await name.fill("Project Recovered Name");
        await name.press("Tab");
        await page.waitForTimeout(1_000);
        await page.reload();
        await expect(page.getByLabel("Game name", {exact: true})).toHaveValue("Project Recovered Name", {timeout: 30_000});
        await expect(page.locator('[data-pokie-draft-restored="true"]')).toBeVisible();
        await expect(page.locator('[data-pokie-unsaved-indicator="true"]')).toBeVisible();
        // Undo discards the recovered draft and restores the saved file instead of trying to create
        // another project from it.
        const undo = page.getByRole("button", {name: "Undo", exact: true});
        await expect(undo).toBeVisible({timeout: 30_000});
        await undo.click();
        await expect(name).toHaveValue("Exact draft-restore", {timeout: 30_000});
        await expect(page.locator('[data-pokie-unsaved-indicator="true"]')).toHaveCount(0);
        await expect(page.getByRole("button", {name: "Save", exact: true})).toBeDisabled();
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        try {
            fs.rmSync(path.dirname(file), {recursive: true, force: true});
        } catch {
            // The disposable e2e HOME is cleaned next run if Studio still holds the project briefly.
        }
    }
});

test("Projects Create New Game opens Design with a visible way back", async ({page}) => {
    await page.goto("/#/home/projects");
    await page.getByRole("button", {name: "Create new game", exact: true}).click();
    await expect(page).toHaveURL(/#\/home\/design$/, {timeout: 30_000});
    await expect(page.getByRole("button", {name: "Back to Projects", exact: true})).toBeVisible({timeout: 30_000});
    await expect(page.getByRole("button", {name: "Toggle navigation"})).toHaveCount(0);
});

test("the root URL lands on Studio Home even with a project open", async ({page, request}) => {
    test.setTimeout(120_000);
    const file = writeExactMathProject("root-home", 5, 5, 4);
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file}})).ok()).toBe(true);
        await page.goto("/");
        await expect(page.locator(".studio-project-create-card")).toBeVisible({timeout: 60_000});
        await expect(page.getByRole("button", {name: "Create new game", exact: true})).toBeVisible();
        expect(new URL(page.url()).hash).not.toContain("/home/design");
        await expect(page.getByRole("button", {name: "Design a game", exact: true})).toHaveCount(0);
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toHaveCount(0);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        try {
            fs.rmSync(path.dirname(file), {recursive: true, force: true});
        } catch {
            // The disposable e2e HOME is cleaned next run if Studio still holds the project briefly.
        }
    }
});

test("an outcome-table Play session can start and spin without inventing a bet", async ({page, request}) => {
    test.setTimeout(120_000);
    const root = path.join(process.cwd(), "tests/e2e/fixtures/outcomelibrary");
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: root, confirmActiveJobs: true}})).ok()).toBe(true);
        await page.goto(`/#/project/${encodeURIComponent(root)}/play`);
        await page.getByRole("button", {name: "Play", exact: true}).waitFor({timeout: 60_000});
        await page.getByRole("button", {name: "Start playing"}).click();

        // The table reports no selectable bet until its first real outcome supplies one. The UI used to
        // call toLocaleString() on that missing bet and crash as soon as the session started.
        await expect(page.getByText(/press Spin to draw the next real outcome/)).toBeVisible({timeout: 30_000});
        // An outcome library draws at the artifact's own stake; a runtime bet picker would imply a choice
        // the draw cannot honor.
        await expect(page.getByRole("button", {name: /^Select bet/})).toHaveCount(0);
        await page.getByRole("button", {name: /^Spin/}).first().click();
        await expect(page.getByText(/Paid round complete|paid round is complete/i)).toBeVisible({timeout: 30_000});
        const credits = page.getByText("Credits", {exact: true}).locator("..").getByText(/^-?[\d,.]+$/);
        await expect(credits).toBeVisible();
        expect(await credits.innerText()).not.toMatch(/^-/);
        await expect(page.getByText("Unexpected Application Error!")).toHaveCount(0);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
    }
});

test("outcome-table Play retries idempotently and reports its artifact stake", async ({request}) => {
    test.setTimeout(120_000);
    const root = path.join(process.cwd(), "tests/e2e/fixtures/outcomelibrary");
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: root, confirmActiveJobs: true}})).ok()).toBe(true);
        const created = await request.post("/api/project/play/session", {data: {seed: "os-idem-e2e", startingCredits: 1000}});
        expect(created.status()).toBe(201);
        const sessionId = (await created.json() as {session: {sessionId: string}}).session.sessionId;

        const first = await request.post(`/api/project/play/sessions/${sessionId}/spin`, {data: {requestId: "same-e2e"}});
        expect(first.status()).toBe(200);
        const firstBody = await first.json() as {session: {credits?: number; win?: number; screen?: unknown}};
        const intervening = await request.post(`/api/project/play/sessions/${sessionId}/spin`, {data: {requestId: "other-e2e"}});
        expect(intervening.status()).toBe(200);
        const retry = await request.post(`/api/project/play/sessions/${sessionId}/spin`, {data: {requestId: "same-e2e"}});
        expect(retry.status()).toBe(200);
        const retryBody = await retry.json() as {session: {credits?: number; win?: number; screen?: unknown}};
        expect(retryBody.session).toEqual(firstBody.session);

        const scenario = await request.post(`/api/project/play/sessions/${sessionId}/find-any-win`, {data: {bet: 5}});
        expect(scenario.status()).toBe(200);
        const scenarioBody = await scenario.json() as {session: {bet?: number}; scenario?: {bet?: number}};
        expect(scenarioBody.scenario?.bet).toBe(scenarioBody.session.bet);
        expect(scenarioBody.scenario?.bet).not.toBe(5);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
    }
});

test("a removed outcome mode is reported as a stale choice, not a server error", async ({request}) => {
    test.setTimeout(120_000);
    const root = path.join(process.cwd(), "tests/e2e/fixtures/outcomelibrary");
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: root, confirmActiveJobs: true}})).ok()).toBe(true);
        const missing = await request.post("/api/project/outcome-source/sample", {data: {modeName: "mode-that-was-removed", seed: "stale"}});
        expect(missing.status()).toBe(409);
        expect(await missing.json()).toEqual({
            error: 'Mode "mode-that-was-removed" is no longer available in this outcome library. Reopen the project to refresh its available modes.',
        });

        const valid = await request.post("/api/project/outcome-source/sample", {data: {modeName: "base", seed: "stale"}});
        expect(valid.status()).toBe(200);
        expect(await valid.json()).toMatchObject({supported: true});
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
    }
});

test("an outcome-table Simulation uses one Worker and a fixed budget", async ({page, request}) => {
    test.setTimeout(120_000);
    const root = path.join(process.cwd(), "tests/e2e/fixtures/outcomelibrary");
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: root, confirmActiveJobs: true}})).ok()).toBe(true);
        await page.goto(`/#/project/${encodeURIComponent(root)}/simulation`);
        await expect(page.getByRole("combobox", {name: "Outcome table mode"})).toBeVisible({timeout: 60_000});
        await expect(page.getByLabel(/Target precision/)).toBeDisabled();
        await expect(page.getByText(/Outcome-table simulations use a fixed spin budget/)).toBeVisible();
        await page.getByLabel(/^Spins \(paid \+ free\)/).fill("1000");
        await page.getByRole("button", {name: "Run Simulation"}).click();
        await expect(page.getByText(/Simulation completed — /)).toBeVisible({timeout: 60_000});
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
    }
});

test("an aborted game-model read does not surface as a Simulation mode-discovery error", async ({page, request}) => {
    test.setTimeout(120_000);
    const file = writeTwoModeProject(`aborted-game-model-${Date.now()}`);
    const root = encodeURIComponent(file);
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file, confirmActiveJobs: true}})).ok()).toBe(true);
        await page.route("**/api/project/gameModel**", (route) => route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({error: "This operation was aborted"}),
        }));
        await page.goto(`/#/project/${root}/simulation`);
        await expect(page.getByText("Simulation workspace")).toBeVisible({timeout: 60_000});
        await expect(page.getByText(/Cannot discover bet modes/)).toHaveCount(0);
        await expect(page.getByText("This operation was aborted")).toHaveCount(0);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: file}}).catch(() => undefined);
        fs.rmSync(path.dirname(file), {recursive: true, force: true});
    }
});

test("a broken outcome table names the missing outcome file instead of only an issue count", async ({page, request}) => {
    test.setTimeout(120_000);
    const source = path.join(process.cwd(), "tests/e2e/fixtures/outcomelibrary");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-broken-library-"));
    fs.copyFileSync(path.join(source, "index.json"), path.join(dir, "index.json"));
    fs.copyFileSync(path.join(source, "index_base.json"), path.join(dir, "index_base.json"));
    try {
        await page.goto("/#/home/projects");
        await page.getByRole("button", {name: "Add project", exact: true}).first().click();
        await page.getByLabel("Game location").fill(dir);
        await page.getByRole("button", {name: "Check game"}).click();
        await expect(page.getByText(/Found an Outcome table at/)).toBeVisible({timeout: 30_000});
        await page.getByRole("button", {name: "Add to projects"}).click();
        await expect(page.getByRole("dialog")).toHaveCount(0, {timeout: 30_000});

        await page.locator(`[data-pokie-project-location="${dir}"]`).click();
        await expect(page.getByText("Outcome Source", {exact: true})).toBeVisible({timeout: 60_000});
        await expect(page.getByText(/1 issue found while reading this source/)).toBeVisible();
        await expect(page.getByText('mode "base": outcomes file is missing.')).toBeVisible();
        await expect(page.getByText("1 issue(s) found while reading this source.")).toHaveCount(0);

        // Play cannot repair a missing outcomes file, so its own failure must name the table rather
        // than the old generic "try again" advice.
        await page.locator("#studio-navigation-panel").getByRole("button", {name: "Play", exact: true}).click();
        await page.getByRole("button", {name: "Start playing"}).click();
        await page.getByRole("button", {name: "Spin", exact: true}).click();
        await expect(page.getByText(/saved outcome table changed or can't be read/)).toBeVisible({timeout: 30_000});
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: dir}}).catch(() => undefined);
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("regenerating one mode over an edited multi-mode outcome table names the preserved sibling", async ({page, request}) => {
    test.setTimeout(240_000);
    const file = writeTwoModeProject(`two-mode-${Date.now()}`);
    const root = encodeURIComponent(file);
    const openTableCard = async () => {
        await page.locator("#studio-navigation-panel").getByRole("button", {name: "Build/Export", exact: true}).click();
        const card = page.locator('[data-pokie-outcome-table-card="true"]');
        await expect(card).toBeVisible({timeout: 60_000});
        const toggle = card.getByRole("button", {name: /^(Configure|Hide options)/});
        if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
        const advanced = card.getByRole("button", {name: /advanced generation controls/i});
        if (await advanced.count() > 0 && (await advanced.getAttribute("aria-expanded")) !== "true") await advanced.click();
        return card;
    };
    const setMode = async (card: ReturnType<typeof page.locator>, mode: string) => {
        const input = card.getByRole("textbox", {name: "Mode", exact: true});
        await input.fill(mode);
        await input.blur();
        await page.waitForTimeout(1_000);
    };
    const generate = async (card: ReturnType<typeof page.locator>, expected: RegExp) => {
        const generateButton = card.getByRole("button", {name: /Generate exact outcome table/});
        await expect(generateButton).toBeEnabled({timeout: 60_000});
        await generateButton.click();
        await expect(page.getByText(expected)).toBeVisible({timeout: 180_000});
    };
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file, confirmActiveJobs: true}})).ok()).toBe(true);
        await page.goto(`/#/project/${root}/exportDeploy`);

        const baseCard = await openTableCard();
        await setMode(baseCard, "base");
        await generate(baseCard, /Generated [\d,]+ outcomes for mode "base"/);

        const anteCard = await openTableCard();
        await setMode(anteCard, "ante");
        await generate(anteCard, /Generated [\d,]+ outcomes for mode "ante"/);

        // Change the saved design so every mode in the existing table is now stale.
        await page.locator("#studio-navigation-panel").getByRole("button", {name: "Game design", exact: true}).click();
        await page.getByRole("tab", {name: /Paytable/}).click();
        const payout = page.getByRole("textbox", {name: "A, 3 symbols payout"});
        await expect(payout).toHaveValue("4");
        await payout.fill("5");
        await payout.blur();
        await page.getByRole("button", {name: /^Save$/}).click();
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 120_000});

        const staleCard = await openTableCard();
        await setMode(staleCard, "base");
        await generate(staleCard, /destination already contains mode "ante" generated from an earlier design/);
        await expect(page.getByText(/Outcome table validation issues/)).toBeVisible();
        await expect(page.getByText(/mode "ante" has different provenance/)).toBeVisible();
        await expect(page.getByText(/did not pass validation\. Review the game configuration/)).toHaveCount(0);
        await expect(page.getByText(/Choose a new output destination, then generate each mode there/)).toBeVisible();
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: file}}).catch(() => undefined);
        fs.rmSync(path.dirname(file), {recursive: true, force: true});
    }
});

test("a multi-mode certification pack keeps both modes, downloads, and survives a reload", async ({page, request}) => {
    test.setTimeout(240_000);
    const file = writeTwoModeProject(`cert-two-mode-${Date.now()}`);
    const projectRoot = path.dirname(file);
    const bundleRoot = path.join(projectRoot, "outcomelibrary");
    const root = encodeURIComponent(file);
    const openTableCard = async () => {
        await page.locator("#studio-navigation-panel").getByRole("button", {name: "Build/Export", exact: true}).click();
        const card = page.locator('[data-pokie-outcome-table-card="true"]');
        await expect(card).toBeVisible({timeout: 60_000});
        const toggle = card.getByRole("button", {name: /^(Configure|Hide options)/});
        if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
        const advanced = card.getByRole("button", {name: /advanced generation controls/i});
        if (await advanced.count() > 0 && (await advanced.getAttribute("aria-expanded")) !== "true") await advanced.click();
        return card;
    };
    const generateMode = async (mode: string) => {
        const card = await openTableCard();
        const input = card.getByRole("textbox", {name: "Mode", exact: true});
        await input.fill(mode);
        await input.blur();
        await page.waitForTimeout(1_000);
        const generateButton = card.getByRole("button", {name: /Generate exact outcome table/});
        await expect(generateButton).toBeEnabled({timeout: 60_000});
        await generateButton.click();
        await expect(page.getByText(new RegExp(`Generated [\\d,]+ outcomes for mode "${mode}"`))).toBeVisible({timeout: 180_000});
    };
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file, confirmActiveJobs: true}})).ok()).toBe(true);
        await page.goto(`/#/project/${root}/exportDeploy`);
        await generateMode("base");
        await generateMode("ante");

        await page.getByRole("button", {name: "Inspect library"}).click();
        await expect(page.getByText("Outcome Source", {exact: true})).toBeVisible({timeout: 60_000});
        await page.locator("#studio-navigation-panel").getByRole("button", {name: "Certification", exact: true}).click();
        await expect(page.getByLabel("Source outcome table directory")).toBeVisible({timeout: 60_000});

        await page.getByLabel("Source outcome table directory").fill(".");
        await page.waitForTimeout(1_000);
        await page.getByLabel("Mode name").fill("base");
        await page.getByLabel("Seed").fill("cert-base");
        await page.getByRole("button", {name: "Add mode"}).click();
        await page.getByLabel("Mode name").nth(1).fill("ante");
        await page.getByLabel("Seed").nth(1).fill("cert-ante");
        await page.getByRole("button", {name: "Continue to Validate"}).click();
        await page.getByRole("button", {name: "Validate source outcome table"}).click();
        await page.getByRole("button", {name: "Continue to Build pack"}).waitFor({state: "visible", timeout: 120_000});
        await page.getByRole("button", {name: "Continue to Build pack"}).click();

        // The default project-relative "certification" folder would sit inside this bundle project's
        // own source. The tab must put the pack outside it instead.
        await expect(page.getByLabel("Output directory")).toHaveValue(path.join(projectRoot, "certification"));
        await expect(page.getByText(/pack is written outside it/)).toBeVisible();
        await page.getByRole("button", {name: "Build certification pack"}).click();
        await page.getByRole("button", {name: "Continue to Inspect"}).waitFor({state: "visible", timeout: 180_000});
        await page.getByRole("button", {name: "Continue to Inspect"}).click();
        await expect(page.getByText("Per-mode evidence")).toBeVisible();
        await expect(page.getByRole("cell", {name: "base", exact: true})).toBeVisible();
        await expect(page.getByRole("cell", {name: "ante", exact: true})).toBeVisible();

        await page.getByRole("button", {name: "Continue to Export"}).click();
        const downloadPromise = page.waitForEvent("download");
        await page.getByRole("button", {name: "Download package info", exact: true}).click();
        const download = await downloadPromise;
        const pack = JSON.parse(fs.readFileSync((await download.path())!, "utf8")) as {modes?: {modeName: string}[]; evidenceContentHash?: string};
        expect(pack.modes?.map((mode) => mode.modeName)).toEqual(["base", "ante"]);
        expect(pack.evidenceContentHash).toBeTruthy();

        await page.reload({waitUntil: "domcontentloaded"});
        await expect(page.getByLabel("Source outcome table directory")).toHaveValue(".");
        expect(await page.getByLabel("Mode name").evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value))).toEqual(["base", "ante"]);
        expect(await page.getByLabel("Seed").evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value))).toEqual(["cert-base", "cert-ante"]);

        // The build result is not part of the saved form fields, but the retained durable job still
        // carries the pack's index. Reopen it instead of leaving the evidence reachable only by
        // rebuilding into a new folder.
        await expect(page.locator('[data-pokie-certification-restored="true"]')).toBeVisible({timeout: 60_000});
        await page.getByRole("button", {name: "Inspect saved pack"}).click();
        await expect(page.getByText("Per-mode evidence")).toBeVisible();
        await expect(page.getByRole("cell", {name: "base", exact: true})).toBeVisible();
        await expect(page.getByRole("cell", {name: "ante", exact: true})).toBeVisible();
        await page.getByRole("button", {name: "Continue to Export"}).click();
        const restoredDownloadPromise = page.waitForEvent("download");
        await page.getByRole("button", {name: "Download package info", exact: true}).click();
        const restoredDownload = await restoredDownloadPromise;
        const restoredPack = JSON.parse(fs.readFileSync((await restoredDownload.path())!, "utf8")) as {modes?: {modeName: string}[]};
        expect(restoredPack.modes?.map((mode) => mode.modeName)).toEqual(["base", "ante"]);

        // The server resolves certification downloads through this completed job record. Dismissing
        // it would leave the pack on disk with no Studio download path, so the card must keep it.
        const finishedJobs = page.locator("details.studio-finished-jobs");
        if (await finishedJobs.count() > 0 && !(await finishedJobs.evaluate((element) => (element as HTMLDetailsElement).open))) {
            await finishedJobs.locator("summary").first().click();
        }
        const certificationJob = page.getByRole("region", {name: /Certification build job/}).first();
        await expect(certificationJob).toBeVisible();
        await expect(certificationJob.getByRole("button", {name: "Dismiss", exact: true})).toBeDisabled();
        await expect(certificationJob.getByText(/Certification evidence stays in Studio history/)).toBeVisible();
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        for (const location of [file, bundleRoot]) {
            await request.post("/api/home/projects/registry/remove", {data: {location}}).catch(() => undefined);
        }
        fs.rmSync(projectRoot, {recursive: true, force: true});
    }
});

test("relocating the open missing project moves the active project to the new path", async ({page, request}) => {
    test.setTimeout(120_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-relocate-active-"));
    const original = path.join(dir, "a.blueprint.json");
    const moved = path.join(dir, "b.blueprint.json");
    fs.copyFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), original);
    fs.copyFileSync(original, moved);
    try {
        expect((await request.post("/api/home/projects/registry/register", {data: {location: original}})).ok()).toBe(true);
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: original}})).ok()).toBe(true);
        fs.rmSync(original);

        await page.goto("/#/home/projects");
        await page.getByRole("button", {name: /Review unavailable projects/}).click();
        const row = page.locator(".project-registry-entry").filter({hasText: /a\.blueprint\.json/});
        await expect(row).toBeVisible({timeout: 30_000});
        const oldProfileKey = `pokie.profile-targets.v1:${original}`;
        const newProfileKey = `pokie.profile-targets.v1:${moved}`;
        const oldDraftKey = `pokie-studio:project-draft:v1:${original}`;
        const newDraftKey = `pokie-studio:project-draft:v1:${moved}`;
        const draft = '{"blueprint":{},"section":"basics","sourceHash":"sha256:migration"}';
        await page.evaluate(({oldProfileKey, oldDraftKey, draft}) => {
            localStorage.setItem(oldProfileKey, '{"rtpPct":96.5}');
            sessionStorage.setItem(oldDraftKey, draft);
        }, {oldProfileKey, oldDraftKey, draft});
        await row.getByRole("button", {name: "Relocate", exact: true}).click();
        await page.getByLabel("New location").fill(moved);
        await page.getByRole("button", {name: "Relocate", exact: true}).last().click();

        // Project-local browser state follows the project to its new path instead of being stranded
        // under the old root.
        await expect.poll(() => page.evaluate(({oldProfileKey, newProfileKey, oldDraftKey, newDraftKey}) => ({
            profileOld: localStorage.getItem(oldProfileKey),
            profileNew: localStorage.getItem(newProfileKey),
            draftOld: sessionStorage.getItem(oldDraftKey),
            draftNew: sessionStorage.getItem(newDraftKey),
        }), {oldProfileKey, newProfileKey, oldDraftKey, newDraftKey})).toEqual({
            profileOld: null,
            profileNew: '{"rtpPct":96.5}',
            draftOld: null,
            draftNew: draft,
        });

        // Moving the registry row must also move the server-owned active project, not leave the
        // context pointing at the now-missing source path.
        await expect.poll(async () => {
            const context = await (await request.get("/api/context")).json() as {mode?: string; projectRoot?: string};
            return context.mode === "project" ? context.projectRoot : undefined;
        }).toBe(moved);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: moved}}).catch(() => undefined);
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("relocating the open project keeps its retained reports, replays and recorded rounds", async ({request}) => {
    test.setTimeout(180_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-relocate-history-"));
    const original = path.join(dir, "history.blueprint.json");
    const moved = path.join(dir, "history-moved.blueprint.json");
    fs.copyFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), original);
    fs.copyFileSync(original, moved);
    try {
        expect((await request.post("/api/home/projects/registry/register", {data: {location: original}})).ok()).toBe(true);
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: original}})).ok()).toBe(true);

        const simulation = await request.post("/api/project/simulations", {data: {rounds: 5, seed: "relocate-history", workers: 1}});
        expect(simulation.status()).toBe(202);
        const simulationId = (await simulation.json() as {id: string}).id;
        await expect.poll(async () => (await (await request.get(`/api/project/simulations/${simulationId}`)).json() as {status?: string}).status, {timeout: 60_000}).toBe("completed");

        const replay = await request.post("/api/project/replays", {data: {round: 1, seed: "relocate-history"}});
        expect(replay.status()).toBe(202);
        const replayId = (await replay.json() as {id: string}).id;
        await expect.poll(async () => (await (await request.get(`/api/project/replays/${replayId}`)).json() as {status?: string}).status, {timeout: 60_000}).toBe("completed");

        const play = await request.post("/api/project/play/session", {data: {seed: "relocate-history", startingCredits: 100}});
        expect(play.status()).toBe(201);
        const sessionId = (await play.json() as {session: {sessionId: string}}).session.sessionId;
        expect((await request.post(`/api/project/play/sessions/${sessionId}/spin`, {data: {bet: 1}})).ok()).toBe(true);

        fs.rmSync(original);
        const relocation = await request.post("/api/home/projects/registry/relocate", {data: {location: original, newLocation: moved}});
        expect(relocation.status()).toBe(200);
        expect(await relocation.json()).toMatchObject({status: "ok", entry: {location: moved}});
        await expect.poll(async () => (await (await request.get("/api/context")).json() as {projectRoot?: string}).projectRoot).toBe(moved);

        const reports = await (await request.get("/api/project/reports")).json() as {id: string}[];
        expect(reports.map((report) => report.id)).toContain(simulationId);
        const replays = await (await request.get("/api/project/replays")).json() as {id: string}[];
        expect(replays.map((entry) => entry.id)).toContain(replayId);
        const rounds = await (await request.get("/api/project/rounds")).json() as {studioProjectRoot?: string}[];
        expect(rounds.length).toBeGreaterThan(0);
        expect(rounds.every((round) => round.studioProjectRoot === moved)).toBe(true);

        expect((await request.get(`/api/project/reports/${simulationId}/download?format=json`)).status()).toBe(200);
        expect((await request.get(`/api/project/replays/${replayId}/download`)).status()).toBe(200);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        for (const file of [original, moved]) {
            await request.post("/api/home/projects/registry/remove", {data: {location: file}}).catch(() => undefined);
        }
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("removing the open missing project closes the stale workspace", async ({page, request}) => {
    test.setTimeout(120_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-remove-active-"));
    const file = path.join(dir, "missing.blueprint.json");
    fs.copyFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), file);
    try {
        expect((await request.post("/api/home/projects/registry/register", {data: {location: file}})).ok()).toBe(true);
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file}})).ok()).toBe(true);
        fs.rmSync(file);

        await page.goto("/#/home/projects");
        await page.getByRole("button", {name: /Review unavailable projects/}).click();
        const row = page.locator(".project-registry-entry").filter({hasText: /missing\.blueprint\.json/});
        await expect(row).toBeVisible({timeout: 30_000});
        await row.getByRole("button", {name: "Remove", exact: true}).click();
        const dialog = page.getByRole("dialog");
        await dialog.waitFor({state: "visible", timeout: 10_000});
        await dialog.getByRole("button", {name: "Confirm", exact: true}).evaluate((element: HTMLButtonElement) => element.click());

        // The removed missing file cannot remain the active project; the Home card must disappear.
        await expect.poll(async () => (await (await request.get("/api/context")).json() as {mode?: string}).mode).toBe("home");
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: file}}).catch(() => undefined);
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("a tab warns when another tab opened a different project", async ({page, context, request}) => {
    test.setTimeout(120_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-multitab-"));
    const first = path.join(dir, "first.blueprint.json");
    const second = path.join(dir, "second.blueprint.json");
    for (const [index, file] of [[1, first], [2, second]] as const) {
        const blueprint = JSON.parse(fs.readFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), "utf8")) as {info: {id: string; name: string}};
        blueprint.info.id = `multitab-${index}-${Date.now()}`;
        blueprint.info.name = `Multi Tab ${index}`;
        fs.writeFileSync(file, JSON.stringify(blueprint, null, 2));
    }
    const other = await context.newPage();
    try {
        for (const file of [first, second]) {
            expect((await request.post("/api/home/projects/registry/register", {data: {location: file}})).ok()).toBe(true);
        }
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: first}})).ok()).toBe(true);
        await page.goto(`/#/project/${encodeURIComponent(first)}/overview`);
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 60_000});

        await other.goto("/#/home/projects");
        await other.locator(".project-registry-entry").filter({hasText: /second\.blueprint\.json/}).getByRole("button", {name: "Open"}).click();
        await expect(other.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 60_000});
        await expect.poll(async () => (await (await request.get("/api/context")).json() as {projectRoot?: string}).projectRoot).toBe(second);

        // Headless Chromium does not emit a real window focus event when pages are reordered, so send
        // the same event the browser produces when the user returns to this tab.
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        const conflict = page.locator('[data-pokie-context-conflict="true"]');
        await expect(conflict).toBeVisible({timeout: 15_000});
        await expect(conflict).toContainText(/Another Studio tab opened/);

        await page.getByRole("button", {name: "Reload this project"}).click();
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 60_000});
        await expect.poll(async () => (await (await request.get("/api/context")).json() as {projectRoot?: string}).projectRoot).toBe(first);
    } finally {
        await other.close().catch(() => undefined);
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        for (const file of [first, second]) {
            await request.post("/api/home/projects/registry/remove", {data: {location: file}}).catch(() => undefined);
        }
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("a stale same-project save keeps both tabs' edits and reports the conflict", async ({page, context, request}) => {
    test.setTimeout(120_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-two-tab-save-"));
    const file = path.join(dir, "shared.blueprint.json");
    const blueprint = JSON.parse(fs.readFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), "utf8")) as {info: {id: string; name: string}};
    blueprint.info.id = `two-tab-save-${Date.now()}`;
    blueprint.info.name = "Two Tab Save";
    fs.writeFileSync(file, JSON.stringify(blueprint, null, 2));
    const other = await context.newPage();
    try {
        expect((await request.post("/api/home/projects/registry/register", {data: {location: file}})).ok()).toBe(true);
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file}})).ok()).toBe(true);
        const url = `/#/project/${encodeURIComponent(file)}/gameModel`;
        for (const tab of [page, other]) {
            await tab.goto(url);
            await tab.getByRole("button", {name: "Game design", exact: true}).waitFor({timeout: 60_000});
            await tab.waitForTimeout(600);
            await tab.getByRole("tab", {name: /^Game basics/}).click();
        }
        await page.getByLabel("Game name", {exact: true}).fill("Name From First");
        await other.getByLabel("Game name", {exact: true}).fill("Name From Second");

        await page.getByRole("button", {name: "Save", exact: true}).first().click();
        await expect(page.getByLabel("Game name", {exact: true})).toHaveValue("Name From First", {timeout: 30_000});
        await other.getByRole("button", {name: "Save", exact: true}).first().click();

        // The second save must not silently overwrite the first tab's committed design. Its own
        // unsaved text stays in the form so the author can decide what to do next.
        await expect(other.getByText(/changed on disk after you started editing/i)).toBeVisible({timeout: 30_000});
        await expect(other.getByLabel("Game name", {exact: true})).toHaveValue("Name From Second");
        const saved = JSON.parse(fs.readFileSync(file, "utf8")) as {info: {name: string}};
        expect(saved.info.name).toBe("Name From First");
    } finally {
        await other.close().catch(() => undefined);
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: file}}).catch(() => undefined);
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("a completed artifact stays downloadable after another tab switches projects", async ({page, context, request}) => {
    test.setTimeout(180_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-download-switch-"));
    const first = writeExactMathProject("download-switch-a", 5, 5, 4);
    const second = writeExactMathProject("download-switch-b", 5, 5, 4);
    // writeExactMathProject uses its own temp children; keep this test's own directory for the PAR
    // output and remove both source parents in the cleanup below.
    const firstParent = path.dirname(first);
    const secondParent = path.dirname(second);
    const other = await context.newPage();
    try {
        for (const file of [first, second]) {
            expect((await request.post("/api/home/projects/registry/register", {data: {location: file}})).ok()).toBe(true);
        }
        await page.goto(`/#/project/${encodeURIComponent(first)}/build`);
        await expect(page.getByRole("button", {name: "Build/Export", exact: true})).toBeVisible({timeout: 60_000});
        const build = page.getByRole("button", {name: "Build PAR sheet", exact: true}).first();
        await expect(build).toBeEnabled({timeout: 60_000});
        await build.click();
        await expect(page.getByText("Build completed", {exact: true})).toBeVisible({timeout: 120_000});

        await other.goto("/#/home/projects");
        await other.locator(".project-registry-entry").filter({hasText: /download-switch-b\.blueprint\.json/}).getByRole("button", {name: "Open"}).click();
        await expect(other.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 60_000});
        await expect.poll(async () => (await (await request.get("/api/context")).json() as {projectRoot?: string}).projectRoot).toBe(second);

        const downloadPromise = page.waitForEvent("download");
        await page.getByRole("link", {name: /Download PAR sheet/}).click();
        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe("parWorkbook.xlsx");
        const downloaded = fs.readFileSync(await download.path());
        expect(downloaded.subarray(0, 2).toString("ascii")).toBe("PK");
    } finally {
        await other.close().catch(() => undefined);
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        for (const file of [first, second]) {
            await request.post("/api/home/projects/registry/remove", {data: {location: file}}).catch(() => undefined);
        }
        fs.rmSync(firstParent, {recursive: true, force: true});
        fs.rmSync(secondParent, {recursive: true, force: true});
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("completed report and replay downloads survive another tab switching projects", async ({request}) => {
    test.setTimeout(180_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-stale-downloads-"));
    const first = path.join(dir, "report-a.blueprint.json");
    const second = path.join(dir, "report-b.blueprint.json");
    fs.copyFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), first);
    fs.copyFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), second);
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: first}})).ok()).toBe(true);
        const simulationResponse = await request.post("/api/project/simulations", {data: {rounds: 5, seed: "stale-downloads", workers: 1}});
        expect(simulationResponse.status()).toBe(202);
        const simulationId = (await simulationResponse.json() as {id: string}).id;
        await expect.poll(async () => (await (await request.get(`/api/project/simulations/${simulationId}`)).json() as {status?: string}).status, {timeout: 60_000}).toBe("completed");

        const replayResponse = await request.post("/api/project/replays", {data: {round: 1, seed: "stale-downloads"}});
        expect(replayResponse.status()).toBe(202);
        const replayId = (await replayResponse.json() as {id: string}).id;
        await expect.poll(async () => (await (await request.get(`/api/project/replays/${replayId}`)).json() as {status?: string}).status, {timeout: 60_000}).toBe("completed");

        expect((await request.post("/api/home/projects/open", {data: {projectRoot: second}})).ok()).toBe(true);

        const report = await request.get(`/api/project/reports/${simulationId}/download?format=json`);
        expect(report.status()).toBe(200);
        expect(report.headers()["content-type"]).toContain("application/json");
        expect(await report.json()).toMatchObject({game: {id: "free-games-scope"}});

        const replay = await request.get(`/api/project/replays/${replayId}/download`);
        expect(replay.status()).toBe(200);
        expect(await replay.json()).toMatchObject({round: 1, seed: "stale-downloads", game: {id: "free-games-scope"}});

        // Only the immutable completed download is global; the live status routes stay scoped to the
        // project that owns them.
        expect((await request.get(`/api/project/reports/${simulationId}`)).status()).toBe(404);
        expect((await request.get(`/api/project/replays/${replayId}`)).status()).toBe(404);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        for (const file of [first, second]) {
            await request.post("/api/home/projects/registry/remove", {data: {location: file}}).catch(() => undefined);
        }
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("a completed Replay remains downloadable from its recent list after reopening the project", async ({page, request}) => {
    test.setTimeout(120_000);
    const file = writeExactMathProject("replay-reopen-download", 5, 5, 4);
    const parent = path.dirname(file);
    const gameId = (JSON.parse(fs.readFileSync(file, "utf8")) as {info: {id: string}}).info.id;
    let replayId: string | undefined;
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file, confirmActiveJobs: true}})).ok()).toBe(true);
        const replay = await request.post("/api/project/replays", {data: {round: 1, seed: "replay-reopen-download"}});
        expect(replay.status()).toBe(202);
        replayId = (await replay.json() as {id: string}).id;
        await expect.poll(async () => (await (await request.get(`/api/project/replays/${replayId}`)).json() as {status?: string}).status, {timeout: 60_000}).toBe("completed");
        expect((await request.post("/api/projects/close", {data: {confirmActiveJobs: true}})).ok()).toBe(true);
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: file, confirmActiveJobs: true}})).ok()).toBe(true);

        await page.goto(`/#/project/${encodeURIComponent(file)}/replay`);
        const download = page.getByRole("link", {name: `Download replay JSON for record ${replayId}`});
        await expect(download).toBeVisible({timeout: 60_000});
        const downloadPromise = page.waitForEvent("download");
        await download.click();
        const downloaded = await downloadPromise;
        const replayJson = JSON.parse(fs.readFileSync((await downloaded.path())!, "utf8")) as {round?: number; seed?: string; game?: {id: string}};
        expect(replayJson).toMatchObject({round: 1, seed: "replay-reopen-download", game: {id: gameId}});
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: file}}).catch(() => undefined);
        fs.rmSync(parent, {recursive: true, force: true});
    }
});

test("a completed certification pack stays downloadable after another tab switches projects", async ({request}) => {
    test.setTimeout(180_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-stale-cert-"));
    const outDir = path.join(dir, "pack");
    const second = path.join(dir, "cert-b.blueprint.json");
    fs.copyFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), second);
    const libraryDir = path.join(process.cwd(), "tests/e2e/fixtures/outcomelibrary");
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: libraryDir}})).ok()).toBe(true);
        const build = await request.post("/api/project/certification/build", {
            data: {libraryDir: ".", outDir, modes: [{modeName: "base", seed: "stale-cert", sampleCount: 2}]},
        });
        expect(build.status()).toBe(200);
        const built = await build.json() as {status?: string; index?: {evidenceContentHash?: string}; error?: string};
        expect(built.status).toBe("ok");
        const identity = built.index?.evidenceContentHash;
        if (identity === undefined) throw new Error("Certification build did not return an evidence content hash.");

        expect((await request.post("/api/home/projects/open", {data: {projectRoot: second}})).ok()).toBe(true);
        const download = await request.get(`/api/project/certification/download?${new URLSearchParams({outDir, identity, file: "pack.json"})}`);
        expect(download.status()).toBe(200);
        expect(download.headers()["content-type"]).toContain("application/json");
        expect(await download.json()).toMatchObject({pack: {schemaVersion: 1}});

        // The pack's own manifest still gates which files may be requested.
        const unsafe = await request.get(`/api/project/certification/download?${new URLSearchParams({outDir, identity, file: "../../etc/passwd"})}`);
        expect(unsafe.status()).toBe(409);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: second}}).catch(() => undefined);
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("Build/Export keeps the PAR sheet primary and collapses technical outputs", async ({page}) => {
    test.setTimeout(180_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("build-export-e2e");
    await page.getByLabel("Game name").fill("Build Export E2E");
    await expect(page.getByRole("button", {name: "Create", exact: true})).toBeEnabled({timeout: 60_000});
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    await page.getByRole("button", {name: "Build/Export", exact: true}).click();
    await expect(page.getByText("PAR sheet (.xlsx)", {exact: true}).first()).toBeVisible({timeout: 60_000});
    await expect(page.getByRole("button", {name: "Build PAR sheet", exact: true})).toBeVisible();
    const outcomeTableCard = page.locator('[data-pokie-outcome-table-card="true"]');
    await expect(outcomeTableCard).toBeVisible({timeout: 60_000});
    await expect(outcomeTableCard.getByRole("button", {name: /^Configure /})).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText("TypeScript Game Package", {exact: true}).first()).toBeHidden();
    await expect(page.getByText("Technical outputs", {exact: true})).toBeVisible();
    await page.getByRole("button", {name: "Show Technical outputs details"}).click();
    await expect(page.getByText("TypeScript Game Package", {exact: true}).first()).toBeVisible();
});

test("a completed PAR build stays downloadable after a page reload", async ({page}) => {
    test.setTimeout(240_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("build-persist-e2e");
    await page.getByLabel("Game name").fill("Build Persistence E2E");
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});

    await page.getByRole("button", {name: "Build/Export", exact: true}).click();
    const build = page.getByRole("button", {name: "Build PAR sheet", exact: true}).first();
    await expect(build).toBeEnabled({timeout: 60_000});
    await build.click();
    await expect(page.getByText("Building this output…", {exact: true})).toBeVisible({timeout: 30_000});
    await expect(page.getByText("Build completed", {exact: true})).toBeVisible({timeout: 120_000});
    await expect(page.getByRole("link", {name: /Download PAR sheet/})).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", {name: "Build/Export", exact: true})).toBeVisible({timeout: 90_000});
    await expect(page.getByText("Built · current", {exact: true})).toBeVisible({timeout: 60_000});
    await expect(page.getByRole("button", {name: "Open as Project"})).toBeVisible();
    await expect(page.getByRole("link", {name: /Download PAR sheet/})).toBeVisible();
    await expect(page.getByText(/This output matches the current saved design/)).toBeVisible();
    await expect(page.getByText("Existing output", {exact: true})).toHaveCount(0);
});

test("a transient build-preview failure retries instead of permanently disabling Build", async ({page}) => {
    test.setTimeout(180_000);
    let failedOnce = false;
    await page.route("**/api/project/build/preview", async (route) => {
        let target: unknown;
        try {
            target = (route.request().postDataJSON() as {target?: unknown} | undefined)?.target;
        } catch {
            target = undefined;
        }
        if (target === "parWorkbook" && !failedOnce) {
            failedOnce = true;
            await route.fulfill({
                status: 500,
                contentType: "application/json",
                body: JSON.stringify({error: "Simulated transient build-preview failure"}),
            });
            return;
        }
        await route.continue();
    });
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("build-preview-retry-e2e");
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Build/Export", exact: true})).toBeVisible({timeout: 90_000});
    await page.getByRole("button", {name: "Build/Export", exact: true}).click();
    const build = page.getByRole("button", {name: "Build PAR sheet", exact: true}).first();
    await expect(build).toBeEnabled({timeout: 60_000});
    expect(failedOnce).toBe(true);
});

test("free games asks for a scatter symbol before adding the mechanic", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Mechanics/}).click();
    await expect(page.getByText("Add a scatter symbol first")).toBeVisible();
    await expect(page.getByRole("button", {name: "Add free games"})).toBeDisabled();
});

test("free games explains invalid or duplicate awards before changing the table", async ({page}) => {
    await page.goto("/#/home/design");
    await openDeveloperTools(page);
    await page.getByLabel("Load from path").fill(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"));
    await page.getByRole("button", {name: "Load", exact: true}).click();
    await expect(page.locator("#blueprint-create-game")).toHaveAttribute("data-pokie-validation-state", "ok", {timeout: 60_000});
    await page.getByRole("tab", {name: /Mechanics/}).click();
    const awards = page.getByLabel(/scatters free games awarded/);
    const newMatchCount = page.getByLabel("New match count");
    const newAwarded = page.getByLabel("New free games awarded");
    const add = page.getByRole("button", {name: "Add award"});
    const error = page.locator("[data-pokie-free-games-add-error='true']");
    await expect(awards).toHaveCount(1);

    // A blank Add used to write a 0-scatter award because Number("") is finite.
    await add.click();
    await expect(error).toContainText("Enter a whole scatter count of at least 1.");
    await expect(awards).toHaveCount(1);

    await newMatchCount.fill("4.5");
    await newAwarded.fill("10");
    await add.click();
    await expect(error).toContainText("Enter a whole scatter count of at least 1.");
    await expect(awards).toHaveCount(1);

    await newMatchCount.fill("4");
    await newAwarded.fill("1.5");
    await add.click();
    await expect(error).toContainText("Enter a whole free-games award of 0 or more.");
    await expect(awards).toHaveCount(1);

    await newMatchCount.fill("3");
    await newAwarded.fill("12");
    await add.click();
    await expect(error).toContainText("3 scatters already has an award. Edit that row instead.");
    await expect(page.getByLabel("3 scatters free games awarded")).toHaveValue("10");

    await newMatchCount.fill("4");
    await newAwarded.fill("8");
    await add.click();
    await expect(error).toHaveCount(0);
    await expect(awards).toHaveCount(2);
    await expect(page.getByLabel("4 scatters free games awarded")).toHaveValue("8");

    // The existing row keeps an invalid draft visible and blocks saving instead of silently writing 0.
    const existing = page.getByLabel("3 scatters free games awarded");
    await existing.fill("abc");
    await existing.blur();
    await expect(existing).toHaveValue("abc");
    await expect(page.getByText("Enter a number.").first()).toBeVisible();
    await expect(page.locator("[data-pokie-field-issues]")).toBeVisible();
    await existing.fill("10");
    await existing.blur();
    await expect(existing).toHaveValue("10");
    await expect(page.locator("[data-pokie-field-issues]")).toHaveCount(0);
});

test("free games guides scatter placement and the mechanic setup in one step", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Mechanics/}).click();
    await page.getByRole("button", {name: "Set up scatter + free games"}).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Scatter + free games")).toBeVisible();
    await expect(dialog.getByLabel("Scatter symbol id")).toHaveValue("S");
    await expect(
        dialog.getByRole("switch", {name: "Longer demo reels"}),
    ).toBeChecked();
    await expect(dialog.getByText("Starting values", {exact: true})).toBeVisible();
    await dialog.getByText("Conservative", {exact: true}).click();
    await expect(dialog.getByLabel("3 scatters free games awarded")).toHaveValue("3");
    await expect(dialog.getByLabel("Maximum free games per feature")).toHaveValue("25");
    await dialog.getByText("Demo", {exact: true}).click();
    await expect(dialog.getByLabel("3 scatters free games awarded")).toHaveValue("7");
    await expect(dialog.getByText("Trigger", {exact: true})).toBeVisible();
    await expect(dialog.getByText("per 100 spins", {exact: true})).toBeVisible();
    await dialog.getByRole("button", {name: "Calculate exact RTP"}).click();
    await expect(dialog.getByText(/Total RTP/)).toBeVisible({timeout: 120_000});
    await expect(dialog.getByText(/paid-spin \+/).first()).toBeVisible();
    await expect(dialog.getByText(/Max whole-round win: .*upper bound with cap/)).toBeVisible();
    await expect(dialog.getByText(/Whole-round hit frequency:/)).toBeVisible();
    await expect(dialog.getByLabel("Maximum free games per feature")).toHaveValue("50");
    const addDemo = dialog.getByRole("button", {name: "Add scatter and free games"});
    await expect(addDemo).toBeEnabled();
    await addDemo.click();
    await expect(page.getByLabel("3 scatters free games awarded")).toHaveValue("7");
    await expect(page.locator('[data-pokie-free-games-balance-offer="true"]')).toBeVisible();
    await expect(page.getByLabel("4 scatters free games awarded")).toHaveValue("10");
    await expect(page.getByLabel("5 scatters free games awarded")).toHaveValue("13");
    await expect(page.getByText("Scatter symbol")).toBeVisible();
});

test("free games wizard offers a cap for a supercritical setup and blocks Add while exact math runs", async ({
    page,
}) => {
    test.setTimeout(120_000);
    await page.route("**/api/home/blueprints/math-preview/progress**", (route) =>
        route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({status: "running", processed: "1000", total: "25000"})}));
    await page.route("**/api/home/blueprints/math-preview", async (route) => {
        await new Promise<void>((resolve) => {
            setTimeout(resolve, 1500);
        });
        await route.continue();
    });
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Mechanics/}).click();
    await page.getByRole("button", {name: "Set up scatter + free games"}).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("switch", {name: "Longer demo reels"}).uncheck();
    await dialog.getByLabel("3 scatters free games awarded").fill("10");
    await dialog.getByLabel("4 scatters free games awarded").fill("15");
    await dialog.getByLabel("5 scatters free games awarded").fill("25");
    // New setups start with a safe 50-free-game cap. Clearing it is the explicit unbounded path this
    // test is about, so clear it before checking the cap offer and the blocking error.
    await dialog.getByLabel("Maximum free games per feature").fill("");
    await expect(dialog.getByText(/set a maximum free-games cap/)).toBeVisible();
    const add = dialog.getByRole("button", {name: "Add scatter and free games"});
    await expect(add).toBeDisabled();

    await dialog.getByRole("button", {name: "Use a 50-free-game cap"}).click();
    await expect(dialog.getByLabel("Maximum free games per feature")).toHaveValue("50");
    await expect(add).toBeEnabled();
    await dialog.getByRole("button", {name: "Calculate exact RTP"}).click();
    await expect(add).toBeDisabled();
    await expect(dialog.getByRole("progressbar", {name: "Exact RTP progress"})).toBeVisible({timeout: 10_000});
    await expect(dialog.getByText(/1,000 \/ 25,000 raw combinations/)).toBeVisible();
    await expect(dialog.getByText(/Total RTP/)).toBeVisible({timeout: 60_000});
    await expect(dialog.getByText(/upper bound with cap/)).toBeVisible();
    await expect(add).toBeEnabled();

    await add.click();
    await expect(page.getByLabel("3 scatters free games awarded")).toHaveValue("10");
    await expect(page.getByLabel("Maximum free games per feature")).toHaveValue("50");
});

test("the scatter wizard places the scatter in shared symbol weights without manual strips", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Reels/}).click();
    await page.getByRole("radio", {name: "Symbol weights"}).check({force: true});
    await expect(page.getByRole("textbox", {name: "A weight"})).toBeVisible({timeout: 30_000});
    await page.getByRole("tab", {name: /Mechanics/}).click();
    await page.getByRole("button", {name: "Set up scatter + free games"}).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("All 5 reels", {exact: true})).toBeVisible();
    await expect(dialog.getByText(/manual reel strips/)).toHaveCount(0);
    const add = dialog.getByRole("button", {name: "Add scatter and free games"});
    await expect(add).toBeEnabled();
    await add.click();
    await expect(page.getByText("Scatter symbol")).toBeVisible();
    await page.getByRole("tab", {name: /Reels/}).click();
    await expect(page.getByRole("textbox", {name: "S weight"})).toHaveValue("1");
});

test("free games starts with exact 3/4/5 scatter awards and explains that unlisted counts award zero", async ({
    page,
}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Symbols/}).click();
    await page.getByRole("textbox", {name: "New symbol id"}).fill("S");
    await page.getByRole("button", {name: "Add symbol"}).click();
    await page.getByRole("checkbox", {name: "Symbol 5 is scatter"}).check();
    await page.getByRole("tab", {name: /Mechanics/}).click();
    const addDirect = page.getByRole("button", {name: "Add free games"});
    await expect(addDirect).toBeEnabled();
    await addDirect.click();

    await expect(page.getByText(/Each row is an exact scatter count/)).toBeVisible();
    await expect(page.getByLabel("3 scatters free games awarded")).toHaveValue("7");
    await expect(page.getByLabel("4 scatters free games awarded")).toHaveValue("10");
    await expect(page.getByLabel("5 scatters free games awarded")).toHaveValue("13");
});

test("marking a paying symbol as a scatter warns that it pays anywhere", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Symbols/}).click();
    await page.getByRole("checkbox", {name: "Symbol 3 is scatter"}).check();

    await expect(page.getByText("Scatter pays anywhere", {exact: true})).toBeVisible();
    await expect(page.getByText(/Q is also in the paytable/)).toBeVisible();
});

test("a duplicate symbol rename is rejected visibly and keeps the persisted id", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Symbols/}).click();
    const symbolOne = page.getByRole("textbox", {name: "Symbol 1 id"});
    await symbolOne.fill("K");
    await symbolOne.press("Tab");
    await expect(
        page.getByRole("alert").filter({hasText: 'Cannot rename "A" to "K": that symbol id already exists.'}).first(),
    ).toBeVisible();
    await expect(page.getByRole("textbox", {name: "Symbol 1 id"})).toHaveValue("A");
});

test("the developer file controls explain that they are not the managed project location", async ({page}) => {
    await page.goto("/#/home/design");
    await openDeveloperTools(page);
    await expect(page.getByText(/Raw \.json copy tools/)).toBeVisible();
});

test("developer tools open in a drawer with separate tabs", async ({page}) => {
    await page.goto("/#/home/design");
    await openDeveloperTools(page);
    const drawer = page.getByRole("dialog");
    await expect(drawer.getByText("Developer tools", {exact: true})).toBeVisible();
    for (const tab of ["Files", "JSON", "PAR", "Build"]) {
        await expect(drawer.getByRole("tab", {name: tab, exact: true})).toBeVisible();
    }
    await drawer.getByRole("tab", {name: "PAR", exact: true}).click();
    await expect(drawer.getByText("PAR Sheet Import", {exact: true})).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
});

test("Choose a different start returns to the real start screen and survives reload", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await chooseDifferentStart(page);
    await expect(page.getByText("Choose a starting point", {exact: true})).toBeVisible();
    await expect(page.getByRole("button", {name: "Select start from scratch", exact: true})).toBeVisible();
    await expect(page.getByRole("tab", {name: /Game basics/})).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Choose a starting point", {exact: true})).toBeVisible();
    await expect(page.getByRole("tab", {name: /Game basics/})).toHaveCount(0);
});

test("browser Back from a start-card design returns to the start choices", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await expect(page.getByRole("tab", {name: /Game basics/})).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window.history.state?.usr as {pokieDesignStarted?: boolean} | undefined)?.pokieDesignStarted === true)).toBe(true);
    await page.goBack();
    await expect(page.getByText("Choose a starting point", {exact: true})).toBeVisible();
    await expect(page.getByRole("tab", {name: /Game basics/})).toHaveCount(0);
});

test("browser Back protects a dirty start-card design until the author leaves", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select start from scratch", exact: true}).click();
    await page.getByRole("tab", {name: /Game basics/}).click();
    await page.getByLabel("Game id").fill("browser-back-dirty");
    await page.locator("[data-pokie-unsaved-indicator]").waitFor();
    await page.goBack();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/You have unsaved changes in Design Game/)).toBeVisible();
    await dialog.getByRole("button", {name: "Stay", exact: true}).click();
    await expect(page.getByLabel("Game id")).toHaveValue("browser-back-dirty");
    await page.goBack();
    await dialog.getByRole("button", {name: "Leave", exact: true}).click();
    await expect(page.getByText("Choose a starting point", {exact: true})).toBeVisible();
    await expect(page.getByRole("tab", {name: /Game basics/})).toHaveCount(0);
});

test("the Overview step shows the model and exact math immediately", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    const basics = page.getByRole("tab", {name: /Game basics/});
    const summary = page.getByRole("tab", {name: /Overview/});
    await expect(basics).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("button", {name: /Show model|Preview exact math/})).toHaveCount(0);
    await summary.click();
    await expect(summary).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("button", {name: /Show model|Preview exact math/})).toHaveCount(0);
    await expect(page.getByRole("button", {name: "Calculate", exact: true})).toBeVisible();
    await page.getByRole("button", {name: "Calculate", exact: true}).click();
    await expect(page.getByRole("heading", {name: "Mathematical definition comparison"})).toHaveCount(0);
    await expect(page.getByText("Exact RTP", {exact: true}).first()).toBeVisible({timeout: 120_000});
    await basics.click();
    await expect(page.getByText("Exact RTP", {exact: true}).first()).toBeHidden();
});

test("saved blueprint exposes Overview and Preview as top-level project tabs", async ({page}) => {
    test.setTimeout(180_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill(`top-tabs-${Date.now()}`);
    await page.getByLabel("Game name").fill("Top Tabs");
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    await expect(page.getByRole("button", {name: "Preview", exact: true})).toBeVisible();
    await expect(page.getByRole("button", {name: "Optimize", exact: true})).toBeVisible();
    await expect(page.getByRole("button", {name: "Play", exact: true})).toHaveCount(0);

    await page.getByRole("button", {name: "Overview", exact: true}).click();
    await expect(page.locator("[data-pokie-summary]")).toBeVisible({timeout: 120_000});
    await expect(page.getByRole("button", {name: "Create a random game", exact: true})).toBeVisible();

    await page.getByRole("button", {name: "Preview", exact: true}).click();
    await expect(page.locator('[data-pokie-preview-player="true"]')).toBeVisible({timeout: 120_000});
});

test("Game design stays inside the saved-project shell", async ({page}) => {
    test.setTimeout(360_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    const id = `return-check-${Date.now()}`;
    await page.getByLabel("Game id").fill(id);
    await page.getByLabel("Game name").fill("Return Check");
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 120_000});
    await page.getByRole("button", {name: "Game design", exact: true}).click();
    await expect(page.getByRole("tab", {name: /^Game basics/})).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("button", {name: "Preview", exact: true})).toBeVisible();
    await expect(page.getByRole("button", {name: "Simulation", exact: true})).toBeVisible();
    await expect(page.getByRole("button", {name: "Build/Export", exact: true})).toBeVisible();
    await expect(page.getByRole("button", {name: "Back to starts", exact: true})).toHaveCount(0);
    await expect(page.getByRole("button", {name: "Back to project", exact: true})).toHaveCount(0);
});

test("an interrupted project opening appears under Needs attention, not Active jobs", async ({page}) => {
    const job = {
        id: "recovery-job-1",
        projectId: "/tmp/recovered-game.blueprint.json",
        operation: "project-open-materialization",
        request: {sourcePath: "/tmp/recovered-game.blueprint.json"},
        conflictKey: "project-open:/tmp/recovered-game.blueprint.json",
        status: "recovery-required",
        createdAt: 1,
        completedAt: 2,
        durationMs: 1,
        recovery: {action: "retry", reason: "Project preparation is not resumable after restart. Reopen the same project to retry."},
    };
    let jobPresent = true;
    await page.route("**/api/home/jobs**", (route) => {
        if (route.request().method() === "POST" && route.request().url().endsWith("/dismiss")) {
            jobPresent = false;
            return route.fulfill({
                status: 200,
                contentType: "application/json",
                body: JSON.stringify({dismissed: true, id: job.id}),
            });
        }
        return route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({jobs: jobPresent ? [job] : []}),
        });
    });
    await page.goto("/#/home/projects");
    const attention = page.locator("[data-pokie-home-attention-summary]");
    await expect(attention).toContainText("1 earlier operation needs attention", {timeout: 30_000});
    await attention.getByRole("button", {name: "Review 1"}).click();
    await expect(page.getByRole("button", {name: "Retry", exact: true})).toBeVisible();
    await expect(page.getByText(/Studio restarted before this operation finished/).first()).toBeVisible();
    await expect(page.getByRole("heading", {name: "Active jobs"})).toHaveCount(0);
    await page.getByRole("button", {name: "Dismiss", exact: true}).click();
    await expect(attention).toHaveCount(0);
});

test("a failed project removal keeps the loaded project list visible", async ({page}) => {
    const entry = {
        location: "/tmp/remove-failure.blueprint.json",
        name: "Remove Failure Probe",
        type: "blueprint",
        capabilities: ["blueprint.build"],
        origin: "managed",
        lastOpenedAt: new Date().toISOString(),
        status: "ok",
    };
    await page.route("**/api/home/projects/registry**", (route) => {
        if (route.request().url().includes("/registry/remove")) {
            return route.fulfill({status: 500, contentType: "application/json", body: JSON.stringify({error: "Registry storage is temporarily unavailable."})});
        }
        return route.request().method() === "GET"
            ? route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify([entry])})
            : route.continue();
    });
    await page.goto("/#/home/projects");
    const row = page.locator(".project-registry-entry").filter({hasText: /Remove Failure Probe/});
    await expect(row).toBeVisible({timeout: 30_000});
    await row.getByRole("button", {name: "Remove", exact: true}).click();
    await page.getByRole("dialog").getByRole("button", {name: "Confirm"}).click();

    await expect(page.getByText(/Registry storage is temporarily unavailable|Removing this game/).first()).toBeVisible({timeout: 15_000});
    // The list is still usable after the failed write; only the error is new.
    await expect(row).toBeVisible();
    await expect(row.getByRole("button", {name: "Remove", exact: true})).toBeEnabled();
});

test("Projects can be sorted by name", async ({page}) => {
    const entries = ["Charlie", "Alpha", "Bravo"].map((name, index) => ({
        location: `/tmp/${name.toLowerCase()}.blueprint.json`,
        name,
        type: "blueprint",
        capabilities: ["blueprint.build"],
        origin: "managed",
        lastOpenedAt: new Date(Date.now() - index * 1000).toISOString(),
        status: "ok",
    }));
    await page.route("**/api/home/projects/registry**", (route) => route.request().method() === "GET"
        ? route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify(entries)})
        : route.continue());
    await page.goto("/#/home/projects");
    const rows = page.locator(".project-registry-entry");
    await expect(rows).toHaveCount(3, {timeout: 30_000});
    await page.getByRole("combobox", {name: "Sort projects"}).click();
    await page.getByRole("option", {name: "Name (A–Z)", exact: true}).click();
    const names = await rows.evaluateAll((items) => items.map((row) => row.querySelector("button.mantine-Anchor-root")?.textContent?.trim() ?? ""));
    expect(names).toEqual(["Alpha", "Bravo", "Charlie"]);
});

test("a filtered-out project list explains the filter instead of blaming missing entries", async ({page, request}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-filter-empty-"));
    const available = path.join(dir, "available.blueprint.json");
    const missing = path.join(dir, "missing.blueprint.json");
    fs.copyFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), available);
    fs.copyFileSync(available, missing);
    try {
        expect((await request.post("/api/home/projects/registry/register", {data: {location: available}})).ok()).toBe(true);
        expect((await request.post("/api/home/projects/registry/register", {data: {location: missing}})).ok()).toBe(true);
        fs.rmSync(missing);

        await page.goto("/#/home/projects");
        await page.getByLabel("Search projects").fill("zzz-no-such-project");
        await expect(page.getByText("No projects match these filters.")).toBeVisible({timeout: 30_000});
        await expect(page.getByText(/No available projects\. Review the missing entries above/)).toHaveCount(0);
    } finally {
        await request.post("/api/home/projects/registry/remove", {data: {location: available}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: missing}}).catch(() => undefined);
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("selected available projects can be removed in bulk", async ({page}) => {
    const entries = ["Bulk Alpha", "Bulk Bravo"].map((name, index) => ({
        location: `/tmp/bulk-${index}.blueprint.json`,
        name,
        type: "blueprint",
        capabilities: ["blueprint.build"],
        origin: "managed",
        lastOpenedAt: new Date(Date.now() - index * 1000).toISOString(),
        status: "ok",
    }));
    await page.route("**/api/home/projects/registry**", (route) => {
        if (route.request().url().includes("/registry/remove")) {
            return route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({removed: true})});
        }
        return route.request().method() === "GET"
            ? route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify(entries)})
            : route.continue();
    });
    await page.goto("/#/home/projects");
    await expect(page.locator(".project-registry-entry").filter({hasText: /Bulk Alpha/})).toBeVisible({timeout: 30_000});
    await page.getByRole("checkbox", {name: "Select project Bulk Alpha"}).check();
    await page.getByRole("checkbox", {name: "Select project Bulk Bravo"}).check();
    await page.getByRole("button", {name: "Remove selected (2)"}).click();
    await page.getByRole("dialog").getByRole("button", {name: "Confirm"}).click();
    await expect(page.getByText("No projects yet. Add a game you already have.")).toBeVisible({timeout: 15_000});
    await expect(page.locator(".project-registry-entry")).toHaveCount(0);
});

test("the Projects header selects every filtered project, not only the current page", async ({page}) => {
    const entries = Array.from({length: 12}, (_, index) => ({
        location: `/tmp/bulk-page-${index}.blueprint.json`,
        name: `Bulk Page ${index + 1}`,
        type: "blueprint",
        capabilities: ["blueprint.build"],
        origin: "managed",
        lastOpenedAt: new Date(Date.now() - index * 1000).toISOString(),
        status: "ok",
    }));
    await page.route("**/api/home/projects/registry**", (route) => {
        if (route.request().url().includes("/registry/remove")) {
            return route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({removed: true})});
        }
        return route.request().method() === "GET"
            ? route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify(entries)})
            : route.continue();
    });
    await page.goto("/#/home/projects");
    await expect(page.getByRole("checkbox", {name: "Select project Bulk Page 1", exact: true})).toBeVisible({timeout: 30_000});
    await page.getByRole("checkbox", {name: /Select all 12 projects matching the filters/}).check();
    await page.getByRole("button", {name: "Remove selected (12)"}).click();
    await page.getByRole("dialog").getByRole("button", {name: "Confirm"}).click();
    await expect(page.getByText("No projects yet. Add a game you already have.")).toBeVisible({timeout: 15_000});
});

test("multiple historical failed openings collapse into one reviewable group", async ({page}) => {
    const jobs = [1, 2].map((index) => ({
        id: `recovery-group-${index}`,
        projectId: `/tmp/recovered-game-${index}.blueprint.json`,
        operation: "project-open-materialization",
        request: {sourcePath: `/tmp/recovered-game-${index}.blueprint.json`},
        conflictKey: `project-open:/tmp/recovered-game-${index}.blueprint.json`,
        status: "recovery-required",
        createdAt: index,
        completedAt: index + 1,
        durationMs: 1,
        recovery: {action: "retry", reason: "Project preparation is not resumable after restart. Reopen the same project to retry."},
    }));
    let present = true;
    await page.route("**/api/home/jobs**", (route) => {
        if (route.request().method() === "POST" && route.request().url().endsWith("/dismiss")) {
            present = false;
            return route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({dismissed: true})});
        }
        return route.fulfill({status: 200, contentType: "application/json", body: JSON.stringify({jobs: present ? jobs : []})});
    });
    await page.goto("/#/home/projects");
    const summary = page.locator("[data-pokie-home-attention-summary]");
    await expect(summary).toContainText("2 earlier operations need attention", {timeout: 30_000});
    // The point of the group is that the cards are not an immediate wall of red. They stay available
    // behind one explicit review action.
    await expect(page.locator("[data-pokie-lifecycle-result='project-open-materialization']")).toHaveCount(0);
    await summary.getByRole("button", {name: "Review 2"}).click();
    await expect(page.locator("[data-pokie-lifecycle-result='project-open-materialization']")).toHaveCount(2);
    await summary.getByRole("button", {name: "Dismiss all"}).click();
    await expect(summary).toHaveCount(0);
});

test("a missing project URL reports the opening failure without inventing a disconnected Studio", async ({page}) => {
    const missingRoot = `/nonexistent/pokie-e2e-missing-${Date.now()}`;
    const jobRequests: string[] = [];
    page.on("request", (request) => {
        if (request.url().includes("/api/project/jobs")) jobRequests.push(request.url());
    });

    await page.goto(`/#/project/${encodeURIComponent(missingRoot)}/overview`);
    await expect(page.getByText(/We couldn't open this game/)).toBeVisible({timeout: 30_000});
    await page.waitForTimeout(1500);
    await expect(page.getByText(/Connection to Studio lost/)).toHaveCount(0);
    await expect(page.getByText("Overview ready", {exact: true})).toHaveCount(0);
    expect(jobRequests).toHaveLength(0);
});

test("profile targets keep the last valid snapshot when a range is impossible", async ({page, request}) => {
    test.setTimeout(180_000);
    try {
        await page.goto("/#/home/design");
        await page.getByRole("button", {name: "Select Classic Slot"}).click();
        await page.getByLabel("Game id").fill("profile-targets-e2e");
        await page.getByLabel("Game name").fill("Profile Targets E2E");
        const create = page.getByRole("button", {name: /^(Create|Checking design…)$/});
        await expect(create).toBeEnabled({timeout: 60_000});
        await create.click();
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
        const showFields = page.getByRole("button", {name: "Show Profile targets details"});
        await expect(showFields).toBeVisible({timeout: 30_000});
        await showFields.click();

        await page.getByLabel("RTP target (%)").fill("96");
        await page.getByLabel("Hit frequency min (%)").fill("40");
        await page.getByLabel("Hit frequency max (%)").fill("30");
        await expect(page.getByText("Minimum can't exceed maximum.").first()).toBeVisible();

        // An impossible range must not make the whole profile unrecoverable on reload: the last valid
        // snapshot (RTP 96, min 40) survives, while the rejected max 30 does not.
        await page.reload({waitUntil: "domcontentloaded"});
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 60_000});
        await expect(page.getByLabel("RTP target (%)")).toHaveValue("96");
        await expect(page.getByLabel("Hit frequency min (%)")).toHaveValue("40");
        await expect(page.getByLabel("Hit frequency max (%)")).toHaveValue("");

        await page.getByLabel("Hit frequency max (%)").fill("50");
        await page.reload({waitUntil: "domcontentloaded"});
        await expect(page.getByLabel("Hit frequency min (%)")).toHaveValue("40");
        await expect(page.getByLabel("Hit frequency max (%)")).toHaveValue("50");

        await page.getByRole("button", {name: "Clear targets"}).click();
        await expect(page.getByLabel("RTP target (%)")).toHaveValue("");
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
    }
});

test("a buy-feature Play mode preflights its real entry cost", async ({page, request}) => {
    test.setTimeout(180_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-mode-cost-e2e-"));
    const blueprint = path.join(dir, "free-games-modes.blueprint.json");
    fs.copyFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-modes.json"), blueprint);
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: blueprint, confirmActiveJobs: true}})).ok()).toBe(true);
        await page.goto(`/#/project/${encodeURIComponent(blueprint)}/play`);
        await page.getByLabel("Starting credits (optional)").fill("10");
        await page.getByRole("button", {name: "Start playing"}).click();
        await expect(page.getByRole("button", {name: "Select mode buy"})).toBeVisible({timeout: 60_000});
        await page.getByRole("button", {name: "Select mode buy"}).click();

        await expect(page.locator('[data-pokie-mode-entry-cost="true"]')).toContainText("50× the selected bet");
        await expect(page.locator('[data-pokie-mode-entry-cost="true"]')).toContainText("50.00 credits per paid spin");
        await expect(page.getByRole("button", {name: "Spin", exact: true})).toBeDisabled();
        await expect(page.locator('[data-pokie-insufficient-credits="spin"]')).toContainText("costs 50.00 credits");

        await page.getByRole("button", {name: "Select mode ante"}).click();
        await expect(page.locator('[data-pokie-mode-entry-cost="true"]')).toContainText("1.25× the selected bet");
        await expect(page.getByRole("button", {name: "Spin", exact: true})).toBeEnabled();
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: blueprint}}).catch(() => undefined);
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

let starterProjectUrl: string | undefined;

test.describe.serial("managed project labels", () => {
    test("creates the starter project through the browser", async ({page}) => {
        await page.goto("/#/home/design");
        await page.getByRole("button", {name: "Select Classic Slot"}).click();
        const create = page.getByRole("button", {name: "Create", exact: true});
        await expect(create).toBeEnabled({timeout: 45_000});
        await create.click();
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
        starterProjectUrl = page.url();
    });

    test("a second Create with the same Game id is refused visibly", async ({page}) => {
        await page.goto("/#/home/design");
        await page.getByRole("button", {name: "Select Classic Slot"}).click();
        const create = page.getByRole("button", {name: "Create", exact: true});
        await expect(create).toBeEnabled({timeout: 45_000});
        await create.click();
        await expect(page.getByText("Game id already in use")).toBeVisible({timeout: 30_000});
        const openExisting = page.getByRole("button", {name: "Open existing project"});
        await expect(openExisting).toBeVisible();
        await openExisting.click();
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    });

    test("a colliding starter offers a unique Game id in the field", async ({page}) => {
        await page.goto("/#/home/design");
        await page.getByRole("button", {name: "Select Classic Slot"}).click();
        const create = page.getByRole("button", {name: "Create", exact: true});
        await expect(create).toBeEnabled({timeout: 45_000});
        await create.click();
        const useSuggested = page.getByRole("button", {name: "Use classic-slot-2"});
        await expect(useSuggested).toBeVisible({timeout: 30_000});
        await useSuggested.click();
        // The editor switches to Game basics and focuses the field; the next Create is no longer a
        // collision. This test stops before saving so the serial fixture remains a single project.
        await expect(page.getByRole("textbox", {name: "Game id"})).toHaveValue("classic-slot-2");
        await expect(page.getByText("That Game id is already taken.")).toHaveCount(0);
    });

    test("editing a colliding Game id clears the stale collision message", async ({page}) => {
        await page.goto("/#/home/design");
        await page.getByRole("button", {name: "Select Classic Slot"}).click();
        const create = page.getByRole("button", {name: "Create", exact: true});
        await expect(create).toBeEnabled({timeout: 45_000});
        await create.click();
        await expect(page.getByText("Game id already in use")).toBeVisible({timeout: 30_000});
        await page.getByRole("textbox", {name: "Game id"}).fill("classic-slot-manual");
        await expect(page.getByText("Game id already in use")).toHaveCount(0);
        await expect(page.getByText("That Game id is already taken.")).toHaveCount(0);
    });

    test("Game design shows the effective payline rows 1-based without entering edit mode", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Game design", exact: true}).click();
        await expect(page.getByText("Payline 1: 1 → 1 → 1 → 1 → 1")).toBeVisible({timeout: 60_000});
        await expect(page.getByText("Payline 2: 2 → 2 → 2 → 2 → 2")).toBeVisible();
        await expect(page.getByText("Payline 3: 3 → 3 → 3 → 3 → 3")).toBeVisible();
    });

    test("a negative payout stays visible with an error instead of being silently saved", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Game design", exact: true}).click();
        await page.getByRole("tab", {name: /^Paytable/}).click();
        const payout = page.getByRole("textbox", {name: "A, 3 symbols payout"});
        await payout.fill("-5");
        await payout.press("Tab");
        await expect(page.getByText("Payout cannot be negative.").first()).toBeVisible();
        await expect(payout).toHaveValue("-5");
    });

    test("a zero payout is saved only after a visible warning", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Game design", exact: true}).click();
        await page.getByRole("tab", {name: /^Paytable/}).click();
        const payout = page.getByRole("textbox", {name: "A, 3 symbols payout"});
        await payout.fill("0");
        await payout.press("Tab");
        await expect(page.getByText(/A zero payout disables this win/)).toBeVisible();
    });

    test("exact math preview clears immediately when a paytable payout changes", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Overview", exact: true}).click();
        await page.getByRole("button", {name: "Calculate", exact: true}).click();
        await expect(page.getByText("96.7680%", {exact: true}).first()).toBeVisible({timeout: 120_000});

        await page.getByRole("button", {name: "Game design", exact: true}).click();
        await page.getByRole("tab", {name: /^Paytable/}).click();
        const payout = page.getByRole("textbox", {name: "A, 3 symbols payout"});
        // Intentionally do not blur: a visible payout must not leave the old exact result looking
        // current while the new value is still waiting for focus to leave the field.
        await payout.fill("6");
        await page.getByRole("button", {name: "Overview", exact: true}).click();
        await expect(page.getByText("Exact RTP", {exact: true})).toHaveCount(0);
    });

    test("optimization exposes a target and tunable fields without opening JSON", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Optimize", exact: true}).click();
        await expect(page.getByText("Math target", {exact: true})).toBeVisible({timeout: 60_000});
        await expect(page.getByRole("combobox", {name: "Metric"})).toBeVisible();
        await expect(page.getByText("Fields to tune", {exact: true})).toBeVisible();
        await page.getByRole("button", {name: "Show Fields to tune details"}).click();
        const fieldTable = page.getByRole("table", {name: "Fields available for tuning"});
        await expect(fieldTable.getByRole("checkbox").first()).toBeVisible();
        await expect(page.getByLabel("Optimization request JSON")).toBeHidden();
        await page.getByRole("button", {name: /expert JSON policy/}).click();
        const jsonEditor = page.getByLabel("Optimization request JSON");
        await expect(jsonEditor).toBeVisible();
        const request = JSON.parse(await jsonEditor.inputValue()) as {targets: {value: number}[]};
        request.targets[0].value = 0.96;
        await jsonEditor.fill(JSON.stringify(request, null, 2));
        await expect(page.getByRole("textbox", {name: /Target/})).toHaveValue(/96/);
    });

    test("an unsupported field still reveals the project's writable fields", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Optimize", exact: true}).click();
        await page.getByRole("button", {name: "Show Fields to tune details"}).click();
        await page.getByLabel("Advanced field path (optional)").fill("/paytable/NOPE/3");
        await page.getByRole("button", {name: "Add field"}).click();
        await page.getByRole("button", {name: "Check settings"}).click();
        await expect(page.getByText(/Unknown policy path/).first()).toBeVisible({timeout: 30_000});
        await expect(page.getByText("/paytable/NOPE/3", {exact: false}).first()).toBeVisible();
        await expect(page.getByText(/writable field/)).toBeVisible();
        await expect(page.getByText(/does not list this field as writable/)).toBeVisible();
    });

    test("simulation uses readable precision and stop-reason labels", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Simulation", exact: true}).click();
        await page.getByLabel(/^Spins \(paid \+ free\)/).fill("1000");
        await page.getByRole("button", {name: "Run Simulation"}).click();
        await expect(page.getByText(/Simulation completed — /)).toBeVisible({timeout: 60_000});
        await expect(page.getByText(/1,000 paid rounds completed · no precision target requested/i).first()).toBeVisible();
        const summary = page.getByRole("table", {name: "Simulation run facts"});
        const seedRow = summary.getByRole("rowheader", {name: "Seed"});
        await expect(seedRow).toBeVisible();
        await expect(seedRow.locator("xpath=following-sibling::td[1]")).toHaveText(/^studio-[a-z0-9]+$/);
        await expect(page.getByText(/paid rounds are needed for a ±1 pp interval/).first()).toBeVisible();
        await page.getByRole("button", {name: "Open full report"}).click();
        await expect(page.getByRole("rowheader", {name: "Stop reason"})).toBeVisible();
        await expect(
            page.getByRole("rowheader", {name: "Stop reason"}).locator("xpath=following-sibling::td[1]"),
        ).toHaveText(/requested spins completed/i);
        await expect(page.getByRole("region", {name: "Payout distribution chart"})).toBeVisible();

        // A completed adaptive report carries result-only fields alongside its stop policy. Reusing
        // that policy with a new budget must send only the four server-accepted fields; before this
        // regression check the UI forwarded the whole object and the server rejected it with
        // `Unknown "convergence" option.` instead of starting a second run.
        const loadedReports = page.getByText(/Loaded \d+ simulation reports?/);
        const reportCount = async (): Promise<number> => {
            const text = await loadedReports.first().textContent();
            return Number((/\d+/).exec(text ?? "")?.[0] ?? 0);
        };
        await page.getByRole("button", {name: "Change settings", exact: true}).click();
        await page.getByLabel(/^Spins \(paid \+ free\)/).fill("1000");
        await page.getByLabel(/Target precision/).fill("0.1");
        const beforeAdaptive = await reportCount();
        await page.getByRole("button", {name: "Run Simulation", exact: true}).click();
        await expect(page.getByText(new RegExp(`Loaded ${beforeAdaptive + 1} simulation reports?`))).toBeVisible({
            timeout: 60_000,
        });

        await page.getByRole("button", {name: "Change settings", exact: true}).click();
        await page.getByLabel(/^Spins \(paid \+ free\)/).fill("2000");
        await expect(page.getByLabel(/Target precision/)).toHaveValue("");
        const beforeReuse = await reportCount();
        await page.getByRole("button", {name: "Run Simulation", exact: true}).click();
        await expect(page.getByText(new RegExp(`Loaded ${beforeReuse + 1} simulation reports?`))).toBeVisible({
            timeout: 60_000,
        });
        await expect(page.getByText(/was rejected because a setting is invalid/i)).toHaveCount(0);

        // Export must be a visible action on Review, not only a muted stepper step.
        await page.getByRole("button", {name: "Export report", exact: true}).click();
        await expect(page.getByRole("link", {name: "Download JSON"})).toBeVisible();
        await expect(page.getByRole("link", {name: "Download Markdown"})).toBeVisible();
        await expect(page.getByRole("link", {name: "Download HTML"})).toBeVisible();

    });

    test("simulation rounds keep grouped thousands instead of silently dropping digits", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Simulation", exact: true}).click();
        const rounds = page.getByLabel(/^Spins \(paid \+ free\)/);
        const changeSettings = page.getByRole("button", {name: "Change settings", exact: true});
        await expect(rounds.or(changeSettings)).toBeVisible({timeout: 60_000});
        if (await changeSettings.isVisible()) {
            await changeSettings.click();
        }
        await expect(rounds).toBeVisible({timeout: 30_000});
        await rounds.click();
        await rounds.press("Control+A");
        await rounds.pressSequentially("10,000");
        await rounds.press("Tab");
        await expect(rounds).toHaveValue("10,000");

        // A fractional budget must stay visible and fail validation. `allowDecimal={false}` used to strip the
        // decimal point (1.5 -> 1), so the field silently submitted a different whole-number run instead.
        const runSimulation = page.getByRole("button", {name: "Run Simulation", exact: true});
        await rounds.fill("1.5");
        await expect(rounds).toHaveValue("1.5");
        await expect(page.getByText(/Plays must be a positive integer between 1 and 10,000,000/)).toBeVisible();
        await expect(runSimulation).toBeDisabled();
        await rounds.fill("1,500,000.5");
        await expect(rounds).toHaveValue("1,500,000.5");
        await expect(runSimulation).toBeDisabled();
        // Malformed grouping must not silently become a different whole-number budget.
        await rounds.fill("1,2");
        await expect(rounds).toHaveValue("1,2");
        await expect(page.getByText("Enter a number.").first()).toBeVisible();
        await expect(runSimulation).toBeDisabled();
        await rounds.fill("1000");
        await rounds.blur();
        await expect(rounds).toHaveValue("1,000");
        await expect(runSimulation).toBeEnabled();
    });

    test("scientific notation in the spin budget means one thousand, not thirteen", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Simulation", exact: true}).click();
        const rounds = page.getByLabel(/^Spins \(paid \+ free\)/);
        const changeSettings = page.getByRole("button", {name: "Change settings", exact: true});
        await expect(rounds.or(changeSettings)).toBeVisible({timeout: 60_000});
        if (await changeSettings.isVisible()) {
            await changeSettings.click();
        }
        await expect(rounds).toBeVisible({timeout: 30_000});

        await rounds.fill("1e3");
        await expect(rounds).toHaveValue("1e3");
        await expect(page.getByText(/run stops at 1,000 spins/)).toBeVisible();
        await rounds.blur();
        await expect(rounds).toHaveValue("1,000");
        await expect(page.getByText(/run stops at 1,000 spins/)).toBeVisible();
    });

    test("a fractional or oversized replay round is rejected before it can be loaded", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Replay", exact: true}).click();
        const round = page.getByLabel("Target round number in a new replay session");
        const load = page.getByRole("button", {name: "Use these settings"});
        await expect(round).toHaveValue("1");

        // The old NumberInput accepted 1.5 and the server then rejected the run with a generic 400.
        await round.fill("1.5");
        await expect(round).toHaveValue("1.5");
        await expect(page.getByText("Round must be a whole number between 1 and 100,000.")).toBeVisible();
        await expect(load).toBeDisabled();
        await round.fill("100001");
        await expect(round).toHaveValue("100001");
        await expect(load).toBeDisabled();

        await round.fill("1e3");
        await expect(round).toHaveValue("1e3");
        await expect(load).toBeEnabled();
        await round.blur();
        await expect(round).toHaveValue("1,000");
        await load.click();
        await expect(page.getByText(/Replay target round 1,000/)).toBeVisible();
    });

    test("an unseeded forward replay reports that it cannot be reproduced later", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Replay", exact: true}).click();
        await page.getByLabel("Target round number in a new replay session").fill("2");
        await page.getByRole("button", {name: "Use these settings"}).click();
        await expect(page.getByText(/without a supplied seed -- this is a fresh forward replay/)).toBeVisible();
        await expect(page.getByText("Source: Recreated -- fresh forward replay")).toBeVisible();
        await expect(page.getByText("Seed: (not set)")).toBeVisible();
        await page.getByRole("button", {name: "Run replay"}).click();
        await expect(page.getByText(/Fresh forward replay -- no seed was recorded/)).toBeVisible({timeout: 60_000});
        await expect(page.getByText("Seed: (none recorded)")).toBeVisible();
        await expect(page.getByText(/Replay round reached/)).toBeVisible();
    });

    test("simulation comparison shows the shared design and metric deltas", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Simulation", exact: true}).click();
        const loadedReports = page.getByText(/Loaded \d+ simulation reports?/);
        const reportCount = async (): Promise<number> => {
            const text = await loadedReports.first().textContent();
            return Number((/\d+/).exec(text ?? "")?.[0] ?? 0);
        };
        const run = async (seed: string) => {
            const before = await reportCount();
            await page.getByRole("button", {name: "Change settings", exact: true}).click();
            const advanced = page.getByRole("button", {name: "Show advanced details (workers)"});
            if (await advanced.isVisible().catch(() => false)) {
                await advanced.click();
            }
            await page.getByLabel(/^Spins \(paid \+ free\)/).fill("1000");
            await page.getByLabel("Seed", {exact: true}).fill(seed);
            await page.getByRole("button", {name: "Run Simulation", exact: true}).click();
            // The list count is a completion receipt for *this* run; a previous report's status text
            // would otherwise satisfy a plain "Simulation completed" wait immediately.
            await expect(page.getByText(new RegExp(`Loaded ${before + 1} simulation reports?`))).toBeVisible({
                timeout: 60_000,
            });
        };
        await run("compare-a");
        await run("compare-b");
        await page.getByRole("button", {name: "Compare with another run", exact: true}).click();
        await page
            .getByRole("button", {name: /seed compare-a/})
            .first()
            .click();
        await expect(page.getByText(/Both runs sampled the same saved design/)).toBeVisible({timeout: 20_000});
        const table = page.getByRole("table", {name: "Simulation comparison metrics"});
        await expect(table).toBeVisible();
        await expect(table.getByRole("row", {name: /RTP/})).toContainText("%");
    });

    test("a restored cancelled simulation offers Retry with its captured adaptive settings", async ({page, request}) => {
        let tempFile: string | undefined;
        let projectUrl = starterProjectUrl;
        if (projectUrl === undefined) {
            tempFile = writeTwoModeProject(`cancelled-retry-${Date.now()}`);
            expect((await request.post("/api/home/projects/open", {data: {projectRoot: tempFile, confirmActiveJobs: true}})).ok()).toBe(true);
            projectUrl = `/#/project/${encodeURIComponent(tempFile)}/overview`;
        }
        const convergence = {minRounds: 5_000, rtpTolerance: 0.001, checkIntervalRounds: 1_000, stableChecks: 3};
        const cancelled = {
            id: "cancelled-sim-e2e",
            status: "cancelled",
            progress: {stage: "cancelled", unit: "rounds", current: 6_000, total: 50_000},
            convergence,
            requestedRounds: 50_000,
            rounds: 50_000,
            seed: "cancelled-retry-e2e",
            workers: 1,
            roundsCompleted: 6_000,
            durationMs: 2_800,
            sourceCurrent: true,
        };
        let retryRequest: Record<string, unknown> | undefined;
        await page.route("**/api/project/jobs**", (route) => route.fulfill({
            status: 200,
            contentType: "application/json",
            body: JSON.stringify({jobs: [{
                id: cancelled.id,
                projectId: "cancelled-project",
                operation: "simulation",
                request: {rounds: cancelled.rounds, seed: cancelled.seed, workers: cancelled.workers, convergence},
                conflictKey: "simulation:cancelled-project",
                status: "cancelled",
                createdAt: 1,
                completedAt: 2,
                durationMs: cancelled.durationMs,
            }]}),
        }));
        await page.route("**/api/project/simulations**", (route) => {
            const request = route.request();
            if (request.method() === "POST") {
                retryRequest = request.postDataJSON() as Record<string, unknown>;
            }
            const retryJob = {...cancelled, id: "retry-sim-e2e", status: "queued", progress: {stage: "queued", unit: "rounds", current: 0, total: 50_000}, roundsCompleted: 0, durationMs: 0};
            const body = request.method() === "POST" || request.url().endsWith("/retry-sim-e2e") ? retryJob : cancelled;
            return route.fulfill({status: request.method() === "POST" ? 202 : 200, contentType: "application/json", body: JSON.stringify(body)});
        });

        try {
            await page.goto(projectUrl);
            await page.getByRole("button", {name: "Simulation", exact: true}).click();
            const restored = page.locator('[data-pokie-lifecycle-result="simulation"]');
            await expect(restored.getByText(/Simulation cancelled — 6,000\/50,000 spins/)).toBeVisible({timeout: 30_000});
            const retry = restored.getByRole("button", {name: "Retry", exact: true});
            await expect(retry).toBeVisible();
            await retry.click();
            await expect.poll(() => retryRequest?.rounds).toBe(50_000);
            expect(retryRequest?.seed).toBe("cancelled-retry-e2e");
            expect(retryRequest?.convergence).toEqual(convergence);
            await expect(page.getByText(/Simulation retry queued — 0\/50,000 spins/)).toBeVisible({timeout: 30_000});
        } finally {
            if (tempFile !== undefined) {
                await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
                await request.post("/api/home/projects/registry/remove", {data: {location: tempFile}}).catch(() => undefined);
                fs.rmSync(path.dirname(tempFile), {recursive: true, force: true});
            }
        }
    });

    test("Play uses singular round wording for a single spin and one screen", async ({page}) => {
        // Play is hidden for editable blueprint projects; these Play-only flows are unreachable here.
        test.skip(true, "Play is hidden for editable blueprint projects; use Preview or a Play-capable fixture.");
        if (starterProjectUrl === undefined) throw new Error("The starter project was not created.");
        await page.goto(starterProjectUrl);
        await page.getByRole("button", {name: "Play", exact: true}).click();
        const newSession = page.getByRole("button", {name: "Start playing"});
        await expect(newSession).toBeVisible({timeout: 30_000});
        await newSession.click();
        const spin = page.getByRole("button", {name: "Spin", exact: true});
        await expect(spin).toBeVisible({timeout: 60_000});
        await expect(page.getByText(/up to 2,000 spins/)).toBeVisible();
        await expect(page.getByText(/Every paid spin is charged to Play credits/)).toBeVisible();
        await expect(page.getByText(/No round played yet — this is the session/)).toBeVisible();
        await spin.click();
        await expect(page.getByText(/This paid round is complete: 1 spin, 1 screen/)).toBeVisible({timeout: 30_000});
        await expect(page.getByText("Total bet: 1", {exact: true})).toBeVisible();
        await expect(page.getByText(/1 steps/)).toHaveCount(0);
    });

    test("Play keeps paylines and paytable disclosures open while the round updates", async ({page}) => {
        // Play is hidden for editable blueprint projects; these Play-only flows are unreachable here.
        test.skip(true, "Play is hidden for editable blueprint projects; use Preview or a Play-capable fixture.");
        if (starterProjectUrl === undefined) throw new Error("The starter project was not created.");
        await page.goto(starterProjectUrl);
        await page.getByRole("button", {name: "Play", exact: true}).click();
        const newSession = page.getByRole("button", {name: "Start playing"});
        const spin = page.getByRole("button", {name: "Spin", exact: true});
        await expect(newSession.or(spin)).toBeVisible({timeout: 60_000});
        if (await newSession.isVisible()) {
            await newSession.click();
        }
        await expect(spin).toBeVisible({timeout: 60_000});
        await spin.click();
        await expect(page.getByText(/This paid round is complete: 1 spin, 1 screen/)).toBeVisible({timeout: 30_000});

        const paytable = page.locator("details.player-paytable-details");
        await expect(paytable).toBeVisible();
        await paytable.locator("summary").click();
        await expect(paytable).toHaveJSProperty("open", true);
        await page.waitForTimeout(1500);
        await expect(paytable).toHaveJSProperty("open", true);
        await expect(paytable.getByRole("table")).toContainText("A");

        const lines = page.locator("details.player-lines-details");
        await expect(lines).toBeVisible();
        await lines.locator("summary").click();
        await expect(lines).toHaveJSProperty("open", true);
        await page.waitForTimeout(1500);
        await expect(lines).toHaveJSProperty("open", true);
        await expect(lines).toContainText(/rows/);

        await page.getByRole("button", {name: "Find any win", exact: true}).click();
        await expect(
            page.getByText(/This paid round is complete: 1 spin, 1 screen; total stake \d+(?:\.\d+)?, total payout (?:0\.\d*[1-9]\d*|[1-9]\d*(?:\.\d+)?)/),
        ).toBeVisible({timeout: 30_000});
        const scenarioSummary = page.locator("[data-pokie-scenario-summary]");
        await expect(scenarioSummary).toContainText(/Searched \d+ spins?/);
        await expect(scenarioSummary).toContainText(/found/i);
        await page.locator("summary", {hasText: "Inspect round record"}).click();
        await expect(page.getByRole("columnheader", {name: "Positions (reel:row, 1-based)"})).toBeVisible();
        await expect(page.getByRole("cell", {name: /\d+:\d+/}).first()).toBeVisible();
    });

    test("opening a recorded Play spin for replay does not crash without a seed", async ({page}) => {
        // Play is hidden for editable blueprint projects; these Play-only flows are unreachable here.
        test.skip(true, "Play is hidden for editable blueprint projects; use Preview or a Play-capable fixture.");
        if (starterProjectUrl === undefined) throw new Error("The starter project was not created.");
        await page.goto(starterProjectUrl);
        await page.getByRole("button", {name: "Play", exact: true}).click();

        // Start from a fresh, deliberately unseeded session: this is the default Play path that used
        // to feed a null seed into the replay inspector and crash on `.trim()`.
        const findAnyWin = page.getByRole("button", {name: "Find any win", exact: true});
        const start = page.getByRole("button", {name: "Start playing"});
        await expect(start.or(findAnyWin)).toBeVisible({timeout: 60_000});
        if (await start.isVisible()) await start.click();
        await expect(findAnyWin).toBeVisible({timeout: 60_000});
        await findAnyWin.click();
        await expect(page.getByText(/This paid round is complete/).first()).toBeVisible({timeout: 60_000});

        await page.getByRole("button", {name: "Replay", exact: true}).click();
        await page.getByText("Played rounds", {exact: true}).click();
        const sessionSpin = page.getByRole("button", {name: /Session \d+ — Spin \d+/}).first();
        await expect(sessionSpin).toBeVisible({timeout: 30_000});
        await expect(page.getByRole("checkbox", {name: "Only winning spins"})).toBeVisible();
        await sessionSpin.click();

        // Selecting a spin must take the reader to its inspector instead of leaving it below the whole list.
        await expect(page.locator("[data-pokie-spin-inspector]")).toBeInViewport({timeout: 15_000});
        await expect(page.getByRole("button", {name: "Back to played rounds"})).toBeVisible();
        const openRecord = page.getByRole("button", {name: "Reproduce whole round"});
        await expect(openRecord).toBeVisible({timeout: 30_000});
        await openRecord.click();

        await expect(page.getByText("Loaded replay")).toBeVisible({timeout: 30_000});
        await expect(page.getByText("Unexpected Application Error!")).toHaveCount(0);
    });

    test("Find any win settles at the bet selected in Play", async ({page}) => {
        // Play is hidden for editable blueprint projects; these Play-only flows are unreachable here.
        test.skip(true, "Play is hidden for editable blueprint projects; use Preview or a Play-capable fixture.");
        if (starterProjectUrl === undefined) throw new Error("The starter project was not created.");
        await page.goto(starterProjectUrl);
        await page.getByRole("button", {name: "Play", exact: true}).click();
        const newSession = page.getByRole("button", {name: "Start playing"});
        const spin = page.getByRole("button", {name: "Spin", exact: true});
        await expect(newSession.or(spin)).toBeVisible({timeout: 60_000});
        if (await newSession.isVisible()) {
            await newSession.click();
        }
        await expect(spin).toBeVisible({timeout: 60_000});
        await expect(page.getByRole("combobox", {name: "Round playback"})).toBeVisible();
        // The session's starting credits and real bet list are visible before the first spin. The
        // scenario search must carry that selection instead of settling at a hidden default bet.
        await expect(page.getByText("Credits", {exact: true})).toBeVisible();
        await expect(page.getByText(/^Total bet: /)).toBeVisible();
        await page.getByRole("button", {name: "Select bet 5"}).click();
        await page.getByRole("button", {name: "Find any win", exact: true}).click();
        await expect(
            page.getByText(/This paid round is complete: 1 spin, 1 screen; total stake 5(?:\.00)?, total payout [1-9]\d*(?:\.\d+)?/),
        ).toBeVisible({timeout: 60_000});
        await expect(page.getByText("Total bet: 5", {exact: true})).toBeVisible();
    });

    test("Play preflights credits before sending a spin or scenario search", async ({page}) => {
        // Play is hidden for editable blueprint projects; these Play-only flows are unreachable here.
        test.skip(true, "Play is hidden for editable blueprint projects; use Preview or a Play-capable fixture.");
        if (starterProjectUrl === undefined) throw new Error("The starter project was not created.");
        await page.goto(starterProjectUrl);
        await page.getByRole("button", {name: "Play", exact: true}).click();
        const start = page.getByRole("button", {name: "Start playing"});
        await expect(start).toBeVisible({timeout: 60_000});
        const startingCredits = page.getByLabel("Starting credits (optional)");
        await startingCredits.fill("0.01");
        await start.click();

        const spin = page.getByRole("button", {name: "Spin", exact: true});
        await expect(spin).toBeVisible({timeout: 60_000});
        await expect(spin).toBeDisabled();
        await expect(page.locator('[data-pokie-insufficient-credits="spin"]')).toContainText(/Not enough Play credits for this spin/);

        await startingCredits.fill("1");
        await page.getByRole("button", {name: "Reset Play session"}).click();
        await expect(spin).toBeVisible({timeout: 60_000});
        await expect(page.getByRole("button", {name: "Find winning free games"})).toBeDisabled();
        await expect(page.locator('[data-pokie-insufficient-credits="scenario"]')).toContainText(/scenario search/);
    });

    test("a completed optimization does not show indeterminate work", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Optimize", exact: true}).click();
        await page.getByRole("button", {name: "Check settings"}).click();
        await expect(page.getByText(/Supported exact search/)).toBeVisible({timeout: 30_000});
        await page.getByRole("button", {name: "Run optimization"}).click();
        // What this test owns is that the search reaches a reviewed terminal verdict without leaving a
        // permanent indeterminate/Finalizing receipt behind; the default candidate set may be feasible
        // or infeasible depending on the exact evidence and tuning row it starts from.
        await expect(page.getByText(/Completed — review the verdict below/)).toBeVisible({timeout: 240_000});
        await expect(page.getByText(/Verdict:/)).toBeVisible();
        await expect(page.getByText(/indeterminate/)).toHaveCount(0);
        await expect(page.getByText(/Finalizing/)).toHaveCount(0);
    });

    test("clearing the last optimization field keeps the form usable and explains the constraint", async ({page}) => {
        test.setTimeout(180_000);
        await page.goto("/#/home/design");
        await page.getByRole("button", {name: "Select Classic Slot"}).click();
        await page.getByLabel("Game id").fill("optimizer-last-field-e2e");
        await page.getByLabel("Game name").fill("Optimizer Last Field E2E");
        await expect(page.getByRole("button", {name: "Create", exact: true})).toBeEnabled({timeout: 60_000});
        await page.getByRole("button", {name: "Create", exact: true}).click();
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
        await page.getByRole("button", {name: "Optimize", exact: true}).click();
        await page.getByRole("button", {name: "Show Fields to tune details"}).click();
        // The default field is now selected from the exact RTP evidence (or the highest authored
        // award before exact math exists), so name it from the checkbox state rather than assuming
        // the old first-row default.
        const checkedField = page.locator('input[aria-label^="Tune "]:checked');
        await expect(checkedField).toHaveCount(1);
        const checkedFieldLabel = await checkedField.getAttribute("aria-label");
        expect(checkedFieldLabel).toBeTruthy();
        const tuneSelected = page.getByLabel(checkedFieldLabel!);
        await expect(tuneSelected).toBeChecked();
        await tuneSelected.click();
        await expect(tuneSelected).toBeChecked();
        await expect(page.getByText(/Keep at least one field selected/)).toBeVisible();
        await expect(page.getByText("Policy JSON is invalid", {exact: true})).toHaveCount(0);
        await expect(page.getByRole("button", {name: "Run optimization"})).toBeEnabled({timeout: 30_000});

        // This test creates a second project. The serial suite's later tests deliberately operate on
        // the starter project it created earlier, so return to that project before finishing.
        await page.goto("/#/home/projects");
        const starterRow = page.locator(".project-registry-entry").filter({hasText: /classic-slot\/blueprint\.json/});
        await expect(starterRow).toBeVisible({timeout: 60_000});
        await starterRow.getByRole("button", {name: "Open"}).click();
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    });

    test("Overview computes exact math and exposes the complete payout distribution", async ({page}) => {
        // The editable project's Overview is the design review with a manual Math snapshot; the
        // saved exact-outcome-table panel remains on non-editable projects.
        test.skip(true, "Editable blueprint Overview no longer hosts the saved exact outcome table.");
        await page.goto("/#/project/overview");
        // This test follows the serial suite's starter project. When run alone (a filtered e2e
        // invocation), there is no current project yet, so open or create the same starter first.
        const exactHeading = page.getByRole("heading", {name: "Exact math for this saved design"});
        const designHeading = page.getByRole("heading", {name: "Design Your Game"});
        await expect(exactHeading.or(designHeading)).toBeVisible({timeout: 60_000});
        if (!(await exactHeading.isVisible().catch(() => false))) {
            await page.goto("/#/home/projects");
            const starterRow = page.locator(".project-registry-entry").filter({hasText: /classic-slot\/blueprint\.json/});
            // The list is fetched after the route mounts; a bare count() here used to race the load
            // and create a second project, breaking the serial suite's shared project.
            const starterVisible = await expect(starterRow)
                .toBeVisible({timeout: 30_000})
                .then(() => true)
                .catch(() => false);
            if (starterVisible) {
                await starterRow.getByRole("button", {name: "Open"}).click();
            } else {
                await page.goto("/#/home/design");
                await page.getByRole("button", {name: "Select Classic Slot"}).click();
                await page.getByLabel("Game id", {exact: true}).fill(`exact-distribution-${Date.now()}`);
                await page.getByLabel("Game name", {exact: true}).fill("Exact Distribution E2E");
                const create = page.getByRole("button", {name: "Create", exact: true});
                await expect(create).toBeEnabled({timeout: 60_000});
                await create.click();
            }
        }
        await expect(exactHeading).toBeVisible({
            timeout: 90_000,
        });
        await page.getByRole("button", {name: /^Save exact outcome table$/}).click();
        // A small table can finish before the progress card is observable. The durable invariant is
        // the completed outcome count: Studio must never describe it as "unknown outcome records".
        await expect(page.getByText(/Exact · 3,125 distinct payout outcomes/)).toBeVisible({timeout: 120_000});
        await expect(page.getByText(/unknown outcome records/)).toHaveCount(0);
        await expect(page.getByRole("button", {name: "Show all exact math figures", exact: true})).toBeVisible({timeout: 120_000});
        await expect(page.getByText(/does not assign an industry-wide low\/medium\/high band/)).toBeVisible();
        await page.getByRole("button", {name: "Show all exact math figures", exact: true}).click();
        await expect(page.getByText(/Exact enumeration of/)).toBeVisible();
        await expect(page.getByText(/^Outcome table .+ · generated /)).toBeVisible();
        await page.getByRole("button", {name: /payout distribution/}).click();
        const distribution = page.getByRole("table", {name: "Exact payout distribution"});
        await expect(distribution).toBeVisible();
        // The starter has 18 distinct payouts; the complete table is shown by default, so its rows plus
        // the header add up to 19 and there is no hidden "Show all" remainder to explain away a short sum.
        await expect(distribution.getByRole("row")).toHaveCount(19);
        await expect(page.getByRole("button", {name: /Show all \d+ payouts/})).toHaveCount(0);
        await page.getByRole("button", {name: /line and symbol contributions/}).click();
        const contributions = page.getByRole("table", {name: "Exact line and symbol contributions"}).first();
        await expect(contributions).toBeVisible();
        await expect(contributions).toContainText("Line 1");
        await expect(contributions).not.toContainText("Line 0");
        await page.getByRole("button", {name: /win event probabilities/}).click();
        const events = page.getByRole("table", {name: "Exact win event probabilities"});
        await expect(events).toBeVisible();
        await expect(events.getByRole("row", {name: /A × 3/})).toContainText("3.2000%");
    });

    test("apply asks for confirmation and keeps the reviewed values undoable", async ({page}) => {
        // Exact optimization evaluates several complete outcome sets; leave a generous bound for a
        // loaded CI host while still failing a genuinely stuck job.
        test.setTimeout(360_000);
        await page.goto("/#/home/projects");
        const starterRow = page.locator(".project-registry-entry").filter({hasText: /classic-slot\/blueprint\.json/});
        await expect(starterRow).toBeVisible({timeout: 60_000});
        await starterRow.getByRole("button", {name: "Open"}).click();
        await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
        await page.getByRole("button", {name: "Optimize", exact: true}).click();
        // The default tunable now follows the exact RTP evidence (or the highest authored award before
        // exact math exists). Keep this regression test deterministic: explicitly tune A, 3 symbols,
        // remove any other selected field, and use a candidate ladder that can reach the pinned target.
        await page.getByRole("button", {name: "Show Fields to tune details"}).click();
        // This regression is about Apply/Undo, not the default target. Pin the historic 95% target so
        // the reviewed candidate remains deterministic after the user-facing default moved to 96%.
        await page.getByLabel(/Target \(%\)/).fill("95");
        const tuneA3 = page.getByLabel("Tune A, 3 symbols payout");
        if (!(await tuneA3.isChecked())) await tuneA3.click();
        for (let guard = 0; guard < 20; guard++) {
            const checkedLabels = await page.locator('input[aria-label^="Tune "]:checked')
                .evaluateAll((elements) => elements.map((element) => element.getAttribute("aria-label")));
            const other = checkedLabels.find((label): label is string => label !== null && label !== "Tune A, 3 symbols payout");
            if (other === undefined) break;
            await page.getByLabel(other).click();
        }
        const candidateValues = page.getByLabel("Candidate values for A, 3 symbols payout");
        await candidateValues.fill("4.25, 4.5, 5, 6, 7");
        await candidateValues.blur();
        await page.getByRole("button", {name: "Check settings"}).click();
        await expect(page.getByText(/Supported exact search/)).toBeVisible({timeout: 30_000});
        await page.getByRole("button", {name: "Run optimization"}).click();
        await expect(page.getByText(/Verdict: (success|attained)/)).toBeVisible({timeout: 60_000});
        await expect(page.getByRole("button", {name: "Apply reviewed changes"})).toBeVisible({timeout: 30_000});
        await page.getByRole("button", {name: "Apply reviewed changes"}).click();
        await expect(page.getByRole("dialog")).toContainText("Apply these reviewed changes to the saved design?");
        await page.locator("#optimization-apply-confirm").click();
        await expect(page.getByText(/Applied — changes saved to the game design/)).toBeVisible({timeout: 60_000});
        await expect(page.getByText("Portable pre-apply backup", {exact: true})).toBeVisible({timeout: 30_000});
        await expect(page.getByRole("button", {name: "Download pre-apply backup"})).toBeVisible();
        const backupDownload = page.waitForEvent("download");
        await page.getByRole("button", {name: "Download pre-apply backup"}).click();
        const download = await backupDownload;
        expect(download.suggestedFilename()).toMatch(/^optimization-.*\.json$/);
        // The optimization panel must re-read the saved model after Apply: the Current column should
        // show the newly saved payout without a manual reload.
        const tunedRow = page.getByRole("row", {name: /A, 3 symbols payout/});
        await expect(tunedRow.getByRole("cell").nth(2)).toHaveText("4.25", {timeout: 30_000});
        // Switching tabs unmounts the optimization panel, not the 15-minute server receipt. Undo must
        // remain available when the author comes back to inspect the applied values.
        await page.getByRole("button", {name: "Game design", exact: true}).click();
        await page.getByRole("button", {name: "Optimize", exact: true}).click();
        await expect(page.getByRole("button", {name: "Undo applied changes"})).toBeVisible({timeout: 30_000});
        await page.getByRole("button", {name: "Undo applied changes"}).click();
        await expect(page.getByText(/Previous design values restored/)).toBeVisible({timeout: 60_000});
    });

    test("a correctly scoped project URL restores the requested tab", async ({page}) => {
        await page.goto("/#/project/overview");
        await page.getByRole("button", {name: "Simulation", exact: true}).click();
        await expect(page.getByText("Simulation workspace")).toBeVisible({timeout: 60_000});
        const simulationUrl = page.url();
        expect(simulationUrl).toContain("/simulation");
        await page.goto("about:blank");
        await page.goto(simulationUrl);
        await expect(page.getByText("Simulation workspace")).toBeVisible({timeout: 60_000});
        expect(page.url()).toContain("/simulation");
    });

    test("saving a paytable edit refreshes Overview validation without a reload", async ({page}) => {
        // The editable project's Overview is the design review; the legacy validation banner moved into
        // the readiness checklist. Save/refresh freshness is covered by the design-section tests.
        test.skip(true, "Editable blueprint Overview no longer renders the legacy validation banner.");
        await page.goto("/#/project/overview");
        // This test needs an exact table so the later Save can make it stale; when run alone (a
        // filtered invocation), compute one first instead of depending on a previous test's table.
        if (await page.getByText(/No exact outcome table exists for this saved design yet/).isVisible().catch(() => false)) {
            await page.getByRole("button", {name: /^Save exact outcome table$/}).click();
            await expect(page.getByText("At a glance", {exact: true}).first()).toBeVisible({timeout: 120_000});
        }
        await page.getByRole("button", {name: "Game design", exact: true}).click();
        await page.getByRole("tab", {name: /^Paytable/}).click();
        const payout = page.getByRole("textbox", {name: "A, 5 symbols payout"});
        await payout.fill("40");
        await payout.press("Tab");
        const savedResponse = page.waitForResponse((response) => response.url().includes("/api/home/blueprints/save") && response.request().method() === "POST");
        await page.getByRole("button", {name: "Save", exact: true}).click();
        await savedResponse;
        await page.getByRole("button", {name: "Overview", exact: true}).click();
        // The saved file now has A, 5 symbols = 40. Overview must report that warning from the fresh save,
        // not the pre-save validation result and not only after a page reload.
        await expect(page.getByText(/Structure valid, with warnings/)).toBeVisible({timeout: 30_000});
        await expect(page.getByText(/"A" pays more than "K"/)).toBeVisible({timeout: 30_000});

        await page.getByRole("button", {name: "Game design", exact: true}).click();
        await page.getByRole("tab", {name: /^Paytable/}).click();
        // Use a value different from the one the exact table was computed for (19.2), otherwise the
        // saved design is identical again and there is correctly nothing stale to rebuild.
        await page.getByRole("textbox", {name: "A, 5 symbols payout"}).fill("19");
        await page.getByRole("textbox", {name: "A, 5 symbols payout"}).press("Tab");
        const secondSavedResponse = page.waitForResponse((response) => response.url().includes("/api/home/blueprints/save") && response.request().method() === "POST");
        await page.getByRole("button", {name: "Save", exact: true}).click();
        await secondSavedResponse;
        await page.getByRole("button", {name: "Overview", exact: true}).click();
        await expect(page.getByText(/Structure valid/)).toBeVisible({timeout: 30_000});
        await expect(page.getByText(/"A" pays more than "K"/)).toHaveCount(0, {timeout: 30_000});
    });

    test("saving a design resets a Play session created from the old design", async ({page}) => {
        // Play is hidden for editable blueprint projects; these Play-only flows are unreachable here.
        test.skip(true, "Play is hidden for editable blueprint projects; use Preview or a Play-capable fixture.");
        if (starterProjectUrl === undefined) throw new Error("The starter project was not created.");
        await page.goto(starterProjectUrl);
        await page.getByRole("button", {name: "Play", exact: true}).click();
        const start = page.getByRole("button", {name: "Start playing"});
        await expect(start).toBeVisible({timeout: 60_000});
        await start.click();
        const spin = page.getByRole("button", {name: "Spin", exact: true});
        await expect(spin).toBeVisible({timeout: 60_000});
        await spin.click();
        await expect(page.getByText(/This paid round is complete/).first()).toBeVisible({timeout: 30_000});

        await page.getByRole("button", {name: "Game design", exact: true}).click();
        await page.getByRole("tab", {name: /^Game basics/}).click();
        await page.getByRole("textbox", {name: "Game name"}).fill("Starter Slot Renamed");
        await page.getByRole("button", {name: "Save", exact: true}).click();
        await page.getByRole("button", {name: "Play", exact: true}).click();

        // The old runtime was materialized from the previous design. It must not keep spinning
        // silently after the source changes.
        await expect(page.getByRole("button", {name: "Start playing"})).toBeVisible({timeout: 60_000});
        await expect(page.getByText(/saved design changed, so the Play session was reset/)).toBeVisible();
        // A saved rename must also update the Projects label, not wait for a close-and-reopen.
        await page.getByRole("button", {name: "Your projects", exact: true}).click();
        await expect(page.locator(".project-registry-entry").filter({hasText: /Starter Slot Renamed/})).toBeVisible({timeout: 30_000});
    });

    test("Simulation review shows the exact-math reference for a current sample", async ({page}) => {
        // The editable project's Overview is the design review with a manual Math snapshot; the
        // saved exact-outcome-table panel remains on non-editable projects.
        test.skip(true, "Editable blueprint Overview no longer hosts the saved exact outcome table.");
        await page.goto("/#/project/overview");
        // The exact card may still be loading when the page first paints; wait for whichever action it
        // settles on instead of sampling visibility once and guessing wrong.
        const exactAction = page.getByRole("button", {name: /^(Save|Rebuild) (exact outcome table|saved exact table)$/}).first();
        await expect(exactAction).toBeVisible({timeout: 30_000});
        await exactAction.click();
        await expect(page.getByText("At a glance", {exact: true})).toBeVisible({timeout: 120_000});

        await page.getByRole("button", {name: "Simulation", exact: true}).click();
        const change = page.getByRole("button", {name: "Change settings", exact: true});
        const rounds = page.getByLabel(/^Spins \(paid \+ free\)/);
        // A retained completed report opens on Review, while a fresh project opens on Configure.
        await expect(rounds.or(change)).toBeVisible({timeout: 60_000});
        if (await change.isVisible().catch(() => false)) await change.click();
        await expect(rounds).toBeVisible({timeout: 30_000});
        await rounds.fill("1000");
        await page.getByRole("button", {name: "Run Simulation", exact: true}).click();
        await expect(page.getByText(/Simulation completed/).first()).toBeVisible({timeout: 60_000});
        await expect(page.getByText("Exact math reference")).toBeVisible({timeout: 30_000});
        await expect(page.getByText(/Exact for this saved design: RTP/)).toBeVisible();
    });

    test("Overview defaults to a whole-round summary", async ({page}) => {
        // Editable blueprint Overview is the design review with a Math snapshot; the whole-round summary
        // belongs to non-editable (outcome/package) projects.
        test.skip(true, "Editable blueprint Overview is the design review, not the whole-round summary.");
        await page.goto("/#/project/overview");
        const summary = page.locator('[data-pokie-overview-summary="whole-round"]');
        const designHeading = page.getByRole("heading", {name: "Design Your Game"});
        await expect(designHeading.or(summary)).toBeVisible({timeout: 60_000});
        if (await designHeading.isVisible().catch(() => false)) {
            await page.getByRole("button", {name: "Select Classic Slot"}).click();
            await page.getByLabel("Game id").fill("overview-summary-e2e");
            await page.getByLabel("Game name").fill("Overview Summary E2E");
            const create = page.getByRole("button", {name: "Create", exact: true});
            await expect(create).toBeEnabled({timeout: 60_000});
            await create.click();
            await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
        }
        await expect(summary).toBeVisible({timeout: 60_000});
        if (await summary.getAttribute("data-pokie-overview-summary-state") === "empty") {
            await summary.getByRole("button", {name: "Open Simulation"}).click();
            const change = page.getByRole("button", {name: "Change settings", exact: true});
            if (await change.isVisible().catch(() => false)) await change.click();
            const rounds = page.getByLabel(/^Spins \(paid \+ free\)/);
            await rounds.fill("1000");
            await page.getByRole("button", {name: "Run Simulation", exact: true}).click();
            await expect(page.getByText(/Simulation completed/).first()).toBeVisible({timeout: 60_000});
            await page.getByRole("button", {name: "Overview", exact: true}).click();
        }
        await expect(summary).toHaveAttribute("data-pokie-overview-summary-state", "ready", {timeout: 60_000});
        await expect(summary.getByText("RTP summary", {exact: true})).toBeVisible();
        // The featureless starter has no free games, so its paid round *is* the whole round. The
        // summary must not imply a free-games feature it does not have.
        await expect(summary.getByText(/Hit frequency/).first()).toBeVisible();
        await expect(summary.getByText(/Volatility/).first()).toBeVisible();
        await expect(summary.getByText(/Largest observed win/).first()).toBeVisible();
        await expect(summary.getByRole("link", {name: "Glossary: Hit frequency"})).toBeVisible();
        await expect(summary.getByRole("button", {name: "Open Simulation"})).toBeVisible();
        const compute = page.getByRole("button", {name: /^(Save|Rebuild) (exact outcome table|saved exact table)$/}).first();
        if (await compute.isVisible().catch(() => false)) await compute.click();
        const exactHeadline = page.locator('[data-pokie-exact-headline="true"]');
        await expect(exactHeadline).toBeVisible({timeout: 180_000});
        await expect(exactHeadline).toContainText("Exact RTP (all configured payouts)");
        await expect(summary.locator('[data-pokie-overview-sample="visible"]')).toContainText("Latest whole-round sample");
    });
});

test("Play scenario searches complete features and keep the triggering bet", async ({request}) => {
    test.setTimeout(240_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-play-feature-e2e-"));
    const blueprint = path.join(dir, "free-games-modes.blueprint.json");
    const outDir = path.join(dir, "package");
    fs.copyFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-modes.json"), blueprint);
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: blueprint, confirmActiveJobs: true}})).ok()).toBe(true);
        const build = await request.post("/api/project/build/build", {data: {target: "tsPackage", outDir}});
        expect(build.ok()).toBe(true);
        const jobId = (await build.json() as {job: {id: string}}).job.id;
        await expect.poll(async () => {
            const jobs = await (await request.get("/api/project/jobs")).json() as {jobs: {id: string; status: string}[]};
            return jobs.jobs.find((job) => job.id === jobId)?.status;
        }, {timeout: 120_000}).toBe("completed");
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: outDir, confirmActiveJobs: true}})).ok()).toBe(true);
        const unknownDeployment = await request.post("/api/project/deployment/runs", {data: {targetId: "not-a-target"}});
        expect(unknownDeployment.status()).toBe(404);
        expect(await unknownDeployment.json()).toMatchObject({status: "unavailable", error: 'Unknown deployment target "not-a-target".'});

        const scenario = await request.post("/api/project/play/session", {data: {seed: "scenario-fail-1", startingCredits: 1000}});
        expect(scenario.status()).toBe(201);
        const scenarioId = (await scenario.json() as {session: {sessionId: string}}).session.sessionId;
        const found = await request.post(`/api/project/play/sessions/${scenarioId}/find-any-win`, {data: {bet: 1, mode: "base"}});
        expect(found.status()).toBe(200);
        const foundBody = await found.json() as {status?: string; session?: {logicalRound?: {status?: string; roundId?: string; cursor?: number}}};
        expect(foundBody).toMatchObject({status: "ok", scenario: {matched: true}});
        if (foundBody.session?.logicalRound?.status === "pending") {
            const continuation = {
                delivery: "composite" as const,
                continuation: {roundId: foundBody.session.logicalRound.roundId!, cursor: foundBody.session.logicalRound.cursor!},
                requestId: "finish-e2e",
            };
            const firstFinish = await request.post(`/api/project/play/sessions/${scenarioId}/spin`, {data: continuation});
            const retryFinish = await request.post(`/api/project/play/sessions/${scenarioId}/spin`, {data: continuation});
            expect(firstFinish.status()).toBe(200);
            expect(retryFinish.status()).toBe(200);
            expect(await retryFinish.json()).toEqual(await firstFinish.json());
        }

        const feature = await request.post("/api/project/play/session", {data: {seed: "fgwin-1000", startingCredits: 1000}});
        expect(feature.status()).toBe(201);
        const featureId = (await feature.json() as {session: {sessionId: string}}).session.sessionId;
        const featureResult = await request.post(`/api/project/play/sessions/${featureId}/find-free-games-win`, {data: {bet: 1, mode: "buy"}});
        expect(featureResult.status()).toBe(200);
        expect(await featureResult.json()).toMatchObject({status: "ok", scenario: {matched: true}});

        const trigger = await request.post("/api/project/play/session", {data: {seed: "fg-serve2", startingCredits: 1000}});
        expect(trigger.status()).toBe(201);
        const triggerId = (await trigger.json() as {session: {sessionId: string}}).session.sessionId;
        for (let spin = 1; spin <= 6; spin++) {
            expect((await request.post(`/api/project/play/sessions/${triggerId}/spin`, {data: {bet: 1}})).ok()).toBe(true);
        }
        const freeSpin = await request.post(`/api/project/play/sessions/${triggerId}/spin`, {data: {bet: 5}});
        expect(freeSpin.status()).toBe(200);
        const freeSession = (await freeSpin.json() as {session: {bet?: number; freeGamesSum?: number}}).session;
        expect(freeSession.bet).toBe(1);
        expect(freeSession.freeGamesSum).toBeGreaterThan(0);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        for (const location of [blueprint, outDir]) {
            await request.post("/api/home/projects/registry/remove", {data: {location}}).catch(() => undefined);
        }
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("invalid WASM artifacts are rejected with a WASM-specific import error", async ({page, request}) => {
    test.setTimeout(90_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-invalid-wasm-"));
    const invalidBytes = path.join(dir, "invalid-bytes.wasm");
    const missingSidecar = path.join(dir, "missing-sidecar.wasm");
    const corruptSidecar = path.join(dir, "corrupt-sidecar.wasm");
    fs.writeFileSync(invalidBytes, "not a wasm file\n");
    fs.writeFileSync(missingSidecar, Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]));
    fs.writeFileSync(corruptSidecar, Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]));
    fs.writeFileSync(`${corruptSidecar}.pokie-wasm.json`, "not json\n");
    try {
        for (const wasm of [invalidBytes, missingSidecar, corruptSidecar]) {
            await page.goto("/#/home/projects");
            await page.reload({waitUntil: "domcontentloaded"});
            await page.getByRole("button", {name: "Add project", exact: true}).first().click();
            await page.getByLabel("Game location").fill(wasm);
            await page.getByRole("button", {name: "Check game"}).click();
            await expect(page.getByText(/couldn't open .* as a playable WASM game/)).toBeVisible({timeout: 30_000});
            await expect(page.getByText(/corrupt or missing its POKIE metadata/)).toBeVisible();
            await expect(page.getByRole("button", {name: "Add to projects"})).toHaveCount(0);
        }
        const registry = await (await request.get("/api/home/projects/registry")).json() as {location: string}[];
        expect(registry.some((entry) => [invalidBytes, missingSidecar, corruptSidecar].includes(entry.location))).toBe(false);
    } finally {
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("a tampered canonical WASM artifact is rejected without registration", async ({page, request}) => {
    test.setTimeout(120_000);
    const source = writeExactMathProject("wasm-integrity-source", 5, 5, 4);
    const parent = path.dirname(source);
    const canonical = path.join(parent, "canonical.wasm");
    const tampered = path.join(parent, "tampered.wasm");
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: source, confirmActiveJobs: true}})).ok()).toBe(true);
        const build = await request.post("/api/project/build/build", {data: {target: "wasm", outDir: canonical}});
        expect(build.status()).toBe(202);
        const jobId = (await build.json() as {job: {id: string}}).job.id;
        await expect.poll(async () => (await (await request.get(`/api/project/build/build/${jobId}`)).json() as {status?: string}).status, {timeout: 120_000}).toBe("completed");
        expect(fs.existsSync(`${canonical}.pokie-wasm.json`)).toBe(true);
        fs.copyFileSync(canonical, tampered);
        fs.copyFileSync(`${canonical}.pokie-wasm.json`, `${tampered}.pokie-wasm.json`);
        const bytes = fs.readFileSync(tampered);
        bytes[bytes.length - 1] ^= 0xff;
        fs.writeFileSync(tampered, bytes);

        await page.goto("/#/home/projects");
        await page.getByRole("button", {name: "Add project", exact: true}).first().click();
        await page.getByLabel("Game location").fill(tampered);
        await page.getByRole("button", {name: "Check game"}).click();
        await expect(page.getByText(/couldn't open .* as a playable WASM game/)).toBeVisible({timeout: 30_000});
        await expect(page.getByText(/corrupt or missing its POKIE metadata/)).toBeVisible();
        await expect(page.getByRole("button", {name: "Add to projects"})).toHaveCount(0);
        const registry = await (await request.get("/api/home/projects/registry")).json() as {location: string}[];
        expect(registry.some((entry) => entry.location === tampered)).toBe(false);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: source}}).catch(() => undefined);
        fs.rmSync(parent, {recursive: true, force: true});
    }
});

test("malformed package metadata is rejected with package-folder guidance", async ({page, request}) => {
    test.setTimeout(90_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-malformed-packages-"));
    const malformed = path.join(dir, "malformed-json");
    const emptyEntry = path.join(dir, "empty-entry");
    fs.mkdirSync(malformed, {recursive: true});
    fs.mkdirSync(emptyEntry, {recursive: true});
    fs.writeFileSync(path.join(malformed, "package.json"), '{"name":"broken","pokie": {');
    fs.writeFileSync(path.join(emptyEntry, "package.json"), JSON.stringify({name: "empty-entry", version: "0.1.0", pokie: {entry: "   "}}, null, 2));
    try {
        for (const pkg of [malformed, emptyEntry]) {
            await page.goto("/#/home/projects");
            await page.reload({waitUntil: "domcontentloaded"});
            await page.getByRole("button", {name: "Add project", exact: true}).first().click();
            await page.getByLabel("Game location").fill(pkg);
            await page.getByRole("button", {name: "Check game"}).click();
            await expect(page.getByText(/If this is a POKIE package folder, check that "package.json" has a non-empty "pokie.entry"/)).toBeVisible({timeout: 30_000});
            await expect(page.getByText(/npm install && npm run build/)).toBeVisible();
            await expect(page.getByRole("button", {name: "Add to projects"})).toHaveCount(0);
        }
        const registry = await (await request.get("/api/home/projects/registry")).json() as {location: string}[];
        expect(registry.some((entry) => entry.location === malformed || entry.location === emptyEntry)).toBe(false);
    } finally {
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("a TypeScript package with a missing entry file is not registered", async ({page, request}) => {
    test.setTimeout(120_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-missing-entry-"));
    const pkg = path.join(dir, "missing-entry");
    fs.mkdirSync(path.join(pkg, "dist"), {recursive: true});
    fs.writeFileSync(path.join(pkg, "package.json"), JSON.stringify({
        name: "missing-entry-package",
        version: "0.1.0",
        type: "module",
        main: "./dist/missing.js",
        pokie: {entry: "./dist/missing.js"},
    }, null, 2));
    try {
        await page.goto("/#/home/projects");
        await page.getByRole("button", {name: "Add project", exact: true}).first().click();
        await page.getByLabel("Game location").fill(pkg);
        await page.getByRole("button", {name: "Check game"}).click();
        await expect(page.getByText(/Found a Playable game at/)).toBeVisible({timeout: 30_000});
        await page.getByRole("button", {name: "Add to projects"}).click();
        await expect(page.getByText(/entry file is missing, run .*npm install && npm run build/)).toBeVisible({timeout: 30_000});
        await expect(page.getByText(/Added .* to Your projects/)).toHaveCount(0);
        const registry = await (await request.get("/api/home/projects/registry")).json() as {location: string}[];
        expect(registry.some((entry) => entry.location === pkg)).toBe(false);
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("WASM Play rejects starting credits and completes a scenario search", async ({request}) => {
    test.setTimeout(180_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-wasm-play-e2e-"));
    const blueprint = path.join(dir, "free-games.blueprint.json");
    const wasm = path.join(dir, "free-games.wasm");
    fs.copyFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-modes.json"), blueprint);
    try {
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: blueprint, confirmActiveJobs: true}})).ok()).toBe(true);
        const build = await request.post("/api/project/build/build", {data: {target: "wasm", outDir: wasm}});
        expect(build.ok()).toBe(true);
        const jobId = (await build.json() as {job: {id: string}}).job.id;
        await expect.poll(async () => {
            const jobs = await (await request.get("/api/project/jobs")).json() as {jobs: {id: string; status: string}[]};
            return jobs.jobs.find((job) => job.id === jobId)?.status;
        }, {timeout: 120_000}).toBe("completed");
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: wasm, confirmActiveJobs: true}})).ok()).toBe(true);

        const unsupported = await request.post("/api/project/play/session", {data: {seed: "wasm-credit", startingCredits: 50}});
        expect(unsupported.status()).toBe(400);
        expect((await unsupported.json() as {error?: string}).error).toContain("startingCredits");

        const created = await request.post("/api/project/play/session", {data: {seed: "wasm-fg-2"}});
        expect(created.status()).toBe(201);
        const sessionId = (await created.json() as {session: {sessionId: string}}).session.sessionId;
        const scenario = await request.post(`/api/project/play/sessions/${sessionId}/find-any-win`, {data: {bet: 1}});
        expect(scenario.status()).toBe(200);
        expect(await scenario.json()).toMatchObject({status: "ok", scenario: {matched: true}});
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        for (const location of [blueprint, wasm]) {
            await request.post("/api/home/projects/registry/remove", {data: {location}}).catch(() => undefined);
        }
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("free games exact math includes a total RTP reference", async ({page}) => {
    test.setTimeout(360_000);
    const source = path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json");
    const projectPath = path.join(
        fs.mkdtempSync(path.join(os.tmpdir(), "pokie-free-games-e2e-")),
        "free-games-scope.json",
    );
    fs.copyFileSync(source, projectPath);

    await page.goto("/#/home/design");
    await openDeveloperTools(page);
    await page.getByLabel("Load from path").fill(projectPath);
    await page.getByRole("button", {name: "Load", exact: true}).first().click();
    const save = page.locator("#blueprint-create-game");
    await expect(save).toBeEnabled({timeout: 60_000});
    await save.click();
    // A preceding test may still own an outcome-library job. Opening the saved project then correctly
    // asks for confirmation before cancelling that work; accept it so this test exercises the project
    // it just saved instead of hanging behind the guard.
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

    await page.getByRole("button", {name: "Save exact outcome table"}).click();
    await expect(page.getByText("At a glance", {exact: true})).toBeVisible({timeout: 240_000});
    await expect(page.locator('[data-pokie-exact-paid-column="true"]')).toContainText("Hit frequency (paid spins)");
    await expect(page.locator('[data-pokie-exact-whole-round-column="true"]')).toContainText("Free-games trigger");
    const exactOverviewSummary = page.locator('[data-pokie-overview-summary="whole-round"]');
    await expect(exactOverviewSummary.locator('[data-pokie-overview-bonus-metrics="true"]')).toContainText("Free-games trigger");
    await expect(page.getByText("265.3620%").first()).toBeVisible();
    await expect(page.getByText("208.8856%").first()).toBeVisible();
    await expect(page.getByText("Paid-spin RTP").first()).toBeVisible();
    // Long feature caveats are disclosed instead of filling the Overview. Open them once so their
    // exact wording remains covered by the regression test.
    await page.getByRole("button", {name: "Show free-games and RTP caveats", exact: true}).click();
    await expect(page.getByText("Free-games RTP included").first()).toBeVisible();
    await expect(page.getByText(/additive free-game retriggers/).first()).toBeVisible();
    await expect(page.getByText("Free games have no hard cap", {exact: true})).toBeVisible();
    await expect(page.getByText("Structure valid — math warning: uncapped free games.")).toBeVisible();
    await page.getByText("Show feature triggers and free-games RTP derivation", {exact: true}).click();
    await expect(
        page.getByText(/Free-games RTP = trigger probability × expected free spins × paid-spin RTP/),
    ).toBeVisible();
    await expect(page.getByText(/featureRtp =/)).toHaveCount(0);

    await expect(page.getByRole("combobox", {name: "Rounds measured"})).toHaveValue(
        "Whole paid round (incl. free games)",
    );
    await expect(page.getByText(/Targeting Total RTP \(paid \+ free games\)/)).toBeVisible();
    // Changing only the scope must not silently leave an author tuning paid-spin RTP on a game
    // whose players experience the whole round. The warning is actionable, not just explanatory.
    await page.getByRole("combobox", {name: "Rounds measured"}).click();
    await page.getByRole("option", {name: "Paid spin", exact: true}).click();
    await expect(page.getByText("This target still measures paid-spin RTP", {exact: true})).toBeVisible();
    await page.getByRole("button", {name: "Use whole-round RTP"}).click();
    await expect(page.getByRole("combobox", {name: "Rounds measured"})).toHaveValue(
        "Whole paid round (incl. free games)",
    );
    await page.getByRole("button", {name: "Show Fields to tune details"}).click();
    await expect(page.getByText("3 scatters → free games").first()).toBeVisible();
    await expect(page.getByText("Current exact values: paid-spin 56.4765%, whole-round 265.3620%.")).toBeVisible();
    await page.getByRole("button", {name: "Check settings"}).click();
    await expect(page.getByText(/Supported exact search over whole paid rounds/).first()).toBeVisible({
        timeout: 30_000,
    });
    await expect(page.getByText(/reports exact total RTP/).first()).toBeVisible();
    await page.getByRole("combobox", {name: "Metric"}).click();
    // Trigger frequency is structural (scatter placement/reel weights), so the compact Blueprint
    // search intentionally offers it as a disabled metric with an explanation instead of pretending a
    // paytable/free-game award tuning field can move it.
    await expect(page.getByRole("option", {name: "Bonus trigger frequency"})).toHaveAttribute(
        "data-combobox-disabled",
        "true",
    );
    await expect(page.getByText(/Bonus trigger frequency is disabled in this compact search/)).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", {name: "Simulation", exact: true}).click();
    const change = page.getByRole("button", {name: "Change settings", exact: true});
    const rounds = page.getByLabel(/^Spins \(paid \+ free\)/);
    await expect(rounds.or(change)).toBeVisible({timeout: 60_000});
    if (await change.isVisible().catch(() => false)) await change.click();
    await expect(page.getByText(/First look, not a sign-off run|Feature-games simulation budget/)).toBeVisible({timeout: 30_000});
    await expect(page.getByText(/expands one paid round into about/)).toBeVisible();
    await rounds.fill("1000");
    await page.getByRole("button", {name: "Run Simulation", exact: true}).click();
    await expect(page.getByText(/Simulation completed/).first()).toBeVisible({timeout: 120_000});
    const featureSummary = page.locator('[data-pokie-simulation-feature-summary="true"]').first();
    await expect(featureSummary).toContainText("Free-games trigger");
    await expect(featureSummary.locator('[data-pokie-simulation-feature-trigger="true"]')).toContainText("1 in");
    await expect(featureSummary.locator('[data-pokie-simulation-feature-average="true"]')).toContainText("× bet");
    await expect(page.getByText("Exact math reference (paid + free games)").first()).toBeVisible({timeout: 60_000});
    await expect(page.getByText(/Exact total RTP/).first()).toBeVisible();
    await expect(page.getByText(/additive retriggers/).first()).toBeVisible();
    await expect(page.getByText(/paid rounds completed from .* spins \(paid \+ free\)/i).first()).toBeVisible({timeout: 60_000});
    await page.getByRole("button", {name: "Overview", exact: true}).click();
    const overviewSummary = page.locator('[data-pokie-overview-summary="whole-round"]');
    await expect(overviewSummary.locator('[data-pokie-overview-sample-bonus="true"]')).toContainText("Average bonus win", {timeout: 60_000});
    await expect(overviewSummary.locator('[data-pokie-overview-sample-bonus="true"]')).toContainText("× bet");
    fs.rmSync(path.dirname(projectPath), {recursive: true, force: true});
});

test("a hard free-games cap makes termination and total RTP explicit", async ({page}) => {
    test.setTimeout(180_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("cap-e2e");
    await page.getByLabel("Game name").fill("Cap E2E");
    await page.getByRole("tab", {name: /Mechanics/}).click();
    await page.getByRole("button", {name: "Set up scatter + free games"}).click();
    await page.getByRole("dialog").getByRole("button", {name: "Add scatter and free games"}).click();
    const cap = page.getByLabel("Maximum free games per feature");
    await expect(cap).toBeVisible({timeout: 30_000});
    await expect(page.locator('[data-pokie-unreachable-awards="true"]')).toContainText("4- and 5-scatter awards");
    await expect(page.getByText("Unreachable", {exact: true})).toHaveCount(2);
    await cap.fill("100");
    await cap.press("Tab");
    await expect(page.getByText("Capped at 100 free games per feature", {exact: true})).toBeVisible();
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    await page.getByRole("button", {name: "Save exact outcome table"}).click();
    await expect(page.getByText("At a glance", {exact: true})).toBeVisible({timeout: 120_000});
    await page.getByRole("button", {name: "Show free-games and RTP caveats", exact: true}).click();
    await expect(page.getByText("Free-games RTP included (capped)", {exact: true})).toBeVisible();
    await expect(page.getByText("Free games have no hard cap", {exact: true})).toHaveCount(0);
    await page.getByRole("button", {name: "Show all exact math figures", exact: true}).click();
    await expect(page.getByText("Max whole-round win (upper bound, capped)", {exact: true})).toBeVisible();
    await expect(page.getByText("Structure valid — exact outcome table available; certification is still separate.")).toBeVisible({timeout: 30_000});
    await page.getByText("Show feature triggers and free-games RTP derivation", {exact: true}).click();
    await expect(page.getByText("Cap per feature (initial award + retriggers)", {exact: true})).toBeVisible();
});

test("Replay groups free spins under the paid round's full spin count", async ({page}) => {
    // A retriggering feature can legitimately run dozens of screens; each Continue is a real settled
    // round. Give this path enough time to finish rather than mistaking a long feature for a stuck one.
    test.setTimeout(360_000);
    const source = path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json");
    const projectPath = path.join(
        fs.mkdtempSync(path.join(os.tmpdir(), "pokie-replay-paid-round-e2e-")),
        "free-games-scope.json",
    );
    fs.copyFileSync(source, projectPath);
    // This test is about grouping recorded screens, not about an unbounded retrigger tail. Cap the
    // fixture copy so every run reaches a completed paid round in a bounded number of free spins.
    const fixture = JSON.parse(fs.readFileSync(projectPath, "utf8")) as {
        mechanics: {freeGames: {scatterSymbol: string; awardsByCount: Record<string, number>; maxFreeGames?: number}};
    };
    fixture.mechanics.freeGames.maxFreeGames = 15;
    fs.writeFileSync(projectPath, JSON.stringify(fixture, null, 4));

    await page.goto("/#/home/design");
    await openDeveloperTools(page);
    await page.getByLabel("Load from path").fill(projectPath);
    await page.getByRole("button", {name: "Load", exact: true}).first().click();
    const save = page.locator("#blueprint-create-game");
    await expect(save).toBeEnabled({timeout: 60_000});
    await save.click();
    // A preceding test may still own a durable job. Opening the freshly saved project can then ask
    // for confirmation before cancelling that work; accept it instead of waiting behind the guard.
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
    const continueRound = page.getByRole("button", {name: "Continue round"});
    await expect(continueRound.or(page.getByText(/paid round is complete/i))).toBeVisible({timeout: 60_000});
    await expect(page.getByText(/browser-local: reloading the page starts a new Play session/i).first()).toBeVisible({timeout: 30_000});
    expect(await page.evaluate(() => {
        const event = new Event("beforeunload", {cancelable: true});
        window.dispatchEvent(event);
        return event.defaultPrevented;
    })).toBe(true);
    for (let step = 0; step < 200; step++) {
        if (await page.getByText(/This paid round is complete:/).first().isVisible().catch(() => false)) break;
        if (!(await continueRound.isVisible().catch(() => false))) {
            // The button is briefly replaced while the round request settles; do not mistake that
            // transition for a completed feature.
            await page.waitForTimeout(500);
            continue;
        }
        // The button is disabled while the previous request settles and disappears once the round
        // completes; a short click attempt is safer than waiting for a state that may be gone.
        await continueRound.click({timeout: 5_000}).catch(() => undefined);
        await page.waitForTimeout(400);
    }
    await expect(page.getByText(/This paid round is complete:/).first()).toBeVisible({timeout: 60_000});

    await page.getByRole("button", {name: "Replay", exact: true}).click();
    await page.getByText("Played rounds", {exact: true}).click();
    const headers = page.getByText(/Paid round · \d+ spins?/);
    await expect(headers.first()).toBeVisible({timeout: 30_000});
    await expect(page.getByText(/Session \d+ · /).first()).toBeVisible({timeout: 30_000});
    const spinCounts = (await headers.allInnerTexts())
        .map((text) => text.match(/Paid round · (\d+) spins?/))
        .filter((match): match is RegExpMatchArray => match !== null)
        .map((match) => Number(match[1]));
    expect(spinCounts.some((count) => count > 1)).toBe(true);
    await page.getByRole("checkbox", {name: "Show free-game steps"}).check();

    // A multi-spin paid round must retain both the paid trigger screen and the free spin(s), not just
    // the newest free spin. The paid row is the one whose own stake is 1; the free row's is 0.
    const multiSpinHeader = page.locator('[data-pokie-paid-round-spins]:not([data-pokie-paid-round-spins="1"])').first();
    await expect(multiSpinHeader).toBeVisible({timeout: 30_000});
    const roundId = await multiSpinHeader.getAttribute("data-pokie-paid-round-id");
    const recordedSpins = Number(await multiSpinHeader.getAttribute("data-pokie-paid-round-spins"));
    expect(roundId).toBeTruthy();
    expect(recordedSpins).toBeGreaterThan(1);
    const roundRows = page.locator(`[data-pokie-recorded-spin-round-id="${roundId}"]`);
    await expect(roundRows).toHaveCount(recordedSpins);
    await expect(page.locator(`[data-pokie-recorded-spin-round-id="${roundId}"][data-pokie-recorded-spin-stake="1"]`)).toHaveCount(1);
    await expect(page.locator(`[data-pokie-recorded-spin-round-id="${roundId}"][data-pokie-recorded-spin-stake="0"]`)).toHaveCount(recordedSpins - 1);
    await multiSpinHeader.getByRole("button", {name: "Open spin inspector"}).click();
    const spinInspector = page.locator("[data-pokie-spin-inspector]");
    await expect(spinInspector).toContainText(`Screen 1 of ${recordedSpins} in this paid round.`);
    await expect(multiSpinHeader.getByRole("button", {name: "Reproduce whole round"})).toBeVisible({timeout: 30_000});
    await multiSpinHeader.getByRole("button", {name: "Reproduce whole round"}).click();
    await expect(page.getByText("Loaded replay")).toBeVisible({timeout: 30_000});
    await expect(page.getByText(/Source: Recreated/)).toBeVisible({timeout: 60_000});
    const reproducedWholeRound = page.locator('[data-pokie-reproduced-whole-round="true"]');
    await expect(reproducedWholeRound).toBeVisible({timeout: 60_000});
    await expect(reproducedWholeRound).toContainText(/paid spins? \/ \d+ screens/);
    await expect(reproducedWholeRound).toContainText(/total payout/i);
    await expect(page.getByText("This recording is a free-game step")).toHaveCount(0);
    fs.rmSync(path.dirname(projectPath), {recursive: true, force: true});
});

test("Play offers a one-click finish and labels a feature screen's own win", async ({page}) => {
    test.setTimeout(180_000);
    const source = path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json");
    const projectPath = path.join(
        fs.mkdtempSync(path.join(os.tmpdir(), "pokie-play-finish-e2e-")),
        "free-games-scope.json",
    );
    fs.copyFileSync(source, projectPath);

    await page.goto("/#/home/design");
    await openDeveloperTools(page);
    await page.getByLabel("Load from path").fill(projectPath);
    await page.getByRole("button", {name: "Load", exact: true}).first().click();
    const save = page.locator("#blueprint-create-game");
    await expect(save).toBeEnabled({timeout: 60_000});
    await save.click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});

    await page.getByRole("button", {name: "Play", exact: true}).click();
    await expect(page.getByText("Math preview", {exact: true})).toBeVisible();
    await page.getByRole("button", {name: "Start playing"}).click();
    await page.getByRole("button", {name: "Find free games"}).click();

    const finish = page.getByRole("button", {name: "Finish whole round", exact: true});
    await expect(finish).toBeVisible({timeout: 60_000});
    // A scenario search cannot start from the middle of an unsettled feature.
    await expect(page.getByRole("button", {name: "Find any win"})).toBeDisabled();
    await expect(page.getByText("Finish the current paid round before starting a scenario search.")).toBeVisible();
    // Leaving the project is another silent way to lose an unsettled feature.
    await page.getByRole("button", {name: "Close project"}).click();
    const closeDialog = page.getByRole("dialog");
    await expect(closeDialog).toContainText(/in-progress Play round/i);
    await closeDialog.getByRole("button", {name: "Cancel"}).click();
    await expect(finish).toBeVisible();
    // Resetting a session in the middle of a feature must not silently discard the paid round.
    await page.getByRole("button", {name: "Reset Play session"}).click();
    const resetDialog = page.getByRole("dialog");
    await expect(resetDialog).toContainText(/in-progress paid round/i);
    await resetDialog.getByRole("button", {name: "Cancel"}).click();
    await expect(finish).toBeVisible();
    await finish.click();
    await expect(page.getByText(/This paid round is complete:/).first()).toBeVisible({timeout: 60_000});
    // The player card is the last free-spin screen; its own win must not be labelled as the whole
    // round's win when the paid-round total is shown separately above it.
    await expect(page.getByText("Win on this screen", {exact: true}).first()).toBeVisible();
    await expect(page.getByText("Screen win multiplier (× bet)", {exact: true}).first()).toBeVisible();

    fs.rmSync(path.dirname(projectPath), {recursive: true, force: true});
});

test("browser Back during a Play feature is guarded", async ({page}) => {
    test.setTimeout(180_000);
    const source = path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json");
    const projectPath = path.join(
        fs.mkdtempSync(path.join(os.tmpdir(), "pokie-play-history-e2e-")),
        "free-games-scope.json",
    );
    fs.copyFileSync(source, projectPath);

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
    await expect(finish).toBeVisible({timeout: 60_000});

    // First Back moves within the same project (session survives). The next Back leaves the project
    // and must not silently discard the unsettled feature.
    await page.goBack();
    await page.waitForTimeout(1000);
    if (await page.getByRole("dialog").count() === 0) {
        await page.goBack();
        await page.waitForTimeout(1000);
    }
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(/in-progress Play round/i, {timeout: 15_000});
    await dialog.getByRole("button", {name: "Stay"}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 15_000});

    // The explicit Close path already asked about the pending feature. Confirming it must not produce
    // a second navigation-blocker prompt after the server has closed the project.
    await page.getByRole("button", {name: "Close project"}).click();
    const closeDialog = page.getByRole("dialog");
    await expect(closeDialog).toContainText(/in-progress Play round/i);
    await closeDialog.getByRole("button", {name: "Confirm"}).click();
    await expect(page).toHaveURL(/\/home\/projects/, {timeout: 30_000});
    await expect(page.getByRole("dialog")).toHaveCount(0);

    fs.rmSync(path.dirname(projectPath), {recursive: true, force: true});
});

test("PAR import compares exact math for both drafts before applying", async ({page}) => {
    test.setTimeout(360_000);
    const source = path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json");
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-par-import-e2e-"));
    const parPath = path.join(workDir, "scope.par.xlsx");
    execFileSync(process.execPath, [pokieCliEntry(), "par", "export", source, "--out", parPath], {
        cwd: process.cwd(),
        stdio: "pipe",
    });

    await page.goto("/#/home/design");
    await openDeveloperTools(page);
    await page.getByRole("tab", {name: "PAR", exact: true}).click();
    const parPathInput = page.getByRole("textbox", {name: "PAR sheet path"});
    await parPathInput.fill(parPath);
    await expect(parPathInput).toHaveValue(parPath);
    await page.getByRole("button", {name: "Import", exact: true}).click();
    await expect(page.getByText("Imported — not applied yet")).toBeVisible({timeout: 120_000});
    await page.getByRole("button", {name: "Continue to preview the game model"}).click();

    await expect(page.getByText("Exact math comparison", {exact: true})).toBeVisible();
    await page.getByRole("button", {name: "Compare exact RTP"}).click();
    const table = page.getByRole("table", {name: "PAR import exact math comparison"});
    await expect(table).toBeVisible({timeout: 240_000});
    await expect(table.getByRole("row", {name: /Paid-spin RTP/})).toContainText("%");
    await expect(table.getByRole("row", {name: /Total RTP \(paid \+ free games\)/})).toContainText("%");
    await expect(table.getByRole("row", {name: /Free-games RTP/})).toContainText("%");
    await expect(table.getByRole("row", {name: /Hit frequency/})).toContainText("%");
    await expect(table.getByRole("row", {name: /Outcomes/})).toContainText(",");
    fs.rmSync(workDir, {recursive: true, force: true});
});

test("PAR import never presents an invalid definition comparison as a clean match", async ({page}) => {
    test.setTimeout(240_000);
    const source = path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json");
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-par-same-e2e-"));
    const parPath = path.join(workDir, "same.par.xlsx");
    execFileSync(process.execPath, [pokieCliEntry(), "par", "export", source, "--out", parPath], {
        cwd: process.cwd(),
        stdio: "pipe",
    });

    await page.goto("/#/home/design");
    await openDeveloperTools(page);
    await page.getByLabel("Load from path").fill(source);
    await page.getByRole("button", {name: "Load", exact: true}).first().click();
    // Loading a design wholesale remounts the editor (including the PAR import panel), so wait for the
    // loaded design's own Save control before typing a path this remount would otherwise clear.
    const save = page.locator("#blueprint-create-game");
    await expect(save).toBeEnabled({timeout: 60_000});
    await openDeveloperTools(page);
    await page.getByRole("tab", {name: "PAR", exact: true}).click();
    const parPathInput = page.getByRole("textbox", {name: "PAR sheet path"});
    await expect(parPathInput).toBeVisible({timeout: 60_000});
    await parPathInput.fill(parPath);
    await expect(parPathInput).toHaveValue(parPath);
    await page.getByRole("button", {name: "Import", exact: true}).click();
    await expect(page.getByText("Imported — not applied yet")).toBeVisible({timeout: 120_000});
    await page.getByRole("button", {name: "Continue to preview the game model"}).click();

    // The fixture's uncapped free games make the optional termination proof fail even though the
    // editable mathematical fields match. Say so instead of presenting the comparison as clean.
    await expect(page.getByText(/Definition comparison: invalid/)).toBeVisible({timeout: 60_000});
    await expect(page.getByText(/At least one compared definition failed validation/)).toBeVisible();
    fs.rmSync(workDir, {recursive: true, force: true});
});

test("a featureless design reports exact RTP without uncapped free games", async ({page, browser, request}) => {
    test.setTimeout(240_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("scope-no-features-e2e");
    await page.getByLabel("Game name").fill("Scope No Features E2E");
    const create = page.getByRole("button", {name: "Create", exact: true});
    await expect(create).toBeEnabled({timeout: 60_000});
    await create.click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});

    const compute = page.getByRole("button", {name: "Save exact outcome table"});
    await expect(compute).toBeVisible({timeout: 60_000});
    await compute.click();
    await expect(page.locator('[data-pokie-exact-scope="whole-round"]')).toBeVisible({timeout: 120_000});
    await expect(page.getByText("Exact RTP — all payouts", {exact: true})).toBeVisible();
    await expect(page.getByText("RTP summary", {exact: true})).toBeVisible();
    await expect(page.locator('[data-pokie-exact-scope-note="whole-round"]')).toContainText(/includes every configured payout/i);
    await expect(page.getByText("Uncapped free games", {exact: true})).toHaveCount(0);
    await expect(page.locator("[data-pokie-overview-uncapped-note]")).toHaveCount(0);

    // The author's own portfolio bands are optional, local, and must actually label the same number.
    await page.getByRole("button", {name: "Set portfolio bands"}).click();
    await page.getByLabel("Low is below").fill("2");
    await page.getByLabel("Medium is up to").fill("5");
    await page.getByRole("button", {name: "Save bands"}).click();
    await expect(page.locator('[data-pokie-volatility-band="medium"]').first()).toBeVisible();
    const projectUrl = page.url();

    // A fresh browser context has no localStorage. The bands must come back from Studio's
    // machine-local preferences, not silently disappear with the old tab.
    const freshContext = await browser.newContext();
    const freshPage = await freshContext.newPage();
    await freshPage.goto(projectUrl);
    await expect(freshPage.getByText(/Portfolio volatility bands: Low < 2\.00 · Medium 2\.00–5\.00 · High > 5\.00/)).toBeVisible({timeout: 60_000});
    await freshContext.close();
    await request.delete("/api/studio/preferences/volatility-bands");
});

test("a saved game design can be duplicated from Projects with a fresh identity", async ({page}) => {
    test.setTimeout(240_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("duplicate-source-e2e");
    await page.getByLabel("Game name").fill("Duplicate Source E2E");
    const create = page.getByRole("button", {name: "Create", exact: true});
    await expect(create).toBeEnabled({timeout: 60_000});
    await create.click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});

    await page.goto("/#/home/projects");
    const sourceRow = page.locator(".project-registry-entry").filter({
        has: page.getByRole("button", {name: "Duplicate Source E2E", exact: true}),
    });
    await expect(sourceRow).toBeVisible({timeout: 60_000});
    await sourceRow.getByRole("button", {name: "Duplicate", exact: true}).click();
    await expect(page.getByText(/Created "Duplicate Source E2E copy" as a new game design/)).toBeVisible({
        timeout: 60_000,
    });

    const copyRow = page.locator(".project-registry-entry").filter({
        has: page.getByRole("button", {name: "Duplicate Source E2E copy", exact: true}),
    });
    await expect(copyRow).toBeVisible();
    await copyRow.getByRole("button", {name: "Open", exact: true}).click();
    await expect(page.getByRole("heading", {name: "Duplicate Source E2E copy"})).toBeVisible({timeout: 90_000});
    await expect(page).toHaveURL(/duplicate-source-e2e-copy/);
    await expect(page).toHaveURL(/\/overview$/);

    // A saved design opens the full editor inside its project shell. The source path and PAR tools
    // stay available without bouncing back to Home.
    await page.getByRole("button", {name: "Game design", exact: true}).click();
    const projectPath = page.locator("[data-pokie-project-path]");
    await expect(projectPath).toBeVisible({timeout: 90_000});
    await expect(projectPath).toContainText(/blueprint\.json$/);
    await expect(projectPath.getByRole("button", {name: "Copy path"})).toBeVisible();
    await expect(page.getByText("Draft · not saved", {exact: true})).toHaveCount(0);
    await expect(page.getByText(/This is a new design draft, not the last saved project/)).toHaveCount(0);
    await expect(page.locator("#blueprint-create-game")).toHaveAttribute("data-pokie-validation-state", "ok", {timeout: 60_000});
    await openDeveloperTools(page);
    await page.getByRole("tab", {name: "PAR", exact: true}).click();
    await expect(page.getByText("PAR Sheet Import", {exact: true})).toBeVisible({timeout: 30_000});
});

test("duplicating a saved design carries its imported symbol artwork", async ({request}) => {
    test.setTimeout(120_000);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-duplicate-artwork-"));
    const source = path.join(dir, "source.blueprint.json");
    const artworkPath = path.join(dir, "assets", "symbols", "ace.png");
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    fs.mkdirSync(path.dirname(artworkPath), {recursive: true});
    const blueprint = JSON.parse(fs.readFileSync(path.join(process.cwd(), "tests/e2e/fixtures/free-games-scope.json"), "utf8")) as Record<string, unknown>;
    blueprint.info = {...(blueprint.info as Record<string, unknown>), id: "duplicate-artwork-e2e", name: "Duplicate Artwork E2E"};
    blueprint.symbolArtwork = {A: "assets/symbols/ace.png"};
    fs.writeFileSync(source, JSON.stringify(blueprint));
    fs.writeFileSync(artworkPath, png);
    let duplicatePath: string | undefined;
    try {
        expect((await request.post("/api/home/projects/registry/register", {data: {location: source}})).ok()).toBe(true);
        const response = await request.post("/api/home/projects/registry/duplicate", {data: {location: source}});
        expect(response.status()).toBe(201);
        const result = await response.json() as {path?: string};
        if (result.path === undefined) throw new Error("Duplicate did not return its managed path.");
        duplicatePath = result.path;

        // The copy must carry the published PNG beside its JSON, not merely retain a dangling reference.
        expect(fs.readFileSync(path.join(path.dirname(duplicatePath), "assets", "symbols", "ace.png"))).toEqual(png);
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: duplicatePath}})).ok()).toBe(true);
        const image = await request.get(`/api/project/symbol-artwork?path=${encodeURIComponent("assets/symbols/ace.png")}`);
        expect(image.status()).toBe(200);
        expect((await image.body()).subarray(0, 8)).toEqual(png.subarray(0, 8));
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: source}}).catch(() => undefined);
        if (duplicatePath !== undefined) {
            await request.post("/api/home/projects/registry/remove", {data: {location: duplicatePath}}).catch(() => undefined);
            fs.rmSync(path.dirname(duplicatePath), {recursive: true, force: true});
        }
        fs.rmSync(dir, {recursive: true, force: true});
    }
});

test("Play describes its math preview without promising a stakeholder demo", async ({page}) => {
    test.setTimeout(240_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("play-copy-e2e");
    await page.getByLabel("Game name").fill("Play Copy E2E");
    const create = page.getByRole("button", {name: "Create", exact: true});
    await expect(create).toBeEnabled({timeout: 60_000});
    await create.click();
    await expect(page.getByRole("button", {name: "Play", exact: true})).toBeVisible({timeout: 90_000});
    await page.getByRole("button", {name: "Play", exact: true}).click();
    await expect(page.getByText(/not for a stakeholder presentation/)).toBeVisible({timeout: 60_000});
    await expect(page.getByText("Use a built game, not this screen")).toHaveCount(0);
});

test("an interrupted simulation is human-readable and can be dismissed", async ({page}) => {
    test.setTimeout(240_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByLabel("Game id").fill("recovery-copy-e2e");
    await page.getByLabel("Game name").fill("Recovery Copy E2E");
    const create = page.getByRole("button", {name: "Create", exact: true});
    await expect(create).toBeEnabled({timeout: 60_000});
    await create.click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});

    const match = (/#\/project\/([^/]+)\//).exec(page.url());
    expect(match).not.toBeNull();
    const projectRoot = decodeURIComponent(match![1]);
    const id = `recovery-e2e-${Date.now()}`;
    const jobsDirectory = path.join(process.env.POKIE_E2E_HOME ?? path.join(os.homedir(), ".pokie-e2e-home"), ".config", "pokie", "studio-jobs");
    fs.mkdirSync(jobsDirectory, {recursive: true});
    fs.writeFileSync(path.join(jobsDirectory, `${id}.json`), JSON.stringify({
        id,
        projectId: projectRoot,
        operation: "simulation",
        request: {rounds: 100000, seed: "recovery-copy-e2e", workers: 1},
        conflictKey: `simulation:${projectRoot}`,
        status: "recovery-required",
        createdAt: Date.now(),
        recoveryOnRestart: {
            action: "retry",
            reason: "Studio shutdown could not confirm executor cleanup. Inspect the captured destination and saved files, then restart Studio before retrying.",
        },
        recovery: {
            action: "retry",
            reason: "Studio shutdown could not confirm executor cleanup. Inspect the captured destination and saved files, then restart Studio before retrying.",
        },
        error: "Studio shutdown could not confirm executor cleanup. Inspect the captured destination and saved files, then restart Studio before retrying.",
    }));

    await page.goto(`${page.url().replace(/\/overview$/, "/simulation")}`);
    await expect(page.getByText("Studio closed before it could confirm this run had finished", {exact: false})).toBeVisible({timeout: 30_000});
    // The raw server wording stays available under "Technical detail", but it must not be the visible explanation.
    await expect(page.locator("[data-job-technical-detail]").first()).toBeHidden();
    const dismiss = page.getByRole("button", {name: "Dismiss", exact: true}).first();
    await expect(dismiss).toBeVisible();
    await dismiss.click();
    await expect(page.getByText("Running simulation · Interrupted", {exact: true})).toHaveCount(0, {timeout: 15_000});
    expect(fs.existsSync(path.join(jobsDirectory, `${id}.json`))).toBe(false);
});
