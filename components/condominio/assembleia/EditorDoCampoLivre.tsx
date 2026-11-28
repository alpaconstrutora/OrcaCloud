// components/condominio/assembleia/EditorDoCampoLivre.tsx
// Editor de UM campo livre do edital no Portal do Síndico (E5 de
// docs/planos/2026-11-27-edital-assembleia-modelo.md): o TipTap só com o que a porta
// `sindico_portal_edital_salvar` grava (extensoesDoCampoLivre.ts) — sem variável e sem link.
// Grava/lê o JSON do TipTap (nunca HTML). Troca de conteúdo por fora = a seção remonta este
// editor (`key`), então ele não precisa sincronizar o valor recebido depois de montar.

import React from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { Bold, Heading2, Italic, List, ListOrdered, Redo2, Strikethrough, Underline, Undo2 } from 'lucide-react';
import type { DocTipTap } from '../../../types/docGen';
import { EXTENSOES_DO_CAMPO_LIVRE } from './extensoesDoCampoLivre';
import { ACCENTS, type AcentoDaAssembleia } from './comum';

interface Props {
    /** id do rótulo do campo (aria-labelledby da área de texto). */
    rotuloId: string;
    value: DocTipTap;
    onChange: (doc: DocTipTap) => void;
    disabled?: boolean;
    accent?: AcentoDaAssembleia;
}

const BOTAO = 'p-1.5 rounded-[6px] border border-transparent text-gray-600 hover:text-gray-900 hover:bg-gray-100 transition-colors '
    + 'disabled:opacity-40 disabled:cursor-not-allowed';

export const EditorDoCampoLivre: React.FC<Props> = ({ rotuloId, value, onChange, disabled = false, accent = 'indigo' }) => {
    const ac = ACCENTS[accent];
    const editor = useEditor({
        extensions: EXTENSOES_DO_CAMPO_LIVRE,
        content: value,
        editable: !disabled,
        // A barra mostra o que está ativo no cursor (negrito ligado sem texto selecionado, lista):
        // sem isto o TipTap v3 só redesenha quando a seção redesenha.
        shouldRerenderOnTransaction: true,
        editorProps: {
            attributes: {
                class: 'editor-rico focus:outline-none min-h-[64px] px-3 py-2 text-sm text-gray-900',
                role: 'textbox',
                'aria-multiline': 'true',
                'aria-labelledby': rotuloId,
            },
        },
        onUpdate: ({ editor: ed }) => onChange(ed.getJSON() as DocTipTap),
    });

    React.useEffect(() => { editor?.setEditable(!disabled); }, [editor, disabled]);

    if (!editor) return null;

    const botoes: { rotulo: string; icone: React.ElementType; ativo: boolean; acao: () => void; pode?: boolean }[] = [
        { rotulo: 'Negrito', icone: Bold, ativo: editor.isActive('bold'), acao: () => editor.chain().focus().toggleBold().run() },
        { rotulo: 'Itálico', icone: Italic, ativo: editor.isActive('italic'), acao: () => editor.chain().focus().toggleItalic().run() },
        { rotulo: 'Sublinhado', icone: Underline, ativo: editor.isActive('underline'), acao: () => editor.chain().focus().toggleUnderline().run() },
        { rotulo: 'Tachado', icone: Strikethrough, ativo: editor.isActive('strike'), acao: () => editor.chain().focus().toggleStrike().run() },
        { rotulo: 'Título', icone: Heading2, ativo: editor.isActive('heading'), acao: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
        { rotulo: 'Lista', icone: List, ativo: editor.isActive('bulletList'), acao: () => editor.chain().focus().toggleBulletList().run() },
        { rotulo: 'Lista numerada', icone: ListOrdered, ativo: editor.isActive('orderedList'), acao: () => editor.chain().focus().toggleOrderedList().run() },
        { rotulo: 'Desfazer', icone: Undo2, ativo: false, acao: () => editor.chain().focus().undo().run(), pode: editor.can().undo() },
        { rotulo: 'Refazer', icone: Redo2, ativo: false, acao: () => editor.chain().focus().redo().run(), pode: editor.can().redo() },
    ];

    return (
        <div className={`${ac.moldura} ${disabled ? 'bg-gray-50' : ''}`}>
            <div className="flex flex-wrap items-center gap-0.5 border-b border-gray-100 px-1.5 py-1" role="toolbar" aria-label="Formatação do campo">
                {botoes.map(b => (
                    <button key={b.rotulo} type="button" title={b.rotulo} aria-label={b.rotulo} aria-pressed={b.ativo}
                        disabled={disabled || b.pode === false} onMouseDown={ev => ev.preventDefault()} onClick={b.acao}
                        className={`${BOTAO} ${b.ativo ? ac.escolhida : ''}`}>
                        <b.icone className="w-[15px] h-[15px]" />
                    </button>
                ))}
            </div>
            <EditorContent editor={editor} />
        </div>
    );
};

export default EditorDoCampoLivre;
