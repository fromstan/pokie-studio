import {expect, test, type Page} from "@playwright/test";
import path from "node:path";

async function createStarterProject(page: Page, prefix: string): Promise<string> {
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Use the starter"}).click();
    const id = `${prefix}-${Date.now()}`;
    await page.getByLabel("Game id").fill(id);
    await page.getByLabel("Game name").fill("UI Audit");
    await page.getByRole("button", {name: "Create game design"}).click();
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
    await page.getByRole("button", {name: "Use the starter"}).click();
    await page.getByRole("button", {name: "Choose a different start"}).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Start a new game", {exact: true})).toBeVisible();
    const modal = await page.evaluate(() => {
        const title = document.querySelector(".mantine-Modal-title");
        const close = document.querySelector(".mantine-Modal-close");
        return {
            titleFont: title === null ? 0 : Number.parseFloat(getComputedStyle(title).fontSize),
            closeWidth: close?.getBoundingClientRect().width ?? 0,
            closeHeight: close?.getBoundingClientRect().height ?? 0,
        };
    });
    expect(modal.titleFont).toBeGreaterThanOrEqual(20);
    expect(modal.closeWidth).toBeGreaterThanOrEqual(44);
    expect(modal.closeHeight).toBeGreaterThanOrEqual(44);
    await dialog.locator(".mantine-Modal-close").click();
    await expect(dialog).toBeHidden();

    await page.goto("/#/home/projects");
    await expect(page.getByRole("heading", {name: "Projects", exact: true})).toBeVisible();
    const row = page.locator(".project-registry-entry").first();
    await expect(row.locator(".project-registry-location")).toContainText("…/");
    await expect(row.getByRole("button", {name: "Copy path"})).toBeVisible();
    await expect(row.getByText(/Game design|Playable game|Game export/, {exact: false}).first()).toBeVisible();
    const actions = await row.evaluate((element) => {
        const open = [...element.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Open");
        const remove = [...element.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Remove");
        return {
            open: open?.getBoundingClientRect().toJSON() ?? null,
            remove: remove?.getBoundingClientRect().toJSON() ?? null,
        };
    });
    if (actions.open !== null && actions.remove !== null) {
        const separated = actions.remove.x >= actions.open.x + actions.open.width + 8
            || actions.remove.y >= actions.open.y + actions.open.height + 8
            || actions.open.x >= actions.remove.x + actions.remove.width + 8
            || actions.open.y >= actions.remove.y + actions.remove.height + 8;
        expect(separated).toBe(true);
        expect(actions.open.height).toBeGreaterThanOrEqual(44);
        expect(actions.remove.height).toBeGreaterThanOrEqual(44);
    }
});

test("Play announces the round result beside the grid and Simulation names its current step", async ({page}) => {
    test.setTimeout(240_000);
    await createStarterProject(page, "audit-outcome");
    await openProjectTab(page, "Play");
    await page.getByRole("button", {name: "Start playing"}).click();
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
    expect(activeStep!.borderBottom).toBe("0px");
    expect(activeStep!.background).not.toBe("rgba(0, 0, 0, 0)");
});

test("Home leads with its task heading and documentation stays in the Studio palette", async ({page}) => {
    await page.goto("/#/home/design");
    const heading = page.getByRole("heading", {name: "Design Your Game"});
    await expect(heading).toBeVisible();
    const headingBox = await heading.boundingBox();
    const introBox = await page.getByText(/Start with the ready-to-edit starter/).boundingBox();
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
        const disclosure = [...document.querySelectorAll("button.mantine-Anchor-root")].find((element) =>
            /Show advanced options/.test(element.textContent ?? ""),
        );
        const footerLink = [...document.querySelectorAll(".mantine-List-item a")].find((element) =>
            /Glossary/.test(element.textContent ?? ""),
        );
        return {
            scrollWidth: document.documentElement.scrollWidth,
            h1Top: heading?.getBoundingClientRect().top ?? 0,
            disclosureHeight: disclosure?.getBoundingClientRect().height ?? 0,
            disclosureAlign: disclosure === undefined ? "" : getComputedStyle(disclosure).textAlign,
            footerHeight: footerLink?.getBoundingClientRect().height ?? 0,
        };
    });
    expect(home.scrollWidth).toBe(390);
    expect(home.h1Top).toBeLessThan(120);
    expect(home.disclosureHeight).toBeGreaterThanOrEqual(44);
    expect(home.disclosureAlign).toBe("start");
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
        .toBe("Select for removal");
    expect(projects.scrollWidth).toBe(390);
});

