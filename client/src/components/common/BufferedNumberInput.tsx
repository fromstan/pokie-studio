import {TextInput, type TextInputProps} from "@mantine/core";
import {useEffect, useRef, useState} from "react";
import type {ReactNode} from "react";
import {useFieldIssueReporter} from "../../context/BlueprintFieldIssuesContext";
import {parseNumericDraft} from "../../domain/numericInput";

type CommitResult = boolean | string | void;

type BufferedNumberInputProps = Omit<TextInputProps, "value" | "onChange" | "onBlur" | "onFocus" | "error"> & {
    value: number | string;
    /**
     * Commit the parsed number. Returning `false` or an error string rejects the draft instead of
     * pretending it was accepted; the visible error never lets Save persist a different value.
     */
    onCommit: (value: number) => CommitResult;
    /** Domain validation shown while the author types, before `onCommit` runs. */
    validate?: (value: number) => string | undefined;
    /** Optional field: a blank draft means "not set" and calls `onEmpty` instead of failing. */
    allowEmpty?: boolean;
    onEmpty?: () => void;
    /**
     * `"restore"` (the default) replaces an invalid blur with the last committed value and leaves an
     * inline error, matching the editor's long-standing list-row behavior. `"keep"` leaves the
     * rejected text visible and reports the field to the page so Save cannot persist a different
     * value while the screen shows it.
     */
    rejectBehavior?: "restore" | "keep";
    /**
     * A spin budget must update the page's summary on every valid keystroke. Design fields keep their
     * commit-on-blur behavior so a normal typing burst does not create one Undo snapshot per digit.
     */
    commitOnChange?: boolean;
    /** Marks this field invalid for the surrounding page while its draft cannot be saved. */
    fieldIssueKey?: string;
    /** Lets a caller outside a BlueprintFieldIssuesProvider see the same validity state. */
    onValidityChange?: (message: string | undefined) => void;
    /** Display format for a committed value; drafts are never rewritten while focused. */
    formatCommitted?: (value: number) => string;
    error?: ReactNode;
    onBlur?: TextInputProps["onBlur"];
    onFocus?: TextInputProps["onFocus"];
    // Kept for the previous NumberInput call sites. Text input has no steppers, but these still
    // describe the accepted range and are enforced below.
    min?: number;
    max?: number;
    step?: number;
    hideControls?: boolean;
};

// NumberInput renders through react-number-format, which silently drops characters it does not
// recognise: "1e3" became "13", "abc" became an empty field and a negative max-win draft could stay
// on screen while the model never received it. A text field keeps the exact draft so parsing and
// validation see what the author actually entered, and the visible error/restored value can never
// disagree with what Save will persist.
export function BufferedNumberInput({
    value,
    onCommit,
    validate,
    allowEmpty = false,
    onEmpty,
    rejectBehavior = "restore",
    commitOnChange = false,
    fieldIssueKey,
    onValidityChange,
    formatCommitted = String,
    error,
    min,
    max,
    step: _step,
    hideControls: _hideControls,
    onBlur,
    onFocus,
    ...rest
}: BufferedNumberInputProps) {
    const committedText = typeof value === "number" ? formatCommitted(value) : value;
    const [draft, setDraft] = useState(committedText);
    const [localError, setLocalError] = useState<string>();
    const focusedRef = useRef(false);
    const reportFieldIssue = useFieldIssueReporter(fieldIssueKey);

    const updateError = (message: string | undefined): void => {
        setLocalError(message);
        // Only a draft that stays visible needs to block Save. The restore behavior puts the committed
        // value back on screen, so there is no divergence left for the page to guard against.
        if (rejectBehavior === "keep") {
            reportFieldIssue(message);
        } else if (message === undefined) {
            reportFieldIssue(undefined);
        }
        onValidityChange?.(message);
    };

    useEffect(() => {
        // While the field is focused, its draft belongs to the author. A parent value change caused by
        // this field's own commit (or by a background scale) must not rewrite the text under the caret.
        if (focusedRef.current) {
            return;
        }
        setDraft(committedText);
        updateError(undefined);
        // updateError is recreated every render; its only dependencies are the stable reporter/callback.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [committedText]);

    const describeRangeError = (parsed: number): string | undefined => {
        const custom = validate?.(parsed);
        if (custom !== undefined) {
            return custom;
        }
        if (min !== undefined && parsed < min) {
            return `Enter a number of at least ${min}.`;
        }
        if (max !== undefined && parsed > max) {
            return `Enter a number no greater than ${max}.`;
        }
        return undefined;
    };

    const describeDraftError = (text: string): string | undefined => {
        if (text.trim().length === 0) {
            if (allowEmpty || committedText.length === 0) {
                return undefined;
            }
            return "Enter a number.";
        }
        const parsed = parseNumericDraft(text);
        return parsed === undefined ? "Enter a number." : describeRangeError(parsed);
    };

    const rejectDraft = (message: string): void => {
        updateError(message);
        if (rejectBehavior === "restore") {
            setDraft(committedText);
        }
    };

    const commitDraft = (text: string): void => {
        if (text.trim().length === 0) {
            if (allowEmpty) {
                onEmpty?.();
                updateError(undefined);
                setDraft("");
                return;
            }
            if (committedText.length === 0) {
                updateError(undefined);
                setDraft("");
                return;
            }
            rejectDraft("Enter a number.");
            return;
        }
        const parsed = parseNumericDraft(text);
        if (parsed === undefined) {
            rejectDraft("Enter a number.");
            return;
        }
        const rangeError = describeRangeError(parsed);
        if (rangeError !== undefined) {
            rejectDraft(rangeError);
            return;
        }
        const result = onCommit(parsed);
        if (result === false) {
            rejectDraft("That value isn't valid for this field.");
            return;
        }
        if (typeof result === "string") {
            rejectDraft(result);
            return;
        }
        updateError(undefined);
        setDraft(formatCommitted(parsed));
    };

    const handleChange = (text: string): void => {
        setDraft(text);
        const draftError = describeDraftError(text);
        updateError(draftError);
        if (!commitOnChange || draftError !== undefined || text.trim().length === 0) {
            return;
        }
        const parsed = parseNumericDraft(text);
        if (parsed === undefined) {
            return;
        }
        const result = onCommit(parsed);
        if (result === false) {
            updateError("That value isn't valid for this field.");
        } else if (typeof result === "string") {
            updateError(result);
        }
    };

    return (
        <TextInput
            {...rest}
            inputMode={rest.inputMode ?? "decimal"}
            value={draft}
            onChange={(event) => handleChange(event.currentTarget.value)}
            onFocus={(event) => {
                focusedRef.current = true;
                onFocus?.(event);
            }}
            onBlur={(event) => {
                focusedRef.current = false;
                if (commitOnChange) {
                    // A blank optional field must still run its explicit "not set" path.
                    if (draft.trim().length === 0) {
                        commitDraft(draft);
                    } else if (describeDraftError(draft) === undefined) {
                        // A valid scientific-notation draft has already updated the model; replace the
                        // shorthand with the number it meant so the field and the page cannot disagree.
                        const parsed = parseNumericDraft(draft);
                        if (parsed !== undefined) {
                            setDraft(formatCommitted(parsed));
                        }
                    }
                } else {
                    commitDraft(draft);
                }
                onBlur?.(event);
            }}
            onKeyDown={(event) => {
                rest.onKeyDown?.(event);
                if (event.key === "Enter") {
                    event.currentTarget.blur();
                }
            }}
            aria-invalid={(localError !== undefined || error !== undefined) || undefined}
            error={localError ?? error}
        />
    );
}
