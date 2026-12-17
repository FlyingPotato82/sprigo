import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/nunito/400.css";
import "@fontsource/nunito/600.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "@fontsource/nunito/900.css";
// Readable font option (#34); the files only load once Settings turns it on.
import "@fontsource/atkinson-hyperlegible-next/400.css";
import "@fontsource/atkinson-hyperlegible-next/600.css";
import "@fontsource/atkinson-hyperlegible-next/700.css";
import "@fontsource/atkinson-hyperlegible-next/800.css";
import "./styles.css";
import "./i18n";
import "./theme";
import { AppProvider } from "./store";
import App from "./App";
import { CrashProbe, ErrorBoundary } from "./ErrorBoundary";
import { isCompanion, isTauri, isWeb } from "./db";
import { registerOfflinePage } from "./companion";

if (isCompanion && !isWeb) registerOfflinePage();

// Dev-only floating state panel: compile-time false in production, so the lazy import is dropped from the bundle.
const DevPanel = import.meta.env.DEV && !isTauri ? lazy(() => import("./dev/statePanel/DevPanel")) : null;
const DevPanelHost = () => (DevPanel ? <Suspense fallback={null}><DevPanel /></Suspense> : null);

async function boot() {
  if (import.meta.env.DEV && !isTauri) await import("./dev/install").then((m) => m.devInstall());
  ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
    <React.StrictMode>
      <ErrorBoundary>
        <CrashProbe>
          <AppProvider>
            <App />
            <DevPanelHost />
          </AppProvider>
        </CrashProbe>
      </ErrorBoundary>
    </React.StrictMode>,
  );
}
void boot();
