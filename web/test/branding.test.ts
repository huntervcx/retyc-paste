import { afterAll, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { readdirSync } from "node:fs";
import { join } from "node:path";

const src = join(import.meta.dir, "../src");
const FEATURES = ["ai", "about", "docs", "github", "version", "theme_toggle", "footer"];

async function sources(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const dir of ["pages", "partials"])
    for (const f of readdirSync(join(src, dir))) out[`${dir}/${f}`] = await Bun.file(join(src, dir, f)).text();
  out["layout.html"] = await Bun.file(join(src, "layout.html")).text();
  out["build.ts"] = await Bun.file(join(import.meta.dir, "../scripts/build.ts")).text();
  return out;
}

test("UI markers are known and balanced", async () => {
  for (const [name, text] of Object.entries(await sources())) {
    const open = [...text.matchAll(/<!--ui:(!?[a-z_]+)-->/g)].map((m) => m[1]);
    const close = [...text.matchAll(/<!--\/ui:(!?[a-z_]+)-->/g)].map((m) => m[1]);
    for (const m of open) expect(FEATURES).toContain(m!.replace(/^!/, ""));
    expect(open.sort(), name).toEqual(close.sort());
  }
});

test("theme presets only override custom properties", async () => {
  const dir = join(src, "themes");
  const files = readdirSync(dir).filter((f) => f.endsWith(".css"));
  expect(files.length).toBeGreaterThanOrEqual(4);
  expect(files).not.toContain("retyc.css");
  for (const f of files) {
    const css = (await Bun.file(join(dir, f)).text()).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const decl of css.replace(/:root\s*\{|\}/g, "").split(";").map((d) => d.trim()).filter(Boolean)) expect(decl, f).toMatch(/^--[\w-]+:/);
  }
});

// theme.ts is a script reading globals: give it a DOM, and restore the globals afterwards.
const g = globalThis as Record<string, unknown>;
const saved = { document: g.document, localStorage: g.localStorage, matchMedia: g.matchMedia };
const root = new Window().document.documentElement as unknown as HTMLElement;
g.document = { documentElement: root };
afterAll(() => Object.assign(g, saved));

async function runTheme(attr: string | undefined, stored: string | null, prefersDark: boolean) {
  if (attr === undefined) delete root.dataset.colorSchemeDefault;
  else root.dataset.colorSchemeDefault = attr;
  root.classList.remove("dark");
  g.localStorage = { getItem: () => stored };
  g.matchMedia = () => ({ matches: prefersDark, addEventListener() {} });
  await import(`../src/ts/theme.ts?${Math.random()}`);
  return root.classList.contains("dark");
}
test("color scheme: stored choice, then instance default, dark when unset", async () => {
  expect(await runTheme(undefined, null, false)).toBe(true);
  expect(await runTheme("dark", null, false)).toBe(true);
  expect(await runTheme("light", null, true)).toBe(false);
  expect(await runTheme("system", null, true)).toBe(true);
  expect(await runTheme("system", null, false)).toBe(false);
  expect(await runTheme("light", "dark", false)).toBe(true);
  expect(await runTheme("dark", "light", true)).toBe(false);
});
