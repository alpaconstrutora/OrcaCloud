import { supabase } from '../lib/supabase';
import { storageService } from './storageService';
import { chaveDaTipologia, humanizadaExternaDa, type EstiloDaPlanta, type PinoDoComodo, type PlantaDaTipologia } from '../utils/espelhoPlantaDaTipologia';

/**
 * PLANTA BAIXA POR TIPOLOGIA (Espelho de Vendas 3D, F5 — 10/11/2026). Plano:
 * docs/planos/2026-11-09-espelho-de-vendas-3d.md.
 *
 * Uma planta por tipologia do empreendimento (`empreendimento_tipologia_plantas`),
 * com a imagem no bucket público `empreendimento-midia`. Os portais NÃO leem
 * daqui: recebem as plantas pelas RPCs do espelho.
 */

const BUCKET = 'empreendimento-midia';
const COLS =
    'id, empreendimento_id, tipologia, tipologia_chave, imagem_url, imagem_path, origem, tecnica_url, tecnica_path, com_medidas_url, com_medidas_path, pinos, planta_assinatura, planta_estudo_id, updated_at, humanizada_externa, pinos_humanizada, area_desenho_m2';
/** O máximo de pinos por planta (o mesmo CHECK do banco, `_pinos_lista`). */
export const MAXIMO_DE_PINOS_DA_PLANTA = 60;
/** O que a planta enviada à mão zera: ela só tem a humanizada (CHECK `_planta_so_com_origem`). */
const SO_A_HUMANIZADA = {
    origem: 'ENVIADA',
    planta_assinatura: null,
    planta_estudo_id: null,
    tecnica_url: null,
    tecnica_path: null,
    com_medidas_url: null,
    com_medidas_path: null,
    pinos: [],
    humanizada_externa: false,
    pinos_humanizada: [],
    humanizada_alinhamento: null,
    area_desenho_m2: null,
} as const;

/**
 * A humanizada do envio pela Planta (P1b, 12/12/2026): a GERADA (o PNG do desenho), a EXTERNA que a tipologia já tem
 * (o arquivo fica — nunca é apagado) ou uma EXTERNA nova, enviada na hora.
 */
export type HumanizadaDoEnvio =
    | { tipo: 'GERADA'; imagem: Blob }
    | { tipo: 'EXTERNA_ATUAL' }
    | { tipo: 'EXTERNA_NOVA'; arquivo: File };

/** Os arquivos de uma planta gravada: a humanizada e, na gerada pela Planta, a técnica e a "com medidas". */
const arquivosDa = (p: PlantaDaTipologia | null | undefined): string[] =>
    [p?.imagem_path, p?.tecnica_path, p?.com_medidas_path].filter((x): x is string => typeof x === 'string' && x.length > 0);
// Os mesmos limites que o <ImageDropzone> anuncia ("JPG, PNG ou WEBP · até 5 MB").
export const TAMANHO_MAXIMO_DA_PLANTA = 5 * 1024 * 1024;
export const TIPOS_DE_IMAGEM_DA_PLANTA = ['image/jpeg', 'image/png', 'image/webp'];

/** A tabela ainda não existe no banco (a migration da F5 não foi aplicada). */
export const tabelaDasPlantasAusente = (e: { code?: string; message?: string } | null | undefined) =>
    !!e && (e.code === '42P01' || e.code === 'PGRST205' || /empreendimento_tipologia_plantas/.test(e.message ?? ''));

const FALTA_A_MIGRATION = 'O banco ainda não tem o cadastro de plantas por tipologia — falta aplicar a migration do Espelho de Vendas 3D (aplicar_20271110500000).';

export interface TipologiasNoCadastro {
    /** A tipologia de cada unidade do Empreendimento (uma entrada por unidade). */
    unidades: (string | null)[];
    /** A tipologia de cada imóvel do prédio do estoque (uma entrada por imóvel). */
    imoveis: (string | null)[];
    /** A área privativa de cada unidade, na mesma posição de `unidades` (27/11/2026: identifica a tipologia). */
    areasDasUnidades?: (number | null)[];
    /** A torre de cada unidade, na mesma posição de `unidades` (29/11/2026: o seletor de torre de Tipologias e Decorado). */
    torresDasUnidades?: (string | null)[];
}

/** Depois da troca, os arquivos da planta anterior que não são os novos. Falha aqui não desfaz a troca. */
async function apagarAntigos(anterior: PlantaDaTipologia | null | undefined, novos: readonly string[]): Promise<void> {
    const antigos = arquivosDa(anterior).filter(p => !novos.includes(p));
    if (antigos.length > 0) await storageService.remove(BUCKET, antigos).catch(err => console.warn('[plantas] arquivo antigo não apagado:', err));
}

