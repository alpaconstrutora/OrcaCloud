/**
 * "IMPORTAR DO EMPREENDIMENTO" — seção Pavimentos (09/12/2026).
 *
 * Pedido: "ao importar de empreendimento gerar os pavimentos e elevações de acordo com empreendimento". O drawer lista
 * os pavimentos do Empreendimento vinculado (cota e pé-direito pela `estruturaDaTorre`) e pergunta o que fazer com os
 * que a planta já tem — decisão do usuário: oferecer as três opções, nenhuma marcada. "Aplicar" é um passo só de
 * desfazer; "Substituir tudo" confirma antes, dizendo quais pavimentos somem e quais têm desenho.
 * A conta: `utils/blueprintPavimentosDoEmpreendimento.ts`.
 *
 * 14/12/2026 — aplicar também LIGA cada pavimento ao andar da torre (`andares_na_planta`, F0 do plano
 * docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md): até aqui a torre ficava só no nome do pavimento. Com a
 * planta já igual ao Empreendimento, sobra só a ligação — e o botão a faz ("Ligar às torres").
 */
import React, { useMemo, useState } from 'react';
import type { BlueprintModel, Command } from '../../utils/blueprintKernel';
import type { EstruturaDaTorre } from '../../utils/blueprintEstruturaDaTorre';
import {
  pavimentosDoEmpreendimento,
  planoDaImportacaoDePavimentos,
  type LinhaDaImportacaoDePavimentos,
  type ModoDeImportarPavimentos,
} from '../../utils/blueprintPavimentosDoEmpreendimento';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import { useConfirm } from '../ui/confirm';
import { useToast } from '../../hooks/useToast';
import { aplicarVinculos, type TorreDosVinculos } from '../../utils/blueprintAndaresNaPlanta';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  model: BlueprintModel;
  nomeDoEmpreendimento: string;
  /** null = carregando. */
  estruturas: EstruturaDaTorre[] | null;
  /** A leitura do Empreendimento falhou (o hook diz por quê). */
  erro?: string | null;
  /** Aplica o lote; false = o kernel recusou (o editor já mostra o erro) e nada é ligado. */
  onAplicar: (comandos: Command[]) => boolean;
  /** As torres com o que está ligado hoje (null = ainda lendo, ou banco sem a coluna). Ausente = não liga. */
  torres?: TorreDosVinculos[] | null;
  /** Grava as torres que mudaram (torreId → andar → uid do pavimento). */
  onVincular?: (mudancas: ReadonlyMap<string, ReadonlyMap<number, string>>) => Promise<void>;
}

const OPCOES: { valor: ModoDeImportarPavimentos; rotulo: string; dica: string }[] = [
  { valor: 'ACERTAR', rotulo: 'Acertar e completar', dica: 'O pavimento de mesmo nome recebe a cota e o pé-direito do Empreendimento; os que faltam são criados; nenhum é apagado.' },
  { valor: 'COMPLETAR', rotulo: 'Só criar os que faltam', dica: 'Os pavimentos da planta ficam como estão, mesmo com cota diferente; só entram os que ela ainda não tem.' },
  { valor: 'SUBSTITUIR', rotulo: 'Substituir tudo', dica: 'Acerta os de mesmo nome, cria os que faltam e remove os que o Empreendimento não tem — com o que estiver desenhado neles.' },
];

const COLUNAS: StandardTableColumn[] = [
  { key: 'nome', label: 'Pavimento', width: 220 },
  { key: 'cota', label: 'Cota', width: 100, align: 'right' },
  { key: 'altura', label: 'Pé-direito', width: 100, align: 'right' },
  { key: 'acao', label: 'O que acontece', width: 300 },
];

/** Metros com duas casas, vírgula e o sinal de menos tipográfico. */
export function metros(mm: number): string {
  return `${(mm / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace('-', '−')} m`;
}

