import {createContext, useCallback, useContext, useEffect} from "react";
import type {ReactNode} from "react";

type ReportFieldIssue = (key: string, message: string | undefined) => void;

const BlueprintFieldIssuesContext = createContext<ReportFieldIssue | undefined>(undefined);

/**
 * Collects draft-level numeric field errors that are not part of the saved Blueprint yet. A field
 * keeps the author's exact invalid text while it is being corrected, so the page must know about it:
 * otherwise Save could persist the last valid value while the screen still showed something else.
 */
export function BlueprintFieldIssuesProvider({report, children}: {report: ReportFieldIssue; children: ReactNode}) {
    return <BlueprintFieldIssuesContext.Provider value={report}>{children}</BlueprintFieldIssuesContext.Provider>;
}

/**
 * Returns a reporter for one field. Calling it with a message marks that field invalid; calling it
 * with `undefined` clears the field. Leaving the field (unmount) also clears it, so a remounted or
 * removed row cannot keep Save disabled forever.
 */
export function useFieldIssueReporter(key: string | undefined): (message?: string) => void {
    const report = useContext(BlueprintFieldIssuesContext);
    const reportForField = useCallback((message?: string) => {
        if (key !== undefined) {
            report?.(key, message);
        }
    }, [key, report]);
    useEffect(() => {
        if (key === undefined || report === undefined) {
            return undefined;
        }
        return () => report(key, undefined);
    }, [key, report]);
    return reportForField;
}
