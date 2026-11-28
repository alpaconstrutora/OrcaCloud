import type { DocTipTap, NoTipTap } from '../../types/docGen';
import { textoDoCampo } from './editalDaAssembleia';

/**
 * Os campos livres do edital pela PORTA DO SÍNDICO (E5 de
 * docs/planos/2026-11-27-edital-assembleia-modelo.md). Puro.
 *
 * `sindico_portal_edital_salvar` só grava o que `_edital_campo_texto` aceita (gramática
 * ESTRITA, migration aplicar_20271127960000_edital_assembleia.sql, E1b r2/r3):
 *   doc → parágrafo | título | lista;  parágrafo, título → texto | quebra de linha;
 *   lista (com/sem número) → item (≥ 1);  item → parágrafo | lista (≥ 1);
 *   texto não vazio; marcas negrito/itálico/sublinhado/tachado;
 *   attrs: parágrafo {textAlign}; título {level, textAlign}; lista numerada {start, type};
 *   até 6 níveis abaixo do doc; até 200 filhos por nó; até 2.000 caracteres por campo.
 * `caracteresNaPorta` é o MESMO teste, linha a linha, para a tela dizer o porquê antes de
 * errar — e para mostrar SEM edição o campo que a administração gravou com formatação que o
 * portal não regrava (link, variável…): decisão do coordenador de 28/11 (E1b r3), nunca
 * descartar em silêncio. A regra que vale é a do banco.
 */

export const LIMITE_DO_CAMPO_DO_SINDICO = 2000;

/**
 * Quantos níveis de lista cabem nos 6 níveis abaixo do doc da porta: doc › lista › item ›
 * lista › item › parágrafo › texto. Um terceiro nível passa do limite (o editor não deixa
 * aninhar mais; colado, o motivo diz).
 */
export const NIVEIS_DE_LISTA = 2;

/** Frase do campo gravado pela administração fora da gramática da porta (decisão E1b r3). */
export const MOTIVO_FORMATACAO_DA_ADMINISTRACAO =
    'Editado pela administração com formatação que o portal não altera (link, variável ou outro elemento do editor do app). '
    + 'Para mudar este campo, peça à administradora.';

const FILHOS: Record<string, readonly string[]> = {
    '': ['doc'],
    doc: ['paragraph', 'heading', 'bulletList', 'orderedList'],
    paragraph: ['text', 'hardBreak'],
    heading: ['text', 'hardBreak'],
    bulletList: ['listItem'],
    orderedList: ['listItem'],
    listItem: ['paragraph', 'bulletList', 'orderedList'],
};
const MARCAS = ['bold', 'italic', 'underline', 'strike'];
const ALINHAMENTOS = ['left', 'center', 'right', 'justify'];
const TIPOS_DE_LISTA = ['1', 'a', 'A', 'i', 'I'];

type Obj = Record<string, unknown>;
const ehObjeto = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const soChaves = (o: Obj, permitidas: string[]) => Object.keys(o).every(k => permitidas.includes(k));

function marcasOk(o: Obj): boolean {
    if (!('marks' in o)) return true;
    const m = o.marks;
    if (!Array.isArray(m) || m.length > 4) return false;
    return m.every(mk => ehObjeto(mk) && soChaves(mk, ['type']) && typeof mk.type === 'string' && MARCAS.includes(mk.type));
}

function attrOk(tipo: string, chave: string, valor: unknown): boolean {
    if (chave === 'textAlign' && (tipo === 'paragraph' || tipo === 'heading')) {
        return valor === null || (typeof valor === 'string' && ALINHAMENTOS.includes(valor));
    }
    if (chave === 'level' && tipo === 'heading') return valor === 1 || valor === 2 || valor === 3;
    if (chave === 'start' && tipo === 'orderedList') {
        return typeof valor === 'number' && Number.isInteger(valor) && valor >= 1 && valor <= 99999;
    }
    if (chave === 'type' && tipo === 'orderedList') {
        return valor === null || (typeof valor === 'string' && TIPOS_DE_LISTA.includes(valor));
    }
    return false;
}

