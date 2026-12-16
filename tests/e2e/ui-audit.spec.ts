import {expect, test, type Page} from "@playwright/test";
import path from "node:path";

async function chooseDifferentStart(page: Page) {
    await page.getByRole("button", {name: "Back to starts"}).click();
}

async function createStarterProject(page: Page, prefix: string): Promise<string> {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    const id = `${prefix}-${Date.now()}`;
    await page.getByLabel("Game id").fill(id);
    await page.getByLabel("Game name").fill("UI Audit");
    await page.getByRole("button", {name: "Create"}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    return id;
}

async function openProjectTab(page: Page, name: string): Promise<void> {
    const toggle = page.getByRole("button", {name: "Toggle navigation"});
    if (await toggle.isVisible().catch(() => false)) {
        await toggle.click();
    }
    await page.locator("#studio-navigation-panel").getByRole("button", {name, exact: true}).click();
}

function contrastRatio(foreground: string, background: string): number {
    const luminance = (color: string): number => {
        const match = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(color);
        if (match === null) throw new Error(`Unsupported CSS colour: ${color}`);
        const [r, g, b] = match.slice(1).map((part) => Number(part) / 255).map((part) =>
            part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4,
        );
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const first = luminance(foreground);
    const second = luminance(background);
    return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

test("a built package keeps extraction evidence collapsed and the game design readable", async ({page}) => {
    test.setTimeout(300_000);
    await createStarterProject(page, "audit-package");
    await openProjectTab(page, "Build/Export");
    await page.getByRole("button", {name: "Show Technical outputs details"}).click();
    const card = page.locator(".studio-output-choice", {hasText: "TypeScript Game Package"}).first();
    await expect(card).toBeVisible({timeout: 60_000});
    const build = card.locator("#artifact-build-tsPackage");
    if (!(await build.isVisible().catch(() => false))) {
        await card.getByRole("button", {name: /Configure/}).click();
    }
    await expect(build).toBeEnabled({timeout: 90_000});
    await build.click();
    await expect(card.getByText("Build completed", {exact: true})).toBeVisible({timeout: 180_000});
    await card.getByRole("button", {name: "Open as Project"}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 90_000});
    await expect.poll(() => decodeURIComponent(page.url())).toContain("/tsPackage");
    await openProjectTab(page, "Game design");

    const evidence = page.locator('[aria-label="Package extraction evidence"]');
    await expect(evidence).toBeVisible({timeout: 60_000});
    await expect(evidence).toContainText("Package model: complete · generated");
    const disclosure = evidence.getByRole("button", {name: /package extraction evidence/});
    await expect(disclosure).toHaveAttribute("aria-expanded", "false");
    await expect(evidence.getByText(/public model descriptor/).first()).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(3000);
});

test("clickable controls use a hand cursor across Home and Design", async ({page}) => {
    await page.goto("/#/home/design");
    const start = page.getByRole("button", {name: "Select Classic Slot"});
    await expect(start).toHaveCSS("cursor", "pointer");
    await start.click();

    await expect(page.locator("#blueprint-create-game")).toHaveCSS("cursor", "pointer");
    await expect(page.locator("[data-pokie-basics-random]")).toHaveCSS("cursor", "pointer");
    await expect(page.getByRole("tab", {name: /^Layout/})).toHaveCSS("cursor", "pointer");

    await page.getByRole("tab", {name: /^Reels/}).click();
    await expect(page.locator(".studio-reel-source-option").first()).toHaveCSS("cursor", "pointer");

    await page.getByRole("tab", {name: /^Layout/}).click();
    await expect(page.locator(".studio-payline-card").first().getByRole("button", {name: "Set payline 1 reel 1 to row 1"})).toHaveCSS("cursor", "pointer");
});

test("mobile project paths keep their differentiating tail and every control is touch-sized", async ({page}) => {
    test.setTimeout(240_000);
    await page.setViewportSize({width: 390, height: 844});
    await createStarterProject(page, "audit-path");
    await expect(page.getByRole("heading", {name: "Project details"})).toBeVisible();
    const path = page.locator(".studio-path-tail").first();
    await expect(path).toContainText("…/");
    await expect(path).toHaveAttribute("title", /blueprint\.json$/);

    const buttons = await page.evaluate(() =>
        [...document.querySelectorAll(".studio-page button")]
            .filter((element) => element.getBoundingClientRect().height > 0)
            .map((element) => ({label: element.textContent?.trim().slice(0, 40), height: element.getBoundingClientRect().height})),
    );
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.every((button) => button.height >= 44)).toBe(true);

    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await chooseDifferentStart(page);
    await expect(page.getByText("Choose a starting point", {exact: true})).toBeVisible();
    const startButtons = page.locator(".studio-start-option");
    expect(await startButtons.count()).toBeGreaterThan(0);
    const heights = await startButtons.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height));
    expect(heights.every((height) => height >= 44)).toBe(true);

    await page.goto("/#/home/projects");
    await expect(page.getByRole("heading", {name: "Projects", exact: true})).toBeVisible();
    const row = page.locator(".project-registry-entry").first();
    await expect(row.locator(".project-registry-location")).toContainText("…/");
    await expect(row.getByRole("button", {name: "Copy path"})).toBeVisible();
    await expect(row.getByText(/Game design|Playable game|Game export/, {exact: false}).first()).toBeVisible();
    const actions = await row.evaluate((element) => {
        const open = [...element.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Open");
        const more = [...element.querySelectorAll("button")].find((button) => button.getAttribute("aria-label")?.startsWith("More actions for"));
        return {
            open: open?.getBoundingClientRect().toJSON() ?? null,
            more: more?.getBoundingClientRect().toJSON() ?? null,
        };
    });
    if (actions.open !== null && actions.more !== null) {
        const separated = actions.more.x >= actions.open.x + actions.open.width + 8
            || actions.more.y >= actions.open.y + actions.open.height + 8
            || actions.open.x >= actions.more.x + actions.more.width + 8
            || actions.open.y >= actions.more.y + actions.more.height + 8;
        expect(separated).toBe(true);
        expect(actions.open.height).toBeGreaterThanOrEqual(44);
        expect(actions.more.height).toBeGreaterThanOrEqual(44);
    }
});

