import { useCallback, useEffect, useRef, useState } from 'react';
import {
  formaDaLinha,
  lancamentosDeMedicao,
  listarMedicoes,
  regravarPontos,
  removerMedicao,
  salvarMedicao,
  type MedicaoRow,
} from '../services/blueprintMedicaoService';
import { referenciaDoOrcamento, resolverItens } from '../services/blueprintBudgetService';
import { aplicarNoProjeto } from '../services/blueprintBudgetService';
import { carregarDestinoDaPlanta } from '../services/blueprintDestinoDoOrcamento';
import { getStudy } from '../services/blueprintService';
import {
  formaValida,
  transformarPorRecalibracao,
  type FormaMedida,
  type TipoMedida,
} from '../utils/blueprintMedicoes';
import type { Underlay } from '../utils/blueprintUnderlay';
import type { Point } from '../utils/blueprintKernel';

const CORES = ['#2563eb', '#16a34a', '#ea580c', '#9333ea', '#0891b2', '#dc2626'];

/**
 * Estado das formas medidas de um nível.
 *
 * Separado do editor, como a planta de fundo: medição NÃO é geometria e não
 * entra no histórico de desfazer do desenho. Misturar faria "Desfazer" apagar um
 * levantamento — e o levantamento é justamente o que não se recupera sozinho,
 * porque não é derivado de nada.
 */
