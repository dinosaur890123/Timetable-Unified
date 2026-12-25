/**
 * Runs before the first paint, so nobody is flashed by the wrong theme. The only inline script we write. It's a constant so a
 * content security policy can allow it by its hash. `applyLook` is the same thing for when a preference changes.
 */
export const LOOK_KEY = "synchron:look";
export const THEME_SCRIPT =
  '(function(){var d=document.documentElement,l={};try{l=JSON.parse(localStorage.getItem("synchron:look"))||{}}catch(e){}' +
  'var t=l.theme==="light"||l.theme==="dark"?l.theme:matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";' +
  'd.dataset.theme=t;d.dataset.accent=l.accent||"blue"})()';

export const GROUND = { dark: "#171411", light: "#f7f1e6" } as const;

type Look = { theme: "system" | "light" | "dark"; accent: string };

export const resolveTheme = (theme: Look["theme"]): "light" | "dark" =>
  theme === "system" ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : theme;

export const applyLook = ({ theme, accent }: Look) => {
  const root = document.documentElement;
  const resolved = resolveTheme(theme);
  root.dataset.theme = resolved;
  root.dataset.accent = accent;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    meta.removeAttribute("media");
    meta.content = GROUND[resolved];
  });
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify({ theme, accent }));
  } catch {
    // Then it follows the system until the bundle loads.
  }
};