export const empreendimentoTipologiaPlantasService = {
    /** As plantas do empreendimento. Antes da migration = erro com o motivo (a tela mostra). */
    async listar(empreendimentoId: string): Promise<PlantaDaTipologia[]> {
        const { data, error } = await supabase
            .from('empreendimento_tipologia_plantas')
            .select(COLS)
            .eq('empreendimento_id', empreendimentoId)
            .order('tipologia');
        if (error) {
            if (tabelaDasPlantasAusente(error)) throw new Error(FALTA_A_MIGRATION);
            throw error;
        }
        return (data ?? []) as unknown as PlantaDaTipologia[];
    },

    /** As plantas dos empreendimentos de um prédio do estoque — para o 3D aberto DENTRO do app. Sem tabela = []. */
    async doPredio(buildingId: string): Promise<PlantaDaTipologia[]> {
        const { data: emps, error: e1 } = await supabase.from('empreendimentos').select('id').eq('commercial_building_id', buildingId);
        if (e1) throw e1;
        const ids = ((emps ?? []) as { id: string }[]).map(e => e.id);
        if (ids.length === 0) return [];
        const { data, error } = await supabase.from('empreendimento_tipologia_plantas').select(COLS).in('empreendimento_id', ids).order('tipologia');
        if (error) {
            if (tabelaDasPlantasAusente(error)) return [];
            throw error;
        }
        return ((data ?? []) as unknown as PlantaDaTipologia[]).map(p => ({ ...p, commercial_building_id: buildingId }));
    },

    /** As tipologias que o cadastro tem: das unidades das torres e dos imóveis do prédio do estoque. */
    async tipologiasNoCadastro(empreendimentoId: string, buildingId: string | null | undefined): Promise<TipologiasNoCadastro> {
        const { data: tws, error: e1 } = await supabase.from('empreendimento_towers').select('id').eq('empreendimento_id', empreendimentoId);
        if (e1) throw e1;
        const torres = ((tws ?? []) as { id: string }[]).map(t => t.id);
        const [unidades, imoveis] = await Promise.all([
            torres.length === 0
                ? Promise.resolve({ data: [], error: null })
                : supabase.from('empreendimento_units').select('typology, private_area, tower_id').in('tower_id', torres),
            buildingId
                ? supabase.from('commercial_properties').select('typology').eq('parent_id', buildingId).neq('type', 'BUILDING')
                : Promise.resolve({ data: [], error: null }),
        ]);
        if (unidades.error) throw unidades.error;
        if (imoveis.error) throw imoveis.error;
        return {
            unidades: ((unidades.data ?? []) as { typology: string | null }[]).map(u => u.typology),
            areasDasUnidades: ((unidades.data ?? []) as { private_area?: number | null }[]).map(u => u.private_area ?? null),
            torresDasUnidades: ((unidades.data ?? []) as { tower_id?: string | null }[]).map(u => u.tower_id ?? null),
            imoveis: ((imoveis.data ?? []) as { typology: string | null }[]).map(i => i.typology),
        };
    },

    /**
     * Sobe a imagem e grava (ou troca) a planta da tipologia. ⚠️ Confere a linha
     * que voltou: gravação barrada pela RLS não dá erro, só não grava. Trocando,
     * o arquivo antigo é apagado depois — falha nisso não desfaz a troca.
     */
    async salvar(entrada: { organizationId: string; empreendimentoId: string; tipologia: string; arquivo: File; anterior?: PlantaDaTipologia | null }): Promise<PlantaDaTipologia> {
        const tipologia = entrada.tipologia.replace(/\s+/g, ' ').trim();
        const chave = chaveDaTipologia(tipologia);
        if (!chave) throw new Error('A planta precisa de uma tipologia.');
        if (!TIPOS_DE_IMAGEM_DA_PLANTA.includes(entrada.arquivo.type)) throw new Error('A planta precisa ser uma imagem JPG, PNG ou WebP.');
        if (entrada.arquivo.size > TAMANHO_MAXIMO_DA_PLANTA) throw new Error('A imagem da planta passa de 5 MB.');

        const nome = entrada.arquivo.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60);
        const path = `${entrada.organizationId}/${entrada.empreendimentoId}/plantas/${crypto.randomUUID()}-${nome}`;
        await storageService.uploadFile(BUCKET, path, entrada.arquivo);

        const { data, error } = await supabase
            .from('empreendimento_tipologia_plantas')
            .upsert(
                {
                    empreendimento_id: entrada.empreendimentoId,
                    tipologia,
                    tipologia_chave: chave,
                    imagem_url: storageService.getPublicUrl(BUCKET, path),
                    imagem_path: path,
                    // Enviar à mão troca também a gerada pela Planta: os outros estilos e os pinos saem com ela.
                    ...SO_A_HUMANIZADA,
                    updated_at: new Date().toISOString(),
                },
                { onConflict: 'empreendimento_id,tipologia_chave' },
            )
            .select(COLS);
        if (error || !data || data.length === 0) {
            // A linha não ficou: o arquivo que acabou de subir não pode sobrar solto.
            await storageService.remove(BUCKET, [path]).catch(() => undefined);
            if (tabelaDasPlantasAusente(error)) throw new Error(FALTA_A_MIGRATION);
            if (error) throw new Error(`Não foi possível gravar a planta da tipologia ${tipologia}: ${error.message}`);
            throw new Error(`A planta da tipologia ${tipologia} não foi gravada — você não tem permissão para alterar este empreendimento.`);
        }
        await apagarAntigos(entrada.anterior, [path]);
        return data[0] as unknown as PlantaDaTipologia;
    },

    /**
     * Grava (ou troca) a planta GERADA PELA PLANTA (P1 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md): a
     * técnica e a "com medidas" em PNG, os pinos dos cômodos (fração da imagem — os estilos gerados têm o mesmo
     * enquadramento), a assinatura do desenho (para o "desatualizada") e o estudo. A HUMANIZADA (P1b) é a gerada, a
     * externa que a tipologia já tem (o arquivo dela fica) ou uma externa nova; na externa vão os pinos dela
     * (`pinosDaHumanizada`, [] = sem pinos). Confere a linha que voltou; falha
     * no meio = nenhum arquivo novo fica solto.
     */
    async gravarPlantaDaPlanta(entrada: {
        organizationId: string;
        empreendimentoId: string;
        tipologia: string;
        humanizada: HumanizadaDoEnvio;
        imagens: Record<Exclude<EstiloDaPlanta, 'HUMANIZADA'>, Blob>;
        pinos: readonly PinoDoComodo[];
        /** Só na humanizada externa: os pinos nela ([] = sem pinos). */
        pinosDaHumanizada?: readonly PinoDoComodo[];
        assinatura: string;
        estudoId: string | null;
        anterior?: PlantaDaTipologia | null;
        /** A área privativa do desenho (m²) — o Empreendimento compara com o cadastro (aviso de tipologia parecida). */
        areaDoDesenhoM2?: number | null;
    }): Promise<PlantaDaTipologia> {
        const tipologia = entrada.tipologia.replace(/\s+/g, ' ').trim();
        const chave = chaveDaTipologia(tipologia);
        if (!chave) throw new Error('A planta precisa de uma tipologia.');
        const h = entrada.humanizada;
        const externa = h.tipo !== 'GERADA';
        const pinosDaHumanizada = externa ? [...(entrada.pinosDaHumanizada ?? [])] : [];
        for (const lista of [entrada.pinos, pinosDaHumanizada]) {
            if (lista.length > MAXIMO_DE_PINOS_DA_PLANTA) {
                throw new Error(`A unidade tem ${lista.length} cômodos; a planta no Espelho marca no máximo ${MAXIMO_DE_PINOS_DA_PLANTA}.`);
            }
        }
        const atual = humanizadaExternaDa(entrada.anterior);
        if (h.tipo === 'EXTERNA_ATUAL' && !atual) throw new Error(`A tipologia ${tipologia} não tem imagem externa para manter.`);
        if (h.tipo === 'EXTERNA_NOVA') {
            if (!TIPOS_DE_IMAGEM_DA_PLANTA.includes(h.arquivo.type)) throw new Error('A humanizada precisa ser uma imagem JPG, PNG ou WebP.');
            if (h.arquivo.size > TAMANHO_MAXIMO_DA_PLANTA) throw new Error('A imagem da humanizada passa de 5 MB.');
        }
        const geradas: [EstiloDaPlanta, Blob][] = [['TECNICA', entrada.imagens.TECNICA], ['COM_MEDIDAS', entrada.imagens.COM_MEDIDAS]];
        if (h.tipo === 'GERADA') geradas.unshift(['HUMANIZADA', h.imagem]);
        for (const [estilo, blob] of geradas) {
            if (blob.size > TAMANHO_MAXIMO_DA_PLANTA) throw new Error(`A imagem ${estilo.toLowerCase()} da planta passa de 5 MB.`);
        }

        const base = `${entrada.organizationId}/${entrada.empreendimentoId}/plantas/${crypto.randomUUID()}-${chave.replace(/[^a-z0-9]+/g, '-')}`;
        const subidos: string[] = [];
        const caminho: Partial<Record<EstiloDaPlanta, string>> = {};
        try {
            for (const [estilo, blob] of geradas) {
                const path = `${base}-${estilo.toLowerCase()}.png`;
                await storageService.uploadFile(BUCKET, path, new File([blob], path.split('/').pop()!, { type: 'image/png' }));
                subidos.push(path);
                caminho[estilo] = path;
            }
            if (h.tipo === 'EXTERNA_NOVA') {
                const ext = h.arquivo.type === 'image/jpeg' ? 'jpg' : h.arquivo.type === 'image/webp' ? 'webp' : 'png';
                const path = `${base}-humanizada-externa.${ext}`;
                await storageService.uploadFile(BUCKET, path, new File([h.arquivo], path.split('/').pop()!, { type: h.arquivo.type }));
                subidos.push(path);
                caminho.HUMANIZADA = path;
            }
        } catch (err) {
            if (subidos.length > 0) await storageService.remove(BUCKET, subidos).catch(() => undefined);
            throw err;
        }
        if (h.tipo === 'EXTERNA_ATUAL') caminho.HUMANIZADA = atual!.path;
        const url = (estilo: EstiloDaPlanta) =>
            estilo === 'HUMANIZADA' && h.tipo === 'EXTERNA_ATUAL' ? atual!.url : storageService.getPublicUrl(BUCKET, caminho[estilo]!);

        const { data, error } = await supabase
            .from('empreendimento_tipologia_plantas')
            .upsert(
                {
                    empreendimento_id: entrada.empreendimentoId,
                    tipologia,
                    tipologia_chave: chave,
                    imagem_url: url('HUMANIZADA'),
                    imagem_path: caminho.HUMANIZADA,
                    tecnica_url: url('TECNICA'),
                    tecnica_path: caminho.TECNICA,
                    com_medidas_url: url('COM_MEDIDAS'),
                    com_medidas_path: caminho.COM_MEDIDAS,
                    origem: 'PLANTA',
                    pinos: entrada.pinos,
                    humanizada_externa: externa,
                    pinos_humanizada: pinosDaHumanizada,
                    // O alinhamento por 2 pontos da primeira versão saiu (pinos automáticos + ajuste à mão): coluna vazia.
                    humanizada_alinhamento: null,
                    planta_assinatura: entrada.assinatura,
                    planta_estudo_id: entrada.estudoId,
                    area_desenho_m2: entrada.areaDoDesenhoM2 && entrada.areaDoDesenhoM2 > 0 ? Math.round(entrada.areaDoDesenhoM2 * 100) / 100 : null,
                    updated_at: new Date().toISOString(),
                },
                { onConflict: 'empreendimento_id,tipologia_chave' },
            )
            .select(COLS);
        if (error || !data || data.length === 0) {
            if (subidos.length > 0) await storageService.remove(BUCKET, subidos).catch(() => undefined);
            if (tabelaDasPlantasAusente(error)) throw new Error(FALTA_A_MIGRATION);
            if (error?.code === '42703' || error?.code === 'PGRST204') throw new Error('O banco ainda não tem as colunas novas da planta — falta aplicar as migrations aplicar_20271212200000 e aplicar_20271212500000.');
            if (error) throw new Error(`Não foi possível gravar a planta da tipologia ${tipologia}: ${error.message}`);
            throw new Error(`A planta da tipologia ${tipologia} não foi gravada — você não tem permissão para alterar este empreendimento.`);
        }
        // A externa mantida não é "antiga": o arquivo dela fica.
        await apagarAntigos(entrada.anterior, [...subidos, ...(h.tipo === 'EXTERNA_ATUAL' ? [atual!.path] : [])]);
        return data[0] as unknown as PlantaDaTipologia;
    },

    /** Remove a planta (linha e arquivo). Confere que a linha saiu. */
    async remover(planta: PlantaDaTipologia): Promise<void> {
        if (!planta.id) throw new Error('Planta sem identificador.');
        const { data, error } = await supabase.from('empreendimento_tipologia_plantas').delete().eq('id', planta.id).select('id');
        if (error) throw new Error(`Não foi possível remover a planta da tipologia ${planta.tipologia}: ${error.message}`);
        if (!data || data.length === 0) throw new Error(`A planta da tipologia ${planta.tipologia} não foi removida — você não tem permissão para alterar este empreendimento.`);
        const arquivos = arquivosDa(planta);
        if (arquivos.length > 0) await storageService.remove(BUCKET, arquivos).catch(err => console.warn('[plantas] arquivo não apagado:', err));
    },
};
