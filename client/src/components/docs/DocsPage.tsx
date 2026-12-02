import {Anchor, NavLink, Stack, Text, Title} from "@mantine/core";
import {useDocumentTitle} from "@mantine/hooks";
import {useEffect, useMemo, useState, type MouseEvent} from "react";
import {Link, useLocation, useParams} from "react-router-dom";
import {renderMarkdownToHtml} from "../../domain/markdown";
import {AppShellLayout} from "../layout/AppShellLayout";

const sources = import.meta.glob("../../../../docs/*.md", {query: "?raw", import: "default"}) as Record<string, () => Promise<string>>;

function slugOf(filePath: string): string {
    return filePath.split("/").pop()?.replace(/\.md$/i, "") ?? "README";
}

function titleOf(slug: string): string {
    if (slug === "README") return "POKIE documentation";
    if (slug === "cli") return "CLI reference";
    if (slug === "getting-started") return "Getting started";
    return slug.replace(/-/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

const DOCUMENTS = Object.entries(sources)
    .map(([filePath, load]) => ({slug: slugOf(filePath), title: titleOf(slugOf(filePath)), load}))
    .sort((left, right) => {
        if (left.slug === "README") return -1;
        if (right.slug === "README") return 1;
        return left.title.localeCompare(right.title);
    });

// Every document owns its own H1 and often starts with a "back to index" link
// that duplicates Studio's persistent docs navigation. Keep the page title in
// the shell and render only the document body, so README-style pages do not
// show the same heading twice.
function documentBody(markdown: string): string {
    return markdown
        .replace(/^\s*\[[^\]]*\]\([^)]*\)\s*\n+/, "")
        .replace(/^#\s+.*(?:\r?\n)+/, "");
}

export function DocsPage() {
    const {doc = "README"} = useParams<{doc: string}>();
    const location = useLocation();
    const requested = DOCUMENTS.find((entry) => entry.slug.toLowerCase() === doc.toLowerCase());
    const selected = requested ?? DOCUMENTS[0];
    const notFound = requested === undefined;
    const [source, setSource] = useState<string>();
    useDocumentTitle(`${notFound ? "Documentation not found" : selected.title} · POKIE Studio`);

    useEffect(() => {
        if (notFound) return undefined;
        let current = true;
        setSource(undefined);
        selected.load()
            .then((markdown) => {
                if (current) setSource(markdown);
            })
            .catch(() => {
                if (current) setSource("# Documentation unavailable\n\nThe included document could not be loaded.");
            });
        return () => {
            current = false;
        };
    }, [notFound, selected]);

    const html = useMemo(() => (source === undefined ? "" : renderMarkdownToHtml(documentBody(source))), [source]);

    // Hash routing owns the URL, so an in-document `#heading` link would otherwise replace the route
    // with an unknown hash and land on Home. Scroll to the rendered heading instead, and support a
    // directly shared `#/docs/<doc>#<heading>` link once the document has rendered.
    const scrollToAnchor = (anchor: string): boolean => {
        const target = document.getElementById(anchor);
        if (target === null) return false;
        target.scrollIntoView({block: "start"});
        return true;
    };
    useEffect(() => {
        if (source === undefined) return;
        const anchor = location.hash.startsWith("#") ? location.hash.slice(1) : "";
        if (anchor.length > 0) {
            const frame = window.requestAnimationFrame(() => {
                scrollToAnchor(decodeURIComponent(anchor));
            });
            return () => window.cancelAnimationFrame(frame);
        }
        return undefined;
    }, [source, location.hash]);

    const handleContentClick = (event: MouseEvent<HTMLDivElement>): void => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const link = target.closest("a");
        if (link === null) return;
        const href = link.getAttribute("href");
        if (href === null || !href.startsWith("#") || href.startsWith("#/")) return;
        event.preventDefault();
        const anchor = decodeURIComponent(href.slice(1));
        if (scrollToAnchor(anchor)) {
            window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#/docs/${selected.slug}#${encodeURIComponent(anchor)}`);
        }
    };

    return (
        <AppShellLayout
            navbar={(
                <Stack gap="xs">
                    <Text className="docs-nav-title" fw={700}>Documentation</Text>
                    <Anchor className="docs-nav-back" component={Link} to="/home/design" size="sm">
                        ← Back to Studio
                    </Anchor>
                    <nav aria-label="Documentation sections">
                        <Stack gap={2}>
                            {DOCUMENTS.map((entry) => (
                                <NavLink
                                    key={entry.slug}
                                    component={Link}
                                    to={`/docs/${entry.slug}`}
                                    label={entry.title}
                                    active={!notFound && entry.slug === selected.slug}
                                />
                            ))}
                            <NavLink
                                component="a"
                                href="https://github.com/fromstan/pokie-examples"
                                target="_blank"
                                rel="noreferrer"
                                label="Example games"
                            />
                        </Stack>
                    </nav>
                </Stack>
            )}
        >
            <div className="studio-page docs-page">
                <Title order={1}>{notFound ? "Documentation not found" : selected.title}</Title>
                {notFound ? (
                    <div data-pokie-docs-not-found="true">
                        <Text size="sm" c="dimmed" mb="sm">
                            The bundled documentation doesn&apos;t include &quot;{doc}&quot;.
                        </Text>
                        <Anchor component={Link} to="/docs/README" size="sm">
                            Open the documentation index
                        </Anchor>
                    </div>
                ) : (
                    <>
                        <Text size="sm" c="dimmed" mb="md">
                            Bundled with this installation, so it works offline and matches the installed version.
                        </Text>
                        {source === undefined
                            ? <Text size="sm" c="dimmed">Loading documentation…</Text>
                            : <div className="docs-content" onClick={handleContentClick} dangerouslySetInnerHTML={{__html: html}} />}
                    </>
                )}
            </div>
        </AppShellLayout>
    );
}