test("Play announces the round result beside the grid and Simulation names its current step", async ({page}) => {
    test.setTimeout(240_000);
    await createStarterProject(page, "audit-outcome");
    await openProjectTab(page, "Play");
    await page.getByRole("button", {name: "Start playing"}).click();
    await expect(page.locator(".player-bet-option").first()).toBeVisible({timeout: 60_000});
    const betStyles = await page.evaluate(() => {
        const options = [...document.querySelectorAll(".player-bet-option")];
        const selected = options.find((option) => option.classList.contains("player-bet-option-selected"));
        const other = options.find((option) => !option.classList.contains("player-bet-option-selected"));
        return {
            selectedBackground: selected === undefined ? "" : getComputedStyle(selected).backgroundColor,
            otherBackground: other === undefined ? "" : getComputedStyle(other).backgroundColor,
        };
    });
    expect(betStyles.selectedBackground).not.toBe("rgb(248, 249, 250)");
    expect(betStyles.selectedBackground).not.toBe(betStyles.otherBackground);
    await page.getByRole("button", {name: "Spin", exact: true}).click();
    const banner = page.locator("[data-pokie-round-outcome]");
    await expect(banner).toBeVisible({timeout: 60_000});
    await expect(banner).toContainText(/Win|No win/);
    const position = await page.evaluate(() => {
        const outcome = document.querySelector("[data-pokie-round-outcome]");
        const overview = document.querySelector(".player-round-overview");
        return {
            bannerTop: outcome?.getBoundingClientRect().top ?? 0,
            gridBottom: overview?.getBoundingClientRect().bottom ?? 0,
            bannerFont: outcome === null ? 0 : Number.parseFloat(getComputedStyle(outcome.querySelector(".studio-round-outcome-value")).fontSize),
        };
    });
    expect(position.bannerTop).toBeGreaterThanOrEqual(position.gridBottom);
    expect(position.bannerFont).toBeGreaterThanOrEqual(22);

    await openProjectTab(page, "Simulation");
    await expect(page.locator("[data-pokie-step-caption]")).toContainText("Step 1 of 4 · Configure");
    const activeStep = await page.evaluate(() => {
        const step = document.querySelector('.studio-simulation-stepper .mantine-Stepper-step[aria-current="step"]');
        return step === null ? null : {
            borderBottom: getComputedStyle(step).borderBottomWidth,
            background: getComputedStyle(step).backgroundColor,
        };
    });
    expect(activeStep).not.toBeNull();
    expect(activeStep!.borderBottom).toBe("2px");
    expect(activeStep!.background).toBe("rgba(0, 0, 0, 0)");
});

test("Home leads with its task heading and documentation stays in the Studio palette", async ({page}) => {
    await page.goto("/#/home/design");
    const heading = page.getByRole("heading", {name: "Design Your Game"});
    await expect(heading).toBeVisible();
    const headingBox = await heading.boundingBox();
    const introBox = await page.getByText("Choose a starting point", {exact: true}).boundingBox();
    expect(headingBox).not.toBeNull();
    expect(introBox).not.toBeNull();
    expect(headingBox!.y).toBeLessThan(introBox!.y);

    await page.goto("/#/docs/README");
    const contentLink = page.locator(".docs-content a").first();
    await expect(contentLink).toBeVisible();
    expect(await contentLink.evaluate((element) => getComputedStyle(element).color)).toBe("rgb(139, 50, 20)");

    const sections = page.getByRole("navigation", {name: "Documentation sections"});
    await expect(sections.getByRole("link", {name: "External connector SDK"})).toHaveCount(1);
    await expect(sections.getByRole("link", {name: "WASM compatibility boundary"})).toHaveCount(1);
    await expect(sections.getByRole("link", {name: "Stake Engine export"})).toHaveCount(1);

    await page.getByLabel("Search documentation").fill("WASM");
    await expect(sections.getByRole("link", {name: "WASM compatibility boundary"})).toBeVisible();
    await expect(sections.getByRole("link", {name: "POKIE documentation"})).toHaveCount(0);

    await page.setViewportSize({width: 390, height: 844});
    await page.goto("/#/docs/README");
    await expect(page.locator(".studio-app-breadcrumbs")).toContainText("POKIE documentation");
    await page.emulateMedia({colorScheme: "dark"});
    await expect.poll(() => contentLink.evaluate((element) => getComputedStyle(element).color)).toBe("rgb(240, 191, 164)");
});

test("desktop project layout fills the card and keeps form controls in one grid", async ({page}) => {
    test.setTimeout(240_000);
    await createStarterProject(page, "audit-layout");

    const headingTags = await page.locator("h1,h2,h3").evaluateAll((elements) =>
        elements.map((element) => element.tagName),
    );
    expect(headingTags[0]).toBe("H1");
    expect(headingTags[1]).toBe("H2");

    await page.getByRole("button", {name: "Save exact outcome table"}).click();
    await expect(page.getByText("At a glance", {exact: true})).toBeVisible({timeout: 120_000});
    const exact = await page.evaluate(() => {
        const section = [...document.querySelectorAll(".studio-section")].find((element) =>
            element.textContent?.includes("Exact math for this saved design"),
        );
        if (section === undefined) throw new Error("Exact math section not found");
        const key = section.querySelector(".studio-key-numbers");
        const disclosures = [...section.querySelectorAll(".studio-exact-disclosure > .mantine-Text-root > .mantine-Anchor-root")];
        return {
            keyWidth: key?.getBoundingClientRect().width ?? 0,
            nestedFrames: key?.querySelectorAll(".mantine-Paper-root").length ?? 0,
            disclosureWidths: disclosures.map((element) => element.getBoundingClientRect().width),
            disclosureAlignments: disclosures.map((element) => getComputedStyle(element).textAlign),
        };
    });
    expect(exact.keyWidth).toBeGreaterThan(900);
    expect(exact.nestedFrames).toBe(0);
    expect(exact.disclosureWidths.length).toBeGreaterThan(0);
    expect(Math.min(...exact.disclosureWidths)).toBeGreaterThan(900);
    expect(exact.disclosureAlignments.every((alignment) => alignment === "start")).toBe(true);

    const closeProject = await page.getByRole("button", {name: "Close project"}).boundingBox();
    const projectLocation = await page.getByRole("button", {name: /Show project location/}).boundingBox();
    expect(closeProject).not.toBeNull();
    expect(projectLocation).not.toBeNull();
    expect(Math.abs(closeProject!.x - projectLocation!.x)).toBeLessThan(2);
    await expect(page.getByText("Project work", {exact: true})).toHaveCount(0);

    await openProjectTab(page, "Play");
    await expect(page.locator(".studio-narrow-section .studio-section:visible").first()).toBeVisible();
    const play = await page.evaluate(() => ({
        cardWidth: document.querySelector(".studio-narrow-section .studio-section")?.getBoundingClientRect().width ?? 0,
        creditsWidth: document.querySelector('[data-pokie-starting-credits="true"]')?.getBoundingClientRect().width ?? 0,
    }));
    expect(play.cardWidth).toBeLessThan(900);
    expect(play.creditsWidth).toBeGreaterThan(400);

    await openProjectTab(page, "Simulation");
    await expect(page.locator(".studio-simulation-form")).toBeVisible({timeout: 30_000});
    const simulation = await page.evaluate(() => {
        const form = document.querySelector(".studio-simulation-form");
        if (form === null) throw new Error("Simulation form not found");
        const children = [...form.children].map((element) => element.getBoundingClientRect());
        const labels = [...form.querySelectorAll(".mantine-InputWrapper-label")].map((element) => element.getBoundingClientRect());
        const inputs = [...form.querySelectorAll("input")].map((element) => element.getBoundingClientRect());
        return {
            widths: children.map((rect) => rect.width),
            labelTops: labels.map((rect) => rect.top),
            inputTops: inputs.map((rect) => rect.top),
        };
    });
    expect(simulation.widths).toHaveLength(4);
    expect(simulation.widths[0]).toBeLessThan(300);
    expect(simulation.widths[2]).toBeLessThan(300);
    expect(Math.max(...simulation.labelTops) - Math.min(...simulation.labelTops)).toBeLessThan(2);
    expect(Math.max(...simulation.inputTops) - Math.min(...simulation.inputTops)).toBeLessThan(2);

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1440);
});

