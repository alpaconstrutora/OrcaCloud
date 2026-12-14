/**
 * Passeio do "Atualizar leituras" (F4 do plano docs/planos/2026-12-14-imovib-mercado-do-painel.md):
 * duas leituras antigas semeadas — Indicadores do Centro (refaz) e uma de um bairro que não existe
 * mais (fica como estava, com o motivo). Prints + portões.
 *
 *   PLAYWRIGHT_CORE=c:/tmp/pwtest/node_modules/playwright-core \
 *     node docs/spikes/imovib-mercado-painel/passeio-atualizar.mjs http://127.0.0.1:3297 <fixture.json> <cub.json> <pasta-de-saida>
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
const praca = { id: FIXTURE.cidade.id, nome: FIXTURE.cidade.nome };
const antiga = (id, leitura, titulo, bairro) => ({
    id, study_id: 'estudo-teste', leitura, titulo,
    recorte: { praca, bairro, tipo: 'Apartamento', padrao: 'Todos' },
    tabela: { colunas: ['Indicador', 'Valor'], linhas: [['Anúncios ativos', '3']] }, nota: null,
    n_anuncios: 3, lida_em: '2026-11-01T12:00:00Z', criado_por: null, ordem: Number(id.slice(1)), created_at: '2026-11-01T12:00:00Z',
});
const LEITURAS = [
    antiga('a0', 'indicadores', 'Indicadores do mercado', { id: centro.id, nome: 'Centro' }),
    antiga('a1', 'm2_por_bairro', 'R$/m² por bairro', { id: '00000000-0000-0000-0000-000000000000', nome: 'Bairro Apagado' }),
];

const ctx = await browser.newContext({ viewport: { width: 1600, height: 2400 }, serviceWorkers: 'block', locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
await ctx.addInitScript(([fx, ls]) => { window.__FIXTURE__ = fx; window.__LEITURAS__ = ls; }, [FIXTURE, LEITURAS]);
const erros = [];
const page = await ctx.newPage();
page.on('pageerror', (e) => erros.push('PAGEERROR ' + e));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push('CONSOLE ' + m.text().slice(0, 200)); });
await page.route('**/rest/v1/**', (r) => r.fulfill(json([])));
await page.route('**/rest/v1/cub_parametric_data**', (r) => r.fulfill(json(CUB)));
await page.goto(`${urlBase}/docs/spikes/imovib-mercado-painel/index.html`, { waitUntil: 'domcontentloaded' });

const secao = page.getByRole('button', { name: /Leituras do Painel do mercado · 2 leituras gravadas/ });
await secao.waitFor({ timeout: 60000 });
await secao.click();
const atualizar = page.getByRole('button', { name: 'Atualizar leituras' });
await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent?.includes('Atualizar leituras') && !b.disabled), null, { timeout: 30000 });
await page.screenshot({ path: path.join(saida, 'atualizar-antes-1600.png'), fullPage: true });
await atualizar.click();
const aviso = page.getByText(/continua com a data antiga/);
await aviso.waitFor({ timeout: 30000 });
await page.waitForTimeout(500);
const textoAviso = await page.locator('[role="status"]', { has: aviso }).innerText();
portoes.push('info  aviso: ' + textoAviso.replace(/\s+/g, ' '));
exigir(/Bairro Apagado não existe mais no Market/.test(textoAviso), 'leitura de bairro apagado fica como estava, com o motivo');
const gravadas = await page.evaluate(() => window.__GRAVADAS__);
const a0 = gravadas.find(g => g.id === 'a0');
const a1 = gravadas.find(g => g.id === 'a1');
portoes.push('info  refeita: ' + JSON.stringify(a0.tabela.linhas.slice(0, 2)) + ' n=' + a0.n_anuncios);
exigir(a0.n_anuncios === 49 && a0.tabela.linhas[0][1] === '49', 'Indicadores do Centro refeitos com os 49 apartamentos de hoje (eram 3)');
exigir(/R\$\s6\.198/.test(a0.tabela.linhas[1][1]), 'R$/m² mediano refeito = R$ 6.198 (o do card e do Painel)');
exigir(a0.id === 'a0' && a0.ordem === 0, 'substituída no lugar (mesmo id e ordem)');
exigir(a1.lida_em === '2026-11-01T12:00:00Z' && a1.n_anuncios === 3, 'a que falhou não mudou');
exigir(await page.getByText(/Cambuí › Centro · Apartamento · todos os padrões · atualizada em \d\d\/\d\d\/\d{4} \(gravada em 01\/11\/2026\) · 49 anúncios/).isVisible(), 'a linha diz "atualizada em … (gravada em 01/11/2026)"');
await page.screenshot({ path: path.join(saida, 'atualizar-depois-1600.png'), fullPage: true });
exigir(erros.length === 0, `sem erro no console (${erros.join(' | ').slice(0, 300)})`);

await browser.close();
console.log(portoes.join('\n'));
process.exit(portoes.some(p => p.startsWith('FALHA')) ? 1 : 0);
