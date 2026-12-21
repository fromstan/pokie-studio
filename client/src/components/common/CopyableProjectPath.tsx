import {Button, Text} from "@mantine/core";
import {IconCheck, IconCopy} from "@tabler/icons-react";
import {useEffect, useRef, useState} from "react";

/** A visible, click-to-copy project path with the same affordance as a project card. */
export function CopyableProjectPath({path, className}: {path: string; className?: string}) {
    const [copied, setCopied] = useState(false);
    const timer = useRef<number | undefined>(undefined);

    useEffect(() => () => {
        if (timer.current !== undefined) window.clearTimeout(timer.current);
    }, []);

    const copy = (): void => {
        if (navigator.clipboard === undefined) return;
        navigator.clipboard.writeText(path)
            .then(() => {
                setCopied(true);
                if (timer.current !== undefined) window.clearTimeout(timer.current);
                timer.current = window.setTimeout(() => setCopied(false), 1600);
            })
            .catch(() => setCopied(false));
    };

    return (
        <div className={`studio-project-path${className === undefined ? "" : ` ${className}`}`} data-pokie-project-path={path}>
            <button
                type="button"
                className="studio-project-path-button"
                title="Copy project path"
                aria-label={`Copy location ${path}`}
                onClick={copy}
            >
                <Text className="studio-project-path-value" size="xs" c="dimmed">{path}</Text>
            </button>
            <Button
                className="studio-project-path-copy"
                variant={copied ? "light" : "subtle"}
                color={copied ? "teal" : "gray"}
                size="compact-xs"
                px={4}
                aria-label="Copy path"
                title={copied ? "Path copied" : "Copy path"}
                onClick={copy}
            >
                {copied ? <IconCheck size={14} stroke={2} aria-hidden="true" /> : <IconCopy size={14} stroke={1.7} aria-hidden="true" />}
            </Button>
        </div>
    );
}