function textoDaAcao(l: LinhaDaImportacaoDePavimentos): string {
  switch (l.acao) {
    case 'CRIAR':
      return 'Criar';
    case 'REMOVER':
      return l.temDesenho ? 'Remover (tem desenho)' : 'Remover';
    case 'ACERTAR': {
      const partes: string[] = [];
      if (l.de && l.para && l.de.elevationMm !== l.para.elevationMm) partes.push(`cota ${metros(l.de.elevationMm)} → ${metros(l.para.elevationMm)}`);
      if (l.de && l.para && l.de.defaultHeightMm !== l.para.defaultHeightMm) partes.push(`pé-direito ${metros(l.de.defaultHeightMm)} → ${metros(l.para.defaultHeightMm)}`);
      return `Acertar: ${partes.join(' · ')}`;
    }
    case 'MANTER':
      return l.para && l.de && (l.de.elevationMm !== l.para.elevationMm || l.de.defaultHeightMm !== l.para.defaultHeightMm)
        ? `Fica como está (no Empreendimento: ${metros(l.para.elevationMm)}, ${metros(l.para.defaultHeightMm)})`
        : 'Fica como está';
  }
}

export default function ImportarPavimentosDoEmpreendimento({ aberto, onFechar, model, nomeDoEmpreendimento, estruturas, erro, onAplicar, torres, onVincular }: Props) {
  const confirmar = useConfirm();
  const { showToast } = useToast();
  const [modo, setModo] = useState<ModoDeImportarPavimentos | null>(null);
  const propostos = useMemo(() => (estruturas ? pavimentosDoEmpreendimento(estruturas) : null), [estruturas]);
  const plano = useMemo(() => (propostos && modo ? planoDaImportacaoDePavimentos(model, propostos.pavimentos, modo) : null), [model, propostos, modo]);
  const linhas: (LinhaDaImportacaoDePavimentos & { pendente?: boolean })[] = plano
    ? plano.linhas
    : (propostos?.pavimentos ?? []).map((p) => ({ nome: p.nome, acao: 'CRIAR' as const, para: { elevationMm: p.elevationMm, defaultHeightMm: p.defaultHeightMm }, pendente: true }));
  const vazio = propostos !== null && propostos.pavimentos.length === 0;
  /** As torres cujos andares passam a apontar para outro pavimento (vazio = já ligado, ou sem como ligar). */
  const ligacoes = useMemo(() => (plano && torres && onVincular ? aplicarVinculos(torres, plano.vinculos) : new Map<string, Map<number, string>>()), [plano, torres, onVincular]);
  const andaresALigar = [...ligacoes.values()].reduce((n, m) => n + m.size, 0);

  const motivo = erro
    ? `Não deu para ler o Empreendimento: ${erro}`
    : !propostos || (onVincular && torres === null)
    ? 'Carregando os pavimentos do Empreendimento…'
    : vazio
      ? 'O Empreendimento não tem pavimentos cadastrados'
      : !modo
        ? 'Escolha o que fazer com os pavimentos que a planta já tem'
        : plano && plano.comandos.length === 0 && ligacoes.size === 0
          ? 'Nada muda: a planta já está como o Empreendimento e os pavimentos já estão ligados às torres'
          : null;

  const fechar = () => {
    setModo(null);
    onFechar();
  };

  async function aplicar() {
    if (!plano || (plano.comandos.length === 0 && ligacoes.size === 0)) return;
    const somem = plano.linhas.filter((l) => l.acao === 'REMOVER');
    if (somem.length > 0) {
      const ok = await confirmar({
        title: `Remover ${somem.length} pavimento(s)?`,
        message: `O Empreendimento não tem:\n${somem.map((l) => (l.temDesenho ? `${l.nome} (tem desenho)` : l.nome)).join('\n')}\n\nO que estiver desenhado neles some junto (Ctrl+Z desfaz).`,
        confirmLabel: 'Substituir',
        variant: 'danger',
      });
      if (!ok) return;
    }
    if (plano.comandos.length > 0 && !onAplicar(plano.comandos)) return;
    if (ligacoes.size > 0 && onVincular) {
      try {
        await onVincular(ligacoes);
      } catch (e) {
        // O desenho já mudou (Ctrl+Z desfaz); a ligação falhou e diz por quê — reabrir e aplicar de novo liga.
        showToast(`Pavimentos importados, mas não ligados às torres: ${e instanceof Error ? e.message : String(e)}`, 'error');
        fechar();
        return;
      }
    }
    fechar();
  }

  const mudancas = plano ? plano.linhas.filter((l) => l.acao !== 'MANTER').length : 0;

  return (
    <Sheet open={aberto} onClose={fechar} size="lg">
      <SheetHeader onClose={fechar}>
        <SheetTitle>Importar pavimentos do Empreendimento</SheetTitle>
        <SheetDescription>
          Os pavimentos de &quot;{nomeDoEmpreendimento}&quot; com a cota e o pé-direito do cadastro (Torres e Unidades › Pavimentos).
        </SheetDescription>
      </SheetHeader>
      <SheetPanel className="p-6">
        <p id="pergunta-pavimentos-existentes" className="text-sm font-medium text-gray-800">
          O que fazer com os pavimentos que a planta já tem?
        </p>
        <div role="radiogroup" aria-labelledby="pergunta-pavimentos-existentes" className="mt-2 grid gap-2 sm:grid-cols-3">
          {OPCOES.map((o) => (
            <button
              key={o.valor}
              type="button"
              role="radio"
              aria-checked={modo === o.valor}
              aria-labelledby={`opcao-pav-${o.valor}`}
              aria-describedby={`dica-pav-${o.valor}`}
              onClick={() => setModo(o.valor)}
              className={`rounded-[6px] border px-3 py-2 text-left transition-colors ${
                modo === o.valor ? 'border-blue-600 bg-blue-50' : 'border-gray-300 bg-white hover:border-gray-400'
              }`}
            >
              <span id={`opcao-pav-${o.valor}`} className="block text-sm font-medium text-gray-900">
                {o.rotulo}
              </span>
              <span id={`dica-pav-${o.valor}`} className="mt-0.5 block text-xs text-gray-600">
                {o.dica}
              </span>
            </button>
          ))}
        </div>

        {andaresALigar > 0 && (
          <p className="mt-3 text-xs text-gray-600" data-testid="andares-a-ligar">
            {andaresALigar === 1 ? 'Aplicar também liga 1 andar' : `Aplicar também liga ${andaresALigar} andares`} das torres aos pavimentos da planta — é o que diz
            de qual torre é cada pavimento (orçamento por torre, pavimentos compartilhados).
          </p>
        )}
        {propostos && propostos.avisos.length > 0 && (
          <ul className="mt-4 space-y-1 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {propostos.avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}

        {erro && (
          <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            Não deu para ler os pavimentos do Empreendimento: {erro}
          </p>
        )}

        {erro ? null : vazio ? (
          <p className="mt-4 text-sm text-gray-700">
            O Empreendimento não tem pavimentos cadastrados — cadastre em Torres e Unidades › Pavimentos.
          </p>
        ) : (
          <div className="mt-4">
            <StandardTable<LinhaDaImportacaoDePavimentos & { pendente?: boolean }>
              columns={COLUNAS}
              storageKey="blueprint:importar-pavimentos-do-empreendimento"
              rows={linhas}
              rowKey={(l) => `${l.levelId ?? 'novo'}:${l.nome}`}
              loading={!propostos}
              renderCell={(key, l) => {
                const medidas = l.para ?? l.de;
                switch (key) {
                  case 'nome':
                    return <span className="text-sm text-gray-800">{l.nome}</span>;
                  case 'cota':
                    return <span className="text-sm text-gray-800">{medidas ? metros(medidas.elevationMm) : ''}</span>;
                  case 'altura':
                    return <span className="text-sm text-gray-800">{medidas ? metros(medidas.defaultHeightMm) : ''}</span>;
                  case 'acao':
                    return (
                      <span
                        data-testid={`pavimento-importado-${l.nome}`}
                        className={`text-sm ${l.acao === 'REMOVER' && !l.pendente ? 'text-red-700' : 'text-gray-800'}`}
                      >
                        {l.pendente ? '—' : textoDaAcao(l)}
                      </span>
                    );
                  default:
                    return null;
                }
              }}
            />
          </div>
        )}
      </SheetPanel>
      <SheetFooter>
        <button type="button" onClick={fechar} className="h-9 rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50">
          Cancelar
        </button>
        <span title={motivo ?? undefined}>
          <button
            type="button"
            disabled={motivo != null}
            onClick={() => void aplicar()}
            className="h-9 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {mudancas === 0 && andaresALigar > 0
              ? 'Ligar às torres'
              : `Aplicar${mudancas > 0 ? ` (${mudancas} mudança${mudancas === 1 ? '' : 's'})` : ''}`}
          </button>
        </span>
      </SheetFooter>
    </Sheet>
  );
}