test("build status settles once and the primary action becomes Rebuild", async ({page}) => {
    test.setTimeout(240_000);
    await createStarterProject(page, "audit-build");
    await openProjectTab(page, "Build/Export");

    const card = page.locator(".studio-output-choice", {hasText: "PAR sheet (.xlsx)"}).first();
    await expect(card).toBeVisible({timeout: 60_000});
    const build = card.getByRole("button", {name: "Build PAR sheet"});
    if (!(await build.isVisible())) {
        await card.getByRole("button", {name: "Configure", exact: true}).click();
    }
    await expect(build).toBeEnabled({timeout: 60_000});
    await expect(card.getByText("Ready", {exact: true})).toBeVisible();
    await expect(page.getByText("Ready to build", {exact: true})).toHaveCount(0);
    await expect(page.getByRole("button", {name: /Checking/})).toHaveCount(0);

    await build.click();
    await expect(card.getByRole("button", {name: "Rebuild PAR sheet"})).toBeVisible({timeout: 180_000});
    await expect(card.getByText("Built", {exact: true}).first()).toBeVisible();
    await expect(page.getByText("Ready to build", {exact: true})).toHaveCount(0);
    await expect(card.getByRole("button", {name: "Open as Project"})).toBeVisible();
    await expect(card.getByRole("button", {name: "Add to Projects"})).toBeVisible();
    await expect(page.getByText(/keeps it in Your projects without leaving this page/)).toBeVisible();

    await openProjectTab(page, "Overview");
    await expect(page.getByText("Overview ready", {exact: true})).toHaveCount(0);
});

test("mobile project surfaces fill the column and use touch-sized targets", async ({page}) => {
    test.setTimeout(240_000);
    await page.setViewportSize({width: 390, height: 844});
    await page.goto("/#/home/design");
    await expect(page.getByRole("heading", {name: "Design Your Game"})).toBeVisible();
    const home = await page.evaluate(() => {
        const heading = document.querySelector("h1");
        const developerTools = [...document.querySelectorAll("button")].find((element) =>
            element.textContent?.trim() === "Developer tools",
        );
        const footerLink = [...document.querySelectorAll(".studio-home-footer a")].find((element) =>
            /Glossary/.test(element.textContent ?? ""),
        );
        return {
            scrollWidth: document.documentElement.scrollWidth,
            h1Top: heading?.getBoundingClientRect().top ?? 0,
            developerToolsHeight: developerTools?.getBoundingClientRect().height ?? 0,
            footerHeight: footerLink?.getBoundingClientRect().height ?? 0,
        };
    });
    expect(home.scrollWidth).toBe(390);
    expect(home.h1Top).toBeLessThan(120);
    expect(home.developerToolsHeight).toBeGreaterThanOrEqual(44);
    expect(home.footerHeight).toBeGreaterThanOrEqual(44);

    await createStarterProject(page, "audit-mobile");

    await openProjectTab(page, "Simulation");
    await expect(page.locator(".studio-simulation-stepper .mantine-Stepper-step")).toHaveCount(4);
    const stepper = await page.evaluate(() => {
        const steps = [...document.querySelectorAll(".studio-simulation-stepper .mantine-Stepper-step")];
        const form = document.querySelector(".studio-simulation-form");
        return {
            steps: steps.map((element) => element.getBoundingClientRect().toJSON()),
            formWidths: form === null ? [] : [...form.children].map((element) => element.getBoundingClientRect().width),
        };
    });
    expect(stepper.steps).toHaveLength(4);
    expect(new Set(stepper.steps.map((step) => Math.round(step.x))).size).toBe(2);
    expect(new Set(stepper.steps.map((step) => Math.round(step.y))).size).toBe(2);
    expect(stepper.formWidths.slice(0, -1).every((width) => width >= 340)).toBe(true);

    await openProjectTab(page, "Replay");
    await expect(page.locator(".studio-replay-source .mantine-SegmentedControl-control")).toHaveCount(4);
    const replay = await page.evaluate(() =>
        [...document.querySelectorAll(".studio-replay-source .mantine-SegmentedControl-control")]
            .filter((element) => element.getBoundingClientRect().height > 0)
            .map((element) => element.getBoundingClientRect().toJSON()),
    );
    expect(replay).toHaveLength(4);
    expect(new Set(replay.map((control) => Math.round(control.x))).size).toBe(2);
    expect(new Set(replay.map((control) => Math.round(control.y))).size).toBe(2);
    expect(replay.every((control) => control.height >= 44)).toBe(true);

    await page.goto("/#/home/projects");
    await expect(page.getByRole("heading", {name: "Projects", exact: true})).toBeVisible();
    const projects = await page.evaluate(() => {
        const fields = [...document.querySelectorAll(".studio-filter-field")].map((element) =>
            element.getBoundingClientRect().width,
        );
        return {
            fields,
            scrollWidth: document.documentElement.scrollWidth,
        };
    });
    expect(Math.min(...projects.fields)).toBeGreaterThanOrEqual(300);
    await expect.poll(() => page.locator(".project-registry-date").first().textContent())
        .toMatch(/\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}/);
    await expect.poll(() => page.locator(".project-registry-selection").first().getAttribute("data-label"))
        .toBe("Select project");
    expect(projects.scrollWidth).toBe(390);
});

test("dark theme keeps status and primary actions readable", async ({page}) => {
    await page.emulateMedia({colorScheme: "dark"});
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await expect(page.getByText("Draft is ready to save", {exact: true})).toBeVisible({timeout: 120_000});

    const dark = await page.evaluate(() => {
        const strip = document.querySelector(".studio-readiness");
        const badge = document.querySelector('[data-pokie-readiness-state="ready"] .mantine-Badge-root');
        const save = document.getElementById("blueprint-create-game");
        const nav = document.querySelector("#studio-navigation-panel [data-active]");
        const background = (element: Element | null | undefined): string => element === null || element === undefined ? "" : getComputedStyle(element).backgroundColor;
        return {
            stripBackground: background(strip),
            stripBorder: strip === null ? "" : getComputedStyle(strip).borderTopColor,
            badgeBackground: background(badge),
            badgeColor: badge === null ? "" : getComputedStyle(badge).color,
            saveBackground: background(save),
            saveColor: save === null ? "" : getComputedStyle(save).color,
            navBackground: background(nav),
        };
    });
    expect(dark.stripBackground).toBe("rgba(0, 0, 0, 0)");
    expect(dark.stripBorder).not.toBe("rgba(0, 0, 0, 0)");
    expect(contrastRatio(dark.badgeColor, dark.badgeBackground)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(dark.saveColor, dark.saveBackground)).toBeGreaterThanOrEqual(4.5);
    expect(dark.navBackground).not.toBe("rgb(220, 118, 83)");
});