/**
 * Total de caracteres de texto do campo, ou `null` se a forma não for a que a porta grava —
 * espelho de `_edital_campo_texto(p_no, p_pai, p_nivel)`. `char_length` conta caracteres
 * (pontos de código), não unidades UTF-16: o emoji conta 1, como no banco.
 */
export function caracteresNaPorta(no: unknown, pai = '', nivel = 0): number | null {
    if (nivel > 6 || !ehObjeto(no)) return null;
    const tipo = no.type;
    if (typeof tipo !== 'string' || !(FILHOS[pai] ?? []).includes(tipo)) return null;

    if (tipo === 'text') {
        if (!soChaves(no, ['type', 'text', 'marks']) || typeof no.text !== 'string' || no.text === '') return null;
        return marcasOk(no) ? [...no.text].length : null;
    }
    if (tipo === 'hardBreak') {
        if (!soChaves(no, ['type', 'marks'])) return null;
        return marcasOk(no) ? 0 : null;
    }

    if (!soChaves(no, ['type', 'content', 'attrs'])) return null;
    if ('attrs' in no) {
        if (!ehObjeto(no.attrs)) return null;
        for (const [k, v] of Object.entries(no.attrs)) if (!attrOk(tipo, k, v)) return null;
    }
    if ('content' in no && (!Array.isArray(no.content) || no.content.length > 200)) return null;
    const filhos = (no.content as unknown[] | undefined) ?? [];
    if ((tipo === 'bulletList' || tipo === 'orderedList' || tipo === 'listItem') && filhos.length === 0) return null;
    let total = 0;
    for (const f of filhos) {
        const n = caracteresNaPorta(f, tipo, nivel + 1);
        if (n === null) return null;
        total += n;
    }
    return total;
}

/** O campo cabe na porta do síndico (forma e tamanho)? `null` = cabe; senão, o porquê. Puro. */
export function motivoDoCampoNaPorta(doc: DocTipTap, rotulo: string): string | null {
    const n = caracteresNaPorta(doc);
    if (n === null) {
        return `O campo "${rotulo}" tem formatação que o portal não grava (só parágrafo, título, listas com até `
            + `${NIVEIS_DE_LISTA} níveis, quebra de linha, negrito, itálico, sublinhado e tachado): desfaça a última formatação.`;
    }
    if (n > LIMITE_DO_CAMPO_DO_SINDICO) {
        return `O campo "${rotulo}" passa de ${LIMITE_DO_CAMPO_DO_SINDICO.toLocaleString('pt-BR')} caracteres (tem ${n.toLocaleString('pt-BR')}).`;
    }
    return null;
}

/** Documento vazio do campo (o que o editor abre quando não há gravado nem sugestão). */
export const CAMPO_VAZIO: DocTipTap = { type: 'doc', content: [{ type: 'paragraph' }] };

/**
 * JSON com as chaves em ordem — o jsonb do banco reordena as chaves, o TipTap não: a mesma
 * forma tem de comparar igual. Puro.
 */
function canonico(v: unknown): unknown {
    if (Array.isArray(v)) return v.map(canonico);
    if (ehObjeto(v)) return Object.fromEntries(Object.keys(v).sort().map(k => [k, canonico(v[k])]));
    return v;
}

/**
 * Dois campos são o MESMO? Forma igual (chaves em qualquer ordem) — ou os dois sem texto
 * nenhum (um doc vazio e um parágrafo vazio são o mesmo campo vazio). Puro.
 */
export function mesmoCampo(a: DocTipTap | null | undefined, b: DocTipTap | null | undefined): boolean {
    const semTexto = (d: DocTipTap | null | undefined) => !textoDoCampo(d).texto.trim() && !temLista(d);
    if (semTexto(a) && semTexto(b)) return true;
    return JSON.stringify(canonico(a ?? null)) === JSON.stringify(canonico(b ?? null));
}

function temLista(d: DocTipTap | null | undefined): boolean {
    const visitar = (n: NoTipTap): boolean =>
        n.type === 'bulletList' || n.type === 'orderedList' || (n.content ?? []).some(visitar);
    return (d?.content ?? []).some(visitar);
}
