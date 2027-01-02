const STORAGE_KEY = "cediwise-theme";

export const THEME_SCRIPT = `try{var t=localStorage.getItem("${STORAGE_KEY}");document.documentElement.classList.toggle("dark",t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches)}catch(e){}`;

export function toggleTheme() {
  const dark = !document.documentElement.classList.contains("dark");
  document.documentElement.classList.toggle("dark", dark);
  try {
    localStorage.setItem(STORAGE_KEY, dark ? "dark" : "light");
  } catch {
    // The choice still applies to this page when storage is blocked.
  }
}
