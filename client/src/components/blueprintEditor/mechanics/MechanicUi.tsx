import {Badge, Button, Group, Paper, Stack, Text} from "@mantine/core";
import type {ReactNode} from "react";
import type {MechanicStartingPreset} from "../../../domain/mechanicPresets";

/** One preset option with the concrete numbers it writes, not just a vague name. */
export type PresetOption = {
    value: MechanicStartingPreset;
    /** Two or three concrete values, for example "3 respins · cap 30". */
    summary: string;
};

/**
 * Starting values are a real choice, so each option shows what it changes. The cards stay buttons
 * with radio semantics: name plus the values that land in the draft.
 */
export function PresetCards({
    mechanic,
    label,
    options,
    value,
    onChange,
}: {
    mechanic: string;
    label: string;
    options: readonly PresetOption[];
    value: MechanicStartingPreset;
    onChange: (preset: MechanicStartingPreset) => void;
}) {
    return (
        <div className="studio-mechanic-presets" role="radiogroup" aria-label={label} data-pokie-mechanic-preset={mechanic}>
            {options.map((option) => (
                <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={value === option.value}
                    className="studio-mechanic-preset"
                    data-active={value === option.value}
                    onClick={() => onChange(option.value)}
                >
                    <span className="studio-mechanic-preset-name">{PRESET_NAMES[option.value]}</span>
                    <span className="studio-mechanic-preset-summary">{option.summary}</span>
                </button>
            ))}
        </div>
    );
}

const PRESET_NAMES: Record<MechanicStartingPreset, string> = {
    safe: "Demo",
    conservative: "Conservative",
    generous: "Generous",
};

/**
 * The shared "choose starting values, then add" block. A single short note replaces the old wall of
 * copy; the preset summaries above already say what each option writes.
 */
export function StartingValues({
    mechanic,
    label,
    options,
    value,
    onChange,
    addLabel,
    onAdd,
    disabled,
    disabledReason,
}: {
    mechanic: string;
    label: string;
    options: readonly PresetOption[];
    value: MechanicStartingPreset;
    onChange: (preset: MechanicStartingPreset) => void;
    addLabel: string;
    onAdd: () => void;
    disabled?: boolean;
    disabledReason?: string;
}) {
    return (
        <Stack gap="md">
            <div>
                <Text size="xs" fw={700} c="dimmed" className="studio-mechanic-label">Starting values</Text>
                <PresetCards mechanic={mechanic} label={label} options={options} value={value} onChange={onChange} />
            </div>
            <Group justify="space-between" align="center" gap="md">
                <Text size="xs" c="dimmed">
                    Starting numbers only; exact math and simulation decide the balance.
                </Text>
                <Button variant="default" onClick={onAdd} disabled={disabled} title={disabled ? disabledReason : undefined}>
                    {addLabel}
                </Button>
            </Group>
        </Stack>
    );
}

/** Two-column field grid that keeps every control inside its column. */
export function FieldGrid({children}: {children: ReactNode}) {
    return <div className="studio-mechanic-fields">{children}</div>;
}

/** A block that needs the full editor width, such as a list of outcomes or rules. */
export function FieldFull({children}: {children: ReactNode}) {
    return <div className="studio-mechanic-field-full">{children}</div>;
}

/** Small bordered group used for one outcome, rule or symbol effect. */
export function SubCard({
    title,
    detail,
    action,
    children,
}: {
    title: ReactNode;
    detail?: ReactNode;
    action?: ReactNode;
    children: ReactNode;
}) {
    return (
        <Paper withBorder radius="sm" p="sm" className="studio-mechanic-subcard">
            <Group justify="space-between" align="center" gap="xs" mb="xs">
                <Group gap={6} align="center">
                    <Text fw={600} size="sm">{title}</Text>
                    {detail !== undefined && <Badge variant="light" color="gray" tt="none">{detail}</Badge>}
                </Group>
                {action}
            </Group>
            {children}
        </Paper>
    );
}

/** An authored object with an unexpected shape can still be removed without editing JSON. */
export function InvalidMechanic({onRemove}: {onRemove: () => void}) {
    return (
        <Stack gap="sm">
            <Text size="sm" c="dimmed">This mechanic has an unsupported shape in the draft.</Text>
            <Button variant="default" color="red" onClick={onRemove}>Remove mechanic</Button>
        </Stack>
    );
}

export function RemoveMechanic({label, onRemove}: {label: string; onRemove: () => void}) {
    return (
        <Group justify="flex-end">
            <Button variant="subtle" color="red" size="xs" onClick={onRemove}>Remove {label}</Button>
        </Group>
    );
}
