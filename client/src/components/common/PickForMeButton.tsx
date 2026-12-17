import {Button, type ButtonProps} from "@mantine/core";
import {IconSparkles} from "@tabler/icons-react";
import type {ButtonHTMLAttributes} from "react";

/**
 * Every "pick for me" action in Studio uses the same face: a copper light button with the sparkle
 * mark, placed as the first secondary action in its toolbar. It stays visually distinct from the one
 * primary action on the page (Create/Save/Add) without shouting over it.
 */
type PickForMeButtonProps = ButtonProps
    & Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof ButtonProps>
    & {label?: string; [key: `data-${string}`]: unknown};

export function PickForMeButton({label = "Pick for me", ...props}: PickForMeButtonProps) {
    return (
        <Button
            variant="light"
            leftSection={<IconSparkles size={15} stroke={1.8} aria-hidden="true" />}
            data-pokie-pick-for-me="true"
            className="studio-pick-for-me-button"
            {...props}
        >
            {label}
        </Button>
    );
}
