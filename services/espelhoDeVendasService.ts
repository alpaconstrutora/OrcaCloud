import { supabase } from '../lib/supabase';
import type { EmpreendimentoFloor } from '../types/empreendimento';
import type { TorreDaEstrutura, UnidadeDaEstrutura } from '../utils/espelhoDoEstoque';
import { contornoDaLinha, type ContornoParaATorre, type LinhaComContorno } from '../utils/espelhoContornoDaTorre';
import type { ContornoDaTorre } from '../utils/espelhoDeVendas3d';
import type { PlantaDaTipologia } from '../utils/espelhoPlantaDaTipologia';
import { empreendimentoTipologiaPlantasService } from './empreendimentoTipologiaPlantasService';
import { empreendimentoTowerVistasService } from './empreendimentoTowerVistasService';
import { empreendimentoTipologiaDecoradoService } from './empreendimentoTipologiaDecoradoService';
import type { ImagemDoDecorado } from '../utils/espelhoDecoradoDaTipologia';
import type { VistaDaTorre } from '../utils/espelhoVistaDaJanela';
import { entornoDaColuna, type EntornoDoEspelho } from '../utils/espelhoEntorno';
import type { MapaDoLazer } from '../utils/espelhoMapaDoLazer';
import { empreendimentoMapasService } from './empreendimentoMapasService';
import { storageService } from './storageService';
import type { EstiloDaPlanta } from '../utils/espelhoPlantaDaTipologia';
import { VERSAO_DA_PLANTA_DO_PREDIO } from '../utils/espelhoPlantaDoAndar';

/**
 * ESPELHO DE VENDAS 3D (F3, 09/11/2026) — a estrutura das torres do Empreendimento
 * para o desenho. Plano: docs/planos/2026-11-09-espelho-de-vendas-3d.md.
 *
 * Dois caminhos para o mesmo formato (`TorreDaEstrutura[]`):
 * - PELO LINK do portal: a RPC `fn_broker_portal_get_espelho` (portal nunca lê
 *   tabela direto — pelo link a RLS devolve [] em silêncio);
 * - DENTRO DO APP (equipe abrindo o portal): as tabelas, pelo prédio do estoque.
 *
 * Só geometria. Preço e status vêm do estoque que a tela já tem.
 */

const TOWER_COLS = 'id, empreendimento_id, name, sort_order, floors_count, units_per_floor, pe_direito_padrao_m, elevacao_terreo_m, ordem_das_unidades_na_planta, blueprint_quadra_uid';
/** As colunas do contorno (F1b). Lidas à parte: antes da migration elas não existem, e o resto não pode cair junto. */
const CONTORNO_COLS = 'contorno_na_planta, contorno_frente, contorno_norte_deg, contorno_atualizado_em';
/** A planta de cada andar (P2). Lida à parte, pelo mesmo motivo. */
const PLANTA_DO_PREDIO_COLS = 'espelho_planta, espelho_planta_em';
const FLOOR_COLS = 'id, tower_id, name, tipo, floor_number, repeat_count, units_per_floor, prefix, pe_direito_m, elevacao_m, sort_order, created_at, updated_at';
const UNIT_COLS = 'id, tower_id, name, floor, floor_tipo, private_area, position_type, sun_orientation, sort_order, vaga_na_planta, elevacao_m, commercial_property_id';

type LinhaDaTorre = Omit<TorreDaEstrutura, 'commercial_building_id' | 'distancias_entre_torres' | 'floors' | 'units' | 'vistas' | 'contorno_na_planta' | 'contorno_frente' | 'contorno_norte_deg'> & { empreendimento_id: string };

/** Coluna que ainda não existe no banco (a migration do contorno, do entorno ou da planta do andar não foi aplicada). */
const colunaAusente = (e: { code?: string; message?: string } | null) =>
    !!e && (e.code === '42703' || e.code === 'PGRST204' || /contorno_|espelho_entorno|espelho_planta/.test(e.message ?? ''));

const BUCKET = 'empreendimento-midia';
/** O maior PNG de um pavimento (o bucket aceita 50 MB; o andar em 5.000 px fica bem abaixo). */
export const TAMANHO_MAXIMO_DA_PLANTA_DO_ANDAR = 10 * 1024 * 1024;
const FALTA_A_MIGRATION_DA_PLANTA_DO_ANDAR = 'O banco ainda não tem a planta do andar no Espelho — falta aplicar a migration aplicar_20271212600000.';

