import {Text} from "@mantine/core";
import type {ValidationIssue} from "../../api/types";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {LayoutFieldset} from "./LayoutFieldset";
import {PaylinesEditor} from "./PaylinesEditor";
import {isLineWinModel} from "./WinModelControls";

/**
 * The Layout page is a two-pane board and paylines workspace on wide screens: board dimensions and
 * win evaluation stay in a narrow left rail while the authored payline cards use the larger right
 * pane. Ways and cluster games have no payline pane, so the board setup becomes a single readable
 * column instead of leaving an empty half-page.
 */
export function LayoutWorkspace({
    blueprint,
    mutate,
    issues,
    validationRevealed,
}: {
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
    issues: ValidationIssue[];
    validationRevealed: boolean;
}) {
    const hasPaylines = isLineWinModel(blueprint);

    return (
        <div
            className={`studio-layout-split${hasPaylines ? "" : " studio-layout-split--single"}`}
            data-pokie-layout-workspace="true"
        >
            <section className="studio-layout-pane studio-layout-pane--board" aria-labelledby="layout-board-heading">
                <Text component="h2" id="layout-board-heading" className="studio-layout-pane-title">Board</Text>
                <LayoutFieldset embedded blueprint={blueprint} mutate={mutate} issues={issues} />
            </section>
            {hasPaylines && (
                <section className="studio-layout-pane studio-layout-pane--paylines" aria-labelledby="layout-paylines-heading">
                    <Text component="h2" id="layout-paylines-heading" className="studio-layout-pane-title">Paylines</Text>
                    <PaylinesEditor embedded blueprint={blueprint} mutate={mutate} showRequired={validationRevealed} />
                </section>
            )}
        </div>
    );
}
