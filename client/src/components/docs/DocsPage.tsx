import {Anchor, NavLink, Stack, Text, TextInput, Title} from "@mantine/core";
import {useDocumentTitle} from "@mantine/hooks";
import {IconArrowLeft, IconBook, IconBook2, IconCertificate, IconChartBar, IconDatabase, IconExternalLink, IconFileSpreadsheet, IconFileText, IconHistory, IconMathFunction, IconPlugConnected, IconRecycle, IconSearch, IconShieldCheck, IconTerminal2} from "@tabler/icons-react";
import {useEffect, useMemo, useState, type MouseEvent, type ReactNode} from "react";
import {Link, useLocation, useNavigate, useParams} from "react-router-dom";
import {renderMarkdownToHtml} from "../../domain/markdown";
import {AppShellLayout, useCloseNavbar} from "../layout/AppShellLayout";

const sources = import.meta.glob("../../../../docs/*.md", {query: "?raw", import: "default"}) as Record<string, () => Promise<string>>;

function slugOf(filePath: string): string {
    return filePath.split("/").pop()?.replace(/\.md$/i, "") ?? "README";
}

// A slug-to-title map keeps the navigation in product language. Deriving the label from the
// filename produced lowercase fragments such as "External connector sdk" and "Wasm compatibility
// boundary" next to properly cased product names.
const DOCUMENT_TITLES: Record<string, string> = {
    README: "POKIE documentation",
    cli: "CLI reference",
    "external-connector-sdk": "External connector SDK",
    "wasm-compatibility-boundary": "WASM compatibility boundary",
    "stake-engine-export": "Stake Engine export",
    "stake-engine-import": "Stake Engine import",
    "stake-engine-standalone": "Stake Engine standalone",
    "outcome-library-folder": "Outcome library folder",
    "round-records": "Round records",
    "provably-fair": "Provably Fair",
};

function titleOf(slug: string): string {
    const curated = DOCUMENT_TITLES[slug];
    if (curated !== undefined) return curated;
    return slug.replace(/-/g, " ").replace(/^./, (letter) => letter.toUpperCase());
}

const DOCUMENTS = Object.entries(sources)
    .map(([filePath, load]) => ({slug: slugOf(filePath), title: titleOf(slugOf(filePath)), load}))
    .sort((left, right) => {
        if (left.slug === "README") return -1;
        if (right.slug === "README") return 1;
        return left.title.localeCompare(right.title);
    });

const DOC_ICON_PROPS = {size: 16, stroke: 1.7, "aria-hidden": true} as const;

function docIcon(slug: string): ReactNode {
    if (slug === "README") return <IconBook {...DOC_ICON_PROPS} />;
    if (slug === "cli") return <IconTerminal2 {...DOC_ICON_PROPS} />;
    if (slug.includes("stake-engine")) return <IconPlugConnected {...DOC_ICON_PROPS} />;
    if (slug.includes("provably-fair")) return <IconShieldCheck {...DOC_ICON_PROPS} />;
    if (slug.includes("outcome-library")) return <IconDatabase {...DOC_ICON_PROPS} />;
    if (slug.includes("round-record")) return <IconHistory {...DOC_ICON_PROPS} />;
    if (slug.includes("certification")) return <IconCertificate {...DOC_ICON_PROPS} />;
    if (slug.includes("reel")) return <IconRecycle {...DOC_ICON_PROPS} />;
    if (slug.includes("simulation") || slug.includes("volatility")) return <IconChartBar {...DOC_ICON_PROPS} />;
    if (slug.includes("math") || slug.includes("paytable") || slug.includes("rtp") || slug.includes("weighted")) return <IconMathFunction {...DOC_ICON_PROPS} />;
    if (slug.includes("par")) return <IconFileSpreadsheet {...DOC_ICON_PROPS} />;
    if (slug.includes("getting-started") || slug.includes("game-package") || slug.includes("serialization")) return <IconBook2 {...DOC_ICON_PROPS} />;
    return <IconFileText {...DOC_ICON_PROPS} />;
}

// Docs navigation is rendered inside AppShellLayout's navbar slot, so it can
// close the mobile drawer through the same context the project tabs use. A
// selected document must reveal its content immediately instead of leaving the
// full-screen drawer in front of it.
function DocsSectionLink({to, label, icon, active}: {to: string; label: string; icon: ReactNode; active: boolean}) {
    const closeNavbar = useCloseNavbar();
    return (
        <NavLink
            component={Link}
            to={to}
            leftSection={icon}
            label={label}
            active={active}
            onClick={closeNavbar}
        />
    );
}

function DocsExternalLink() {
    const closeNavbar = useCloseNavbar();
    return (
        <NavLink
            component="a"
            href="https://github.com/fromstan/pokie-examples"
            target="_blank"
            rel="noreferrer"
            leftSection={<IconExternalLink size={16} stroke={1.7} aria-hidden="true" />}
            label="Example games"
            onClick={closeNavbar}
        />
    );
}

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
    const navigate = useNavigate();
    const requested = DOCUMENTS.find((entry) => entry.slug.toLowerCase() === doc.toLowerCase());
    const selected = requested ?? DOCUMENTS[0];
    const notFound = requested === undefined;
    const [source, setSource] = useState<string>();
    const [navSearch, setNavSearch] = useState("");
    useDocumentTitle(`${notFound ? "Documentation not found" : selected.title} · POKIE Studio`);
    const visibleDocuments = useMemo(() => {
        const needle = navSearch.trim().toLocaleLowerCase();
        return needle.length === 0
            ? DOCUMENTS
            : DOCUMENTS.filter((entry) => entry.title.toLocaleLowerCase().includes(needle));
    }, [navSearch]);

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
            breadcrumbs={[
                {label: "Documentation", onClick: () => navigate("/docs/README")},
                {label: notFound ? "Not found" : selected.title},
            ]}
            navbar={(
                <Stack gap="xs">
                    <Text className="docs-nav-title" fw={700}>Documentation</Text>
                    <Anchor className="docs-nav-back" component={Link} to="/home/design" size="sm" style={{display: "inline-flex", alignItems: "center", gap: 4}}>
                        <IconArrowLeft size={14} stroke={1.7} aria-hidden="true" /> Back to Studio
                    </Anchor>
                    <TextInput
                        size="xs"
                        leftSection={<IconSearch size={14} stroke={1.7} aria-hidden="true" />}
                        placeholder="Search documentation"
                        aria-label="Search documentation"
                        value={navSearch}
                        onChange={(event) => setNavSearch(event.currentTarget.value)}
                    />
                    <nav aria-label="Documentation sections">
                        <Stack gap={2}>
                            {visibleDocuments.map((entry) => (
                                <DocsSectionLink
                                    key={entry.slug}
                                    to={`/docs/${entry.slug}`}
                                    label={entry.title}
                                    icon={docIcon(entry.slug)}
                                    active={!notFound && entry.slug === selected.slug}
                                />
                            ))}
                            {visibleDocuments.length === 0 && (
                                <Text size="sm" c="dimmed" px="xs">
                                    No documents match “{navSearch.trim()}”.
                                </Text>
                            )}
                            <DocsExternalLink />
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
