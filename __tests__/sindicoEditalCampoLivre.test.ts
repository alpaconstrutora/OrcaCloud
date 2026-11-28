// @vitest-environment jsdom
/**
 * E5 do edital (docs/planos/2026-11-27-edital-assembleia-modelo.md) — o campo livre pela porta
 * do síndico:
 *   • `caracteresNaPorta` é o espelho de `_edital_campo_texto` (migration
 *     aplicar_20271127960000_edital_assembleia.sql): os MESMOS casos da prova SQL
 *     (scripts/teste-edital-assembleia.sql, E1b r2/r3) recusam e aceitam aqui;
 *   • o editor do portal (extensoesDoCampoLivre.ts) só produz o que a porta grava — os comandos
 *     de verdade do TipTap, e o colar de HTML com link, imagem, tabela, citação e título dentro
 *     de lista, saem dentro da gramática;
 *   • `mesmoCampo` ignora a ordem das chaves (o jsonb reordena) e trata os vazios como iguais.
 */
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Editor } from '@tiptap/core';
import EditorDoCampoLivre from '../components/condominio/assembleia/EditorDoCampoLivre';
import { EXTENSOES_DO_CAMPO_LIVRE } from '../components/condominio/assembleia/extensoesDoCampoLivre';
import {
    CAMPO_VAZIO, LIMITE_DO_CAMPO_DO_SINDICO, caracteresNaPorta, mesmoCampo, motivoDoCampoNaPorta,
} from '../services/docGen/campoLivreDoSindico';
import { docDoTexto } from '../services/docGen/editalDaAssembleia';
import type { DocTipTap } from '../types/docGen';

const RECUSADOS_NA_PROVA_SQL = [
    '{"type":"paragraph","content":[]}',
    '{"type":"doc","content":[{"type":"variavel","attrs":{"chave":"empresa.nome"}}]}',
    '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"x","marks":[{"type":"link","attrs":{"href":"https://x.invalid"}}]}]}]}',
    '{"type":"doc","content":[{"type":"paragraph","attrs":{"x":{"y":1}},"content":[]}]}',
    '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":1}]}]}',
    '{"type":"doc","content":[{"type":"paragraph","extra":1}]}',
    '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":""}]}]}',
    '{"type":"doc","content":[{"type":"text","text":"solto no doc"}]}',
    '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"paragraph","content":[{"type":"text","text":"p em p"}]}]}]}',
    '{"type":"doc","content":[{"type":"paragraph","attrs":{"href":"javascript:alert(1)"},"content":[{"type":"text","text":"x"}]}]}',
    '{"type":"doc","content":[{"type":"paragraph","attrs":{"textAlign":"left;background:url(https://x.invalid)"},"content":[{"type":"text","text":"x"}]}]}',
    '{"type":"doc","content":[{"type":"heading","attrs":{"level":999999},"content":[{"type":"text","text":"h"}]}]}',
    '{"type":"doc","content":[{"type":"orderedList","attrs":{"start":0},"content":[{"type":"listItem","content":[{"type":"paragraph"}]}]}]}',
    '{"type":"doc","content":[{"type":"bulletList","content":[]}]}',
    '{"type":"doc","content":[{"type":"listItem","content":[{"type":"paragraph"}]}]}',
    '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"hardBreak","marks":[{"type":"link"}]}]}]}',
    '{"type":"doc","content":[{"type":"orderedList","attrs":{"start":1,"type":"disc"},"content":[{"type":"listItem","content":[{"type":"paragraph"}]}]}]}',
    '{"type":"doc","content":[{"type":"bulletList","attrs":{"type":null},"content":[{"type":"listItem","content":[{"type":"paragraph"}]}]}]}',
    '{"type":"doc","attrs":{"x":1}}',
    '{"type":"doc","content":[{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"fundo"}]}]}]}]}]}]}]}]}',
];

const ACEITOS_NA_PROVA_SQL = [
    '{"type":"doc","content":[{"type":"heading","attrs":{"level":2,"textAlign":"center"},"content":[{"type":"text","text":"Convocante"}]},'
        + '{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"Sara","marks":[{"type":"italic"},{"type":"underline"}]}]},'
        + '{"type":"orderedList","attrs":{"start":3},"content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"um"}]},'
        + '{"type":"bulletList","content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"dois"}]}]}]}]}]},'
        + '{"type":"paragraph"}]}',
    // r3: o getJSON real do TipTap v3.
    '{"type":"doc","content":[{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","marks":[{"type":"bold"}],"text":"linha 1"},{"type":"hardBreak","marks":[{"type":"bold"}]},{"type":"text","marks":[{"type":"bold"}],"text":"linha 2"}]},{"type":"orderedList","attrs":{"start":1,"type":null},"content":[{"type":"listItem","content":[{"type":"paragraph","attrs":{"textAlign":null},"content":[{"type":"text","text":"a"}]}]}]},{"type":"heading","attrs":{"textAlign":null,"level":2},"content":[{"type":"text","text":"h"}]}]}',
    '{"type":"doc","content":[{"type":"orderedList","attrs":{"start":2,"type":"a"},"content":[{"type":"listItem","content":[{"type":"paragraph","content":[{"type":"text","text":"x"},{"type":"hardBreak","marks":[{"type":"italic"},{"type":"strike"}]},{"type":"text","text":"y"}]}]}]}]}',
];

