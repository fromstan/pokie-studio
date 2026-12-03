import {Anchor, List, Title} from "@mantine/core";
import {Link} from "react-router-dom";

const EXAMPLES = "https://github.com/fromstan/pokie-examples";
const CLI_REFERENCE = "https://github.com/fromstan/pokie-cli/blob/master/docs/cli.md";

// Always visible below the Home tabs, regardless of which tab is active. The guides are bundled from
// this installation and open inside Studio; only the separate examples repository is external.
export function DocumentationLinks() {
    return (
        <div>
            <Title order={2} size="h4" mb="xs">
                Documentation
            </Title>
            <List size="sm">
                <List.Item>
                    <Anchor component={Link} to="/docs/README">
                        Documentation
                    </Anchor>
                </List.Item>
                <List.Item>
                    <Anchor component={Link} to="/docs/getting-started">
                        Getting started
                    </Anchor>
                </List.Item>
                <List.Item>
                    <Anchor component={Link} to="/docs/glossary">
                        Glossary
                    </Anchor>
                </List.Item>
                <List.Item>
                    <Anchor href={CLI_REFERENCE} target="_blank" rel="noreferrer">
                        CLI reference
                    </Anchor>
                </List.Item>
                <List.Item>
                    <Anchor href={EXAMPLES} target="_blank" rel="noreferrer">
                        Example games
                    </Anchor>
                </List.Item>
            </List>
        </div>
    );
}
