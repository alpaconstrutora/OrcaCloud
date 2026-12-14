// services/blueprintEstudoDoEmpreendimento.ts
//
// "Criar estudo de áreas (sem desenho)" a partir do Empreendimento (Fase 5 do
// plano docs/planos/2026-10-13-areas-nbr12721-na-planta.md). A montagem é pura
// (`utils/blueprintEstudoDoEmpreendimento.ts`); aqui só a ida ao banco:
//
//   1. lê o Empreendimento com torres, unidades e áreas comuns + pavimentos;
//   2. RECUSA se ele já tem estudo vinculado — sobrescrever o vínculo quebraria
//      o envio da massa/loteamento daquele estudo, sem ninguém ver;
//   3. cria o estudo na organização DO EMPREENDIMENTO (REGRA #5: o registro
//      tem dono; o seletor do topo não decide para onde vai);
//   4. grava o rascunho e vincula `empreendimentos.blueprint_study_id`;
//   5. (Fase 9) grava em cada unidade a chave da unidade da Planta que nasceu
//      dela — a devolução da fração já começa ligada.
//
// Se o passo 4 falhar, o estudo recém-criado é arquivado — não fica um estudo
// vazio e solto na lista.

import { supabase } from '../lib/supabase';
import { archiveStudy, createStudy, saveDraft } from './blueprintService';
import { empreendimentoService } from './empreendimentoService';
import { montarEstudoDoEmpreendimento, type EstudoDoEmpreendimento } from '../utils/blueprintEstudoDoEmpreendimento';
import { montarAndaresNaPlanta } from '../utils/blueprintAndaresNaPlanta';
import { andaresNaPlantaService } from './andaresNaPlantaService';
import type { EmpreendimentoFloor, EmpreendimentoWithChildren } from '../types/empreendimento';

export interface EstudoCriado {
  studyId: string;
  avisos: string[];
  contagem: EstudoDoEmpreendimento['contagem'];
}

export const blueprintEstudoDoEmpreendimento = {
  async criar(empreendimentoId: string): Promise<EstudoCriado> {
    const emp = (await empreendimentoService.getById(empreendimentoId, { includeChildren: true })) as EmpreendimentoWithChildren | null;
    if (!emp) throw new Error('Empreendimento não encontrado.');
    if (emp.blueprint_study_id) {
      throw new Error('Este empreendimento já tem um estudo da Planta vinculado — abra-o em vez de criar outro.');
    }

    const pavimentos = new Map<string, EmpreendimentoFloor[]>();
    await Promise.all(
      (emp.towers ?? []).map(async (t) => {
        pavimentos.set(t.id, await empreendimentoService.listFloors(t.id));
      }),
    );
    const montado = montarEstudoDoEmpreendimento(emp, pavimentos);

    const { study, branch } = await createStudy({ organizationId: emp.organization_id, name: `Áreas — ${emp.name}` });
    try {
      await saveDraft(branch.id, montado.model);
      await empreendimentoService.update(emp.id, { blueprint_study_id: study.id });
    } catch (e) {
      await archiveStudy(study.id).catch(() => undefined);
      throw e;
    }
    // O estudo já existe e está ligado: falhar aqui não o desfaz — a devolução propõe pelo número e a pessoa confirma.
    const avisos = [...montado.avisos];
    if ((await blueprintEstudoDoEmpreendimento.ligarUnidades(montado.chaves)) > 0) {
      avisos.push('Não foi possível gravar a ligação de todas as unidades com a Planta — ao levar as frações ao Empreendimento, confira os pares propostos.');
    }
    // De qual torre é cada pavimento (14/12/2026): o mesmo "não desfaz o estudo" — falhou, avisa; religa-se pelo
    // painel Pavimentos (Importar do Empreendimento, ou ⋮ › Ligar aos andares).
    const porTorre = new Map<string, Map<number, string>>();
    for (const v of montado.andares) porTorre.set(v.torreId, (porTorre.get(v.torreId) ?? new Map()).set(v.andar, v.levelUid));
    for (const [torreId, andares] of porTorre) {
      const nome = (emp.towers ?? []).find((t) => t.id === torreId)?.name ?? 'torre';
      try {
        await andaresNaPlantaService.gravar(torreId, nome, montarAndaresNaPlanta(study.id, andares));
      } catch (e) {
        avisos.push(`Os pavimentos da ${nome} não ficaram ligados aos andares (${e instanceof Error ? e.message : String(e)}) — ligue pela seção Pavimentos da Planta.`);
      }
    }
    return { studyId: study.id, avisos, contagem: montado.contagem };
  },

  /**
   * Grava em cada unidade do Empreendimento a chave da unidade da Planta que é ela
   * (`empreendimento_units.blueprint_unidade_chave` — o par que a devolução da fração usa). Também o "Trazer
   * unidades do Empreendimento" da tela Ambientes (06/12/2026). Não lança: devolve quantas falharam, e quem chama
   * avisa — a unidade já existe na Planta, e a devolução ainda propõe o par pelo número.
   */
  async ligarUnidades(pares: readonly { unitId: string; chave: string }[]): Promise<number> {
    if (pares.length === 0) return 0;
    // `.select('id')`: a RLS que recorta devolve 0 linhas SEM erro — sem conferir, a falha passava por sucesso.
    const gravacoes = await Promise.all(
      pares.map((c) => supabase.from('empreendimento_units').update({ blueprint_unidade_chave: c.chave }).eq('id', c.unitId).select('id')),
    ).catch(() => pares.map(() => ({ data: null, error: { message: 'falhou' } })));
    return gravacoes.filter((r) => r.error || !r.data || r.data.length === 0).length;
  },
};
