import { supabase } from '../lib/supabase';
import { SYSTEM_PROJECT_NAMES_SQL } from '../utils/systemProjects';
import { isObra, isOrcamento } from '../utils/projectClassification';

/**
 * Para qual orçamento vão as linhas da Planta.
 *
 * O caminho é o do Empreendimento (decisão do usuário, 13/12/2026):
 *
 *   planta ─(empreendimentos.blueprint_study_id)→ Empreendimento
 *          ─(empreendimentos.project_id)→ OBRA
 *          ─(settings.linkedProjectId, filho → pai)→ ORCAMENTO(s)
 *
 * A escolha final mora em `blueprint_studies.project_id`, que passa a guardar o
 * ORCAMENTO. Plantas vinculadas antes de 13/12 apontam para a OBRA (o seletor
 * antigo listava tudo): tratadas como obra, com o orçamento resolvido pelos
 * filhos — e nada é regravado sem o usuário confirmar.
 */

export interface Ref { id: string; name: string }

/** O mínimo de um projeto que a decisão lê (settings parcial, como no `listProjects` enxuto). */
export interface ProjetoDoDestino extends Ref {
  settings: { classification: string | null; linkedProjectId: string | null };
}

export type SituacaoDoDestino =
  /** `project_id` já é um ORCAMENTO: pronto para enviar. */
  | 'VINCULADO'
  /** A obra tem exatamente um orçamento: sugerido, falta confirmar. */
  | 'CONFIRMAR'
  /** A obra tem vários orçamentos: o usuário escolhe. */
  | 'ESCOLHER'
  /** A obra não tem orçamento: oferecer "Criar orçamento". */
  | 'CRIAR_ORCAMENTO'
  /** O Empreendimento não tem obra: atalho para criar a obra lá (não aqui). */
  | 'SEM_OBRA'
  /** Planta solta: seletor manual, só de orçamentos. */
  | 'SEM_EMPREENDIMENTO';

export interface DestinoDaPlanta {
  situacao: SituacaoDoDestino;
  empreendimento: Ref | null;
  obra: Ref | null;
  /** Orçamentos da obra (candidatos), em ordem alfabética. */
  orcamentos: Ref[];
  /** O destino em uso (VINCULADO) ou sugerido (CONFIRMAR). */
  orcamento: Ref | null;
  /** `project_id` apontava para uma OBRA (vínculo de antes de 13/12/2026). */
  legadoObra: boolean;
}

const ref = (p: Ref | null): Ref | null => (p ? { id: p.id, name: p.name } : null);

/** Decisão pura: o que a tela mostra, a partir do que o banco tem. */
export function decidirDestino(e: {
  vinculado: ProjetoDoDestino | null;
  empreendimento: (Ref & { project_id: string | null }) | null;
  obra: ProjetoDoDestino | null;
  orcamentosDaObra: ProjetoDoDestino[];
}): DestinoDaPlanta {
  const empreendimento = e.empreendimento ? { id: e.empreendimento.id, name: e.empreendimento.name } : null;
  const orcamentos = e.orcamentosDaObra
    .filter((o) => isOrcamento(o))
    .map((o) => ({ id: o.id, name: o.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  const obra = e.obra && isObra(e.obra) ? ref(e.obra) : null;
  const legadoObra = isObra(e.vinculado);

  if (isOrcamento(e.vinculado)) {
    return { situacao: 'VINCULADO', empreendimento, obra, orcamentos, orcamento: ref(e.vinculado), legadoObra: false };
  }
  if (obra) {
    if (orcamentos.length === 1) {
      return { situacao: 'CONFIRMAR', empreendimento, obra, orcamentos, orcamento: orcamentos[0], legadoObra };
    }
    return {
      situacao: orcamentos.length === 0 ? 'CRIAR_ORCAMENTO' : 'ESCOLHER',
      empreendimento,
      obra,
      orcamentos,
      orcamento: null,
      legadoObra,
    };
  }
  return {
    situacao: empreendimento ? 'SEM_OBRA' : 'SEM_EMPREENDIMENTO',
    empreendimento,
    obra: null,
    orcamentos: [],
    orcamento: null,
    legadoObra: false,
  };
}

// Só as duas chaves de `settings` que a decisão lê: o `settings` inteiro traz as
// versões do orçamento (pesado).
const COLS = 'id, name, s_classification:settings->>classification, s_linked:settings->>linkedProjectId';

type Linha = Ref & { s_classification: string | null; s_linked: string | null };
const doBanco = (r: Linha): ProjetoDoDestino => ({
  id: r.id,
  name: r.name,
  settings: { classification: r.s_classification, linkedProjectId: r.s_linked },
});

async function projeto(id: string): Promise<ProjetoDoDestino | null> {
  const { data, error } = await supabase
    .from('projects')
    .select(COLS)
    .eq('id', id)
    .not('name', 'in', SYSTEM_PROJECT_NAMES_SQL)
    .maybeSingle();
  if (error) throw new Error(`destino do orçamento: ${error.message}`);
  return data ? doBanco(data as unknown as Linha) : null;
}

/** Lê do banco o que `decidirDestino` precisa. A RLS recorta a organização. */
export async function carregarDestinoDaPlanta(study: { id: string; project_id: string | null }): Promise<DestinoDaPlanta> {
  const vinculado = study.project_id ? await projeto(study.project_id) : null;

  const { data: emp, error: erroEmp } = await supabase
    .from('empreendimentos')
    .select('id, name, project_id')
    .eq('blueprint_study_id', study.id)
    .maybeSingle();
  if (erroEmp) throw new Error(`destino do orçamento: ${erroEmp.message}`);
  const empreendimento = (emp as (Ref & { project_id: string | null }) | null) ?? null;

  // A obra: a do vínculo legado; senão a pai do orçamento vinculado; senão a do Empreendimento.
  let obra: ProjetoDoDestino | null = null;
  if (isObra(vinculado)) obra = vinculado;
  else if (isOrcamento(vinculado) && vinculado!.settings.linkedProjectId) obra = await projeto(vinculado!.settings.linkedProjectId);
  else if (empreendimento?.project_id) obra = await projeto(empreendimento.project_id);

  let orcamentosDaObra: ProjetoDoDestino[] = [];
  if (isObra(obra)) {
    const { data, error } = await supabase
      .from('projects')
      .select(COLS)
      .filter('settings->>linkedProjectId', 'eq', obra!.id)
      .filter('settings->>classification', 'eq', 'ORCAMENTO')
      .not('name', 'in', SYSTEM_PROJECT_NAMES_SQL);
    if (error) throw new Error(`destino do orçamento: ${error.message}`);
    orcamentosDaObra = ((data ?? []) as unknown as Linha[]).map(doBanco);
  }

  return decidirDestino({ vinculado, empreendimento, obra, orcamentosDaObra });
}
