import {SegmentedControl} from "@mantine/core";
import {MECHANIC_PRESET_LABELS, type MechanicStartingPreset} from "../../domain/mechanicPresets";

/**
 * One consistent author choice before a mechanic is added. The selected preset only supplies
 * starting numbers; the ordinary fields remain editable and exact math/simulation remain the proof.
 */
export function MechanicPresetSelect({
    mechanic,
    value,
    onChange,
}: {
    mechanic: string;
    value: MechanicStartingPreset;
    onChange: (preset: MechanicStartingPreset) => void;
}) {
    return (
        <div data-pokie-mechanic-preset={mechanic}>
            <SegmentedControl
                size="xs"
                fullWidth
                aria-label={`${mechanic} starting preset`}
                value={value}
                onChange={(next) => onChange(next === "conservative" || next === "generous" ? next : "safe")}
                data={[
                    {label: MECHANIC_PRESET_LABELS.safe, value: "safe"},
                    {label: MECHANIC_PRESET_LABELS.conservative, value: "conservative"},
                    {label: MECHANIC_PRESET_LABELS.generous, value: "generous"},
                ]}
            />
        </div>
    );
}