describe('caracteresNaPorta = _edital_campo_texto (os casos da prova SQL)', () => {
    it.each(RECUSADOS_NA_PROVA_SQL)('recusa %s', json => {
        expect(caracteresNaPorta(JSON.parse(json))).toBeNull();
    });

    it.each(ACEITOS_NA_PROVA_SQL)('aceita %s', json => {
        expect(caracteresNaPorta(JSON.parse(json))).not.toBeNull();
    });

    it('conta caracteres de texto (emoji = 1, como char_length), quebras não contam', () => {
        const doc = { type: 'doc', content: [{ type: 'paragraph', content: [
            { type: 'text', text: 'Olá 🙂' }, { type: 'hardBreak' }, { type: 'text', text: 'ab', marks: [{ type: 'bold' }] }] }] };
        expect(caracteresNaPorta(doc)).toBe(7);
        expect(caracteresNaPorta(CAMPO_VAZIO)).toBe(0);
        expect(caracteresNaPorta({ type: 'doc' })).toBe(0);
    });

    it('2.000 caracteres passam; 2.001 têm o motivo à vista, antes do banco', () => {
        const de = (n: number): DocTipTap => docDoTexto('a'.repeat(n));
        expect(motivoDoCampoNaPorta(de(LIMITE_DO_CAMPO_DO_SINDICO), 'Convocante')).toBeNull();
        expect(motivoDoCampoNaPorta(de(2001), 'Convocante')).toBe('O campo "Convocante" passa de 2.000 caracteres (tem 2.001).');
        expect(motivoDoCampoNaPorta(JSON.parse(RECUSADOS_NA_PROVA_SQL[2]), 'Contato'))
            .toMatch(/^O campo "Contato" tem formatação que o portal não grava \(só parágrafo, título, listas com até 2 níveis,/);
    });

    it('a caixa de texto simples do gestor (docDoTexto) cabe na porta', () => {
        expect(caracteresNaPorta(docDoTexto('Sara\n\nsíndica'))).toBe(11);
    });
});

describe('o editor do portal só produz o que a porta grava', () => {
    const novo = (content: unknown = CAMPO_VAZIO) => new Editor({ extensions: EXTENSOES_DO_CAMPO_LIVRE, content: content as never });

    it('negrito, itálico, sublinhado, tachado, quebra, título, listas (aninhadas) — o JSON passa na gramática', () => {
        const ed = novo();
        ed.commands.setContent('<p>Sara Souza</p>');
        ed.chain().selectAll().toggleBold().toggleItalic().toggleUnderline().toggleStrike().run();
        ed.chain().focus('end').setHardBreak().insertContent('síndica').run();
        ed.chain().focus('end').insertContent('<h2>Título</h2><ol><li><p>um</p><ul><li><p>dois</p></li></ul></li></ol><p>três</p>').run();
        ed.chain().focus('end').toggleOrderedList().run();
        ed.chain().focus('end').insertContent('<p>quatro</p>').run();
        ed.chain().focus('end').toggleBulletList().run();
        const json = ed.getJSON();
        const tipos = JSON.stringify(json);
        for (const t of ['"bold"', '"italic"', '"underline"', '"strike"', '"hardBreak"', '"heading"', '"orderedList"', '"listItem"']) {
            expect(tipos).toContain(t);
        }
        expect(caracteresNaPorta(json)).not.toBeNull();
        ed.destroy();
    });

    it('colar link, imagem, tabela, citação, código, linha e título dentro de lista: sai dentro da gramática', () => {
        const ed = novo();
        ed.commands.setContent(
            '<p><a href="https://x.invalid">link</a> <img src="https://x.invalid/a.png"> <code>c</code></p>'
            + '<blockquote><p>citação</p></blockquote><hr><pre><code>bloco</code></pre>'
            + '<table><tr><td>célula</td></tr></table>'
            + '<ul><li><p>item</p><h2>título no item</h2></li></ul><h4>nível 4</h4><p style="text-align:center">centro</p>',
        );
        const json = ed.getJSON();
        expect(JSON.stringify(json)).not.toMatch(/"link"|"image"|"table"|"blockquote"|"code"|"horizontalRule"|"codeBlock"/);
        expect(caracteresNaPorta(json)).not.toBeNull();
        ed.destroy();
    });

    it('Tab aninha a lista só até 2 níveis (o 3º passaria do limite de profundidade da porta)', () => {
        const ed = novo();
        ed.commands.setContent('<ul><li><p>um</p></li><li><p>dois</p></li><li><p>três</p></li></ul>');
        const posDe = (t: string) => { let pos = -1; ed.state.doc.descendants((n, p) => { if (n.isText && n.text === t) pos = p + 1; }); return pos; };
        ed.commands.setTextSelection(posDe('dois'));
        ed.commands.keyboardShortcut('Tab');
        const nivel2 = JSON.stringify(ed.getJSON());
        expect(nivel2.match(/"bulletList"/g)).toHaveLength(2);
        ed.commands.setTextSelection(posDe('três'));
        ed.commands.keyboardShortcut('Tab');   // vira irmão de "dois" (2º nível)
        ed.commands.keyboardShortcut('Tab');   // 3º nível: recusado
        const json = ed.getJSON();
        expect(caracteresNaPorta(json)).not.toBeNull();
        expect(JSON.stringify(json).match(/"bulletList"/g)!.length).toBeLessThanOrEqual(2);
        ed.destroy();
    });

    it('não tem variável, link nem alinhamento no schema', () => {
        const ed = novo();
        const nos = Object.keys(ed.schema.nodes);
        const marcas = Object.keys(ed.schema.marks);
        expect(nos.sort()).toEqual(['bulletList', 'doc', 'hardBreak', 'heading', 'listItem', 'orderedList', 'paragraph', 'text'].sort());
        expect(marcas.sort()).toEqual(['bold', 'italic', 'strike', 'underline']);
        expect(ed.schema.nodes.paragraph.spec.attrs ?? {}).not.toHaveProperty('textAlign');
        ed.destroy();
    });

    it('abrir o gravado e não mexer não muda nada (sem nó a mais no fim)', () => {
        const gravado = JSON.parse(ACEITOS_NA_PROVA_SQL[2]) as DocTipTap;
        const ed = novo(gravado);
        expect(mesmoCampo(ed.getJSON() as DocTipTap, gravado)).toBe(true);
        ed.destroy();
    });
});

describe('mesmoCampo', () => {
    it('chaves em outra ordem (jsonb) = mesmo campo; texto diferente não', () => {
        const a = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'bold' }] }] }] } as DocTipTap;
        const b = JSON.parse('{"content":[{"content":[{"marks":[{"type":"bold"}],"text":"x","type":"text"}],"type":"paragraph"}],"type":"doc"}');
        expect(mesmoCampo(a, b)).toBe(true);
        expect(mesmoCampo(a, docDoTexto('x'))).toBe(false);
    });

    it('vazios são iguais (null, doc vazio, parágrafo vazio)', () => {
        expect(mesmoCampo(null, CAMPO_VAZIO)).toBe(true);
        expect(mesmoCampo({ type: 'doc', content: [] }, CAMPO_VAZIO)).toBe(true);
        expect(mesmoCampo(undefined, docDoTexto('a'))).toBe(false);
    });
});

