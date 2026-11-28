import type { Organization } from '../../types/users';
import type { Empreendimento } from '../../types/empreendimento';
import { linhasDaAssembleia } from '../condominioAssembleiaService';
import type { AssembleiaDoDoc, ContextoDoc, ItemDoDoc } from './catalogoCampos';

/**
 * A parte do contexto do EDITAL que vem da assembleia — uma função só para os dois
 * caminhos (docs/planos/2026-11-27-edital-assembleia-modelo.md, E2):
 *
 *   • gestor: `resolverContexto.montarContexto` lê a assembleia e a pauta pelas
 *     tabelas (`condominioAssembleiaService.assembleiaComPauta`) e chama
 *     `contextoDaAssembleia`;
 *   • síndico: a RPC `sindico_portal_edital_contexto` devolve as linhas cruas;
 *     `entradaDoPayloadDoSindico` as converte com o MESMO conversor do serviço
 *     (`linhasDaAssembleia`) e o resultado passa pela mesma `contextoDaAssembleia`.
 *
 * Assim as variáveis `assembleia.*`/`condominio.*` e as tabelas da pauta saem iguais
 * nos dois PDFs. Puro: nenhuma chamada ao banco aqui.
 */

/** O condomínio que o edital nomeia: o empreendimento (as colunas que a RPC do síndico devolve). */
export type CondominioDoEdital = Pick<Empreendimento,
    'id' | 'name' | 'code' | 'condominio_razao_social' | 'condominio_cnpj'
    | 'endereco_street' | 'endereco_number' | 'endereco_complement' | 'endereco_neighborhood'
    | 'endereco_city' | 'endereco_state' | 'endereco_zip_code'>;

export interface EntradaAssembleia {
    assembleia: AssembleiaDoDoc;
    itens: ItemDoDoc[];
    /** Sem ele, fica o `empreendimento` que o contexto já tiver (o gestor carrega pelo documento). */
    condominio?: CondominioDoEdital | Empreendimento | null;
}

/** `assembleia` (pauta na ordem) e, quando veio, o condomínio como `empreendimento`. */
export function contextoDaAssembleia(e: EntradaAssembleia): Pick<ContextoDoc, 'assembleia' | 'empreendimento'> {
    const itens = [...e.itens].sort((a, b) => a.ordem - b.ordem);
    const out: Pick<ContextoDoc, 'assembleia' | 'empreendimento'> = { assembleia: { assembleia: e.assembleia, itens } };
    if (e.condominio) out.empreendimento = e.condominio as Empreendimento;
    return out;
}

// ─── payload da RPC do síndico (sindico_portal_edital_contexto — E1) ──────────

type LinhaCrua = Record<string, any>;

/** Organização operadora, como a RPC devolve (espelho da matriz). */
export interface OrganizacaoDoPayload {
    id: string;
    name: string;
    cnpj?: string | null;
    email?: string | null;
    phone?: string | null;
    website?: string | null;
    logo_url?: string | null;
    address?: Organization['address'] | null;
    code?: string | null;
}

export interface PayloadEditalDoSindico {
    organizacao: OrganizacaoDoPayload;
    condominio: LinhaCrua;
    sindico: { clientId: string; nome: string | null };
    /** Linha crua de `condominio_assembleias`. */
    assembleia: LinhaCrua;
    /** Linhas cruas de `condominio_assembleia_itens`, por ordem. */
    itens: LinhaCrua[];
    modelo: LinhaCrua | null;
    fonte: { id: string; nome: string; arquivos: Record<string, string> } | null;
    edital: LinhaCrua | null;
    /**
     * E5 r1: quem emitiu o edital (evento EDITAL_EMITIDO): `por_voce` = este síndico, pelo portal.
     * Ausente/nulo = sem edital emitido (ou payload de antes da E5 r1).
     */
    emissao?: { papel: string; por_voce: boolean } | null;
    assinaturas: { member_id: string; nome: string; versao: number; assinado_em: string }[];
}

/** Linhas cruas da RPC → a entrada de `contextoDaAssembleia` (o mesmo conversor do gestor). */
export function entradaDoPayloadDoSindico(p: Pick<PayloadEditalDoSindico, 'assembleia' | 'itens' | 'condominio'>): EntradaAssembleia {
    return {
        assembleia: linhasDaAssembleia.assembleiaDe(p.assembleia),
        itens: (p.itens ?? []).map(linhasDaAssembleia.itemDe),
        condominio: (p.condominio ?? null) as CondominioDoEdital | null,
    };
}

/**
 * Organização operadora do payload → `Organization` (a de `empresa.*`, cabeçalho e logo).
 * O síndico não lê `organizations` nem `companies`: o edital dele não tem empresa do grupo,
 * e `empresa.*` cai na organização — igual ao do gestor sem `company_id`.
 */
export function organizacaoDoPayloadDoSindico(o: OrganizacaoDoPayload): Organization {
    return {
        id: o.id,
        name: o.name,
        code: o.code ?? undefined,
        cnpj: o.cnpj ?? undefined,
        email: o.email ?? undefined,
        phone: o.phone ?? undefined,
        website: o.website ?? undefined,
        logoUrl: o.logo_url ?? undefined,
        address: o.address ?? {},
    };
}
