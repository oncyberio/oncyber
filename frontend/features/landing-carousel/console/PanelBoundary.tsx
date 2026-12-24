import { Component, type ReactNode } from "react";
import { reportError } from "@utils/analytics";

/** A failed optional panel should never unmount the console. The caller
 * dismisses it or drops its data, so a fresh opening can try again. */
export default class PanelBoundary extends Component<
    { name: string; onFailure: () => void; children: ReactNode },
    { failed: boolean }
> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error: Error) {
        void reportError(error, { consolePanel: this.props.name });
        this.props.onFailure();
    }

    render() {
        return this.state.failed ? null : this.props.children;
    }
}