test("played rounds read as selectable cards instead of copper prose", async ({page}) => {
    test.setTimeout(240_000);
    await createStarterProject(page, "audit-replay-row");
    await openProjectTab(page, "Play");
    await page.getByRole("button", {name: "Start playing"}).click();
    await page.getByRole("button", {name: "Spin", exact: true}).click();
    await expect(page.getByText(/This paid round is complete/).first()).toBeVisible({timeout: 60_000});

    await openProjectTab(page, "Replay");
    await page.locator(".studio-replay-source .mantine-SegmentedControl-label").filter({hasText: "Played rounds"}).click();
    const row = page.locator(".studio-replay-row").first();
    await expect(row).toBeVisible({timeout: 60_000});
    const rowStyle = await row.evaluate((element) => ({
        border: getComputedStyle(element).borderBottomColor,
        borderWidth: getComputedStyle(element).borderBottomWidth,
        background: getComputedStyle(element).backgroundColor,
        arrow: getComputedStyle(element, "::after").content,
    }));
    expect(rowStyle.borderWidth).toBe("1px");
    expect(rowStyle.border).not.toBe("rgba(0, 0, 0, 0)");
    expect(rowStyle.background).toBe("rgba(0, 0, 0, 0)");
    expect(rowStyle.arrow).not.toBe("none");
    await expect(page.getByRole("button", {name: "Refresh played rounds"})).toBeVisible();
    await expect(page.getByRole("button", {name: "Refresh", exact: true})).toHaveCount(0);
});

test("field errors own their tab and never leave a green readiness claim", async ({page}) => {
    test.setTimeout(120_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await page.getByRole("tab", {name: /Bets/}).click();
    const bet = page.getByRole("textbox", {name: "Bet 1", exact: true});
    await bet.fill("abc");
    await bet.blur();

    await page.waitForFunction(() => {
        const state = document.querySelector("[data-pokie-validation-state]")?.getAttribute("data-pokie-validation-state");
        return state !== undefined && !["idle", "loading", "stale"].includes(state);
    }, null, {timeout: 30_000});
    const banner = page.locator('[data-pokie-field-issues="true"]');
    await expect(banner).toContainText("Bets:");
    await expect(banner).toContainText("Enter a number.");
    await expect(page.getByRole("tab", {name: "Bets 1 error"})).toBeVisible();
    await expect(page.getByText("Draft is ready to save", {exact: true})).toHaveCount(0);
    await expect(page.locator("[data-pokie-readiness-checklist]")).toContainText(/Blocked by .*Bets/);
    const create = page.getByRole("button", {name: "Create"});
    await expect(create).toBeEnabled();
    await create.click();
    await expect(page.getByRole("tab", {name: "Bets 1 error"})).toBeVisible();

    await page.getByRole("tab", {name: /Game basics/}).click();
    await expect(page.getByRole("tab", {name: /Game basics/})).toHaveAttribute("aria-selected", "true");
    await banner.getByRole("button", {name: "Bets:"}).click();
    await expect(page.getByRole("tab", {name: "Bets 1 error"})).toHaveAttribute("aria-selected", "true");
});

test("outcome table modes become readable cards and the project keeps its identity", async ({page, request}) => {
    test.setTimeout(120_000);
    const dir = path.join(process.cwd(), "tests/e2e/fixtures/outcomelibrary");
    await page.setViewportSize({width: 390, height: 844});
    try {
        await page.goto("/#/home/projects");
        await page.getByLabel("Game location").fill(dir);
        await page.getByRole("button", {name: "Check game"}).click();
        await expect(page.getByText(/Found an Outcome table at/)).toBeVisible({timeout: 30_000});
        const add = page.getByRole("button", {name: "Add to projects"});
        if (await add.isVisible().catch(() => false)) {
            await add.click();
            await expect(page.getByText(/Added .* to Your projects/)).toBeVisible({timeout: 30_000});
        }
        expect((await request.post("/api/home/projects/open", {data: {projectRoot: dir, confirmActiveJobs: true}})).ok()).toBe(true);
        await page.goto(`/#/project/${encodeURIComponent(dir)}/overview`);
        await expect(page.getByText("Outcome Source", {exact: true})).toBeVisible({timeout: 60_000});
        await expect(page.locator("[data-pokie-outcome-source-location]")).toContainText("outcomelibrary");
        await expect(page.locator(".studio-outcome-mode-cards")).toBeVisible();
        await expect(page.locator(".studio-outcome-mode-table")).toBeHidden();
        await expect(page.locator(".studio-outcome-mode-card")).toContainText("56.48%");
        await expect(page.locator(".studio-outcome-mode-card")).toContainText("Volatility (σ)");
        const outcomeOrder = await page.evaluate(() => {
            const cards = document.querySelector(".studio-outcome-mode-cards")?.getBoundingClientRect().top ?? 0;
            const status = document.querySelector("[data-pokie-outcome-snapshot-status]")?.getBoundingClientRect().top ?? 0;
            return {cards, status};
        });
        expect(outcomeOrder.status).toBeGreaterThan(outcomeOrder.cards);
        await expect(page.getByText("Reader limitations", {exact: true})).toHaveCount(0);
        await expect(page.getByRole("button", {name: "Game design", exact: true})).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

        await page.setViewportSize({width: 1440, height: 1000});
        await expect(page.locator(".studio-outcome-mode-table")).toBeVisible();
        await expect(page.locator(".studio-outcome-mode-cards")).toBeHidden();
        await expect(page.getByRole("columnheader", {name: "Actions"})).toBeVisible();
    } finally {
        await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
        await request.post("/api/home/projects/registry/remove", {data: {location: dir}}).catch(() => undefined);
    }
});

test("replay rows align their fields and the spin result leads the inspection metadata", async ({page}) => {
    test.setTimeout(240_000);
    await createStarterProject(page, "audit-replay-pass");
    await openProjectTab(page, "Play");
    await page.getByRole("button", {name: "Start playing"}).click();
    await page.getByRole("button", {name: "Spin", exact: true}).click();
    await expect(page.getByText(/This paid round is complete/).first()).toBeVisible({timeout: 60_000});

    await openProjectTab(page, "Replay");
    await page.locator(".studio-replay-source .mantine-SegmentedControl-label").filter({hasText: "Played rounds"}).click();
    const row = page.locator(".studio-replay-row").first();
    await expect(row).toBeVisible({timeout: 60_000});
    await expect(row.locator(".studio-replay-row-grid")).toHaveCSS("display", "grid");
    await row.click();
    await expect(page.locator("[data-pokie-spin-inspector]")).toBeVisible({timeout: 30_000});
    await expect(page.getByText("Total bet: 1", {exact: true})).toBeVisible();
    await expect(page.locator("[data-pokie-spin-inspector] .player-bet-option")).toHaveCount(0);

    const layout = await page.evaluate(() => {
        const grid = document.querySelector<HTMLElement>("[data-pokie-spin-inspector] .player-grid");
        const card = document.querySelector<HTMLElement>(".pokie-player-card");
        const paid = [...document.querySelectorAll("[data-pokie-spin-inspector] legend")]
            .find((legend) => legend.textContent === "Paid-round context");
        return {
            gridTop: grid?.getBoundingClientRect().top ?? 0,
            gridWidth: grid?.getBoundingClientRect().width ?? 0,
            cardWidth: card?.getBoundingClientRect().width ?? 0,
            paidTop: paid?.closest(".studio-section")?.getBoundingClientRect().top ?? 0,
        };
    });
    expect(layout.gridTop).toBeLessThan(layout.paidTop);
    expect(layout.gridWidth / layout.cardWidth).toBeGreaterThan(0.45);
});

test("a running simulation has one progress owner and one cancel", async ({page, request}) => {
    test.setTimeout(240_000);
    await createStarterProject(page, "audit-simulation-pass");
    await openProjectTab(page, "Simulation");
    const spins = page.getByLabel("Spins (paid + free)");
    await spins.fill("100000");
    await spins.blur();
    await page.getByRole("button", {name: "Run Simulation"}).click();
    await expect(page.locator("#simulation-cancel")).toBeVisible({timeout: 60_000});
    await expect(page.getByText("Project work", {exact: true})).toHaveCount(0);
    await expect(page.getByText("Running simulation · Running", {exact: true})).toHaveCount(0);
    await expect(page.getByRole("button", {name: "Cancel", exact: true})).toHaveCount(1);
    await page.locator("#simulation-cancel").click();
    await page.getByRole("button", {name: "Confirm", exact: true}).click();
    await expect(page.locator("#simulation-cancel")).toHaveCount(0, {timeout: 60_000});
    await request.post("/api/projects/close", {data: {confirmActiveJobs: true}}).catch(() => undefined);
});

test("mobile chrome and reel tabs stay inside the viewport without hiding a tab", async ({page}) => {
    test.setTimeout(240_000);
    await page.setViewportSize({width: 320, height: 900});
    await page.goto("/#/home/design");
    await expect(page.locator(".studio-brand-title-short")).toBeVisible();
    await expect(page.locator(".studio-brand-title-full")).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    await createStarterProject(page, "audit-mobile-pass");
    await expect(page.getByRole("heading", {name: /RTP summary|Whole round/})).toBeVisible();
    const title = page.getByRole("heading", {name: /RTP summary|Whole round/});
    expect((await title.boundingBox())?.height ?? 0).toBeLessThan(40);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);

    await openProjectTab(page, "Game design");
    await expect(page.getByRole("tab", {name: "Game window"})).toBeVisible({timeout: 60_000});
    const tabs = await page.evaluate(() =>
        [...document.querySelectorAll('[role="tab"]')]
            .filter((tab) => ["Game window", "Full strips", "Analysis"].includes(tab.textContent ?? ""))
            .map((tab) => tab.getBoundingClientRect().toJSON()),
    );
    expect(tabs).toHaveLength(3);
    expect(new Set(tabs.map((tab) => Math.round(tab.y))).size).toBe(1);
    expect(tabs.every((tab) => tab.width > 0 && tab.height >= 44)).toBe(true);
    const strip = await page.evaluate(() => {
        const list = [...document.querySelectorAll(".mantine-Tabs-list")].find((element) =>
            ["Game window", "Full strips", "Analysis"].every((label) => element.textContent?.includes(label)),
        );
        if (list === undefined) throw new Error("Reel tab strip not found");
        return {
            overflowX: getComputedStyle(list).overflowX,
            scrollWidth: list.scrollWidth,
            clientWidth: list.clientWidth,
        };
    });
    expect(strip.overflowX).toBe("auto");
    expect(strip.scrollWidth).toBeGreaterThan(strip.clientWidth);

    await page.setViewportSize({width: 1440, height: 1000});
    await page.getByRole("tab", {name: "Full strips"}).click();
    const board = await page.evaluate(() => {
        const boardElement = document.querySelector(".studio-reel-board");
        const reels = boardElement === null ? [] : [...boardElement.querySelectorAll(":scope > .studio-section")];
        return {
            columns: new Set(reels.map((reel) => Math.round(reel.getBoundingClientRect().x))).size,
            widths: reels.map((reel) => reel.getBoundingClientRect().width),
        };
    });
    expect(board.columns).toBe(3);
    expect(Math.max(...board.widths)).toBeLessThan(500);
});

