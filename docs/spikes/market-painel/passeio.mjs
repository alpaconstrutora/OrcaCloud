/**
 * Passeio do Painel do mercado: prints por tipo de imóvel + portões.
 *
 *   PLAYWRIGHT_CORE=c:/tmp/pwtest/node_modules/playwright-core \
 *     node docs/spikes/market-painel/passeio.mjs http://localhost:3198 <fixture.json> <cub.json> <pasta-de-saida>
 *
 * fixture.json: { cidade: {id, uf}, bairros: [{id, name}], anuncios: [OpuraMarketListing] } — fica FORA do
 * repositório. cub.json: linhas de cub_parametric_data (reference_date, social_charges, r8_b, r8_n, r8_a).
 * O service worker fica bloqueado: page.route não enxerga requisição feita por ele (PWA).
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

async function abrir({ viewport, tipo }) {
    const ctx = await browser.newContext({ viewport, serviceWorkers: 'block', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    await ctx.addInitScript(([fx, t]) => {
        window.__FIXTURE__ = fx;
        localStorage.setItem('opuraMarket:painel:tipo', JSON.stringify(t));
    }, [FIXTURE, tipo]);
    const erros = [];
    const page = await ctx.newPage();
    page.on('pageerror', (e) => erros.push('PAGEERROR ' + e));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push('CONSOLE ' + m.text().slice(0, 200)); });
    // A rota registrada POR ÚLTIMO responde primeiro: a genérica vem antes das específicas.
    await page.route('**/rest/v1/**', (r) => r.fulfill(json([])));
    await page.route('**/rest/v1/opura_market_listings**', (r) => r.fulfill(json([])));
    await page.route('**/rest/v1/cub_parametric_data**', (r) => r.fulfill(json(CUB)));
    await page.goto(`${urlBase}/docs/spikes/market-painel/index.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('text=Viabilidade por bairro', { timeout: 60000 });
    // moneyBRL separa "R$" do número com espaço NÃO separável: \s cobre os dois.
    // "Todos os padrões": cada bairro usa o CUB do padrão da régua; o subtítulo traz a referência da tabela.
    const cubDaTabela = await page.getByText(/R8-B, R8-N ou R8-A.*referência 12\/2025/).first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
    if (!cubDaTabela) portoes.push('info  subtítulo da viabilidade: ' + (await page.locator('text=/Venda ÷ CUB =/').first().innerText().catch(() => '?')));
    exigir(cubDaTabela, `${tipo}: CUB lido da tabela do Sinduscon (não o estimado)`);
    await page.waitForTimeout(1200);
    return { ctx, page, erros };
}

for (const tipo of ['Apartamento', 'Casa', 'Casa com terreno acima de 1.000 m²', 'Terreno', 'Todos']) {
    // 1600 de janela − 260 da barra lateral = a largura útil do app.
    // Altura grande: o painel rola dentro do <main>, e o print de página inteira não vê essa rolagem.
    const { ctx, page, erros } = await abrir({ viewport: { width: 1600, height: 4200 }, tipo });
    await page.screenshot({ path: path.join(saida, `painel-${tipo.toLowerCase()}-1600.png`), fullPage: true });
    // Nenhum card estoura na horizontal (largura útil real).
    const estouros = await page.$$eval('main .rounded-\\[10px\\]', (cs) => cs.filter((c) => c.scrollWidth > c.clientWidth + 1).length);
    exigir(estouros === 0, `${tipo}: nenhum card estoura na horizontal (${estouros})`);
    exigir(erros.length === 0, `${tipo}: sem erro no console${erros.length ? ' — ' + erros.join(' | ') : ''}`);
    const kpi = await page.locator('text=R$/m² mediano').first().locator(`xpath=ancestor::div[contains(., "${tipo === 'Todos' ? 'por tipo' : 'metade entre'}")][1]`).innerText().catch(() => '');
    const ops = await page.locator('text=Oportunidades').first().locator('xpath=ancestor::div[contains(@class,"rounded-[10px]")][1]').innerText().catch(() => '');
    portoes.push(`info  ${tipo}: 1ª oportunidade: ${(ops.split(/\n/).slice(2, 6).join(' | '))}`);
    if (tipo === 'Todos') {
        exigir(await page.getByText('Anúncios por bairro', { exact: true }).count() === 1 && await page.getByText('R$/m² por bairro', { exact: true }).count() === 0, 'Todos: oferta por bairro no lugar do R$/m² por bairro');
        exigir(await page.getByText('Produto típico por tipo', { exact: true }).count() === 1, 'Todos: produto típico por tipo');
    }
    portoes.push(`info  ${tipo}: ${kpi.replace(/\s+/g, ' ')}`);
    if (tipo === 'Apartamento' || tipo === 'Casa') {
        const regua = await page.getByRole('table', { name: 'Oferta por padrão da régua' }).innerText().catch(() => '');
        exigir(regua.includes('Econômico') && regua.includes('Luxo'), `${tipo}: card "Padrão pela régua da praça" com as 5 faixas`);
        portoes.push(`info  ${tipo}: régua → ${regua.replace(/\s+/g, ' ').slice(0, 400)}`);
        const viab = await page.getByRole('table', { name: 'Viabilidade por bairro' }).innerText().catch(() => '');
        portoes.push(`info  ${tipo}: CUB por bairro → ${(viab.match(/\(R8-[BNA]\)/g) ?? []).join(' ')}`);
    }
    if (tipo !== 'Todos') {
        const cruz = await page.getByRole('table', { name: 'Cruzamento' }).innerText().catch(() => '');
        exigir(cruz.length > 0, `${tipo}: card "Cruzamentos" com tabela`);
        portoes.push(`info  ${tipo}: cruzamento → ${cruz.replace(/\s+/g, ' ').slice(0, 300)}`);
    }
    if (tipo === 'Apartamento') {
        portoes.push(`info  mix → ${(await page.getByText(/Mix sugerido para/).first().locator('xpath=ancestor::p[1]').innerText().catch(() => 'sem mix')).replace(/\s+/g, ' ')}`);
    }
    await ctx.close();
}

{
    const { ctx, page } = await abrir({ viewport: { width: 390, height: 6000 }, tipo: 'Apartamento' });
    await page.screenshot({ path: path.join(saida, 'painel-apartamento-390.png'), fullPage: true });
    const larg = await page.evaluate(() => document.documentElement.scrollWidth);
    exigir(larg <= 391, `celular: página sem rolagem horizontal (${larg}px)`);
    await ctx.close();
}

await browser.close();
console.log(portoes.join('\n'));
process.exit(portoes.some((p) => p.startsWith('FALHA')) ? 1 : 0);
