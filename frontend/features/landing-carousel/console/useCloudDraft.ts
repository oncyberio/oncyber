import { useState } from "react";
import { useCyberTranslation } from "@components/context/I18nContext";
import { quickEdits } from "@features/world-builder/commands";
import {
    applyEdits,
    starter,
    validatePlan,
    type Plan,
} from "@features/world-builder/plan";

// This scratchpad must never replace the editor's guest or signed-in projects.
const key = "oncyber.console.draft.1";
const limit = 1200;

function openDraft() {
    try {
        const saved = localStorage.getItem(key);
        if (saved) return validatePlan(JSON.parse(saved));
    } catch {
        // Private browsing or an invalid draft. Leave storage alone until an edit.
    }
    return starter();
}

export function useCloudDraft() {
    const { t } = useCyberTranslation();
    const [history, setHistory] = useState(() => [openDraft()]);
    const [prompt, write] = useState("");
    const [selected, select] = useState("");
    const [error, report] = useState("");
    const plan = history[0];
    const canUndo = history.length > 1;

    function save(next: Plan[]) {
        setHistory(next);
        select("");
        report("");
        try {
            localStorage.setItem(key, JSON.stringify(next[0]));
        } catch {
            report(t("Storage is unavailable. Download your plan to keep it."));
        }
    }

    function setPrompt(value: string) {
        write(value.slice(0, limit));
        report("");
    }

    function submit(text: string) {
        if (!text.trim()) return;
        if (text.length > limit) {
            report(t("Use 1,200 characters or fewer."));
            return;
        }
        try {
            const edits = quickEdits(plan, text, selected);
            if (!edits) {
                write(text);
                report(
                    t(
                        "Try this request in the full editor. This preview only runs free quick edits."
                    )
                );
                return;
            }
            save([applyEdits(plan, edits), ...history.slice(0, 11)]);
            write("");
        } catch (e) {
            write(text);
            report(
                e instanceof Error ? e.message : t("Couldn’t apply this edit.")
            );
        }
    }

    function undo() {
        if (canUndo) save(history.slice(1));
    }

    function exportPlan() {
        try {
            const file = new Blob([JSON.stringify(plan)], {
                type: "application/json",
            });
            const link = document.createElement("a");
            link.download = "plan.json";
            link.href = URL.createObjectURL(file);
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            link.click();
        } catch {
            report(t("Couldn’t download your plan. Try again."));
        }
    }

    return {
        plan,
        prompt,
        setPrompt,
        submit,
        undo,
        canUndo,
        selected,
        select,
        error,
        exportPlan,
    };
}