/** O que a torre tem gravado da planta do prédio (P2): o que a Planta precisa para a situação e para limpar o bucket. */
export interface PlantaDoPredioGravada {
    assinatura: string | null;
    arquivos: string[];
    em: string | null;
    pavimentos: number;
    andares: number;
}

/** Um pavimento pronto para gravar: as três imagens e o que vai à coluna (polígonos em fração). */
export interface PavimentoParaGravar {
    andares: number[];
    nome: string;
    elevacaoMm: number;
    alturaMm: number;
    imagens: Record<EstiloDaPlanta, Blob>;
    /** `anelMm` (P3): o contorno da unidade em mm do desenho, para o prédio exato no 3D. */
    unidades: { unit_id: string; andar: number; poligonos: [number, number][][]; anelMm?: [number, number][] }[];
    comuns: { nome: string; poligono: [number, number][] }[];
    /** P3: o resto do andar em mm do desenho (neutro no 3D). */
    comunsMm: [number, number][][];
}

const ESTILOS_DO_PAVIMENTO: readonly [EstiloDaPlanta, 'humanizada' | 'tecnica' | 'cotas'][] = [['HUMANIZADA', 'humanizada'], ['TECNICA', 'tecnica'], ['COM_MEDIDAS', 'cotas']];

/** O sol e os vizinhos (E4) que o empreendimento tem gravados, e quando foram enviados. */
export interface EntornoGravado {
    entorno: EntornoDoEspelho;
    atualizadoEm: string | null;
}

export interface ContornoGravado {
    contorno: Required<ContornoDaTorre>;
    atualizadoEm: string | null;
}
/** O que o 3D do Estoque precisa além do próprio estoque: as torres, as plantas (F5) e o decorado (F8) por tipologia. */
export interface EstruturaDoEspelho {
    torres: TorreDaEstrutura[];
    plantas: PlantaDaTipologia[];
    decorado: ImagemDoDecorado[];
}
type LinhaDaUnidade = Omit<UnidadeDaEstrutura, 'property_id'> & { tower_id: string; commercial_property_id: string | null };