test("dark theme keeps secondary actions visible and success states quiet", async ({page}) => {
    await page.emulateMedia({colorScheme: "dark"});
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Use the starter"}).click();
    await expect(page.getByText("Draft is ready to save", {exact: true})).toBeVisible({timeout: 120_000});

    const dark = await page.evaluate(() => {
        const secondary = [...document.querySelectorAll("button")].find((element) =>
            element.textContent?.trim() === "Preview exact math",
        );
        const card = document.querySelector(".studio-section");
        const nav = document.querySelector("#studio-navigation-panel [data-active]");
        const success = document.querySelector(".studio-success-alert");
        const successTitle = success?.querySelector(".mantine-Alert-title");
        const badge = document.querySelector(".mantine-Badge-label");
        const guideLink = [...document.querySelectorAll(".studio-page .mantine-Anchor-root")].find((element) =>
            /Getting started guide/.test(element.textContent ?? ""),
        );
        const backgroundFor = (element: Element | null | undefined): string => {
            for (let current = element ?? null; current !== null; current = current.parentElement) {
                const background = getComputedStyle(current).backgroundColor;
                if (background !== "rgba(0, 0, 0, 0)") return background;
            }
            return getComputedStyle(document.body).backgroundColor;
        };
        return {
            secondaryBackground: secondary === undefined ? "" : getComputedStyle(secondary).backgroundColor,
            secondaryBorder: secondary === undefined ? "" : getComputedStyle(secondary).borderColor,
            cardBackground: card === undefined ? "" : getComputedStyle(card).backgroundColor,
            navBackground: nav === undefined ? "" : getComputedStyle(nav).backgroundColor,
            successBackground: success === undefined ? "" : getComputedStyle(success).backgroundColor,
            successTitleColor: successTitle === undefined || successTitle === null ? "" : getComputedStyle(successTitle).color,
            badgeFontSize: badge === undefined || badge === null ? "" : getComputedStyle(badge).fontSize,
            guideLinkColor: guideLink === undefined ? "" : getComputedStyle(guideLink).color,
            guideLinkBackground: backgroundFor(guideLink),
        };
    });
    expect(dark.secondaryBorder).not.toBe("rgba(0, 0, 0, 0)");
    expect(dark.secondaryBackground).not.toBe(dark.cardBackground);
    expect(dark.navBackground).not.toBe("rgb(220, 118, 83)");
    expect(dark.successBackground).toBe("rgb(29, 42, 35)");
    expect(contrastRatio(dark.successTitleColor, dark.successBackground)).toBeGreaterThanOrEqual(4.5);
    expect(dark.badgeFontSize).toBe("12px");
    expect(dark.guideLinkColor).not.toBe("rgb(220, 118, 83)");
    expect(contrastRatio(dark.guideLinkColor, dark.guideLinkBackground)).toBeGreaterThanOrEqual(4.5);

    await page.emulateMedia({colorScheme: "light"});
    await expect.poll(() => page.locator(".studio-success-alert").evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(235, 251, 238)");
    const light = await page.evaluate(() => {
        const success = document.querySelector(".studio-success-alert");
        const title = success?.querySelector(".mantine-Alert-title");
        return {
            background: success === undefined ? "" : getComputedStyle(success).backgroundColor,
            title: title === undefined || title === null ? "" : getComputedStyle(title).color,
        };
    });
    expect(contrastRatio(light.title, light.background)).toBeGreaterThanOrEqual(4.5);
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
        border: getComputedStyle(element).borderTopColor,
        borderWidth: getComputedStyle(element).borderTopWidth,
        background: getComputedStyle(element).backgroundColor,
        arrow: getComputedStyle(element, "::after").content,
    }));
    expect(rowStyle.borderWidth).toBe("1px");
    expect(rowStyle.border).not.toBe("rgba(0, 0, 0, 0)");
    expect(rowStyle.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(rowStyle.arrow).not.toBe("none");
    await expect(page.getByRole("button", {name: "Refresh played rounds"})).toBeVisible();
    await expect(page.getByRole("button", {name: "Refresh", exact: true})).toHaveCount(0);
});

test("field errors own their tab and never leave a green readiness claim", async ({page}) => {
    test.setTimeout(120_000);
    await page.goto("/#/home/design");
    await page.getByRole("button", {name: "Use the starter"}).click();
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
    await expect(page.getByRole("button", {name: "Create game design"})).toBeDisabled();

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
