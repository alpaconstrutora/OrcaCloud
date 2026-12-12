import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Eye } from 'lucide-react';
import { usePopoverFixo } from '../../hooks/usePopoverFixo';

/**
 * Um item do menu. `disabled` vem com `motivo` obrigatório na prática — item
 * apagado sem explicação faz o usuário clicar de novo achando que falhou.
 */
export interface ItemDeExibicao {
  chave: string;
  rotulo: string;
  /** Vai para o `title`. É onde mora a diferença entre Medidas × Cotas × Interna. */
  ajuda: string;
  ligado: boolean;
  alternar: () => void;
  icone: React.ComponentType<{ className?: string }>;
  /** Verdadeiro quando o item não tem efeito no estado atual. */
  desabilitado?: boolean;
}

interface Props {
  /** Grupos separados por divisória — a ordem é a da leitura, não a do código. */
  grupos: ItemDeExibicao[][];
  /**
   * O rótulo do botão. Padrão "Exibir".
   *
   * ⚠️ Parametrizado em 09/09/2026 para o menu de ENCAIXE reusar este, e não
   * para "flexibilidade": a alternativa era copiar 130 linhas de popover — o
   * fechar em clique fora, o fechar em Esc, o `menuitemcheckbox`, a largura
   * reservada do check — e ter duas versões divergindo na primeira correção.
   */
  rotulo?: string;
  icone?: React.ComponentType<{ className?: string }>;
  /** Vai para o `title` do botão e para o `aria-label` do menu. */
  ajuda?: string;
  /**
   * Botão só com o ícone, do tamanho dos botões de ícone do ribbon — para o
   * menu morar num grupo de botões sem destoar dele. O rótulo vira `aria-label`.
   */
  compacto?: boolean;
  /**
   * O número da etiqueta, quando não é "quantos itens estão ligados" — o menu
   * de Encaixe tem um item mestre que não pode contar como um encaixe a mais.
   */
  contagem?: number;
}

/**
 * O que aparece no desenho, num menu só.
 *
 * Era tudo botão na barra. Com Medidas, Cotas, Interna e Nomes já lá, somar
 * Grade, Preenchimento, Cores e Alto contraste levaria a barra a três linhas —
 * e uma barra que quebra três vezes deixa de ser barra: o olho não acha mais o
 * controle, e os botões de Desfazer/Refazer, que são os mais usados, descem
 * para o fim da terceira linha.
 *
 * Custa um clique a mais nos quatro toggles que já existiam. É o preço aceito
 * (decisão do usuário, 28/08/2026) por manter Orto, Junções, Grade, Precisão e
 * Desfazer/Refazer todos visíveis de uma vez.
 *
 * Popover, não modal: `UI_PATTERNS.md` — a escolha é reversível e o desenho
 * atrás precisa continuar visível enquanto se liga e desliga.
 */
export default function MenuExibir({
  grupos,
  rotulo = 'Exibir',
  icone: IconeDoBotao = Eye,
  ajuda = 'Escolher o que aparece no desenho',
  compacto = false,
  contagem,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const caixaRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Pela TELA, não pelo pai: no dedo o acesso rápido rola de lado e recortaria o menu (`usePopoverFixo`).
  const posicao = usePopoverFixo(aberto, caixaRef, menuRef);

  // Fechar em clique fora e em Esc. `mousedown`, não `click`: com `click` o
  // toggle do próprio botão dispara depois do fechamento e o menu reabre.
  useEffect(() => {
    if (!aberto) return;
    function foraDaCaixa(e: MouseEvent) {
      if (caixaRef.current && !caixaRef.current.contains(e.target as Node)) setAberto(false);
    }
    function aoTeclar(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false);
    }
    document.addEventListener('mousedown', foraDaCaixa);
    document.addEventListener('keydown', aoTeclar);
    return () => {
      document.removeEventListener('mousedown', foraDaCaixa);
      document.removeEventListener('keydown', aoTeclar);
    };
  }, [aberto]);

  const ligados = contagem ?? grupos.flat().filter((i) => i.ligado).length;

  return (
    <div className="relative" ref={caixaRef}>
      {compacto ? (
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          aria-expanded={aberto}
          aria-haspopup="menu"
          aria-label={`${rotulo} — ${ajuda}`}
          title={`${rotulo} — ${ajuda}`}
          className={`relative rounded-md border p-1.5 pointer-coarse:p-2 shadow-sm transition-colors ${
            aberto || ligados > 0
              ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          <IconeDoBotao className="h-4 w-4" />
          {/* A contagem fica no canto: o botão é do tamanho dos de ícone e
              não tem onde escrever ao lado. */}
          {ligados > 0 ? (
            <span className="absolute -right-1 -top-1 rounded bg-blue-600 px-0.5 text-[9px] font-semibold leading-3 text-white">
              {ligados}
            </span>
          ) : null}
        </button>
      ) : (
      <button
        type="button"
        onClick={() => setAberto((v) => !v)}
        aria-expanded={aberto}
        aria-haspopup="menu"
        title={ajuda}
        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium pointer-coarse:min-h-8 transition-colors ${
          aberto
            ? 'border-blue-600 bg-blue-50 text-blue-700'
            : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
        }`}
      >
        <IconeDoBotao className="h-3.5 w-3.5" />
        {rotulo}
        {/* A contagem existe para o menu fechado não esconder o estado: sem ela,
            "por que a cota sumiu?" vira uma caçada dentro de um menu fechado. */}
        {ligados > 0 ? (
          <span className="rounded bg-blue-600 px-1 text-[10px] font-semibold text-white">
            {ligados}
          </span>
        ) : null}
        <ChevronDown className="h-3 w-3" />
      </button>
      )}

      {aberto ? (
        <div
          ref={menuRef}
          role="menu"
          aria-label={ajuda}
          style={posicao}
          className="z-30 w-64 rounded-[10px] border border-slate-200 bg-white p-1 shadow-lg"
        >
          {grupos.map((grupo, i) => (
            <div key={grupo[0]?.chave ?? i}>
              {i > 0 ? <div className="my-1 h-px bg-slate-100" /> : null}
              {grupo.map((item) => {
                const Icone = item.icone;
                return (
                  <button
                    key={item.chave}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={item.ligado}
                    disabled={item.desabilitado}
                    onClick={item.alternar}
                    title={item.ajuda}
                    className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs pointer-coarse:min-h-9 transition-colors ${
                      item.desabilitado
                        ? 'cursor-not-allowed text-slate-300'
                        : item.ligado
                          ? 'font-medium text-blue-700 hover:bg-blue-50'
                          : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {/* Largura reservada para o check: sem ela a lista dança de
                        um lado para o outro a cada clique. */}
                    <span className="w-3.5 shrink-0">
                      {item.ligado ? <Check className="h-3.5 w-3.5" /> : null}
                    </span>
                    <Icone className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.rotulo}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