export const espelhoDeVendasService = {
    /**
     * Todas as torres dos prédios que o corretor do token vê, e as plantas e o
     * decorado por tipologia deles. Token inválido = vazio. `plantas`/`decorado`
     * ausentes (função de antes da F5/F8) = sem planta/decorado.
     */
    async estruturaPorToken(token: string): Promise<EstruturaDoEspelho> {
        const { data, error } = await supabase.rpc('fn_broker_portal_get_espelho', { p_token: token });
        if (error) throw error;
        const res = data as { valid?: boolean; torres?: TorreDaEstrutura[]; plantas?: PlantaDaTipologia[]; decorado?: ImagemDoDecorado[] } | null;
        return res?.valid
            ? { torres: res.torres ?? [], plantas: res.plantas ?? [], decorado: res.decorado ?? [] }
            : { torres: [], plantas: [], decorado: [] };
    },

    /** O mesmo que `estruturaPorToken`, DENTRO do app: as torres, as plantas e o decorado do prédio escolhido. */
    async estruturaDoApp(buildingId: string): Promise<EstruturaDoEspelho> {
        const [torres, plantas, decorado] = await Promise.all([
            this.estruturaDoPredio(buildingId),
            // Sem planta/decorado (ou sem a tabela) a ficha só não mostra o trecho — nunca derruba o desenho.
            empreendimentoTipologiaPlantasService.doPredio(buildingId).catch(() => [] as PlantaDaTipologia[]),
            empreendimentoTipologiaDecoradoService.doPredio(buildingId).catch(() => [] as ImagemDoDecorado[]),
        ]);
        return { torres, plantas, decorado };
    },

    /** As torres do empreendimento ligado a um prédio do estoque (`commercial_properties` BUILDING). */
    async estruturaDoPredio(buildingId: string): Promise<TorreDaEstrutura[]> {
        const { data: emps, error: e1 } = await supabase
            .from('empreendimentos')
            .select('id, commercial_building_id, distancias_entre_torres')
            .eq('commercial_building_id', buildingId);
        if (e1) throw e1;
        const empreendimentos = (emps ?? []) as { id: string; commercial_building_id: string | null; distancias_entre_torres: unknown }[];
        if (empreendimentos.length === 0) return [];

        const { data: tws, error: e2 } = await supabase
            .from('empreendimento_towers')
            .select(TOWER_COLS)
            .in('empreendimento_id', empreendimentos.map(e => e.id))
            .order('sort_order');
        if (e2) throw e2;
        const torres = (tws ?? []) as unknown as LinhaDaTorre[];
        if (torres.length === 0) return [];
        const ids = torres.map(t => t.id);

        const [floorsRes, unitsRes, contornos, vistas, entornos, mapas, plantasDoPredio] = await Promise.all([
            supabase.from('empreendimento_floors').select(FLOOR_COLS).in('tower_id', ids).order('sort_order'),
            supabase.from('empreendimento_units').select(UNIT_COLS).in('tower_id', ids).order('sort_order'),
            // Sem contorno (ou sem a coluna) a torre sai esquemática — nunca derruba o desenho.
            this.contornosGravados(ids).catch(() => new Map<string, ContornoGravado>()),
            // Sem vista (ou sem a tabela) a ficha só não fala em vista — nunca derruba o desenho.
            empreendimentoTowerVistasService.dasTorres(ids).catch(() => new Map<string, VistaDaTorre[]>()),
            // Sem entorno (ou sem a coluna) o espelho só não oferece o sol do lugar (E4).
            this.entornosGravados(empreendimentos.map(e => e.id)).catch(() => new Map<string, EntornoGravado>()),
            // Sem mapa (ou sem a tabela) o botão Lazer só fica desligado com o motivo (E5).
            empreendimentoMapasService.mapasDoLazer(empreendimentos.map(e => e.id)).catch(() => new Map<string, MapaDoLazer>()),
            // Sem a planta do andar (ou sem a coluna) o botão "Planta do andar" só fica desligado com o motivo (P2).
            this.plantasDoPredioCruas(ids).catch(() => new Map<string, unknown>()),
        ]);
        if (floorsRes.error) throw floorsRes.error;
        if (unitsRes.error) throw unitsRes.error;
        const floors = (floorsRes.data ?? []) as unknown as EmpreendimentoFloor[];
        const units = (unitsRes.data ?? []) as unknown as LinhaDaUnidade[];

        const doEmpreendimento = new Map(empreendimentos.map(e => [e.id, e]));
        return torres.map(({ empreendimento_id, ...t }) => ({
            ...t,
            contorno_na_planta: contornos.get(t.id)?.contorno.anel ?? null,
            contorno_frente: contornos.get(t.id)?.contorno.frenteParaFora ?? null,
            contorno_norte_deg: contornos.get(t.id)?.contorno.rotacaoNorteDeg ?? null,
            commercial_building_id: doEmpreendimento.get(empreendimento_id)?.commercial_building_id ?? null,
            distancias_entre_torres: doEmpreendimento.get(empreendimento_id)?.distancias_entre_torres ?? null,
            espelho_entorno: entornos.get(empreendimento_id)?.entorno ?? null,
            mapa_do_lazer: mapas.get(empreendimento_id) ?? null,
            espelho_planta: plantasDoPredio.get(t.id) ?? null,
            floors: floors.filter(f => f.tower_id === t.id),
            vistas: vistas.get(t.id) ?? [],
            units: units.filter(u => u.tower_id === t.id).map(({ tower_id: _torre, commercial_property_id, ...u }) => ({ ...u, property_id: commercial_property_id })),
        }));
    },

    /**
     * O entorno (E4: latitude, norte e vizinhos) que cada empreendimento tem gravado, e quando foi enviado. Sem
     * entorno não entra no mapa. Antes da migration (coluna ausente) = mapa vazio.
     */
    async entornosGravados(empreendimentoIds: readonly string[]): Promise<Map<string, EntornoGravado>> {
        const out = new Map<string, EntornoGravado>();
        if (empreendimentoIds.length === 0) return out;
        const { data, error } = await supabase.from('empreendimentos').select('id, espelho_entorno, espelho_entorno_em').in('id', [...empreendimentoIds]);
        if (error) {
            if (colunaAusente(error)) return out;
            throw error;
        }
        for (const linha of (data ?? []) as unknown as { id: string; espelho_entorno: unknown; espelho_entorno_em: string | null }[]) {
            const entorno = entornoDaColuna(linha.espelho_entorno);
            if (entorno) out.set(linha.id, { entorno, atualizadoEm: linha.espelho_entorno_em ?? null });
        }
        return out;
    },

    /**
     * Grava no Empreendimento o entorno que a Planta resolveu (E4). ⚠️ Confere a linha que voltou: UPDATE barrado pela
     * RLS não dá erro, só não muda nada.
     */
    async gravarEntorno(empreendimentoId: string, entorno: EntornoDoEspelho): Promise<void> {
        const { data, error } = await supabase
            .from('empreendimentos')
            .update({ espelho_entorno: entorno, espelho_entorno_em: new Date().toISOString() })
            .eq('id', empreendimentoId)
            .select('id');
        if (error) {
            if (colunaAusente(error)) throw new Error('O banco ainda não tem a coluna do entorno do espelho — falta aplicar a migration do sol e vizinhos no Espelho 3D.');
            throw new Error(`Não foi possível gravar o entorno: ${error.message}`);
        }
        if (!data || data.length === 0) throw new Error('O entorno não foi gravado — você não tem permissão para alterar este empreendimento.');
    },

    /**
     * O contorno que cada torre tem gravado (F1b) e quando foi enviado. Torre sem
     * contorno não entra no mapa. Antes da migration (coluna ausente) = mapa vazio.
     */
    async contornosGravados(torreIds: readonly string[]): Promise<Map<string, ContornoGravado>> {
        const out = new Map<string, ContornoGravado>();
        if (torreIds.length === 0) return out;
        const { data, error } = await supabase.from('empreendimento_towers').select(`id, ${CONTORNO_COLS}`).in('id', [...torreIds]);
        if (error) {
            if (colunaAusente(error)) return out;
            throw error;
        }
        for (const linha of (data ?? []) as unknown as ({ id: string; contorno_atualizado_em: string | null } & LinhaComContorno)[]) {
            const contorno = contornoDaLinha(linha);
            if (contorno) out.set(linha.id, { contorno, atualizadoEm: linha.contorno_atualizado_em ?? null });
        }
        return out;
    },

    /** A coluna `espelho_planta` crua de cada torre (P2), para o desenho do app. Antes da migration = mapa vazio. */
    async plantasDoPredioCruas(torreIds: readonly string[]): Promise<Map<string, unknown>> {
        const out = new Map<string, unknown>();
        if (torreIds.length === 0) return out;
        const { data, error } = await supabase.from('empreendimento_towers').select(`id, ${PLANTA_DO_PREDIO_COLS}`).in('id', [...torreIds]);
        if (error) {
            if (colunaAusente(error)) return out;
            throw error;
        }
        for (const linha of (data ?? []) as unknown as { id: string; espelho_planta: unknown }[]) if (linha.espelho_planta) out.set(linha.id, linha.espelho_planta);
        return out;
    },

    /**
     * O que cada torre tem gravado da planta do prédio (P2): a assinatura do desenho enviado (o "desatualizada"), os
     * arquivos no bucket (para o próximo envio apagar), quando e quanto. Torre sem planta não entra. Antes da migration
     * = mapa vazio.
     */
    async plantasDoPredioGravadas(torreIds: readonly string[]): Promise<Map<string, PlantaDoPredioGravada>> {
        const out = new Map<string, PlantaDoPredioGravada>();
        if (torreIds.length === 0) return out;
        const { data, error } = await supabase.from('empreendimento_towers').select(`id, ${PLANTA_DO_PREDIO_COLS}`).in('id', [...torreIds]);
        if (error) {
            if (colunaAusente(error)) return out;
            throw error;
        }
        for (const linha of (data ?? []) as unknown as { id: string; espelho_planta: unknown; espelho_planta_em: string | null }[]) {
            const p = linha.espelho_planta as { assinatura?: unknown; arquivos?: unknown; pavimentos?: unknown } | null;
            if (!p || typeof p !== 'object') continue;
            const pavimentos = Array.isArray(p.pavimentos) ? (p.pavimentos as { andares?: unknown }[]) : [];
            out.set(linha.id, {
                assinatura: typeof p.assinatura === 'string' ? p.assinatura : null,
                arquivos: Array.isArray(p.arquivos) ? p.arquivos.filter((a): a is string => typeof a === 'string' && a.length > 0) : [],
                em: linha.espelho_planta_em ?? null,
                pavimentos: pavimentos.length,
                andares: new Set(pavimentos.flatMap(x => (Array.isArray(x?.andares) ? x.andares : []))).size,
            });
        }
        return out;
    },

    /**
     * Grava na torre a planta do prédio que a Planta desenhou (P2): sobe as três imagens de cada pavimento, grava o JSON
     * da versão 1 e apaga os arquivos do envio anterior. ⚠️ Confere a linha que voltou (UPDATE barrado pela RLS não dá
     * erro, só não muda nada); falha no meio = nenhum arquivo novo fica solto, e os antigos ficam.
     */
    async gravarPlantaDoPredio(entrada: {
        organizationId: string;
        empreendimentoId: string;
        torreId: string;
        torre: string;
        estudoId: string | null;
        assinatura: string;
        pavimentos: readonly PavimentoParaGravar[];
        /** Os arquivos do envio anterior (`plantasDoPredioGravadas`), apagados depois que o novo ficou gravado. */
        anteriores: readonly string[];
    }): Promise<void> {
        if (entrada.pavimentos.length === 0) throw new Error(`A ${entrada.torre} não tem nenhum pavimento com unidade ligada para enviar.`);
        for (const p of entrada.pavimentos) {
            for (const [estilo] of ESTILOS_DO_PAVIMENTO) {
                if (p.imagens[estilo].size > TAMANHO_MAXIMO_DA_PLANTA_DO_ANDAR) throw new Error(`A imagem ${estilo.toLowerCase()} do ${p.nome} passa de 10 MB.`);
            }
        }
        const base = `${entrada.organizationId}/${entrada.empreendimentoId}/predio/${entrada.torreId}/${crypto.randomUUID()}`;
        const subidos: string[] = [];
        const pavimentos: Record<string, unknown>[] = [];
        try {
            for (const [i, p] of entrada.pavimentos.entries()) {
                const imagens: Record<string, string> = {};
                for (const [estilo, chave] of ESTILOS_DO_PAVIMENTO) {
                    const path = `${base}-p${i + 1}-${estilo.toLowerCase()}.png`;
                    await storageService.uploadFile(BUCKET, path, new File([p.imagens[estilo]], path.split('/').pop()!, { type: 'image/png' }));
                    subidos.push(path);
                    imagens[chave] = storageService.getPublicUrl(BUCKET, path);
                }
                pavimentos.push({ andares: p.andares, nome: p.nome, elevacaoMm: p.elevacaoMm, alturaMm: p.alturaMm, imagens, unidades: p.unidades, comuns: p.comuns, comunsMm: p.comunsMm });
            }
        } catch (err) {
            if (subidos.length > 0) await storageService.remove(BUCKET, subidos).catch(() => undefined);
            throw err;
        }
        const { data, error } = await supabase
            .from('empreendimento_towers')
            .update({
                espelho_planta: { versao: VERSAO_DA_PLANTA_DO_PREDIO, assinatura: entrada.assinatura, estudo_id: entrada.estudoId, arquivos: subidos, pavimentos },
                espelho_planta_em: new Date().toISOString(),
            })
            .eq('id', entrada.torreId)
            .select('id');
        if (error || !data || data.length === 0) {
            if (subidos.length > 0) await storageService.remove(BUCKET, subidos).catch(() => undefined);
            if (colunaAusente(error)) throw new Error(FALTA_A_MIGRATION_DA_PLANTA_DO_ANDAR);
            if (error) throw new Error(`Não foi possível gravar a planta da ${entrada.torre}: ${error.message}`);
            throw new Error(`A planta da ${entrada.torre} não foi gravada — você não tem permissão para alterar esta torre.`);
        }
        const antigos = entrada.anteriores.filter(a => !subidos.includes(a));
        if (antigos.length > 0) await storageService.remove(BUCKET, antigos).catch(err => console.warn('[espelho] arquivo antigo da planta do andar não apagado:', err));
    },

    /**
     * Grava na torre o contorno que a Planta desenhou (F1b). ⚠️ Confere a linha que
     * voltou: UPDATE barrado pela RLS não dá erro, só não muda nada — e "enviado"
     * sem ter gravado é o pior resultado.
     */
    async gravarContornos(lista: readonly ContornoParaATorre[]): Promise<void> {
        const agora = new Date().toISOString();
        for (const c of lista) {
            const { data, error } = await supabase
                .from('empreendimento_towers')
                .update({
                    contorno_na_planta: c.contorno.anel,
                    contorno_frente: c.contorno.frenteParaFora,
                    contorno_norte_deg: c.contorno.rotacaoNorteDeg,
                    contorno_atualizado_em: agora,
                })
                .eq('id', c.torreId)
                .select('id');
            if (error) {
                if (colunaAusente(error)) throw new Error('O banco ainda não tem as colunas do contorno da torre — falta aplicar a migration do Espelho de Vendas 3D (aplicar_20271110200000).');
                throw new Error(`Não foi possível gravar o contorno da ${c.torre}: ${error.message}`);
            }
            if (!data || data.length === 0) throw new Error(`O contorno da ${c.torre} não foi gravado — você não tem permissão para alterar esta torre.`);
        }
    },
};
