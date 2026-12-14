// free signals: https://194-242-56-10.sslip.io/m/gh
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildTenantProviderCatalog } from "../../src/lib/providerCatalog.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dashboardRoot = path.resolve(here, "../../../../dashboard");
const resolverUrl = new URL("../../../../dashboard/xBot/src/components/chat/providerIcon.js", import.meta.url);
const settingsUrl = new URL("../../../../dashboard/xBot/src/components/chat/NineRouterSettings.jsx", import.meta.url);
const resolverSource = fs.readFileSync(resolverUrl, "utf8");
const settingsSource = [settingsUrl, new URL("./nineRouter/Providers.jsx", settingsUrl),
  new URL("./nineRouter/shared.jsx", settingsUrl)].map(url => fs.readFileSync(url, "utf8")).join("\n");
const chatSource = fs.readFileSync(new URL("../../../../dashboard/xBot/src/pages/user/ChatPage.jsx", import.meta.url), "utf8");
const manifestPath = path.join(dashboardRoot, "public/providers/provenance.json");
const REQUESTED = ["antigravity", "claude", "cline", "cursor", "gemini-cli", "grok-web", "kimchi", "mimo-free", "codex", "opencode", "perplexity-web"];
const sha256 = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

describe("provider icon parity", () => {
  it("resolves every displayed provider to a sanitized local asset or deterministic monogram", async () => {
    const { resolveProviderIcon } = await import(resolverUrl.href);
    const catalog = buildTenantProviderCatalog();
    for (const provider of catalog.providers) {
      const resolved = resolveProviderIcon(provider);
      expect(["asset", "monogram"]).toContain(resolved.kind);
      expect(resolved.text).toMatch(/^[A-Z0-9+.-]{1,4}$/);
      if (resolved.kind === "asset") expect(resolved.src).toMatch(/^\/xBot\/providers\/[a-z0-9-]+\.(?:png|svg)$/);
    }
    expect(resolveProviderIcon({ id: "../claude" }).kind).toBe("monogram");
    expect(resolveProviderIcon({ id: "CLAUDE" }).src).toBe("/xBot/providers/claude.png");
    expect(resolveProviderIcon({ id: "openai-codex" }).src).toBe("/xBot/providers/codex.png");
    expect(resolveProviderIcon({ id: "../claude" }).src).toBeNull();
  });

  it("vendors all eleven reviewed upstream assets with exact source hashes", () => {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    expect(manifest.upstream).toMatchObject({ repository: "https://github.com/decolua/9router.git", tag: "v0.5.55", license: "MIT" });
    expect(Object.keys(manifest.providers).sort()).toEqual([...REQUESTED].sort());
    for (const id of REQUESTED) {
      const entry = manifest.providers[id];
      const vendored = path.join(dashboardRoot, "public", entry.publicPath);
      const upstream = path.resolve(here, "../../public", entry.sourcePath.replace(/^public\//, ""));
      expect(fs.existsSync(vendored)).toBe(true);
      expect(fs.existsSync(upstream)).toBe(true);
      expect(sha256(vendored)).toBe(entry.sha256);
      expect(sha256(upstream)).toBe(entry.sha256);
    }
  });

  it("contains reviewed local mappings and no remote icon URL", () => {
    for (const id of REQUESTED) expect(resolverSource).toMatch(new RegExp(`[\"']?${id}[\"']?\\s*:`));
    expect(resolverSource).not.toMatch(/https?:\/\//);
  });

  it("renders local images with onError fallback and visible provider names", () => {
    expect(settingsSource).toMatch(/ProviderIcon/);
    expect(settingsSource).toMatch(/onError=/);
    expect(settingsSource).toMatch(/provider\.name \|\| provider\.id/);
    expect(settingsSource).toMatch(/size=\{32\}/);
  });

  it("uses the same local provider icon resolver in the model picker", () => {
    expect(chatSource).toMatch(/resolveProviderIcon/);
    expect(chatSource).toMatch(/ProviderModelIcon/);
    expect(chatSource).toMatch(/onError=/);
  });
});
