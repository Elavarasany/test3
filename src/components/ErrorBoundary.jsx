import { Component } from "react";

// Reusable boundary for isolating failed route sections and lazy-loaded features.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error("UI section failed:", error, info?.componentStack || "");
    window.dispatchEvent(new CustomEvent("nmk:client-error", {
      detail: { message: error?.message || "UI rendering failed" },
    }));
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.props.fallback) return this.props.fallback;
    return (
      <main role="alert" style={{ minHeight: "60vh", display: "grid", placeContent: "center", gap: 12, padding: 24 }}>
        <h2>Something went wrong</h2>
        <p>This section could not be displayed. Reload it and try again.</p>
        <button type="button" onClick={() => window.location.reload()}>Reload page</button>
      </main>
    );
  }
}
