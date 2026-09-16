import { useState } from "react";
import { useDataEngine } from "@dhis2/app-runtime"
import useShowAlerts from '../commons/useShowAlert';

const SAVE_TEI: any = {
    resource: "tracker",
    type: 'create',
    data: ({ data }: any) => data,
    params: {
        async: false,
        importStrategy: 'CREATE_AND_UPDATE'
    }
}

export function useSaveTei():any {
    const engine = useDataEngine()
    const { hide, show } = useShowAlerts()
    const [error, setError] = useState<boolean>()
    const [response, setResponse] = useState<any>()
    const [loading, setLoading] = useState<boolean>()

    const isDuplicateUniqueMessage = (message?: string) => {
        const text = String(message || "").toLowerCase();
        return (
            (text.includes("unique") && (text.includes("already") || text.includes("duplicate"))) ||
            text.includes("already assigned") ||
            text.includes("already exists") ||
            text.includes("duplicate key")
        );
    };

    const collectMessages = (value: any, bucket: string[], visited = new Set<any>()) => {
        if (!value || visited.has(value)) return;
        if (bucket.length > 30) return;

        if (typeof value === "string") {
            const trimmed = value.trim();
            if (trimmed) bucket.push(trimmed);
            return;
        }

        if (typeof value !== "object") return;
        visited.add(value);

        const commonKeys = [
            "message",
            "description",
            "details",
            "error",
            "responseText",
            "httpStatus",
            "status",
            "errorCode",
            "conflictsDescription"
        ];
        for (const key of commonKeys) {
            if (typeof value?.[key] === "string") {
                bucket.push(String(value[key]));
            }
        }

        if (Array.isArray(value?.errorReports)) {
            for (const report of value.errorReports) {
                collectMessages(report, bucket, visited);
            }
        }
        if (Array.isArray(value?.conflicts)) {
            for (const conflict of value.conflicts) {
                collectMessages(conflict, bucket, visited);
            }
        }
        if (value?.validationReport) collectMessages(value.validationReport, bucket, visited);
        if (value?.bundleReport) collectMessages(value.bundleReport, bucket, visited);
        if (value?.response?.data) collectMessages(value.response.data, bucket, visited);
    };

    const collectDetailedMessages = (value: any, bucket: string[], visited = new Set<any>()) => {
        if (!value || visited.has(value)) return;
        if (bucket.length > 30) return;
        if (typeof value !== "object") return;

        visited.add(value);

        const message = value?.message;
        if (typeof message === "string" && message.trim()) {
            bucket.push(message.trim());
        }

        if (Array.isArray(value?.errorReports)) {
            for (const report of value.errorReports) {
                collectDetailedMessages(report, bucket, visited);
            }
        }

        if (Array.isArray(value?.warningReports)) {
            for (const report of value.warningReports) {
                collectDetailedMessages(report, bucket, visited);
            }
        }

        if (Array.isArray(value?.conflicts)) {
            for (const conflict of value.conflicts) {
                collectDetailedMessages(conflict, bucket, visited);
            }
        }

        if (value?.validationReport) collectDetailedMessages(value.validationReport, bucket, visited);
        if (value?.bundleReport) collectDetailedMessages(value.bundleReport, bucket, visited);
        if (value?.response?.data) collectDetailedMessages(value.response.data, bucket, visited);
    };

    const isGenericMessage = (message?: string) => {
        const text = String(message || "").trim().toLowerCase();
        return (
            !text
            || text === "error"
            || text === "forbidden"
            || text === "bad request"
            || text === "conflict"
            || text === "status report"
            || text === "status"
            || text === "http status"
            || text === "description"
            || text === "message"
            || text === "an unknown error occurred"
            || /^e\d+$/i.test(text)
        );
    };

    const readResponseBody = async (resp: any): Promise<any> => {
        if (!resp || typeof resp !== "object") return null;
        const response = resp?.response || resp;
        if (!response || typeof response !== "object") return null;
        if (typeof response.clone !== "function") return response?.data ?? null;

        try {
            const cloned = response.clone();
            return await cloned.json();
        } catch {
            try {
                const cloned = response.clone();
                return await cloned.text();
            } catch {
                return null;
            }
        }
    };

    const formatSaveErrorMessage = async (error: any): Promise<{ message: string; standalone?: boolean }> => {
        const messagesBucket: string[] = [];
        const detailedBucket: string[] = [];
        collectMessages(error, messagesBucket);
        collectDetailedMessages(error, detailedBucket);

        const responseBody = await readResponseBody(error?.details);
        collectMessages(responseBody, messagesBucket);
        collectDetailedMessages(responseBody, detailedBucket);

        const normalizedDetailed = Array.from(new Set(detailedBucket.map((m) => m.trim()).filter(Boolean)));
        const normalized = Array.from(new Set(messagesBucket.map((m) => m.trim()).filter(Boolean)));
        const prioritizedDetailed = normalizedDetailed.filter((msg) => !isGenericMessage(msg));
        const prioritizedGeneral = normalized.filter((msg) => !isGenericMessage(msg));
        const specific = prioritizedDetailed.find((msg) => isDuplicateUniqueMessage(msg))
            || prioritizedGeneral.find((msg) => isDuplicateUniqueMessage(msg))
            || (prioritizedDetailed.length > 1 ? prioritizedDetailed.slice(0, 3).join(" | ") : prioritizedDetailed[0])
            || prioritizedGeneral.find((msg) => !/^error$/i.test(msg));

        if (specific && isDuplicateUniqueMessage(specific)) {
            return {
                message: "A record with the same unique identifier already exists. Please use a different unique identifier.",
                standalone: true
            };
        }

        if (specific) {
            return { message: specific };
        }

        if (String(error?.message || "").toLowerCase() === "forbidden") {
            return {
                message: "Operation was rejected by the server. Please review the entered data or your permissions and try again.",
                standalone: true
            };
        }

        return { message: error?.message || "An unknown error occurred" };
    };

    const saveTei = async ({ data, messages, handleComplete }: { data: any, messages: { error: string, sucess: string }, handleComplete?: () => void }) => {
        setLoading(true)
        return await engine.mutate(SAVE_TEI, {
            variables: { data },
            onComplete: (response) => {
                setResponse(response)
                setLoading(false)
                show({ message: messages.sucess, type: { success: true } })

                if (handleComplete) {
                    handleComplete()
                }
            },
            onError: async (error) => {
                setError(true)
                setLoading(false)
                const detailedError = await formatSaveErrorMessage(error);
                show({
                    message: detailedError.standalone ? detailedError.message : `${messages.error}: ${detailedError.message}`,
                    type: { critical: true }
                });
                setTimeout(hide, 5000);
            }
        })
    }

    return { saveTei, loading, error, response }
}
