import {Button, Group, List, Text, TextInput} from "@mantine/core";
import {useState} from "react";
import {addBet, duplicateBetAt, moveBetAt, removeBetAt, setBetAt} from "../../domain/blueprintFormOps";
import {randomBets} from "../../domain/gameRandomizer";
import {getPositiveDesignNumberError, parseNumericDraft} from "../../domain/numericInput";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {BufferedNumberInput} from "../common/BufferedNumberInput";
import {PageSection} from "../common/PageSection";
import {QuickActions} from "../common/QuickActions";
import {RowActions} from "../common/RowActions";

function asNumberList(value: unknown): number[] {
    return Array.isArray(value) ? value.filter((item): item is number => typeof item === "number") : [];
}

export function BetsList({blueprint, mutate}: {blueprint: Record<string, unknown>; mutate: BlueprintMutate}) {
    const bets = asNumberList(blueprint.availableBets);
    const [newBet, setNewBet] = useState("");
    const [newBetError, setNewBetError] = useState<string>();

    return (
        <PageSection legend="Available bets">
            <Group gap="xs" mb="xs" wrap="wrap" data-pokie-bets-toolbar="true">
                <Button variant="default" onClick={() => mutate((draft) => {
                    draft.availableBets = randomBets();
                })} data-pokie-bets-random="true">
                    Random
                </Button>
                <Text size="xs" c="dimmed">Creates a realistic whole-number bet ladder from low to high.</Text>
            </Group>
            <Text size="xs" c="dimmed" mb="xs">
                These are the ordinary bet levels a player can choose. Bet modes are an optional advanced layer
                for ante, buy-feature or metadata-only variants, not a second list of bet levels.
            </Text>
            <List listStyleType="none" spacing={4}>
                {bets.map((bet, index) => (
                    <List.Item key={index}>
                        <Group gap="xs">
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
                            <RowActions
                                itemLabel={`bet ${index + 1}`}
                                onDuplicate={() => mutate((b) => duplicateBetAt(b, index))}
                                onRemove={() => mutate((b) => removeBetAt(b, index))}
                                onMoveUp={index > 0 ? () => mutate((b) => moveBetAt(b, index, index - 1)) : undefined}
                                onMoveDown={index < bets.length - 1 ? () => mutate((b) => moveBetAt(b, index, index + 1)) : undefined}
                            />
                        </Group>
                    </List.Item>
                ))}
            </List>
            <QuickActions>
                <TextInput
                    placeholder="New bet amount"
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
                        setNewBet("");
                        setNewBetError(undefined);
                    }}
                >
                    Add bet
                </Button>
            </QuickActions>
        </PageSection>
    );
}
