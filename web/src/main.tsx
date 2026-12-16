import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@m3e/web/theme";
import "@m3e/web/nav-rail";
import "@m3e/web/nav-bar";
import "@m3e/web/icon-button";
import "@m3e/web/fab";
import "@m3e/web/menu";
import "@m3e/web/divider";
import "./styles/tempo.css";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary title="Tempo couldn't load" showReload>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
