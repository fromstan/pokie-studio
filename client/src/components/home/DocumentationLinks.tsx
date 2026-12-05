import {Anchor, Group, Text} from "@mantine/core";
import {IconBook, IconBook2, IconExternalLink, IconRocket, IconTerminal2} from "@tabler/icons-react";
import type {ReactNode} from "react";
import {Link} from "react-router-dom";

const EXAMPLES = "https://github.com/fromstan/pokie-examples";
const CLI_REFERENCE = "https://github.com/fromstan/pokie-cli/blob/master/docs/cli.md";

// One compact row below the Home tabs, regardless of which tab is active. The guides are bundled
// from this installation and open inside Studio; only the separate examples repository is external.
function DocLink({href, to, external = false, icon, children}: {href?: string; to?: string; external?: boolean; icon: ReactNode; children: ReactNode}) {
    const content = <><span aria-hidden="true" style={{display: "inline-flex"}}>{icon}</span>{children}</>;
    return external
        ? <Anchor href={href} target="_blank" rel="noreferrer" size="sm" style={{display: "inline-flex", alignItems: "center", gap: 4}}>{content}</Anchor>
        : <Anchor component={Link} to={to ?? "/docs/README"} size="sm" style={{display: "inline-flex", alignItems: "center", gap: 4}}>{content}</Anchor>;
}

export function DocumentationLinks() {
    return (
        <Group gap="xs" align="center" wrap="wrap" aria-label="Documentation">
            <Text size="sm" fw={600}>Documentation</Text>
            <Text size="sm" c="dimmed" aria-hidden="true">·</Text>
            <DocLink to="/docs/README" icon={<IconBook size={14} stroke={1.7} />}>
                Overview
            </DocLink>
            <DocLink to="/docs/getting-started" icon={<IconRocket size={14} stroke={1.7} />}>
                Getting started
            </DocLink>
            <DocLink to="/docs/glossary" icon={<IconBook2 size={14} stroke={1.7} />}>
                Glossary
            </DocLink>
            <DocLink href={CLI_REFERENCE} external icon={<IconTerminal2 size={14} stroke={1.7} />}>
                CLI reference
            </DocLink>
            <DocLink href={EXAMPLES} external icon={<IconExternalLink size={14} stroke={1.7} />}>
                Example games
            </DocLink>
        </Group>
    );
}
