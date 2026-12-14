/**
 * Passeio do "Enviar ao estudo de viabilidade" no Painel do mercado (plano
 * docs/planos/2026-12-14-imovib-mercado-do-painel.md, F2): ícone nos cards, botão do
 * topo, Sheet com o recorte da tela e a leitura gravada (em memória, window.__ENVIADAS__).
 *
 *   PLAYWRIGHT_CORE=c:/tmp/pwtest/node_modules/playwright-core \
 *     node docs/spikes/market-painel/passeio-envio.mjs http://127.0.0.1:3198 <fixture.json> <cub.json> <pasta-de-saida> [bairro]
 *
 * Mesma fixture do passeio.mjs (FORA do repositório). [bairro] = nome do bairro do recorte (padrão: Centro).
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const [urlBase = 'http://127.0.0.1:3198', arqFixture, arqCub, saida = '.', nomeDoBairro = 'Centro'] = process.argv.slice(2);
const FIXTURE = JSON.parse(fs.readFileSync(arqFixture, 'utf8'));
const CUB = JSON.parse(fs.readFileSync(arqCub, 'utf8'));
fs.mkdirSync(saida, { recursive: true });
const bairro = FIXTURE.bairros.find((b) => b.name === nomeDoBairro);
if (!bairro) throw new Error(`bairro ${nomeDoBairro} não está na fixture`);

const base = process.env.PLAYWRIGHT_CORE;
if (!base) throw new Error('defina PLAYWRIGHT_CORE');
const pw = await import(pathToFileURL(path.join(base, 'index.js')).href);
const chromium = pw.chromium ?? pw.default?.chromium;
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });

const portoes = [];
const exigir = (ok, t) => portoes.push(`${ok ? 'ok   ' : 'FALHA'} ${t}`);
const json = (body) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

const ctx = await browser.newContext({ viewport: { width: 1600, height: 1400 }, serviceWorkers: 'block', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
await ctx.addInitScript(([fx, b]) => {
    window.__FIXTURE__ = fx;
    localStorage.setItem('opuraMarket:painel:tipo', JSON.stringify('Apartamento'));
    localStorage.setItem('opuraMarket:painel:bairro', JSON.stringify(b));
    localStorage.setItem('opuraMarket:painel:cruzamento:linha', JSON.stringify('dormitorios'));
    localStorage.setItem('opuraMarket:painel:cruzamento:coluna', JSON.stringify('padrao'));
    localStorage.setItem('opuraMarket:painel:cruzamento:medida', JSON.stringify('m2'));
}, [FIXTURE, bairro.id]);
const erros = [];
const page = await ctx.newPage();
page.on('pageerror', (e) => erros.push('PAGEERROR ' + e));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push('CONSOLE ' + m.text().slice(0, 200)); });
await page.route('**/rest/v1/**', (r) => r.fulfill(json([])));
await page.route('**/rest/v1/cub_parametric_data**', (r) => r.fulfill(json(CUB)));
await page.goto(`${urlBase}/docs/spikes/market-painel/index.html`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('text=Viabilidade por bairro', { timeout: 60000 });
await page.waitForTimeout(1500);

const icones = await page.getByRole('button', { name: 'Enviar ao estudo de viabilidade' }).count();
const cards = await page.locator('main h3').count();
exigir(icones === cards - 1, `um ícone "Enviar ao estudo" por card, menos Qualidade dos dados (${icones} de ${cards} cards)`);
exigir(await page.getByRole('button', { name: 'Enviar ao estudo…' }).count() === 1, 'botão "Enviar ao estudo…" no topo');
await page.screenshot({ path: path.join(saida, 'envio-painel-1600.png') });

// O cruzamento como está na tela.
const naTela = (await page.getByRole('table', { name: 'Cruzamento' }).innerText()).replace(/\s+/g, ' ');
const card = page.getByRole('heading', { name: 'Cruzamentos' }).locator('xpath=../..');
await card.getByRole('button', { name: 'Enviar ao estudo de viabilidade' }).click();
const caixa = page.getByRole('checkbox', { name: 'Enviar Cruzamento' });
await caixa.waitFor({ timeout: 10000 });
exigir(await caixa.isChecked(), 'pelo ícone do Cruzamentos, a leitura já vem marcada');
const recorte = await page.getByText(/^Recorte: /).innerText();
exigir(recorte.includes(`› ${nomeDoBairro} · Apartamento · todos os padrões`), `recorte do Sheet = o da tela (${recorte})`);
const enviar = page.getByRole('button', { name: 'Enviar 1 leitura' });
exigir(await enviar.isDisabled(), 'sem estudo escolhido, Enviar fica desligado');
await page.getByLabel('Estudo de destino').selectOption('estudo-1');
await page.getByRole('button', { name: 'Ver prévia' }).first().click();
await page.screenshot({ path: path.join(saida, 'envio-sheet-1600.png') });
await enviar.click();
await page.getByText('1 leitura enviada ao estudo «Estudo do harness» (Premissas › Mercado).').waitFor({ timeout: 10000 });
const enviadas = await page.evaluate(() => window.__ENVIADAS__ ?? []);
exigir(enviadas.length === 1 && enviadas[0].study_id === 'estudo-1', 'gravou 1 leitura no estudo escolhido');
const l = enviadas[0] ?? {};
exigir(l.recorte?.cruzamento?.linha === 'dormitorios' && l.recorte?.cruzamento?.coluna === 'padrao' && l.recorte?.bairro?.id === bairro.id,
    `leitura leva o cruzamento e o bairro da tela (${JSON.stringify(l.recorte?.cruzamento)})`);
const total = l.tabela?.linhas?.at(-1)?.at(-1) ?? '';
const numero = total.replace(/\s+/g, ' ').match(/R\$ [\d.]+/)?.[0] ?? '?';
exigir(naTela.includes(numero), `total da leitura (${total}) bate com a tela`);
portoes.push(`info  tabela enviada: ${JSON.stringify(l.tabela?.linhas?.at(-1))}`);

// F3: anúncio das Oportunidades vira comparável (window.__COMPARAVEIS__).
const iconeComp = page.getByRole('button', { name: 'Enviar como comparável a um estudo de viabilidade' });
exigir(await iconeComp.count() > 0, `ícone "Enviar como comparável" em cada Oportunidade (${await iconeComp.count()})`);
const primeira = page.locator('li', { has: iconeComp }).first();
await primeira.locator('button').first().click();
const idDoAnuncio = (await page.locator('span[data-evento]').getAttribute('data-evento')).replace('detalhes:', '');
await primeira.getByRole('button', { name: 'Enviar como comparável a um estudo de viabilidade' }).click();
await page.getByRole('heading', { name: 'Enviar como comparável' }).waitFor({ timeout: 10000 });
const enviarComp = page.getByRole('button', { name: 'Enviar 1 comparável' });
exigir(await enviarComp.isDisabled(), 'comparável: sem estudo escolhido, Enviar fica desligado');
await page.getByLabel('Estudo de destino').selectOption('estudo-1');
await page.screenshot({ path: path.join(saida, 'comparavel-sheet-1600.png') });
await enviarComp.click();
await page.getByText('1 anúncio enviado como comparável ao estudo «Estudo do harness» (Premissas › Mercado › Comparáveis).').waitFor({ timeout: 10000 });
const comps = await page.evaluate(() => window.__COMPARAVEIS__ ?? []);
const anuncioOp = FIXTURE.anuncios.find((a) => a.id === idDoAnuncio);
exigir(comps.length === 1 && comps[0].market_listing_id === idDoAnuncio && comps[0].study_id === 'estudo-1'
    && comps[0].price_sqm === Number(anuncioOp?.pricePerM2), `o anúncio da Oportunidade virou comparável do estudo-1 (${comps[0]?.name}, R$/m² ${comps[0]?.price_sqm})`);
// De novo o mesmo: já está lá, não vai.
await primeira.getByRole('button', { name: 'Enviar como comparável a um estudo de viabilidade' }).click();
await page.getByLabel('Estudo de destino').selectOption('estudo-1');
await page.getByText('1 anúncio já está nos comparáveis deste estudo e não vai de novo.').waitFor({ timeout: 10000 });
exigir(await page.getByRole('button', { name: 'Enviar 0 comparáveis' }).isDisabled(), 'reenviar o mesmo anúncio: desligado, "já está nos comparáveis"');
await page.keyboard.press('Escape');

exigir(erros.length === 0, `sem erro no console${erros.length ? ' — ' + erros.join(' | ') : ''}`);

await browser.close();
console.log(portoes.join('\n'));
if (portoes.some((p) => p.startsWith('FALHA'))) process.exit(1);