test("exact math, paytable headings and replay rows keep their desktop hierarchy", async ({page}) => {
    test.setTimeout(300_000);
    await createStarterProject(page, "audit-desktop-hierarchy");
    await page.getByRole("button", {name: "Save exact outcome table"}).click();
    await expect(page.getByText("At a glance", {exact: true})).toBeVisible({timeout: 120_000});

    await page.setViewportSize({width: 1024, height: 900});
    await page.waitForTimeout(300);
    const exact = await page.evaluate(() => {
        const key = document.querySelector(".studio-key-numbers");
        if (key === null) throw new Error("Exact key numbers not found");
        const copy = key.querySelector(".studio-key-numbers-copy");
        const actions = key.firstElementChild?.lastElementChild;
        const groups = [...key.querySelectorAll(".studio-key-number-group")];
        const badge = [...key.querySelectorAll(".mantine-Badge-root")].find((element) =>
            element.textContent?.includes("distinct payout outcomes"),
        );
        const heading = (text: string) => [...document.querySelectorAll("h2")].find((element) => element.textContent?.trim() === text);
        const inner = [...document.querySelectorAll("h3")].find((element) => element.textContent?.trim() === "Exact math for this saved design");
        const close = document.querySelector(".studio-close-project");
        const main = document.querySelector(".studio-app-main");
        return {
            keyWidth: key.getBoundingClientRect().width,
            copyWidth: copy?.getBoundingClientRect().width ?? 0,
            copyBottom: copy?.getBoundingClientRect().bottom ?? 0,
            actionsTop: actions?.getBoundingClientRect().top ?? 0,
            groupWidths: groups.map((element) => element.getBoundingClientRect().width),
            statWidths: groups[0] === undefined ? [] : [...groups[0].querySelectorAll(".mantine-SimpleGrid-root > *")].map((element) => element.getBoundingClientRect().width),
            badgeWhiteSpace: badge === undefined ? "" : getComputedStyle(badge.querySelector(".mantine-Badge-label") ?? badge).whiteSpace,
            badgeClipped: badge === undefined ? null : badge.scrollWidth > badge.clientWidth,
            profileFont: heading("Profile targets") === undefined ? "" : getComputedStyle(heading("Profile targets")!).fontSize,
            profileFamily: heading("Profile targets") === undefined ? "" : getComputedStyle(heading("Profile targets")!).fontFamily,
            exactFont: heading("Exact math") === undefined ? "" : getComputedStyle(heading("Exact math")!).fontSize,
            exactFamily: heading("Exact math") === undefined ? "" : getComputedStyle(heading("Exact math")!).fontFamily,
            innerFont: inner === undefined ? "" : getComputedStyle(inner).fontSize,
            innerFamily: inner === undefined ? "" : getComputedStyle(inner).fontFamily,
            closeColor: close === undefined ? "" : getComputedStyle(close).color,
            canvas: main === undefined ? "" : getComputedStyle(main).backgroundColor,
        };
    });
    expect(exact.keyWidth).toBeGreaterThan(600);
    expect(exact.copyWidth).toBeGreaterThan(550);
    expect(exact.actionsTop).toBeGreaterThanOrEqual(exact.copyBottom - 1);
    expect(Math.min(...exact.statWidths)).toBeGreaterThan(120);
    expect(exact.badgeWhiteSpace).toBe("normal");
    expect(exact.badgeClipped).toBe(false);
    expect(exact.profileFont).toBe("20px");
    expect(exact.profileFamily).toContain("system-ui");
    expect(exact.exactFont).toBe("20px");
    expect(exact.exactFamily).toContain("system-ui");
    expect(exact.innerFont).toBe("15px");
    expect(exact.innerFamily).toContain("system-ui");
    expect(contrastRatio(exact.closeColor, exact.canvas)).toBeGreaterThanOrEqual(4.5);

    await page.getByRole("button", {name: "Run optimization"}).scrollIntoViewIfNeeded();
    await expect(page.getByRole("button", {name: "Run optimization"})).toBeEnabled({timeout: 60_000});
    const actionStyles = await page.evaluate(() => {
        const check = [...document.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Check settings");
        const run = [...document.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Run optimization");
        const disclosure = [...document.querySelectorAll("button")].find((button) => /Show target fields/.test(button.textContent ?? ""));
        return {
            checkBackground: check === undefined ? "" : getComputedStyle(check).backgroundColor,
            runBackground: run === undefined ? "" : getComputedStyle(run).backgroundColor,
            disclosureWidth: disclosure?.getBoundingClientRect().width ?? 0,
            disclosureChevron: disclosure === undefined ? "" : getComputedStyle(disclosure, "::after").content,
        };
    });
    expect(actionStyles.runBackground).toBe("rgb(139, 50, 20)");
    expect(actionStyles.checkBackground).not.toBe(actionStyles.runBackground);
    expect(actionStyles.disclosureWidth).toBeGreaterThan(600);
    expect(actionStyles.disclosureChevron).not.toBe("none");

    await page.setViewportSize({width: 1440, height: 1000});
    await openProjectTab(page, "Game design");
    await expect(page.getByRole("heading", {name: "Paytable", exact: true})).toBeVisible({timeout: 60_000});
    const paytable = await page.evaluate(() => {
        const section = [...document.querySelectorAll(".studio-section")].find((element) =>
            element.querySelector(".studio-section-heading")?.textContent === "Paytable",
        );
        if (section === undefined) throw new Error("Paytable section not found");
        const table = section.querySelector("table");
        const firstHeader = table?.querySelector("th");
        return {
            sectionWidth: section.getBoundingClientRect().width,
            tableWidth: table?.getBoundingClientRect().width ?? 0,
            headerWidth: firstHeader?.getBoundingClientRect().width ?? 0,
            headerHeight: firstHeader?.getBoundingClientRect().height ?? 0,
            whiteSpace: firstHeader === null || firstHeader === undefined ? "" : getComputedStyle(firstHeader).whiteSpace,
        };
    });
    expect(paytable.sectionWidth).toBeGreaterThan(350);
    expect(paytable.tableWidth).toBeLessThanOrEqual(paytable.sectionWidth);
    expect(paytable.headerWidth).toBeGreaterThan(80);
    expect(paytable.headerHeight).toBeLessThan(40);
    expect(paytable.whiteSpace).toBe("nowrap");

    await page.locator("#game-model-basics-edit").click();
    await expect(page.getByLabel("Game id")).toBeVisible({timeout: 30_000});
    const basics = await page.evaluate(() => {
        const heading = [...document.querySelectorAll("h2,h3,h4")].find((element) => element.textContent?.trim() === "Game basics");
        const section = heading?.closest(".studio-section");
        return {
            headings: [...document.querySelectorAll("h2,h3,h4")].filter((element) => element.textContent?.trim() === "Game basics").length,
            nestedCards: section?.querySelectorAll(".studio-section[data-variant=\"card\"]").length ?? 0,
        };
    });
    expect(basics.headings).toBe(1);
    expect(basics.nestedCards).toBe(0);
    await page.locator("#game-model-basics-cancel").click();

    await openProjectTab(page, "Play");
    await page.getByRole("button", {name: "Start playing"}).click();
    await page.getByRole("button", {name: "Spin", exact: true}).click();
    await expect(page.getByText(/This paid round is complete/).first()).toBeVisible({timeout: 60_000});
    await openProjectTab(page, "Replay");
    await page.locator(".studio-replay-source .mantine-SegmentedControl-label").filter({hasText: "Played rounds"}).click();
    const row = page.locator(".studio-replay-row").first();
    await expect(row).toBeVisible({timeout: 60_000});
    const replay = await page.evaluate(() => {
        const content = document.querySelector(".studio-page");
        const row = document.querySelector(".studio-replay-row");
        const filter = document.querySelector('[aria-label="Filter by session"]');
        const refresh = [...document.querySelectorAll("button")].find((element) => element.textContent?.trim() === "Refresh played rounds");
        return {
            contentWidth: content?.getBoundingClientRect().width ?? 0,
            rowWidth: row?.getBoundingClientRect().width ?? 0,
            filter: filter?.getBoundingClientRect().toJSON() ?? null,
            refresh: refresh?.getBoundingClientRect().toJSON() ?? null,
        };
    });
    expect(replay.rowWidth).toBeGreaterThan(replay.contentWidth * 0.95);
    expect(replay.filter).not.toBeNull();
    expect(replay.refresh).not.toBeNull();
    expect(Math.abs(replay.filter!.y - replay.refresh!.y)).toBeLessThan(10);
    expect(replay.refresh!.x).toBeGreaterThan(replay.filter!.x + replay.filter!.width);
});

test("the wide design workspace keeps a vertical step rail and one content edge", async ({page}) => {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Select Classic Slot"}).click();
    await expect(page.getByRole("tab", {name: /Summary/})).toBeVisible();
    const layout = await page.evaluate(() => {
        const tabList = document.querySelector(".studio-design-section-tabs");
        const activeTab = tabList?.querySelector('[aria-selected="true"]');
        const panelId = activeTab?.getAttribute("aria-controls");
        const panel = panelId === undefined || panelId === null ? null : document.getElementById(panelId);
        const bar = document.querySelector("[data-pokie-primary-action-bar]");
        const tabs = [...document.querySelectorAll(".studio-design-section-tabs [role=\"tab\"]")];
        return {
            orientation: tabList?.getAttribute("aria-orientation") ?? "",
            direction: tabList === null || tabList === undefined ? "" : getComputedStyle(tabList).flexDirection,
            tabRight: tabList?.getBoundingClientRect().right ?? 0,
            panelLeft: panel?.getBoundingClientRect().left ?? 0,
            panelWidth: panel?.getBoundingClientRect().width ?? 0,
            barLeft: bar?.getBoundingClientRect().left ?? 0,
            distinctRows: new Set(tabs.map((tab) => Math.round(tab.getBoundingClientRect().y))).size,
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
        };
    });
    expect(layout.orientation).toBe("vertical");
    expect(layout.direction).toBe("column");
    expect(layout.panelLeft).toBeGreaterThan(layout.tabRight);
    expect(layout.panelWidth).toBeGreaterThan(800);
    expect(Math.abs(layout.barLeft - layout.panelLeft)).toBeLessThanOrEqual(1);
    expect(layout.distinctRows).toBe(8);
    expect(layout.scrollWidth).toBe(layout.clientWidth);
});

test("the mobile editor, projects and docs keep one compact hierarchy", async ({page}) => {
    test.setTimeout(300_000);
    await page.setViewportSize({width: 390, height: 844});
    await createStarterProject(page, "audit-mobile-hierarchy");
    await openProjectTab(page, "Game design");
    await page.getByRole("button", {name: "Edit full design", exact: true}).click();
    await page.locator("#blueprint-create-game").waitFor({timeout: 60_000});

    const savePanel = await page.evaluate(() => {
        const bar = document.querySelector("[data-pokie-primary-action-bar]");
        const tabs = document.querySelector(".studio-design-section-tabs");
        const source = document.querySelector("[data-pokie-source-file]");
        const more = document.querySelector(".studio-save-more");
        return {
            height: bar?.getBoundingClientRect().height ?? 0,
            sourceOpen: source?.hasAttribute("open") ?? false,
            moreDisplay: more === null ? "" : getComputedStyle(more).display,
            tabsTop: tabs?.getBoundingClientRect().top ?? 0,
        };
    });
    expect(savePanel.height).toBeLessThan(200);
    expect(savePanel.sourceOpen).toBe(false);
    expect(savePanel.moreDisplay).not.toBe("none");
    await expect(page.getByText("Saved design is ready to update", {exact: true})).toBeVisible({timeout: 60_000});
    const more = page.locator(".studio-save-more");
    await more.scrollIntoViewIfNeeded();
    await more.click();
    await expect(page.getByRole("menuitem", {name: "Save as new project", exact: true})).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    await page.waitForTimeout(400);

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(250);
    const bottom = await page.evaluate(() => {
        const bar = document.querySelector("[data-pokie-primary-action-bar]");
        const tabs = document.querySelector(".studio-design-section-tabs");
        const barRect = bar?.getBoundingClientRect();
        const tabsRect = tabs?.getBoundingClientRect();
        return {
            barTop: barRect?.top ?? 0,
            barBottom: barRect?.bottom ?? 0,
            tabsTop: tabsRect?.top ?? 0,
            viewport: window.innerHeight,
        };
    });
    expect(bottom.barBottom).toBeLessThanOrEqual(bottom.viewport);
    expect(bottom.barTop).toBeGreaterThan(bottom.tabsTop);

    await page.getByRole("tab", {name: /Paytable/}).click();
    const editorPaytable = await page.evaluate(() => {
        const section = [...document.querySelectorAll(".studio-section")].find((element) =>
            element.querySelector(".studio-section-heading")?.textContent === "Paytable",
        );
        const table = section?.querySelector(".studio-paytable-editor-table");
        const firstRow = table?.querySelector("tbody tr");
        const firstCell = firstRow?.querySelector("td");
        const sectionRect = section?.getBoundingClientRect();
        const tableRect = table?.getBoundingClientRect();
        return {
            headerDisplay: table?.querySelector("thead") === null || table?.querySelector("thead") === undefined ? "" : getComputedStyle(table.querySelector("thead")!).display,
            rowDisplay: firstRow === undefined || firstRow === null ? "" : getComputedStyle(firstRow).display,
            label: firstCell?.getAttribute("data-label") ?? "",
            labelText: firstCell === undefined || firstCell === null ? "" : getComputedStyle(firstCell, "::before").content,
            fits: sectionRect === undefined || tableRect === undefined ? false : tableRect.right <= sectionRect.right + 1,
        };
    });
    expect(editorPaytable.headerDisplay).toBe("none");
    expect(editorPaytable.rowDisplay).toBe("block");
    expect(editorPaytable.label).toBe("Symbol");
    expect(editorPaytable.labelText).toContain("Symbol");
    expect(editorPaytable.fits).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

    await page.getByRole("tab", {name: /Mechanics/}).click();
    await expect(page.locator(".studio-mechanics-rail .studio-mechanic-nav")).toHaveCount(8);
    const addButtons: Array<{text?: string; variant: string | null; background: string}> = [];
    for (const mechanic of ["Cascades", "Respins", "Collection", "Lock & Spin", "Jackpot", "Bonus outcomes", "Wild modifiers"]) {
        await page.getByRole("tab", {name: new RegExp(`^${mechanic}`)}).click();
        await page.waitForTimeout(120);
        addButtons.push(...await page.evaluate(() =>
            [...document.querySelectorAll(".studio-mechanic-editor button")]
                .filter((element) => element.getBoundingClientRect().height > 0 && /^Add /.test(element.textContent?.trim() ?? ""))
                .map((element) => ({
                    text: element.textContent?.trim(),
                    variant: element.getAttribute("data-variant"),
                    background: getComputedStyle(element).backgroundColor,
                })),
        ));
    }
    expect(addButtons.length).toBeGreaterThanOrEqual(7);
    expect(addButtons.every((button) => button.variant === "default")).toBe(true);
    expect(addButtons.every((button) => button.background !== "rgb(139, 50, 20)")).toBe(true);

    await page.goto("/#/home/projects");
    await expect(page.getByRole("heading", {name: "Projects", exact: true})).toBeVisible({timeout: 60_000});
    const firstProject = page.locator(".project-registry-entry").first();
    await expect(firstProject).toBeVisible({timeout: 60_000});
    await firstProject.getByRole("button", {name: "Open", exact: true}).click();
    await expect(page.getByRole("button", {name: "Overview", exact: true})).toBeVisible({timeout: 120_000});
    await openProjectTab(page, "Build/Export");
    const parCard = page.locator(".studio-output-choice", {hasText: "PAR sheet (.xlsx)"}).first();
    await expect(parCard).toBeVisible({timeout: 60_000});
    const outputHeader = await parCard.evaluate((element) => {
        const group = element.firstElementChild;
        const title = [...element.querySelectorAll("*")].find((candidate) =>
            candidate.children.length === 0 && candidate.textContent?.trim() === "PAR sheet (.xlsx)",
        );
        const button = group?.querySelector("button");
        return {
            groupHeight: group?.getBoundingClientRect().height ?? 0,
            titleHeight: title?.getBoundingClientRect().height ?? 0,
            titleBottom: title?.getBoundingClientRect().bottom ?? 0,
            buttonTop: button?.getBoundingClientRect().top ?? 0,
            buttonLeft: button?.getBoundingClientRect().left ?? 0,
            titleLeft: title?.getBoundingClientRect().left ?? 0,
        };
    });
    expect(outputHeader.groupHeight).toBeLessThan(90);
    expect(outputHeader.titleHeight).toBeLessThan(30);
    expect(outputHeader.buttonTop).toBeLessThan(outputHeader.titleBottom);
    expect(outputHeader.buttonLeft).toBeGreaterThan(outputHeader.titleLeft);

    const projectBreadcrumbs = await page.evaluate(() => {
        const breadcrumbs = document.querySelector(".studio-app-breadcrumbs");
        return {
            text: breadcrumbs?.textContent ?? "",
            separators: breadcrumbs === null
                ? 0
                : [...breadcrumbs.querySelectorAll(".mantine-Breadcrumbs-separator")].filter((element) => getComputedStyle(element).display !== "none").length,
        };
    });
    expect(projectBreadcrumbs.text.trim().startsWith("/")).toBe(false);
    expect(projectBreadcrumbs.separators).toBe(1);

    await page.goto("/#/home/projects");
    await expect(page.getByRole("heading", {name: "Projects", exact: true})).toBeVisible({timeout: 60_000});
    const projectCard = page.locator(".project-registry-entry").first();
    await expect(projectCard).toBeVisible({timeout: 60_000});
    await expect(projectCard.locator(".project-registry-selection")).toHaveAttribute("data-label", "Select project");
    const card = await projectCard.evaluate((element) => {
        const project = element.querySelector('td[data-label="Project"]');
        const selection = element.querySelector(".project-registry-selection");
        const open = [...element.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Open");
        const more = [...element.querySelectorAll("button")].find((button) => button.getAttribute("aria-label")?.startsWith("More actions for"));
        return {
            projectTop: project?.getBoundingClientRect().top ?? 0,
            selectionTop: selection?.getBoundingClientRect().top ?? 0,
            selectionPosition: selection === null ? "" : getComputedStyle(selection).position,
            openBackground: open === undefined ? "" : getComputedStyle(open).backgroundColor,
            moreVisible: more !== undefined && more.getBoundingClientRect().height > 0,
        };
    });
    expect(card.projectTop).toBeLessThanOrEqual(card.selectionTop + 2);
    expect(card.selectionPosition).toBe("absolute");
    expect(card.openBackground).toBe("rgb(139, 50, 20)");
    expect(card.moreVisible).toBe(true);
    await projectCard.getByRole("button", {name: /More actions for/}).click();
    await expect(page.getByRole("menuitem", {name: "Remove", exact: true})).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/#/docs/README");
    await expect(page.getByRole("heading", {name: "POKIE documentation"})).toBeVisible({timeout: 60_000});
    const toggle = page.getByRole("button", {name: "Toggle navigation"});
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await page.getByRole("navigation", {name: "Documentation sections"}).getByRole("link", {name: "Glossary"}).click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect.poll(() => page.url()).toContain("#/docs/glossary");
    const docsCrumbs = await page.evaluate(() => {
        const breadcrumbs = document.querySelector(".studio-app-breadcrumbs");
        return {
            text: breadcrumbs?.textContent ?? "",
            separators: breadcrumbs === null
                ? 0
                : [...breadcrumbs.querySelectorAll(".mantine-Breadcrumbs-separator")].filter((element) => getComputedStyle(element).display !== "none").length,
        };
    });
    expect(docsCrumbs.text.trim().startsWith("/")).toBe(false);
    expect(docsCrumbs.separators).toBe(0);

    await page.goto("/#/docs/README");
    await expect(page.getByRole("heading", {name: "POKIE documentation"})).toBeVisible({timeout: 60_000});
    await expect(page.locator(".docs-content table").first()).toBeVisible({timeout: 60_000});
    const docsTable = await page.evaluate(() => {
        const table = document.querySelector(".docs-content table");
        const rows = table === null ? [] : [...table.querySelectorAll("tbody tr")];
        const code = table?.querySelector("td code");
        return {
            codeFont: code === undefined || code === null ? "" : getComputedStyle(code).fontFamily,
            borderWidth: rows[0] === undefined ? "" : getComputedStyle(rows[0].querySelector("td")!).borderBottomWidth,
            evenBackground: rows[1] === undefined ? "" : getComputedStyle(rows[1]).backgroundColor,
            oddBackground: rows[0] === undefined ? "" : getComputedStyle(rows[0]).backgroundColor,
        };
    });
    expect(docsTable.codeFont).toContain("monospace");
    expect(docsTable.borderWidth).not.toBe("0px");
    expect(docsTable.evenBackground).not.toBe(docsTable.oddBackground);
});

test("Simulation KPI values share a baseline and the starter game window has cells", async ({page}) => {
    test.setTimeout(300_000);
    await createStarterProject(page, "audit-kpi-window");
    await openProjectTab(page, "Simulation");
    await page.getByLabel("Spins (paid + free)").fill("100000");
    await page.getByLabel("Spins (paid + free)").blur();
    await page.getByRole("button", {name: "Run Simulation"}).click();
    await expect(page.locator(".studio-simulation-primary-metrics").first()).toBeVisible({timeout: 180_000});
    const metrics = await page.evaluate(() => {
        const table = document.querySelector(".studio-simulation-primary-metrics");
        const rows = table === null ? [] : [...table.querySelectorAll("tbody > tr")];
        return rows.map((row) => {
            const header = row.querySelector("th");
            const value = row.querySelector("td");
            return {
                label: header?.textContent?.trim() ?? "",
                headerHeight: header?.getBoundingClientRect().height ?? 0,
                valueTop: value?.getBoundingClientRect().top ?? 0,
            };
        });
    });
    expect(metrics).toHaveLength(4);
    expect(Math.max(...metrics.map((metric) => metric.headerHeight)) - Math.min(...metrics.map((metric) => metric.headerHeight))).toBeLessThan(1);
    expect(Math.max(...metrics.map((metric) => metric.valueTop)) - Math.min(...metrics.map((metric) => metric.valueTop))).toBeLessThan(1);

    await openProjectTab(page, "Game design");
    await expect(page.getByRole("heading", {name: "Reels", exact: true})).toBeVisible({timeout: 60_000});
    await page.getByRole("tab", {name: "Game window"}).click();
    await expect(page.getByText(/5 reel column\(s\) × 3 row\(s\)/)).toBeVisible();
    const windowTable = await page.evaluate(() => {
        const table = document.querySelector('table[aria-label="Inspected game window"]');
        const rows = table === null ? [] : [...table.querySelectorAll("tbody tr")];
        return rows.map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent?.trim() ?? ""));
    });
    expect(windowTable).toHaveLength(3);
    expect(windowTable.every((row) => row.length === 5)).toBe(true);
    expect(windowTable.flat().every((cell) => cell.length > 0 && cell !== "—")).toBe(true);
});
