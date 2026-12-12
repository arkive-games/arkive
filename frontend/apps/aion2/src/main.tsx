import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider, createHashHistory, createRouter } from "@tanstack/react-router";
import { AuthProvider } from "@gamemap/auth";
import { initBaiduAnalytics, trackPageview } from "@gamemap/map-shell";
import { AUTH_CONFIG } from "@/lib/auth";
import "./index.css";
import "./i18n";
import { routeTree } from "./routeTree.gen";

// The snapshot file is also a public URL, not a wiki type.
if (!import.meta.env.VITE_TOY && location.pathname === "/wiki/index.html") {
  history.replaceState(history.state, "", "/wiki" + location.search + location.hash);
}

// Toy builds (VITE_TOY, see scripts/toy-build.mjs) are served under
// https://www.bilibili.com/toy/<slug>/ where only index.html exists as a real
// file — deep links must live in the hash or refreshes 404.
const router = import.meta.env.VITE_TOY
  ? createRouter({ routeTree, history: createHashHistory(), basepath: "/" })
  : createRouter({ basepath: import.meta.env.BASE_URL, routeTree });
declare module "@tanstack/react-router" {
  interface Register { router: typeof router; }
}

// Baidu Tongji counts the entry page only, so the router reports every
// client-side navigation after it.
initBaiduAnalytics({
  dev: import.meta.env.DEV,
  toy: Boolean(import.meta.env.VITE_TOY),
});
router.subscribe("onResolved", () => trackPageview());
if (!import.meta.env.VITE_TOY) {
  router.subscribe("onResolved", ({ toLocation }) => {
    const wiki = "https://aion2.arkive.games/wiki";
    const link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (toLocation.pathname.replace(/\/$/, "") === "/wiki") {
      const canonical = link ?? document.head.appendChild(document.createElement("link"));
      canonical.rel = "canonical";
      canonical.href = wiki;
    } else if (link?.href === wiki) {
      link.remove();
    }
  });
}

// Always mount: a prerendered page arrives with #root already holding the
// crawler snapshot, which the live app replaces.
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {/* Mounted unconditionally, with `enabled` doing the gating: mounting the
        provider conditionally would change hook order between the Toy build
        and the normal one. */}
    <AuthProvider
      baseUrl={AUTH_CONFIG.baseUrl}
      transport={AUTH_CONFIG.transport}
      enabled={AUTH_CONFIG.enabled}
    >
      <RouterProvider router={router} />
    </AuthProvider>
  </React.StrictMode>,
);
