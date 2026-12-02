import {renderInlineMarkdown, renderMarkdownToHtml} from "../../client/src/domain/markdown.js";

describe("bundled documentation Markdown", () => {
    it("renders headings, lists, tables and inline emphasis", () => {
        const html = renderMarkdownToHtml([
            "# Glossary",
            "",
            "- **RTP** is a return",
            "- A [payline](paylines-and-patterns.md) is a path",
            "",
            "| Avoid | Use |",
            "| --- | --- |",
            "| artifact | build output |",
        ].join("\n"));

        expect(html).toContain('<h1 id="glossary">Glossary</h1>');
        expect(html).toContain("<ul><li><strong>RTP</strong> is a return</li>");
        expect(html).toContain('<a href="#/docs/paylines-and-patterns">payline</a>');
        expect(html).toContain("<table><thead><tr><th>Avoid</th><th>Use</th></tr></thead>");
        expect(html).toContain("<td>artifact</td><td>build output</td>");
    });

    it("gives headings the GitHub-style ids that in-page links target", () => {
        const html = renderMarkdownToHtml([
            "## Canonical JSON + hash",
            "## Category name rules (`SimulationCategoryNameNormalizer`)",
            "## Internal/debug data (`getInitialDebugData`/`getRoundDebugData`)",
        ].join("\n"));

        expect(html).toContain('<h2 id="canonical-json--hash">Canonical JSON + hash</h2>');
        expect(html).toContain('<h2 id="category-name-rules-simulationcategorynamenormalizer">');
        expect(html).toContain('<h2 id="internaldebug-data-getinitialdebugdatagetrounddebugdata">');
    });

    it("escapes source HTML and leaves absolute links external", () => {
        expect(renderInlineMarkdown('<script>alert(1)</script>')).toBe("&lt;script&gt;alert(1)&lt;/script&gt;");
        expect(renderInlineMarkdown("[docs](https://example.test/docs)")).toBe(
            '<a href="https://example.test/docs" target="_blank" rel="noreferrer">docs</a>',
        );
    });

    it("maps the docs index link to the local viewer", () => {
        expect(renderInlineMarkdown("[back](README.md)")).toBe('<a href="#/docs/README">back</a>');
        expect(renderInlineMarkdown("[glossary](docs/glossary.md#slot-terms)")).toBe(
            '<a href="#/docs/glossary#slot-terms">glossary</a>',
        );
    });

    it("sends the library main README to its repository instead of the docs index", () => {
        expect(renderInlineMarkdown("[main](../README.md)")).toBe(
            '<a href="https://github.com/fromstan/pokie-core/blob/master/README.md" target="_blank" rel="noreferrer">main</a>',
        );
        expect(renderInlineMarkdown("[main section](../README.md#install)")).toBe(
            '<a href="https://github.com/fromstan/pokie-core/blob/master/README.md#install" target="_blank" rel="noreferrer">main section</a>',
        );
    });
});
