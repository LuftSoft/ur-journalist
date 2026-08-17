import Script from "next/script";

/**
 * Sets `data-theme` on `<html>` before hydration — `beforeInteractive` is
 * injected into `<head>` and runs before any first-party code, so the CSS
 * in globals.css (`:root[data-theme="light"] { ... }`) has already repainted
 * the page by the time anything is visible. Without this, a signed-in user
 * with "light" saved would see a flash of the dark default on every load.
 *
 * No React state involved on purpose — ThemeToggle reads/writes this same
 * attribute straight from the DOM (see its own comment), so this script is
 * the only place "what theme did the user pick" is decided from storage.
 */
const THEME_INIT = `
(function () {
  try {
    var stored = localStorage.getItem("theme");
    var theme =
      stored === "light" || stored === "dark"
        ? stored
        : window.matchMedia("(prefers-color-scheme: light)").matches
          ? "light"
          : "dark";
    document.documentElement.setAttribute("data-theme", theme);
  } catch (e) {}
})();
`;

export function ThemeScript() {
  return (
    // The lint rule only recognizes `beforeInteractive` when the JSX lives
    // directly under an `/app/` path (its own check greps the file path);
    // it can't see that this component is rendered from app/layout.tsx.
    // eslint-disable-next-line @next/next/no-before-interactive-script-outside-document
    <Script id="theme-init" strategy="beforeInteractive">
      {THEME_INIT}
    </Script>
  );
}
