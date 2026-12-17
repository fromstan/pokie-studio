import {Button, Group, Stack, Text} from "@mantine/core";
import {IconInfoCircle} from "@tabler/icons-react";
import type {ReactNode} from "react";

export function EmptyState({
    message,
    icon,
    actionLabel,
    onAction,
}: {
    message: string;
    /** A specific visual cue for what is missing; defaults to a quiet information icon. */
    icon?: ReactNode;
    actionLabel?: string;
    onAction?: () => void;
}) {
    return (
        <Stack gap="xs" align="flex-start">
            <Group gap="xs" align="flex-start" wrap="nowrap">
                <span className="studio-empty-icon" aria-hidden="true">
                    {icon ?? <IconInfoCircle size={16} stroke={1.7} />}
                </span>
                <Text role="status" aria-live="polite" size="sm" c="dimmed" style={{overflowWrap: "anywhere"}}>
                    {message}
                </Text>
            </Group>
            {actionLabel && onAction && <Button size="xs" onClick={onAction}>{actionLabel}</Button>}
        </Stack>
    );
}
