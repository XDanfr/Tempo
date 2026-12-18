import { Component, ErrorInfo, ReactNode } from "react";
import { t } from "../i18n";

export interface ErrorBoundaryProps {
  children: ReactNode;
  title?: string;
  description?: string;
  resetLabel?: string;
  onReset?: () => void;
  onClose?: () => void;
  showReload?: boolean;
  resetKeys?: ReadonlyArray<unknown>;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

function keysChanged(
  prev?: ReadonlyArray<unknown>,
  next?: ReadonlyArray<unknown>,
): boolean {
  if (prev === next) return false;
  if (!prev || !next || prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return true;
  }
  return false;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("ErrorBoundary caught an error:", error, info);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && keysChanged(prevProps.resetKeys, this.props.resetKeys)) {
      this.setState({ hasError: false, error: null });
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  private handleClose = () => {
    this.setState({ hasError: false, error: null });
    this.props.onClose?.();
  };

  private handleReload = () => {
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const {
      title = t("error_title"),
      description = t("error_description"),
      resetLabel = t("error_try_again"),
      onClose,
      showReload = false,
    } = this.props;
    const message = this.state.error?.message?.trim() || description;

    return (
      <div
        className="tempo-bento-card"
        role="alert"
        style={{
          margin: "12px auto",
          maxWidth: 560,
          borderColor: "var(--md-sys-color-error)",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <strong style={{ fontSize: 17 }}>{title}</strong>
        <p className="tempo-muted" style={{ margin: 0, fontSize: 14 }}>
          {message}
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
          <button type="button" className="tempo-pill-btn" onClick={this.handleReset}>
            {resetLabel}
          </button>
          {onClose && (
            <button type="button" className="tempo-pill-btn outlined" onClick={this.handleClose}>
              {t("action_close")}
            </button>
          )}
          {showReload && (
            <button type="button" className="tempo-pill-btn outlined" onClick={this.handleReload}>
              {t("error_reload")}
            </button>
          )}
        </div>
      </div>
    );
  }
}
