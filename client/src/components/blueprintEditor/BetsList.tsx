import {Button, Group, Text, TextInput} from "@mantine/core";
import {notifications} from "@mantine/notifications";
import {useEffect, useRef, useState} from "react";
import {addBet, duplicateBetAt, moveBetAt, removeBetAt, setBetAt} from "../../domain/blueprintFormOps";
import {randomBets, suggestNextBet} from "../../domain/gameRandomizer";
import {useConfirm} from "../../hooks/useConfirm";
import {getPositiveDesignNumberError, parseNumericDraft} from "../../domain/numericInput";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {BufferedNumberInput} from "../common/BufferedNumberInput";
import {PickForMeButton} from "../common/PickForMeButton";
import {PageSection} from "../common/PageSection";
import {RowActions} from "../common/RowActions";

function asNumberList(value: unknown): number[] {
    return Array.isArray(value) ? value.filter((item): item is number => typeof item === "number") : [];
}

export function BetsList({blueprint, mutate}: {blueprint: Record<string, unknown>; mutate: BlueprintMutate}) {
    const confirm = useConfirm();
    const bets = asNumberList(blueprint.availableBets);
    const suggestion = suggestNextBet(bets);
    const [newBet, setNewBet] = useState(() => suggestion === undefined ? "" : String(suggestion));
    const [newBetError, setNewBetError] = useState<string>();
    const lastSuggestionRef = useRef(suggestion);

    useEffect(() => {
        const previousSuggestion = lastSuggestionRef.current;
        lastSuggestionRef.current = suggestion;
        setNewBet((current) => {
            if (current !== "" && (previousSuggestion === undefined || current !== String(previousSuggestion))) return current;
            return suggestion === undefined ? "" : String(suggestion);
        });
    }, [suggestion]);

    const randomizeBets = (): void => {
        const next = randomBets(bets);
        mutate((draft) => {
            draft.availableBets = next;
        });
        const nextSuggestion = suggestNextBet(next);
        setNewBet(nextSuggestion === undefined ? "" : String(nextSuggestion));
        setNewBetError(undefined);
        notifications.show({
            color: "teal",
            title: "Bets picked for you",
            message: `${next.join(", ")}.`,
        });
    };

    const deleteAllBets = (): void => {
        confirm("Delete every available bet? Bet modes that reference these levels may need review.", () => {
            mutate((draft) => {
                draft.availableBets = [];
            });
            setNewBet("1");
            setNewBetError(undefined);
            notifications.show({
                color: "gray",
                title: "Bets cleared",
                message: "Every available bet was removed.",
            });
        });
    };

    return (
        <PageSection legend="Available bets">
            <div className="studio-bets-toolbar" data-pokie-bets-toolbar="true">
                <Group gap="xs" wrap="wrap" align="center">
                    <PickForMeButton
                        onClick={randomizeBets}
                        data-pokie-bets-random="true"
                        title="Replace the bet ladder with a demo set."
                    />
                    <Text size="xs" c="dimmed">
                        These are the ordinary bet levels. Pick for me replaces the ladder.
                    </Text>
                </Group>
                <Button variant="light" color="red" onClick={deleteAllBets} disabled={bets.length === 0} data-pokie-bets-delete-all="true">
                    Delete all
                </Button>
            </div>
            {bets.length === 0 ? (
                <div className="studio-bets-empty">
                    <Text size="sm" c="dimmed">No bet levels yet. Add one below or use Pick for me.</Text>
                </div>
            ) : (
                <div className="studio-bets-grid" role="list">
                    {bets.map((bet, index) => (
                        <div className="studio-bet-item" role="listitem" key={index}>
                            <span className="studio-bet-order" aria-hidden="true">{index + 1}</span>
                            <div className="studio-bet-value">
                                <BufferedNumberInput
                                    aria-label={`Bet ${index + 1}`}
                                    value={bet}
                                    fieldIssueKey={`bet-${index}`}
                                    rejectBehavior="keep"
                                    validate={(value) => getPositiveDesignNumberError(value, "bet amount")}
                                    onCommit={(value) => {
                                        const invalid = getPositiveDesignNumberError(value, "bet amount");
                                        if (invalid !== undefined) return invalid;
                                        mutate((b) => setBetAt(b, index, value));
                                    }}
                                />
                            </div>
                            <RowActions
                                itemLabel={`bet ${index + 1}`}
                                onDuplicate={() => mutate((b) => duplicateBetAt(b, index))}
                                onRemove={() => mutate((b) => removeBetAt(b, index))}
                                onMoveUp={index > 0 ? () => mutate((b) => moveBetAt(b, index, index - 1)) : undefined}
                                onMoveDown={index < bets.length - 1 ? () => mutate((b) => moveBetAt(b, index, index + 1)) : undefined}
                            />
                        </div>
                    ))}
                </div>
            )}
            <div className="studio-bet-add-panel">
                <div>
                    <Text size="sm" fw={600}>Add a bet</Text>
                    <Text size="xs" c="dimmed">Suggests the next level.</Text>
                </div>
                <Group align="flex-start" gap="xs" wrap="wrap">
                    <TextInput
                        placeholder="Bet amount"
                        aria-label="New bet amount"
                        inputMode="decimal"
                        value={newBet}
                        error={newBetError}
                        onChange={(event) => {
                            setNewBet(event.currentTarget.value);
                            setNewBetError(undefined);
                        }}
                    />
                    <Button
                        variant="default"
                        onClick={() => {
                            const value = parseNumericDraft(newBet);
                            if (value === undefined) {
                                setNewBetError("Enter a bet amount greater than 0.");
                                return;
                            }
                            const invalid = getPositiveDesignNumberError(value, "bet amount");
                            if (invalid !== undefined) {
                                setNewBetError(invalid);
                                return;
                            }
                            if (bets.includes(value)) {
                                setNewBetError(`${value} is already an available bet. Edit that level instead.`);
                                return;
                            }
                            mutate((b) => addBet(b, value));
                            const nextSuggestion = suggestNextBet([...bets, value]);
                            setNewBet(nextSuggestion === undefined ? "" : String(nextSuggestion));
                            setNewBetError(undefined);
                        }}
                    >
                        Add bet
                    </Button>
                </Group>
            </div>
        </PageSection>
    );
}
