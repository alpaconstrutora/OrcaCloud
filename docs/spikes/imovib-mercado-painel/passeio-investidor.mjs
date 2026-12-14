/**
 * Passeio do "Mostrar ao investidor" (F5 do plano docs/planos/2026-12-14-imovib-mercado-do-painel.md):
 * duas leituras do Centro semeadas; marca só uma e confere a prévia do portal (as mesmas funções da
 * versão publicada). Prints + portões.
 *
 *   PLAYWRIGHT_CORE=c:/tmp/pwtest/node_modules/playwright-core \
 *     node docs/spikes/imovib-mercado-painel/passeio-investidor.mjs http://127.0.0.1:3297 <fixture.json> <cub.json> <pasta-de-saida>
 */
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const [urlBase = 'http://127.0.0.1:3297', arqFixture, arqCub, saida = '.'] = process.argv.slice(2);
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

const centro = FIXTURE.bairros.find(b => b.name === 'Centro');
const recorte = { praca: { id: FIXTURE.cidade.id, nome: FIXTURE.cidade.nome }, bairro: { id: centro.id, nome: 'Centro' }, tipo: 'Apartamento', padrao: 'Todos' };
const gravada = (id, titulo, linhas) => ({
    id, study_id: 'estudo-teste', leitura: 'indicadores', titulo, recorte,
    tabela: { colunas: ['Indicador', 'Valor'], linhas }, nota: 'Preços pela mediana, nunca pela média.',
    n_anuncios: 49, lida_em: '2026-12-14T12:00:00Z', criado_por: 'equipe@empresa', ordem: Number(id.slice(1)), created_at: '2026-12-14T12:00:00Z', no_portal_investidor: false,
});
const LEITURAS = [
    gravada('a0', 'Indicadores do mercado', [['Anúncios ativos', '49'], ['R$/m² mediano', 'R$ 6.198']]),
    gravada('a1', 'Leitura interna', [['Anúncios ativos', '49']]),
];

const ctx = await browser.newContext({ viewport: { width: 1600, height: 2600 }, serviceWorkers: 'block', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
await ctx.addInitScript(([fx, ls]) => { window.__FIXTURE__ = fx; window.__LEITURAS__ = ls; }, [FIXTURE, LEITURAS]);
const erros = [];
const page = await ctx.newPage();
page.on('pageerror', (e) => erros.push('PAGEERROR ' + e));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push('CONSOLE ' + m.text().slice(0, 200)); });
await page.route('**/rest/v1/**', (r) => r.fulfill(json([])));
await page.route('**/rest/v1/cub_parametric_data**', (r) => r.fulfill(json(CUB)));
await page.goto(`${urlBase}/docs/spikes/imovib-mercado-painel/index.html`, { waitUntil: 'domcontentloaded' });

const secao = page.getByRole('button', { name: /Leituras do Painel do mercado · 2 leituras gravadas .* nenhuma ao investidor/ });
await secao.waitFor({ timeout: 60000 });
await secao.click();
const caixa = page.getByRole('checkbox', { name: 'Mostrar ao investidor: Indicadores do mercado' });
exigir(!(await caixa.isChecked()), '"Mostrar ao investidor" vem desligada');
await caixa.check();
await page.getByRole('button', { name: /1 ao investidor/ }).waitFor({ timeout: 10000 });
exigir(true, 'resumo da seção conta "1 ao investidor"');
const gravadas = await page.evaluate(() => window.__GRAVADAS__);
exigir(gravadas.find(g => g.id === 'a0').no_portal_investidor === true && gravadas.find(g => g.id === 'a1').no_portal_investidor === false, 'gravou só a marcada');
await page.screenshot({ path: path.join(saida, 'investidor-estudo-1600.png'), fullPage: true });

await page.getByRole('button', { name: 'Ver como o investidor' }).click();
await page.getByText('Evidências do estudo').click();
const bloco = page.getByRole('region', { name: 'Mercado: leituras dos anúncios da região' });
await bloco.waitFor({ timeout: 10000 });
const texto = await bloco.innerText();
portoes.push('info  portal: ' + texto.replace(/\s+/g, ' ').slice(0, 300));
exigir(/Indicadores do mercado/.test(texto) && !/Leitura interna/.test(texto), 'no portal só a leitura marcada');
exigir(/Cambuí › Centro · Apartamento · todos os padrões · Ópura Market, lido em 14\/12\/2026 · 49 anúncios/.test(texto), 'recorte, data e anúncios');
exigir(/R\$\s6\.198/.test(texto), 'a tabela congelada (R$ 6.198)');
await bloco.scrollIntoViewIfNeeded();
await page.screenshot({ path: path.join(saida, 'investidor-portal-1600.png'), fullPage: true });
exigir(erros.length === 0, `sem erro no console (${erros.join(' | ').slice(0, 300)})`);

await browser.close();
console.log(portoes.join('\n'));
process.exit(portoes.some(p => p.startsWith('FALHA')) ? 1 : 0);
