import App from "./app/App";
import React from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import store from "@/app/store/store";
import { portalAlias } from "@/components/common/constants";
import "./index.css";
import "./styles/fontsRC8";

// Bookmarks and shared links. The hash is only available here; the CloudFront
// 301 on /details/* covers the path and query for crawlers.
const portalOrigin = portalAlias[window.location.hostname];

if (portalOrigin) {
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
