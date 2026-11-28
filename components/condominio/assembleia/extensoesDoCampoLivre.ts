// components/condominio/assembleia/extensoesDoCampoLivre.ts
// O editor dos campos livres do edital no PORTAL DO SÍNDICO (E5 de
// docs/planos/2026-11-27-edital-assembleia-modelo.md) — limitado ao que a porta
// `sindico_portal_edital_salvar` aceita (decisão do coordenador, 28/11, E1b (b)): parágrafo,
// título (1–3), listas, quebra de linha, negrito/itálico/sublinhado/tachado. SEM variável, SEM
// link, sem citação, código, linha horizontal, tabela, imagem ou alinhamento.
//
// O item de lista é o do TipTap com o conteúdo da porta (`parágrafo (lista)*`): o do StarterKit
// aceita qualquer bloco (`paragraph block*`), e um título dentro de item seria recusado no banco.
// O nó a mais no fim (trailingNode) fica desligado: ele mudaria o campo sem o síndico digitar.
// Aninhamento: até NIVEIS_DE_LISTA níveis (o limite de profundidade da porta); colar mais fundo
// cai no motivo à vista (motivoDoCampoNaPorta cita o limite).
// O teste (__tests__/sindicoEditalCampoLivre.test.ts) roda os comandos do editor e confere o
// JSON contra `caracteresNaPorta` — o espelho da gramática do banco.

import { Node, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { NIVEIS_DE_LISTA } from '../../../services/docGen/campoLivreDoSindico';

/** Quantos itens de lista há em volta do cursor (1 = lista de primeiro nível). */
function nivelDaLista(estado: { selection: { $from: { depth: number; node: (d: number) => { type: { name: string } } } } }): number {
    const $from = estado.selection.$from;
    let n = 0;
    for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === 'listItem') n++;
    return n;
}

const ItemDaLista = Node.create({
    name: 'listItem',
    content: 'paragraph (bulletList | orderedList)*',
    defining: true,
    parseHTML() {
        return [{ tag: 'li' }];
    },
    renderHTML({ HTMLAttributes }) {
        return ['li', mergeAttributes(HTMLAttributes), 0];
    },
    addKeyboardShortcuts() {
        return {
            Enter: () => this.editor.commands.splitListItem(this.name),
            // Aninhar só até o que a porta grava (NIVEIS_DE_LISTA); além disso, Tab não faz nada.
            Tab: () => (nivelDaLista(this.editor.state) >= NIVEIS_DE_LISTA ? true : this.editor.commands.sinkListItem(this.name)),
            'Shift-Tab': () => this.editor.commands.liftListItem(this.name),
        };
    },
});

export const EXTENSOES_DO_CAMPO_LIVRE = [
    StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        link: false,
        listItem: false,
        trailingNode: false,
    }),
    ItemDaLista,
];
