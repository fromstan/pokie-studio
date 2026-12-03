import {expect, test, type Page} from "@playwright/test";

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
    await expect.poll(() => contentLink.evaluate((element) => getComputedStyle(element).color)).toBe("rgb(230, 155, 120)");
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
        return {
            widths: children.map((rect) => rect.width),
            bottoms: children.map((rect) => rect.bottom),
        };
    });
    expect(simulation.widths).toHaveLength(4);
    expect(simulation.widths[0]).toBeLessThan(300);
    expect(simulation.widths[2]).toBeLessThan(300);
    expect(Math.max(...simulation.bottoms) - Math.min(...simulation.bottoms)).toBeLessThan(2);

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
    await expect(page.getByRole("heading", {name: "Projects"})).toBeVisible();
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
        return {
            secondaryBackground: secondary === undefined ? "" : getComputedStyle(secondary).backgroundColor,
            secondaryBorder: secondary === undefined ? "" : getComputedStyle(secondary).borderColor,
            cardBackground: card === undefined ? "" : getComputedStyle(card).backgroundColor,
            navBackground: nav === undefined ? "" : getComputedStyle(nav).backgroundColor,
            successBackground: success === undefined ? "" : getComputedStyle(success).backgroundColor,
            successTitleColor: successTitle === undefined || successTitle === null ? "" : getComputedStyle(successTitle).color,
            badgeFontSize: badge === undefined || badge === null ? "" : getComputedStyle(badge).fontSize,
        };
    });
    expect(dark.secondaryBorder).not.toBe("rgba(0, 0, 0, 0)");
    expect(dark.secondaryBackground).not.toBe(dark.cardBackground);
    expect(dark.navBackground).not.toBe("rgb(220, 118, 83)");
    expect(dark.successBackground).toBe("rgb(29, 42, 35)");
    expect(contrastRatio(dark.successTitleColor, dark.successBackground)).toBeGreaterThanOrEqual(4.5);
    expect(dark.badgeFontSize).toBe("12px");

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
    await expect(page.getByText(/Paid round complete/).first()).toBeVisible({timeout: 60_000});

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
