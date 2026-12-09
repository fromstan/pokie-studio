import {Button, Group, Modal, Stack, Text, TextInput} from "@mantine/core";
import {useEffect, useState} from "react";
import {saveCustomPaylineSet} from "../../domain/customPaylineSets";

// Saving a reusable payline preset belongs beside the payline authoring controls, not inside the
// preset picker where the user first discovers it. The picker only lists and applies saved presets.
export function SavePaylinePresetModal({
    opened,
    onClose,
    reels,
    rows,
    lines,
}: {
    opened: boolean;
    onClose: () => void;
    reels: number;
    rows: number;
    lines: number[][];
}) {
    const [name, setName] = useState("");

    useEffect(() => {
        if (opened) setName("");
    }, [opened]);

    const canSave = name.trim().length > 0 && lines.length > 0;

    const handleSave = (): void => {
        if (!canSave) return;
        saveCustomPaylineSet(name.trim(), reels, rows, lines);
        onClose();
    };

    return (
        <Modal opened={opened} onClose={onClose} title="Save payline preset" size="sm">
            <Stack gap="md">
                <Text size="sm" c="dimmed">
                    Saves the current {lines.length} {lines.length === 1 ? "line" : "lines"} on the {reels} × {rows}{" "}
                    board as a reusable custom preset. Custom presets stay in this browser.
                </Text>
                <TextInput
                    label="Preset name"
                    placeholder="e.g. My 10-line layout"
                    value={name}
                    onChange={(event) => setName(event.currentTarget.value)}
                    data-autofocus
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.preventDefault();
                            handleSave();
                        }
                    }}
                />
                <Group justify="flex-end">
                    <Button variant="default" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button onClick={handleSave} disabled={!canSave}>
                        Save preset
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
