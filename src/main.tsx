import React from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { portalAlias } from "virtual:portal-alias";
import "./index.css";
import "./styles/fontsRC8";

// Bookmarks and shared links. The hash is only available here; the CloudFront
// 301 on /details/* covers the path and query for crawlers.
const portalOrigin = portalAlias[window.location.hostname];

if (portalOrigin) {
  const { pathname, search, hash } = window.location;
  window.location.replace(`${portalOrigin}${pathname}${search}${hash}`);
} else {
  // An alias host navigates away. Load the app only when this page stays.
  const [{ default: App }, { default: store }] = await Promise.all([
    import("./app/App"),
    import("@/app/store/store"),
  ]);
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