describe('EditorDoCampoLivre (o componente, com o TipTap de verdade)', () => {
    // jsdom não tem layout: o foco do ProseMirror rola até o cursor (Range.getClientRects).
    if (!Range.prototype.getClientRects) {
        Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
        Range.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON() {} }) as DOMRect;
    }
    if (!document.elementFromPoint) document.elementFromPoint = () => null;

    const montar = (props: Partial<React.ComponentProps<typeof EditorDoCampoLivre>> = {}) => {
        const onChange = vi.fn();
        render(React.createElement(React.Fragment, null,
            React.createElement('p', { id: 'rot' }, 'Convocante'),
            React.createElement(EditorDoCampoLivre, { rotuloId: 'rot', value: docDoTexto('Sara Souza'), onChange, accent: 'portal', ...props })));
        return onChange;
    };

    it('só os botões da gramática da porta — nada de link, variável, alinhamento ou tabela', () => {
        montar();
        const barra = screen.getByRole('toolbar', { name: 'Formatação do campo' });
        const rotulos = [...barra.querySelectorAll('button')].map(b => b.getAttribute('aria-label'));
        expect(rotulos).toEqual(['Negrito', 'Itálico', 'Sublinhado', 'Tachado', 'Título', 'Lista', 'Lista numerada', 'Desfazer', 'Refazer']);
        expect(screen.getByRole('textbox', { name: 'Convocante' })).toHaveTextContent('Sara Souza');
    });

    it('formatar muda o documento (lista), dentro da gramática; coral no botão ativo', async () => {
        const onChange = montar();
        fireEvent.click(screen.getByRole('button', { name: 'Lista' }));
        await waitFor(() => expect(onChange).toHaveBeenCalled());
        const doc = onChange.mock.calls.at(-1)![0] as DocTipTap;
        expect(doc.content?.[0]?.type).toBe('bulletList');
        expect(caracteresNaPorta(doc)).toBe(10);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Lista' }).className).toContain('bg-[#FDEDE8]'));
    });

    it('desligado: botões desligados e o texto não se edita', () => {
        montar({ disabled: true });
        expect(screen.getByRole('button', { name: 'Negrito' })).toBeDisabled();
        expect(screen.getByRole('textbox', { name: 'Convocante' })).toHaveAttribute('contenteditable', 'false');
    });
});
