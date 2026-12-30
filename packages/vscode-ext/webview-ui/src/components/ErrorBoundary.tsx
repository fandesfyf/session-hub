import { Component, type ErrorInfo, type ReactNode } from "react";
import { t } from "../lib/i18n.js";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[Session Hub webview]", error, info.componentStack);
  }

  private reset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="view-page error-boundary">
          <h2>{t("error.title")}</h2>
          <p className="muted">{this.state.error.message}</p>
          <button type="button" className="btn" onClick={this.reset}>
            {t("error.retry")}
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}