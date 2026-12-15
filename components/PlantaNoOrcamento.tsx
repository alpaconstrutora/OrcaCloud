import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { BudgetEntry, ProjectSettings } from '../types';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from './ui/sheet';
import PainelOrcamento from './blueprint/PainelOrcamento';
import { carregarPlantaDoOrcamento, type PlantaDoOrcamento } from '../services/plantaDoOrcamento';
import { aplicarNoOrcamento } from '../utils/blueprintBudget';
import { aplicarPorId, type PlanoDoEnvio } from '../utils/blueprintEnvioPorNivel';
import { garantirCaminhosNaWbs } from '../utils/wbsFromBudget';
import { estudosNoOrcamento, plantaComVersaoNova } from '../utils/linhaDaPlanta';
import { TelaLevantamentoDaPlanta } from './TelaLevantamentoDaPlanta';

/** O que o ribbon do orçamento mostra da planta (botão "Planta" e o aviso de versão nova). */
export interface PlantaDoRibbon {
  disponivel: boolean;
  /** O `title` do botão: o que ele abre, ou por que está desligado. */
  ajuda: string;
  /** Abre a tela "Levantamento da Planta" (F2). */
  onAbrir: () => void;
  /** O "Atualizar" do aviso de versão nova: abre a tela, onde se marcam as linhas e se atualiza (F3). */
  onAtualizar: () => void;
  /** A planta publicou versão depois do último envio: o número dela; senão `null`. */
  versaoNova: number | null;
}

/**
 * F4 (13/12/2026) — a porta da Engenharia para a Planta Inteligente.
 *
 * O drawer é o MESMO da Planta (`PainelOrcamento`, guia §18.1: uma operação, um lugar); daqui ele só muda
 * onde grava: no estado do editor aberto, e o auto-save dele leva ao banco. Gravar direto no banco com o
 * orçamento aberto perderia para esse auto-save, que regrava o que está na tela.
 *
 * Desde a F2 dos 5 níveis (14/12/2026) o botão "Planta" abre a tela "Levantamento da Planta". Desde a F3 (15/12) as
 * medidas do de-para vão ao orçamento por ela, linha a linha e por nível (`aplicarPorId`); o drawer "De-para e envio"
 * fica com o de-para e com o envio da família DIRETA (o que o desenho já diz o item), que não toca o de-para.
 */
