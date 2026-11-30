/**
 * TRAVA — campo de formulário com fundo BRANCO e borda gray-300 (30/11/2026, guia §37).
 *
 * Pedido do usuário (prints de RH › Editar Colaborador ao lado de Incorporação › Empreendimento):
 * no Colaborador o campo editável era cinza (`bg-slate-50 border-slate-200`), no Empreendimento
 * era branco (`bg-white border-gray-200`). Decisão: branco + `border-gray-300` em todo o app; o
 * cinza (`bg-gray-50`) fica reservado a campo NÃO editável (desabilitado / só leitura). A borda
 * gray-200 sobre card branco era fraca demais para mostrar onde está o campo vazio.
 * O codemod padronizou 3.904 campos em 662 arquivos (ver docs/planos/2026-11-30-campo-fundo-branco.md).
 *
 * Conta (por elemento, na tag de abertura, inclusive multi-linha) `<input>`, `<select>`,
 * `<textarea>`, `<MoneyCentsInput>` e o `triggerClassName` de seletores (`<HierarchicalSelect>`,
 * `<SupplierSelect>`…) cuja classe — o texto do atributo MAIS as constantes de string do próprio
 * arquivo que ele cita — tem, SEM variante (`hover:`, `focus:`…):
 *   - fundo cinza `bg-{gray|slate}-{50|100}` (com ou sem opacidade), ou
 *   - borda antiga `border-{gray|slate}-{100|200}` / `border-slate-300`.
 * Não conta:
 *   - `checkbox`/`radio`/`hidden`/`file`/`range`/`color`;
 *   - campo dentro de célula de tabela (`<td>` aberto antes dele) — §7.1 tem régua própria;
 *   - classe que declara "não editável" (`cursor-not-allowed` sem variante): esse cinza é o certo;
 *   - painel escuro (`bg-{gray|slate}-{700…950}`, `bg-white/N`);
 *   - sublinhado (`border-b` sem `border` inteira) e campo sem borda e sem fundo.
 * Limites conhecidos: constante importada de outro arquivo, constante montada com `+` em várias
 * linhas e a moldura `<div>` com `focus-within:` em volta de um input sem borda não são lidas.
 *
 * É uma CATRACA: `BASELINE` é o que ficou de fora de propósito e SÓ PODE DIMINUIR. NÃO adicione
 * entrada para "fazer passar": use `bg-white border border-gray-300` (guia §37).
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const RAIZ = join(__dirname, '..');

const ABERTURA = /<(input|select|textarea|MoneyCentsInput)\b/g;
const COMPONENTE = /<[A-Z]\w*\b/g;
const TIPOS_FORA = new Set(['checkbox', 'radio', 'hidden', 'file', 'range', 'color']);
const CONSTANTE = /(?:const|let)\s+([A-Za-z_]\w*)\s*(?::\s*string\s*)?=\s*(?:"([^"]*)"|'([^']*)'|`([^`$]*)`)/g;
const TEXTO = /"([^"]*)"|'([^']*)'|`([^`]*)`/g;

const FUNDO_CINZA = /^bg-(?:gray|slate)-(?:50|100)(?:\/\d+)?$/;
const BORDA_ANTIGA = /^border-(?:(?:gray|slate)-(?:100|200)|slate-300)$/;
const BORDA_INTEIRA = /^border(?:-[248])?$/;
const ESCURO = /^bg-(?:(?:gray|slate|zinc|neutral|stone)-(?:700|800|900|950)(?:\/\d+)?|white\/\d+|black(?:\/\d+)?)$/;

/** Tag de abertura a partir de `<input…`: até o `>` fora de `{}` e de aspas. */
function tagDeAbertura(texto: string, inicio: number): string {
    let chaves = 0;
    let aspas: string | null = null;
    for (let i = inicio + 1; i < texto.length; i++) {
        const c = texto[i];
        if (aspas) {
            if (c === '\\') { i++; continue; }
            if (c === aspas) aspas = null;
            continue;
        }
        if (c === '"' || c === "'" || c === '`') aspas = c;
        else if (c === '{') chaves++;
        else if (c === '}') chaves--;
        else if (c === '>' && chaves === 0) return texto.slice(inicio, i + 1);
    }
    return texto.slice(inicio);
}

