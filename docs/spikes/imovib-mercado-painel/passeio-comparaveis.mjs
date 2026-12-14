/**
 * Passeio de Premissas › Mercado › Comparáveis › "Importar do Market" › Anúncios (plano
 * docs/planos/2026-12-14-imovib-mercado-do-painel.md, F3), com os anúncios reais da praça.
 *
 *   PLAYWRIGHT_CORE=c:/tmp/pwtest/node_modules/playwright-core \
 *     node docs/spikes/imovib-mercado-painel/passeio-comparaveis.mjs http://127.0.0.1:3198 <fixture.json> <cub.json> <pasta-de-saida>
 *
 * Mesma fixture do passeio.mjs (FORA do repositório), com os limites da régua da praça.
 * Estudo do harness: R$ 8.000/m², praça e bairro escolhidos (Centro). Gravação em memória.
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const [urlBase = 'http://127.0.0.1:3198', arqFixture, arqCub, saida = '.'] = process.argv.slice(2);
const FIXTURE = JSON.parse(fs.readFileSync(arqFixture, 'utf8'));
const CUB = JSON.parse(fs.readFileSync(arqCub, 'utf8'));
fs.mkdirSync(saida, { recursive: true });
if (!FIXTURE.limites) throw new Error('a fixture precisa dos limites da régua da praça');
const centro = FIXTURE.bairros.find((b) => b.name === 'Centro');
const luxoDesde = FIXTURE.limites.apartamento.at(-1);
// Esperado: apartamentos do Centro com R$/m² na última faixa da régua (Luxo).
const esperados = FIXTURE.anuncios.filter((a) => a.propertyType === 'Apartamento' && a.neighborhoodId === centro.id
    && a.pricePerM2 != null && Number(a.pricePerM2) >= luxoDesde);

const base = process.env.PLAYWRIGHT_CORE;
if (!base) throw new Error('defina PLAYWRIGHT_CORE');
const pw = await import(pathToFileURL(path.join(base, 'index.js')).href);
const chromium = pw.chromium ?? pw.default?.chromium;
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });

const portoes = [];
const exigir = (ok, t) => portoes.push(`${ok ? 'ok   ' : 'FALHA'} ${t}`);
const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

const ctx = await browser.newContext({ viewport: { width: 1600, height: 1400 }, serviceWorkers: 'block', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
await ctx.addInitScript((fx) => { window.__FIXTURE__ = fx; }, FIXTURE);
const erros = [];
const page = await ctx.newPage();
page.on('pageerror', (e) => erros.push('PAGEERROR ' + e));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push('CONSOLE ' + m.text().slice(0, 200)); });
await page.route('**/rest/v1/**', (r) => r.fulfill(json([])));
await page.route('**/rest/v1/cub_parametric_data**', (r) => r.fulfill(json(CUB)));
await page.goto(`${urlBase}/docs/spikes/imovib-mercado-painel/index.html`, { waitUntil: 'domcontentloaded' });

const card = page.getByRole('region', { name: 'Comparáveis' });
const botao = card.getByRole('button', { name: 'Importar do Market' });
await botao.waitFor({ timeout: 60000 });
exigir(await botao.isEnabled(), 'estudo sem estudo de terreno: "Importar do Market" ligado (antes ficava desligado)');
await botao.click();

const origem = page.getByLabel('Origem dos comparáveis');
await origem.waitFor({ timeout: 10000 });
exigir(await origem.inputValue() === 'anuncios', 'origem = Anúncios do Market');
await page.getByText(/anúncio\(s\), do R\$\/m² mais perto do estudo/).waitFor({ timeout: 60000 });
exigir(await page.getByLabel('Só no bairro Centro').isChecked(), '"Só no bairro Centro" ligado de início');
const faixa = page.getByLabel(/Só a faixa do estudo \(Luxo/);
exigir(await faixa.isChecked(), `"Só a faixa do estudo (Luxo…)" ligado de início (${await faixa.locator('xpath=..').innerText()})`);
const resumo = await page.getByText(/anúncio\(s\), do R\$\/m² mais perto/).innerText();
portoes.push('info  ' + resumo.replace(/\s+/g, ' '));
const caixas = page.getByRole('checkbox', { name: /^Importar / });
const n = await caixas.count();
exigir(n === esperados.length && resumo.includes(`${esperados.length} anúncio(s)`), `${n} anúncios = apartamentos do Centro a partir de R$ ${luxoDesde}/m² na fixture (${esperados.length})`);
await page.screenshot({ path: path.join(saida, 'comparaveis-anuncios-1600.png') });

// Os 2 primeiros (mais perto de R$ 8.000/m²) viram comparáveis.
const rotulos = [await caixas.nth(0).getAttribute('aria-label'), await caixas.nth(1).getAttribute('aria-label')];
await caixas.nth(0).check();
await caixas.nth(1).check();
await page.getByRole('button', { name: 'Importar 2' }).click();
await page.getByText(/2 anúncio\(s\) importado\(s\) como comparáveis/).waitFor({ timeout: 10000 });
const gravados = await page.evaluate(() => window.__COMPARAVEIS__);
const ids = new Set(esperados.map((a) => a.id));
exigir(gravados.length === 2 && gravados.every((c) => ids.has(c.market_listing_id)), 'gravou 2 comparáveis com o vínculo a anúncios do recorte');
const a0 = FIXTURE.anuncios.find((a) => a.id === gravados[0]?.market_listing_id);
exigir(a0 && gravados[0].price_sqm === Number(a0.pricePerM2) && gravados[0].ticket === Number(a0.price) && gravados[0].total_units == null,
    `comparável = anúncio (R$/m² ${gravados[0]?.price_sqm}, preço ${gravados[0]?.ticket}; total em branco)`);
portoes.push(`info  1º gravado: ${gravados[0]?.name} · ${gravados[0]?.notes}`);
const linhas = await card.getByRole('row').count();
exigir(linhas >= 3, `tabela de comparáveis com as 2 linhas novas (${linhas - 1} linhas de dado)`);
await page.screenshot({ path: path.join(saida, 'comparaveis-tabela-1600.png') });

// Abrir de novo: os dois já importados vêm marcados e desligados.
await botao.click();
await page.getByText(/anúncio\(s\), do R\$\/m² mais perto/).waitFor({ timeout: 60000 });
const ja = page.getByRole('checkbox', { name: rotulos[0] });
exigir(await ja.isChecked() && await ja.isDisabled(), 'reabrindo, o importado vem marcado e desligado ("já está nos comparáveis")');
exigir(await page.getByRole('button', { name: /^Importar/ }).last().isDisabled(), 'sem nada novo marcado, Importar fica desligado');
await page.screenshot({ path: path.join(saida, 'comparaveis-reaberto-1600.png') });
exigir(erros.length === 0, `sem erro no console${erros.length ? ' — ' + erros.join(' | ') : ''}`);

await browser.close();
console.log(portoes.join('\n'));
if (portoes.some((p) => p.startsWith('FALHA'))) process.exit(1);
