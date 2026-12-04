import {Anchor, Group, Text} from "@mantine/core";
import {Link} from "react-router-dom";

const EXAMPLES = "https://github.com/fromstan/pokie-examples";
const CLI_REFERENCE = "https://github.com/fromstan/pokie-cli/blob/master/docs/cli.md";

// One compact row below the Home tabs, regardless of which tab is active. The guides are bundled
// from this installation and open inside Studio; only the separate examples repository is external.
export function DocumentationLinks() {
    return (
        <Group gap="xs" align="center" wrap="wrap" aria-label="Documentation">
            <Text size="sm" fw={600}>Documentation</Text>
            <Text size="sm" c="dimmed" aria-hidden="true">·</Text>
            <Anchor component={Link} to="/docs/README" size="sm">
                Overview
            </Anchor>
            <Anchor component={Link} to="/docs/getting-started" size="sm">
                Getting started
            </Anchor>
            <Anchor component={Link} to="/docs/glossary" size="sm">
                Glossary
            </Anchor>
            <Anchor href={CLI_REFERENCE} target="_blank" rel="noreferrer" size="sm">
                CLI reference
            </Anchor>
            <Anchor href={EXAMPLES} target="_blank" rel="noreferrer" size="sm">
                Example games
            </Anchor>
        </Group>
    );
}