export function usePlantaNoOrcamento({
  projectId,
  budget,
  settings,
  onUpdateBudget,
  onUpdateSettings,
}: {
  projectId?: string;
  budget: BudgetEntry[];
  settings: ProjectSettings;
  onUpdateBudget: (b: BudgetEntry[]) => void;
  onUpdateSettings: (s: ProjectSettings) => void;
}): { ribbon: PlantaDoRibbon | undefined; paineis: React.ReactNode } {
  /** `undefined` = procurando; `null` = nenhuma planta manda linha a este orçamento. */
  const [planta, setPlanta] = useState<PlantaDoOrcamento | null | undefined>(undefined);
  const [erro, setErro] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [telaAberta, setTelaAberta] = useState(false);
  /** Ao fechar o drawer, procura de novo: lá dentro a pessoa pode ter vinculado a planta ou publicado. */
  const [recarga, setRecarga] = useState(0);

  // O efeito lê o orçamento da hora sem depender dele: cada tecla no editor muda `budget`, e procurar a
  // planta de novo a cada uma seria uma ida ao banco por tecla. Só os estudos citados importam.
  const atual = useRef({ budget, settings });
  atual.current = { budget, settings };
  const estudosCitados = useMemo(() => estudosNoOrcamento(budget).join(','), [budget]);
  const linkedProjectId = settings.linkedProjectId ?? null;
  /** De qual orçamento é a planta em tela: só a TROCA de orçamento volta a "procurando". */
  const orcamentoDaPlanta = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!projectId) {
      setPlanta(null);
      return;
    }
    let vivo = true;
    // Procurar de novo no MESMO orçamento (a 1ª linha da planta passou a citá-la, ou o drawer fechou) mantém a planta
    // em tela: voltar a "procurando" desmontava o drawer aberto, que perdia a prévia e o aviso do que acabou de
    // aplicar (achado do roteiro de tela, 13/12).
    if (orcamentoDaPlanta.current !== projectId) {
      orcamentoDaPlanta.current = projectId;
      setPlanta(undefined);
    }
    setErro(null);
    carregarPlantaDoOrcamento({ id: projectId, linkedProjectId, budget: atual.current.budget })
      .then((p) => vivo && setPlanta(p))
      .catch((e) => {
        if (!vivo) return;
        // Caiu ao procurar DE NOVO: fica a planta que já estava em tela (o drawer aberto não some).
        setPlanta((antes) => antes ?? null);
        setErro(e instanceof Error ? e.message : 'falha ao procurar a planta');
      });
    return () => {
      vivo = false;
    };
  }, [projectId, linkedProjectId, estudosCitados, recarga]);

  if (!projectId) return { ribbon: undefined, paineis: null };

  /** O drawer: só a família DIRETA (o de-para vai pela tela, por nível — um envio dele inteiro apagaria o nível). */
  const aplicar = (novas: BudgetEntry[], studyId: string) => {
    const { budget: b, settings: s } = atual.current;
    if (s.budgetStatus === 'Fechado') throw new Error('O orçamento está fechado: reabra-o para aplicar.');
    const { budget: aplicado, removidas, adicionadas } = aplicarNoOrcamento(b, novas, studyId, 'DIRETO');
    // Como no envio pelo banco: o caminho (grupo/etapa) da linha nova entra na EAP, senão a linha some da
    // tela e vira "item fantasma".
    const { wbs, budget: final } = garantirCaminhosNaWbs(s.wbs, aplicado);
    onUpdateBudget(final);
    onUpdateSettings({ ...s, wbs });
    return { removidas, adicionadas };
  };

  /** A tela: as linhas marcadas, por id. */
  const aplicarLinhas = (plano: Pick<PlanoDoEnvio, 'por' | 'tirar'>, studyId: string) => {
    const { budget: b, settings: s } = atual.current;
    if (s.budgetStatus === 'Fechado') throw new Error('O orçamento está fechado: reabra-o para aplicar.');
    const r = aplicarPorId(b, plano, studyId);
    const { wbs, budget: final } = garantirCaminhosNaWbs(s.wbs, r.budget);
    onUpdateBudget(final);
    onUpdateSettings({ ...s, wbs });
    return { adicionadas: r.adicionadas, atualizadas: r.atualizadas, removidas: r.removidas };
  };

  const fechar = () => {
    setAberto(false);
    setRecarga((n) => n + 1);
  };

  const ribbon: PlantaDoRibbon = {
    disponivel: !!planta,
    ajuda:
      planta === undefined
        ? 'Procurando a planta deste orçamento…'
        : erro && !planta
          ? `Não deu para procurar a planta deste orçamento (${erro})`
          : !planta
            ? 'Nenhuma planta da Planta Inteligente manda linhas a este orçamento. Vincule pela planta: Analisar › Quantidades › Orçamento.'
            : `Planta "${planta.study.name}": o levantamento por nível (global, torre, pavimento, unidade e ambiente), o de-para e o envio a este orçamento`,
    onAbrir: () => setTelaAberta(true),
    onAtualizar: () => setTelaAberta(true),
    versaoNova: planta && plantaComVersaoNova(budget, planta.study.id, planta.ultimoSnapshotId) ? planta.ultimaRevisao : null,
  };

  const drawer = planta && aberto && (
    <Sheet open onClose={fechar} size="2xl">
      <SheetHeader onClose={fechar}>
        <SheetTitle>Planta → Orçamento</SheetTitle>
        <SheetDescription>
          {`A planta "${planta.study.name}" e este orçamento: o de-para dos itens e o envio do que o desenho já diz o item (camadas, esquadrias, peças, instalações). As medidas do de-para vão pela tela do levantamento, por nível. Aplicar muda o orçamento aberto; o salvamento automático grava.`}
        </SheetDescription>
      </SheetHeader>
      <SheetPanel>
        <PainelOrcamento
          study={planta.study}
          revisao={planta.ultimaRevisao}
          dirty={false}
          noEditor={{ orcamentoId: projectId, aplicar }}
        />
      </SheetPanel>
      <SheetFooter>
        <button
          type="button"
          onClick={fechar}
          className="inline-flex h-9 items-center rounded-[6px] border border-gray-200 bg-white px-3.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
        >
          Fechar
        </button>
      </SheetFooter>
    </Sheet>
  );

  const tela = planta && telaAberta && (
    <TelaLevantamentoDaPlanta
      planta={planta}
      orcamentoId={projectId}
      budget={budget}
      onVoltar={() => setTelaAberta(false)}
      onAbrirDePara={() => setAberto(true)}
      recarga={recarga}
      fechado={settings.budgetStatus === 'Fechado'}
      aplicar={aplicarLinhas}
    />
  );

  return {
    ribbon,
    paineis: (
      <>
        {tela}
        {drawer}
      </>
    ),
  };
}
