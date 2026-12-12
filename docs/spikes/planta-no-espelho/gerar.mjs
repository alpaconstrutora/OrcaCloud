/**
 * Gera as imagens da P0 (docs/planos/2026-12-11-planta-inteligente-no-espelho.md) a partir de um payload LOCAL do estudo.
 *
 *   npx vite --port 3148 --strictPort        # servidor NOVO, na frente
 *   PLAYWRIGHT_CORE=/c/tmp/pwtest/node_modules/playwright-core \
 *     node docs/spikes/planta-no-espelho/gerar.mjs <payload.json> <pastaDasImagens> [urlBase]
 *
 * ⚠️ O payload é dado de cliente: fica FORA do repositório (o repositório é público). Falha o exit em qualquer erro de
 * página ou de console.
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

async function loadChromium() {
  const pick = (m) => m.chromium ?? m.default?.chromium;
  try {
    const local = await import('playwright-core');
    if (pick(local)) return pick(local);
  } catch {
    /* segue */
  }
  const base = process.env.PLAYWRIGHT_CORE;
  if (!base) throw new Error('defina PLAYWRIGHT_CORE ou instale playwright-core');
  return pick(await import(pathToFileURL(path.join(base, 'index.js')).href));
}

const [arquivo, pasta, urlBase = 'http://localhost:3148'] = process.argv.slice(2);
if (!arquivo || !pasta) throw new Error('uso: gerar.mjs <payload.json> <pastaDasImagens> [urlBase]');
fs.mkdirSync(pasta, { recursive: true });
const payload = JSON.parse(fs.readFileSync(arquivo, 'utf8'));

const chromium = await loadChromium();
const browser = await chromium.launch({ headless: true, channel: process.env.BROWSER_CHANNEL ?? 'chrome' });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 }, serviceWorkers: 'block' })).newPage();
const erros = [];
page.on('console', (m) => m.type() === 'error' && erros.push(`[console] ${m.text()}`));
page.on('pageerror', (e) => erros.push(`[pageerror] ${e.message}`));
await page.goto(`${urlBase}/docs/spikes/planta-no-espelho/index.html`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => typeof window.desenharPlantas === 'function');
const log = await page.evaluate((p) => window.desenharPlantas(p), payload);
for (const linha of log) console.log(linha);
const figuras = page.locator('figure[data-testid]');
const n = await figuras.count();
for (let i = 0; i < n; i++) {
  const f = figuras.nth(i);
  const id = (await f.getAttribute('data-testid')).replace(/[^\w.-]+/g, '_');
  await f.screenshot({ path: path.join(pasta, `${String(i).padStart(2, '0')}-${id}.png`) });
}
console.log(`${n} imagens em ${pasta}`);
for (const e of erros) console.log(e);
await browser.close();
process.exit(erros.length > 0 || n === 0 ? 1 : 0);
