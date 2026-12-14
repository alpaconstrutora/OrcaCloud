/**
 * Passeio de Premissas › Mercado (Painel do mercado no estudo de viabilidade): prints + portões.
 *
 *   PLAYWRIGHT_CORE=c:/tmp/pwtest/node_modules/playwright-core \
 *     node docs/spikes/imovib-mercado-painel/passeio.mjs http://localhost:3198 <fixture.json> <cub.json> <pasta-de-saida>
 *
 * fixture.json: { cidade: {id, nome, uf}, bairros, anuncios, limites? } — FORA do repositório (o mesmo do
 * passeio do Painel). cub.json: linhas de cub_parametric_data. Plano: docs/planos/2026-12-14-imovib-mercado-do-painel.md
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const [urlBase = 'http://localhost:3198', arqFixture, arqCub, saida = '.'] = process.argv.slice(2);
const FIXTURE = JSON.parse(fs.readFileSync(arqFixture, 'utf8'));
const CUB = JSON.parse(fs.readFileSync(arqCub, 'utf8'));
fs.mkdirSync(saida, { recursive: true });

const base = process.env.PLAYWRIGHT_CORE;
if (!base) throw new Error('defina PLAYWRIGHT_CORE');
const pw = await import(pathToFileURL(path.join(base, 'index.js')).href);
const chromium = pw.chromium ?? pw.default?.chromium;
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });

const portoes = [];
const exigir = (ok, t) => portoes.push(`${ok ? 'ok   ' : 'FALHA'} ${t}`);
const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

const ctx = await browser.newContext({ viewport: { width: 1600, height: 2400 }, serviceWorkers: 'block', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
await ctx.addInitScript((fx) => { window.__FIXTURE__ = fx; }, FIXTURE);
const erros = [];
const page = await ctx.newPage();
page.on('pageerror', (e) => erros.push('PAGEERROR ' + e));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push('CONSOLE ' + m.text().slice(0, 200)); });
await page.route('**/rest/v1/**', (r) => r.fulfill(json([])));
await page.route('**/rest/v1/cub_parametric_data**', (r) => r.fulfill(json(CUB)));
await page.goto(`${urlBase}/docs/spikes/imovib-mercado-painel/index.html`, { waitUntil: 'domcontentloaded' });

const card = page.getByRole('region', { name: 'Leitura do bairro (Ópura Market)' });
await card.getByText(/faixa /).first().waitFor({ timeout: 60000 });
await page.waitForTimeout(800);
const texto = await card.innerText();
portoes.push('info  card: ' + texto.replace(/\s+/g, ' ').slice(0, 700));
exigir(/R\$\s8\.000\/m²/.test(texto), 'preço do estudo R$ 8.000/m²');
exigir(/faixa Luxo/.test(texto), 'R$ 8.000 cai em Luxo na régua da praça (acima de 7.400)');
exigir(/Mediana em Centro\s*R\$\s6\.198/.test(texto), 'mediana do Centro = R$ 6.198 (a mesma do cruzamento do Painel)');
exigir(texto.includes('48 com R$/m²'), 'Centro: 49 apartamentos, 48 com R$/m² (o 49º sem área entra só na contagem do cruzamento)');
exigir(/estudo \+29,1%/.test(texto), 'estudo +29,1% contra a mediana do bairro');
await page.screenshot({ path: path.join(saida, 'mercado-card-1600.png'), fullPage: true });

// Importar: Indicadores, Padrão pela régua e o Cruzamento (dormitórios × padrão no bairro do estudo).
await card.getByRole('button', { name: 'Importar do Painel do mercado' }).click();
for (const nome of ['Indicadores do mercado', 'Padrão pela régua da praça', 'Cruzamento']) {
    await page.getByRole('checkbox', { name: `Importar ${nome}` }).check();
}
const linhaCruz = page.locator('li', { has: page.getByRole('checkbox', { name: 'Importar Cruzamento' }) });
await linhaCruz.getByRole('button', { name: 'Ver prévia' }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: path.join(saida, 'mercado-importar-1600.png') });
const previa = await page.getByRole('table', { name: /Prévia: Cruzamento/ }).innerText();
portoes.push('info  prévia do cruzamento: ' + previa.replace(/\s+/g, ' ').slice(0, 400));
exigir(/Dormitórios/.test(previa), 'cruzamento do bairro abre em dormitórios × padrão');
await page.getByRole('button', { name: /Importar 3 leituras/ }).click();
await page.getByRole('button', { name: /Leituras do Painel do mercado · 3 leituras gravadas/ }).waitFor({ timeout: 10000 });
await page.getByRole('button', { name: /Leituras do Painel do mercado/ }).click();
await page.waitForTimeout(400);
exigir(await page.getByText(/Cambuí › Centro · Apartamento · todos os padrões · lida em/).first().isVisible(), 'leitura gravada mostra o recorte e a data');
await page.screenshot({ path: path.join(saida, 'mercado-leituras-1600.png'), fullPage: true });

// Nada estoura na horizontal.
const estouro = await page.evaluate(() => {
    const main = document.querySelector('main');
    return main ? main.scrollWidth - main.clientWidth : 0;
});
exigir(estouro <= 0, `sem rolagem horizontal na largura útil (excesso ${estouro}px)`);
exigir(erros.length === 0, `sem erro no console (${erros.join(' | ').slice(0, 300)})`);

await browser.close();
console.log(portoes.join('\n'));
process.exit(portoes.some(p => p.startsWith('FALHA')) ? 1 : 0);
