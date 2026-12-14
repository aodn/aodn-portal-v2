import App from "./app/App";
import React from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import store from "@/app/store/store";
import "./index.css";
import "./styles/fontsRC8";

// Bookmarks and shared links. The hash is only available here; the CloudFront
// 301 on /details/* covers the path and query for crawlers. Both values come
// from this build. An empty or missing beta host skips the redirect.
const portalOrigin = import.meta.env.VITE_PORTAL_ORIGIN?.replace(/\/$/, "");
const betaHost = import.meta.env.VITE_PORTAL_BETA_HOST?.trim().toLowerCase();

if (portalOrigin && betaHost && window.location.hostname === betaHost) {
  const { pathname, search, hash } = window.location;
  window.location.replace(`${portalOrigin}${pathname}${search}${hash}`);
} else {
  const rootElement = document.getElementById("root");

  if (!rootElement) {
    throw new Error("No element with id 'root' found");
  }

  const root = createRoot(rootElement);

  root.render(
    <React.StrictMode>
      <Provider store={store}>
        <App />
      </Provider>
    </React.StrictMode>
  );
}
