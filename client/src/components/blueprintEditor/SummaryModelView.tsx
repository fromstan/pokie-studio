import type {GameModelProjection} from "../../api/types";
import {getReelGenerationMode} from "../../domain/blueprintFormOps";
import type {BlueprintSectionId} from "../../domain/interpret/BlueprintSections";
import type {SymbolArtwork} from "../common/SymbolPresentation";
import {SummaryBetsPanel, SummaryBasicsPanel, SummaryLayoutPanel, SummaryLimitsPanel, SummaryPaytablePanel, SummarySymbolsPanel} from "./SummaryInfoPanels";
import {SummaryMechanicsPanel} from "./SummaryMechanicsPanel";
import {ReelCombinationExplorer} from "./ReelCombinationExplorer";
import {SummaryReelsPanel} from "./SummaryReelsPanel";

/**
 * Overview model board. Every section is a filled card with its own icon head and edges; related
 * cards share a row only when their compact contents stay readable side by side. Each card can open
 * the editor for the section it summarizes.
 */
export function SummaryModelView({
    projection,
    blueprint,
    artwork,
    reelsSampleControls,
    onEditSection,
}: {
    projection: GameModelProjection;
    blueprint: Record<string, unknown>;
    artwork?: SymbolArtwork;
    reelsSampleControls?: {onNewSample: () => void; loading: boolean};
    onEditSection?: (section: BlueprintSectionId) => void;
}) {
    const symbols = projection.symbols.status === "available" ? projection.symbols.data : [];
    const reelMode = getReelGenerationMode(blueprint);
    const editProps = (section: BlueprintSectionId) => onEditSection === undefined
        ? {}
        : {onEdit: () => onEditSection(section), editId: section};
    return (
        <div className="studio-summary-sections">
            <SummaryBasicsPanel section={projection.basics} {...editProps("basics")} />
            <SummaryLimitsPanel section={projection.limits} {...editProps("bets")} />
            <SummaryLayoutPanel section={projection.layout} {...editProps("layout")} />
            <SummarySymbolsPanel section={projection.symbols} artwork={artwork} {...editProps("symbols")} />
            <SummaryPaytablePanel section={projection.paytable} symbols={symbols} artwork={artwork} {...editProps("paytable")} />
            <SummaryReelsPanel
                section={projection.reels}
                symbols={symbols}
                artwork={artwork}
                sampleControls={reelsSampleControls}
                {...editProps("reels")}
            />
            {(reelMode === "default" || reelMode === "reelStrips" || reelMode === "reelStripGeneration") && (
                <ReelCombinationExplorer embedded blueprint={blueprint} mode={reelMode} />
            )}
            <SummaryBetsPanel section={projection.betsAndModes} {...editProps("bets")} />
            <SummaryMechanicsPanel section={projection.mechanics} {...editProps("mechanics")} />
        </div>
    );
}