/** Apaga comentários mantendo as quebras de linha (o nº da linha do achado continua certo). */
function semComentarios(texto: string): string {
    const soQuebras = (s: string) => s.replace(/[^\n]/g, '');
    return texto
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, soQuebras)
        .replace(/(?<=^|[\s{;,(])\/\*[\s\S]*?\*\//g, soQuebras)
        .split('\n')
        .map((l) => (/^\s*\/\//.test(l) ? '' : l.replace(/\s\/\/\s.*$/, '')))
        .join('\n');
}

/** Texto do atributo da tag + o valor das constantes locais que ele cita. */
function classeResolvida(tag: string, atributo: string, constantes: Map<string, string>): string {
    const m = new RegExp(`(?<![\\w])${atributo}=`).exec(tag);
    if (!m) return '';
    const resto = tag.slice(m.index + m[0].length);
    let expr = '';
    if (resto.startsWith('"')) expr = resto.slice(0, resto.indexOf('"', 1) + 1);
    else if (resto.startsWith('{')) {
        let n = 0;
        for (let i = 0; i < resto.length; i++) {
            if (resto[i] === '{') n++;
            else if (resto[i] === '}' && --n === 0) { expr = resto.slice(0, i + 1); break; }
        }
    }
    const literais = [...expr.matchAll(TEXTO)].map((t) => t[1] ?? t[2] ?? t[3] ?? '');
    const codigo = expr.replace(TEXTO, ' ') + ' ' + [...expr.matchAll(/\$\{([^}]*)\}/g)].map((t) => t[1]).join(' ');
    const citadas = [...codigo.matchAll(/\b([A-Za-z_]\w*)\b/g)].map((t) => constantes.get(t[1]) ?? '');
    return [...literais, ...citadas].join(' ');
}

/** A classe deixa o campo editável cinza (fundo ou borda fora do §37)? */
function foraDoPadrao(classe: string): boolean {
    const semVariante = classe.split(/[\s'"`{}$()?]+/).filter((t) => t && !t.includes(':'));
    if (semVariante.includes('cursor-not-allowed')) return false;
    if (semVariante.some((t) => ESCURO.test(t))) return false;
    const cinza = semVariante.some((t) => FUNDO_CINZA.test(t));
    const inteira = semVariante.some((t) => BORDA_INTEIRA.test(t));
    if (!cinza && !inteira) return false;
    return cinza || semVariante.some((t) => BORDA_ANTIGA.test(t));
}

/** Cada campo de formulário editável fora do fundo branco / borda gray-300: a linha dele. */
export function camposForaDoFundoBranco(texto: string): number[] {
    const limpo = semComentarios(texto);
    const constantes = new Map<string, string>();
    for (const c of limpo.matchAll(CONSTANTE)) constantes.set(c[1], c[2] ?? c[3] ?? c[4] ?? '');
    const alvos: { inicio: number; atributo: string }[] = [];
    for (const m of limpo.matchAll(ABERTURA)) alvos.push({ inicio: m.index ?? 0, atributo: 'className' });
    for (const m of limpo.matchAll(COMPONENTE)) {
        const tag = tagDeAbertura(limpo, m.index ?? 0);
        if (/(?<![\w])triggerClassName=/.test(tag)) alvos.push({ inicio: m.index ?? 0, atributo: 'triggerClassName' });
    }
    const out: number[] = [];
    for (const { inicio, atributo } of alvos) {
        const tag = tagDeAbertura(limpo, inicio);
        const tipo = /type=["'{]+(\w+)/.exec(tag)?.[1];
        if (tipo && TIPOS_FORA.has(tipo)) continue;
        const antes = limpo.slice(Math.max(0, inicio - 3000), inicio);
        if (antes.lastIndexOf('<td') > antes.lastIndexOf('</td>')) continue;
        if (foraDoPadrao(classeResolvida(tag, atributo, constantes))) {
            out.push(limpo.slice(0, inicio).split('\n').length);
        }
    }
    return out.sort((a, b) => a - b);
}

/**
 * Ficou de fora DE PROPÓSITO em 30/11/2026 — só diminui:
 *   PILULA   seletor em forma de chip (`rounded-full`), não campo de formulário.
 */
const BASELINE: Record<string, number> = {
    'components/services/ServicesOpportunityDetail.tsx': 1,  // PILULA  status da oportunidade
};

function tsx(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) return tsx(p);
        return n.endsWith('.tsx') ? [p] : [];
    });
}

const reais: Record<string, number> = {};
const onde: Record<string, string> = {};
for (const f of tsx(join(RAIZ, 'components'))) {
    const linhas = camposForaDoFundoBranco(readFileSync(f, 'utf-8'));
    if (!linhas.length) continue;
    const rel = relative(RAIZ, f).split(sep).join('/');
    reais[rel] = linhas.length;
    onde[rel] = linhas.map((l) => `l.${l}`).join(', ');
}

describe('trava: campo de formulário com fundo branco e borda gray-300', () => {
    it('detecta os dois casos reais que originaram a trava (Colaborador e Empreendimento)', () => {
        expect(camposForaDoFundoBranco('<input className="w-full px-3 h-9 bg-slate-50 border border-slate-200 rounded-[6px]" />')).toEqual([1]);
        expect(camposForaDoFundoBranco('<input className="w-full h-9 bg-white border border-gray-200 rounded-[6px]" />')).toEqual([1]);
    });

    it('lê a constante local, o fundo sem borda e o gatilho de seletor', () => {
        const arquivo = `const inputCls = 'w-full h-9 bg-gray-50 border border-gray-100 rounded-[6px]';
<input className={inputCls} />
<select className={\`\${inputCls} pr-8\`}>
<textarea className="w-full bg-slate-50 border-none" />
<HierarchicalSelect triggerClassName="w-full h-9 bg-gray-50 border border-gray-200" />`;
        expect(camposForaDoFundoBranco(arquivo)).toEqual([2, 3, 4, 5]);
    });

    it('aceita o padrão e o que fica de fora (só leitura, célula, checkbox, escuro, sublinhado)', () => {
        expect(camposForaDoFundoBranco('<input className="w-full h-9 bg-white border border-gray-300 enabled:hover:border-gray-400 disabled:bg-gray-50" />')).toEqual([]);
        expect(camposForaDoFundoBranco('<input readOnly className="h-9 bg-gray-50 border border-gray-200 cursor-not-allowed" />')).toEqual([]);
        expect(camposForaDoFundoBranco('<td className="px-6"><select className="bg-gray-50 border border-gray-100" /></td>')).toEqual([]);
        expect(camposForaDoFundoBranco('<input type="checkbox" className="rounded border-gray-200" />')).toEqual([]);
        expect(camposForaDoFundoBranco('<input className="h-9 bg-gray-900 border border-gray-700" />')).toEqual([]);
        expect(camposForaDoFundoBranco('<input className="bg-transparent border-b border-gray-200" />')).toEqual([]);
        expect(camposForaDoFundoBranco('<input className="w-full bg-transparent outline-none" />')).toEqual([]);
        expect(camposForaDoFundoBranco('{/* <input className="bg-gray-50 border" /> */}')).toEqual([]);
        expect(camposForaDoFundoBranco('<input className="h-9 bg-white border border-gray-300 focus:bg-gray-50 hover:border-gray-200" />')).toEqual([]);
    });

    it('nenhum arquivo NOVO tem campo editável cinza, e nenhum do baseline piorou', () => {
        const piorou = Object.entries(reais)
            .filter(([f, n]) => n > (BASELINE[f] ?? 0))
            .map(([f, n]) => `${f}: ${n} (baseline ${BASELINE[f] ?? 0}) [${onde[f]}] — campo editável = bg-white border border-gray-300 (guia §37)`);
        expect(piorou).toEqual([]);
    });

    it('baseline sem número a mais: dívida paga sai do baseline (catraca)', () => {
        const desatualizado = Object.entries(BASELINE)
            .filter(([f, n]) => (reais[f] ?? 0) < n)
            .map(([f, n]) => `${f}: baseline ${n}, hoje ${reais[f] ?? 0} — abaixe/remova a entrada`);
        expect(desatualizado).toEqual([]);
    });
});