export function useBlueprintMedicoes(
  studyId: string,
  organizationId: string,
  levelId: string | null,
  /** Prancha ativa: a forma nasce ligada a ela, e o filtro se apoia nisso. */
  underlayId: string | null,
  /** Camada em que as formas novas nascem. */
  camada = 'Geral',
) {
  const [linhas, setLinhas] = useState<MedicaoRow[]>([]);
  const [selecionada, setSelecionada] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const formas: FormaMedida[] = linhas.map(formaDaLinha);

  // ⚠️ O hook pode ser DESMONTADO com a listagem no ar (troca de estudo, ou o
  // fim de um teste): gravar estado depois disso é o "window is not defined"
  // que derrubou o CI em 14/09/2026 — o `setErro` do catch rodou com o
  // ambiente já destruído. Mesma trava do `cancelado` em `useBlueprintEditor`.
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const recarregar = useCallback(async () => {
    try {
      const lista = await listarMedicoes(studyId, levelId);
      if (!vivo.current) return;
      setLinhas(lista);
      setErro(null);
    } catch (e) {
      if (!vivo.current) return;
      setErro(e instanceof Error ? e.message : String(e));
    }
  }, [studyId, levelId]);

  useEffect(() => {
    if (studyId) void recarregar();
  }, [studyId, recarregar]);

  const criar = useCallback(
    async (tipo: TipoMedida, pontos: Point[]) => {
      const nova: FormaMedida = {
        id: 'nova',
        tipo,
        pontos,
        nome: '',
        itemCode: null,
        underlayId,
        camada,
        cor: CORES[linhas.length % CORES.length],
      };
      // Forma degenerada é recusada AQUI, antes de virar linha no banco: uma
      // medição de zero fica na lista e alguém vai tentar entender de onde veio.
      if (!formaValida(nova)) return;

      setOcupado(true);
      try {
        const salva = await salvarMedicao({
          study_id: studyId,
          organization_id: organizationId,
          level_id: levelId,
          forma: nova,
        });
        // §22 do guia: atualiza o array local, sem recarregar a lista inteira.
        setLinhas((atual) => [...atual, salva]);
        setSelecionada(salva.id);
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      } finally {
        setOcupado(false);
      }
    },
    // `underlayId` e `camada` PRECISAM estar aqui: são lidos dentro do callback,
    // e sem eles trocar de prancha ou de camada deixaria o closure com o valor
    // velho — a forma nasceria presa à prancha anterior, invisível na que está
    // na tela, e ninguém ligaria uma coisa à outra.
    [studyId, organizationId, levelId, linhas.length, underlayId, camada],
  );

  const atualizar = useCallback(
    async (
      id: string,
      campos: Partial<
        Pick<FormaMedida, 'nome' | 'itemCode' | 'itemNome' | 'itemPreco' | 'camada'>
      >,
    ) => {
      const linha = linhas.find((l) => l.id === id);
      if (!linha) return;

      // Otimista: digitar nome não pode piscar a lista a cada tecla.
      setLinhas((atual) =>
        atual.map((l) =>
          l.id === id
            ? {
                ...l,
                nome: campos.nome ?? l.nome,
                item_code: campos.itemCode !== undefined ? campos.itemCode : l.item_code,
                item_nome: campos.itemNome !== undefined ? campos.itemNome : l.item_nome,
                item_preco: campos.itemPreco !== undefined ? campos.itemPreco : l.item_preco,
                camada: campos.camada ?? l.camada,
              }
            : l,
        ),
      );

      try {
        await salvarMedicao({
          id,
          study_id: linha.study_id,
          organization_id: linha.organization_id,
          level_id: linha.level_id,
          forma: { ...formaDaLinha(linha), ...campos },
        });
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
        void recarregar();
      }
    },
    [linhas, recarregar],
  );

  const remover = useCallback(async (id: string) => {
    setOcupado(true);
    try {
      await removerMedicao(id);
      setLinhas((atual) => atual.filter((l) => l.id !== id));
      setSelecionada((s) => (s === id ? null : s));
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }, []);

  /**
   * Reposiciona TODAS as formas quando a planta de fundo é recalibrada.
   *
   * Sem isto, corrigir a escala deixa cada contorno flutuando fora do que foi
   * traçado, e o número medido vira ficção — sem nada na tela denunciando.
   */
  const reposicionar = useCallback(
    async (antes: Underlay, depois: Underlay, prancha: string | null) => {
      // SÓ as formas daquela prancha. Antes de haver várias, transformar tudo
      // era inofensivo; agora recalibrar a cobertura moveria o que foi traçado
      // no térreo — em coordenadas que só fazem sentido sob a outra aferição.
      const alvo = linhas.filter((l) => l.underlay_id === prancha);
      if (alvo.length === 0) return;
      setOcupado(true);
      try {
        const movidas = transformarPorRecalibracao(alvo.map(formaDaLinha), antes, depois);
        await regravarPontos(movidas.map((f) => ({ id: f.id, pontos: f.pontos })));
        setLinhas((atual) =>
          atual.map((l) => ({
            ...l,
            pontos: movidas.find((m) => m.id === l.id)?.pontos ?? l.pontos,
          })),
        );
        setAviso(`${movidas.length} medição(ões) reposicionada(s) pela nova escala.`);
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      } finally {
        setOcupado(false);
      }
    },
    [linhas],
  );

  /**
   * Desloca as formas indicadas por um vetor, em milímetro do modelo.
   *
   * É o gesto "mover a seleção" chegando nesta camada. Translação não muda área
   * nem comprimento, então o número medido continua valendo — o que muda é só
   * onde o contorno cai sobre a planta de fundo.
   *
   * ⚠️ **Não passa pelo histórico do editor.** Ctrl+Z não desfaz isto, pela mesma
   * razão registrada no cabeçalho deste hook: desfazer não pode apagar um
   * levantamento. Quem move parede e medição juntas vê só as paredes voltarem —
   * e é a UI que avisa, em vez de fingir que as duas andam no mesmo passo.
   *
   * Otimista, como `atualizar`: o desenho não pode esperar a rede para acompanhar
   * um arraste que já terminou.
   */
  const deslocar = useCallback(
    async (ids: string[], delta: Point) => {
      if (ids.length === 0 || (delta.x === 0 && delta.y === 0)) return;
      const alvo = new Set(ids);
      const mover = (pontos: Point[]) => pontos.map((p) => ({ x: p.x + delta.x, y: p.y + delta.y }));

      const movidas = linhas
        .filter((l) => alvo.has(l.id))
        .map((l) => ({ id: l.id, pontos: mover(formaDaLinha(l).pontos) }));
      if (movidas.length === 0) return;

      setLinhas((atual) =>
        atual.map((l) =>
          alvo.has(l.id) ? { ...l, pontos: movidas.find((m) => m.id === l.id)!.pontos } : l,
        ),
      );

      try {
        await regravarPontos(movidas);
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
        void recarregar();
      }
    },
    [linhas, recarregar],
  );

  const enviarAoOrcamento = useCallback(
    async (
      studyName: string,
      underlaySha256: string | null,
      mmPorPixel: number | null,
    ) => {
      setOcupado(true);
      setErro(null);
      setAviso(null);
      try {
        // O destino é o mesmo do orçamento derivado, lido do BANCO (a prop `study`
        // do editor não acompanha o vínculo feito no painel) e só se for um
        // ORCAMENTO: até 13/12/2026 a planta podia apontar para a OBRA.
        const estudo = await getStudy(studyId);
        const destino = estudo ? await carregarDestinoDaPlanta({ id: studyId, project_id: estudo.project_id }) : null;
        if (destino?.situacao !== 'VINCULADO' || !destino.orcamento) {
          setErro('Esta planta ainda não tem orçamento de destino — escolha-o em Analisar › Quantidades › Orçamento.');
          return;
        }
        const projectId = destino.orcamento.id;
        const codigos = formas.map((f) => f.itemCode).filter((c): c is string => !!c);
        // O preço do orçamento de destino (UF, encargos, competência), como no derivado.
        const itens = await resolverItens(codigos, null, await referenciaDoOrcamento(projectId));

        const { entries, semCatalogo } = lancamentosDeMedicao(formas, itens, {
          studyId,
          studyName,
          underlaySha256,
          mmPorPixel,
        });

        if (entries.length === 0) {
          setErro('Nenhuma medição pronta para o orçamento: ligue um item de catálogo ou informe nome e preço.');
          return;
        }

        const r = await aplicarNoProjeto(projectId, entries, {
          studyId,
          studyName,
          snapshotId: '',
          snapshotHash: underlaySha256 ?? '',
          revision: 0,
        }, 'MEDIDO');

        setAviso(
          `${r.adicionadas} linha(s) no orçamento` +
            (r.removidas > 0 ? `, substituindo ${r.removidas} desta planta.` : '.') +
            (semCatalogo.length > 0
              ? ` ${semCatalogo.length} medição(ões) com código inexistente no catálogo ficaram de fora.`
              : ''),
        );
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e));
      } finally {
        setOcupado(false);
      }
    },
    [formas, studyId],
  );

  return {
    formas,
    selecionada,
    setSelecionada,
    ocupado,
    erro,
    aviso,
    criar,
    atualizar,
    remover,
    reposicionar,
    deslocar,
    enviarAoOrcamento,
    /** Relê as medições do pavimento — p.ex. depois de mover uma prancha (e as dela) de pavimento. */
    recarregar,
  };
}
