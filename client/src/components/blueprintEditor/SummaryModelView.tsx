import type {GameModelProjection} from "../../api/types";
import type {SymbolArtwork} from "../common/SymbolPresentation";
import {SummaryBetsPanel, SummaryBasicsPanel, SummaryLayoutPanel, SummaryLimitsPanel, SummaryPaytablePanel, SummarySymbolsPanel} from "./SummaryInfoPanels";
import {SummaryMechanicsPanel} from "./SummaryMechanicsPanel";
import {SummaryReelsPanel} from "./SummaryReelsPanel";

/**
 * Summary model board. Every section is a filled card with its own icon head and edges; related
 * cards share a row only when their compact contents stay readable side by side.
 */
export function SummaryModelView({
    projection,
    artwork,
    reelsSampleControls,
}: {
    projection: GameModelProjection;
    artwork?: SymbolArtwork;
    reelsSampleControls?: {onNewSample: () => void; loading: boolean};
}) {
    const symbols = projection.symbols.status === "available" ? projection.symbols.data : [];
    return (
        <div className="studio-summary-sections">
            <SummaryBasicsPanel section={projection.basics} />
            <SummaryLimitsPanel section={projection.limits} />
            <SummaryLayoutPanel section={projection.layout} />
            <SummarySymbolsPanel section={projection.symbols} artwork={artwork} />
            <SummaryPaytablePanel section={projection.paytable} symbols={symbols} artwork={artwork} />
            <SummaryReelsPanel
                section={projection.reels}
                symbols={symbols}
                artwork={artwork}
                sampleControls={reelsSampleControls}
            />
            <SummaryBetsPanel section={projection.betsAndModes} />
            <SummaryMechanicsPanel section={projection.mechanics} />
        </div>
    );
}
