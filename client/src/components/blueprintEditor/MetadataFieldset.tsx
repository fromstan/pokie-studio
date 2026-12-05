import {ActionIcon, Button, Group, SimpleGrid, Text, TextInput} from "@mantine/core";
import {IconCheck, IconDice5} from "@tabler/icons-react";
import {BufferedNumberInput} from "../common/BufferedNumberInput";
import {useEffect, useRef, useState} from "react";
import type {ValidationIssue} from "../../api/types";
import {fieldErrorMessage, fieldWarningMessage} from "../../domain/interpret/BlueprintSections";
import {getPositiveDesignNumberError} from "../../domain/numericInput";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {createRandomGameName, deriveGameIdFromName} from "../../domain/gameIdentity";
import {FieldWarningText} from "../common/FieldWarningText";
import {PageSection} from "../common/PageSection";

function toRecordCopy(value: unknown): Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value) ? {...(value as Record<string, unknown>)} : {};
}

function readMaxWin(blueprint: Record<string, unknown>): number | undefined {
    const maxWin = blueprint.maxWin;
    if (typeof maxWin !== "object" || maxWin === null || Array.isArray(maxWin)) return undefined;
    const value = (maxWin as Record<string, unknown>).value;
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

type InfoField = "id" | "name" | "version" | "description" | "author";

// `legend` defaults to "Metadata" (the raw/non-guided editor's own, unchanged label) -- the guided
// Design Game editor's "Game basics" section overrides it, so this component's own default behavior
// stays exactly what it was before reels/rows moved out to LayoutFieldset. `issues` defaults to `[]` for
// the same reason -- the raw editor never passes any, so it never shows field-level errors, unchanged.
export function MetadataFieldset({
    blueprint,
    mutate,
    legend = "Metadata",
    issues = [],
    gameIdConflict,
    onGameIdChanged,
    embedded = false,
}: {
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
    legend?: string;
    issues?: ValidationIssue[];
    gameIdConflict?: {suggestedGameId?: string; onUseSuggested?: () => void};
    onGameIdChanged?: () => void;
    /** The enclosing section already owns the heading and card frame. */
    embedded?: boolean;
}) {
    const info = toRecordCopy(blueprint.info);
    const gameIdRef = useRef<HTMLInputElement>(null);
    const [suggestedName, setSuggestedName] = useState<string>(() => createRandomGameName());
    const suggestedGameId = gameIdConflict?.suggestedGameId;
    const hasGameIdConflict = gameIdConflict !== undefined;
    useEffect(() => {
        if (!hasGameIdConflict) return;
        gameIdRef.current?.focus();
        gameIdRef.current?.scrollIntoView({behavior: "smooth", block: "center"});
    }, [hasGameIdConflict, suggestedGameId]);
    const readInfo = (field: InfoField): string => (typeof info[field] === "string" ? (info[field] as string) : "");
    const maxWin = readMaxWin(blueprint);

    const setInfoField = (field: InfoField, value: string): void => {
        if (readInfo(field) === value) return;
        mutate((b) => {
            const nextInfo = toRecordCopy(b.info);
            if (value.length === 0 && field !== "id" && field !== "name" && field !== "version") {
                Reflect.deleteProperty(nextInfo, field);
            } else {
                nextInfo[field] = value;
            }
            b.info = nextInfo;
        });
        if (field === "id") onGameIdChanged?.();
    };

    // A project's initial id is a deterministic convenience derived from its Name.  Once somebody
    // types a different Game id it is theirs: later Name edits never overwrite that explicit choice.
    const setName = (value: string): void => {
        if (readInfo("name") === value) return;
        const previousName = readInfo("name");
        const previousId = readInfo("id");
        const willDeriveId = previousId.length === 0 || previousId === deriveGameIdFromName(previousName);
        mutate((b) => {
            const nextInfo = toRecordCopy(b.info);
            nextInfo.name = value;
            if (willDeriveId) {
                nextInfo.id = deriveGameIdFromName(value);
            }
            b.info = nextInfo;
        });
        if (willDeriveId) onGameIdChanged?.();
    };

    const nameValue = readInfo("name");
    const suggestedId = deriveGameIdFromName(suggestedName);
    const useSuggestion = (): void => {
        const previousId = readInfo("id");
        const willDeriveId = previousId.length === 0 || previousId === deriveGameIdFromName(nameValue);
        mutate((b) => {
            const nextInfo = toRecordCopy(b.info);
            nextInfo.name = suggestedName;
            if (willDeriveId) {
                nextInfo.id = suggestedId;
            }
            b.info = nextInfo;
        });
        if (willDeriveId) onGameIdChanged?.();
        setSuggestedName(createRandomGameName());
    };
    const rollTitle = (): void => {
        const name = createRandomGameName();
        setSuggestedName(name);
        if (nameValue.length > 0) {
            const previousId = readInfo("id");
            const willDeriveId = previousId.length === 0 || previousId === deriveGameIdFromName(nameValue);
            mutate((b) => {
                const nextInfo = toRecordCopy(b.info);
                nextInfo.name = name;
                if (willDeriveId) {
                    nextInfo.id = deriveGameIdFromName(name);
                }
                b.info = nextInfo;
            });
            if (willDeriveId) onGameIdChanged?.();
        }
    };

    return (
        <PageSection legend={legend} variant={embedded ? "plain" : "card"} showLegend={!embedded}>
            <SimpleGrid cols={{base: 1, sm: 2}} spacing="sm">
                <div>
                    <TextInput
                        label="Game name"
                        withAsterisk
                        required
                        aria-label="Game name"
                        description={nameValue.length === 0
                            ? "Type your own, or use the suggested title."
                            : "Display title in Studio and Projects. Spaces are fine."}
                        rightSection={(
                            <ActionIcon
                                type="button"
                                variant="subtle"
                                color="gray"
                                size="md"
                                aria-label="Generate a random title"
                                title="Generate a random title"
                                onClick={rollTitle}
                            >
                                <IconDice5 size={16} stroke={1.7} aria-hidden="true" />
                            </ActionIcon>
                        )}
                        rightSectionPointerEvents="all"
                        placeholder={suggestedName}
                        value={nameValue}
                        // Native input must update the event-time draft before Save/Open completes,
                        // even while focus remains here. onChange also covers change-only controls.
                        onInput={(event) => setName(event.currentTarget.value)}
                        onChange={(event) => setName(event.currentTarget.value)}
                        error={fieldErrorMessage(issues, "info.name")}
                    />
                    {nameValue.length === 0 && (
                        <Button
                            variant="subtle"
                            size="compact-xs"
                            mt={4}
                            leftSection={<IconCheck size={14} stroke={1.7} aria-hidden="true" />}
                            onClick={useSuggestion}
                        >
                            Use suggested title
                        </Button>
                    )}
                    <FieldWarningText message={fieldWarningMessage(issues, "info.name")} />
                </div>
                <div>
                    <TextInput
                        ref={gameIdRef}
                        label="Game id"
                        withAsterisk
                        required
                        aria-label="Game id"
                        description="Stable key for files and project identity. Lowercase letters, numbers and hyphens. Auto-filled from Game name."
                        placeholder={nameValue.length === 0 ? suggestedId : "Auto-filled from Game name"}
                        value={readInfo("id")}
                        onInput={(event) => setInfoField("id", event.currentTarget.value)}
                        onChange={(event) => setInfoField("id", event.currentTarget.value)}
                        error={fieldErrorMessage(issues, "info.id") ?? (gameIdConflict === undefined ? undefined : "That Game id is already taken.")}
                    />
                    {gameIdConflict !== undefined && (
                        gameIdConflict.suggestedGameId !== undefined && gameIdConflict.onUseSuggested !== undefined ? (
                            <Group gap={4} mt={2}>
                                <Text size="xs" c="dimmed">Try</Text>
                                <Button size="compact-xs" variant="subtle" onClick={gameIdConflict.onUseSuggested}>
                                    {gameIdConflict.suggestedGameId}
                                </Button>
                            </Group>
                        ) : (
                            <Text size="xs" c="dimmed" mt={2}>
                                Choose a different id. The server could not name a free sibling id to try.
                            </Text>
                        )
                    )}
                    <FieldWarningText message={fieldWarningMessage(issues, "info.id")} />
                </div>
                <div>
                    <TextInput
                        label="Version"
                        withAsterisk
                        required
                        aria-label="Version"
                        value={readInfo("version")}
                        onInput={(event) => setInfoField("version", event.currentTarget.value)}
                        onChange={(event) => setInfoField("version", event.currentTarget.value)}
                        error={fieldErrorMessage(issues, "info.version")}
                    />
                    <FieldWarningText message={fieldWarningMessage(issues, "info.version")} />
                </div>
                <TextInput
                    label="Description (optional)"
                    value={readInfo("description")}
                    onInput={(event) => setInfoField("description", event.currentTarget.value)}
                    onChange={(event) => setInfoField("description", event.currentTarget.value)}
                />
                <TextInput
                    label="Author (optional)"
                    value={readInfo("author")}
                    onInput={(event) => setInfoField("author", event.currentTarget.value)}
                    onChange={(event) => setInfoField("author", event.currentTarget.value)}
                />
            </SimpleGrid>
            <Group align="end" gap="xs" mt="sm" wrap="wrap">
                <BufferedNumberInput
                    aria-label="Max win cap"
                    label="Max win cap (× bet, optional)"
                    description="Caps one paid round incl. free games. Leave blank for no cap."
                    value={maxWin ?? ""}
                    fieldIssueKey="max-win"
                    rejectBehavior="keep"
                    allowEmpty
                    onEmpty={() => {
                        if (maxWin === undefined) return;
                        mutate((b) => {
                            Reflect.deleteProperty(b, "maxWin");
                        });
                    }}
                    validate={(value) => getPositiveDesignNumberError(value, "max win cap")}
                    onCommit={(value) => {
                        const invalid = getPositiveDesignNumberError(value, "max win cap");
                        if (invalid !== undefined) return invalid;
                        mutate((b) => {
                            b.maxWin = {value, unit: "betMultiple"};
                        });
                    }}
                    error={fieldErrorMessage(issues, "maxWin.value")}
                />
                {maxWin !== undefined && (
                    <Button
                        variant="subtle"
                        size="xs"
                        onClick={() => mutate((b) => {
                            Reflect.deleteProperty(b, "maxWin");
                        })}
                    >
                        Remove cap
                    </Button>
                )}
            </Group>
            <FieldWarningText message={fieldWarningMessage(issues, "maxWin")} />
        </PageSection>
    );
}
