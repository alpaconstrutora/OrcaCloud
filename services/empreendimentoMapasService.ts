import { supabase } from '../lib/supabase';
import { storageService } from './storageService';
import { mapaDoLazerDaColuna, type MapaDoLazer } from '../utils/espelhoMapaDoLazer';

/**
 * MAPA DO LAZER (E5 de docs/planos/2026-12-02-espelho-publico-do-comprador.md, 05/12/2026).
 *
 * A implantação do empreendimento (`empreendimento_mapas`, tipo LAZER) e os pinos (`empreendimento_mapa_pinos`), com as
 * imagens no bucket público `empreendimento-midia` ({org}/{empreendimento}/lazer/…). Cada ação grava na hora — não há
 * "Salvar" a esquecer. Os portais NÃO leem daqui: recebem o mapa pronto pelas RPCs do espelho.
 * ⚠️ Toda gravação confere a linha que voltou: a RLS barra calada (sem erro, sem linha).
 */

const BUCKET = 'empreendimento-midia';
// Os limites do bucket, que o <ImageDropzone> anuncia ("JPG, PNG ou WEBP · até 5 MB").
const TAMANHO_MAXIMO = 5 * 1024 * 1024;
const TIPOS_DE_IMAGEM = ['image/jpeg', 'image/png', 'image/webp'];
const COLS_DO_PINO = 'id, mapa_id, x, y, ordem, area_id, foto_url, foto_path';
const COLS_DO_MAPA = 'id, empreendimento_id, tipo, imagem_url, imagem_path';
const SEM_PERMISSAO = 'você não tem permissão para alterar este empreendimento.';
const FALTA_A_MIGRATION = 'O banco ainda não tem o cadastro do mapa do lazer — falta aplicar a migration do Espelho para o comprador (aplicar_20271205200000).';

export interface PinoGravado {
    id: string;
    mapa_id: string;
    x: number;
    y: number;
    ordem: number;
    /** A área LAZER de Áreas comuns; null = a área foi apagada (o pino some do espelho até ganhar outra). */
    area_id: string | null;
    foto_url: string | null;
    foto_path: string | null;
}

export interface MapaGravado {
    id: string;
    empreendimento_id: string;
    imagem_url: string;
    imagem_path: string;
    /** Na ordem do número mostrado. */
    pinos: PinoGravado[];
}

type ErroDoBanco = { code?: string; message?: string } | null | undefined;
/** As tabelas ainda não existem no banco (a migration da E5 não foi aplicada). */
export const tabelaDosMapasAusente = (e: ErroDoBanco) =>
    !!e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST200' || /empreendimento_mapa/.test(e.message ?? ''));

const falha = (o_que: string, error: ErroDoBanco): Error =>
    tabelaDosMapasAusente(error) ? new Error(FALTA_A_MIGRATION) : new Error(`Não foi possível ${o_que}: ${error?.message ?? 'erro desconhecido'}`);

const numerico = (p: PinoGravado): PinoGravado => ({ ...p, x: Number(p.x), y: Number(p.y), ordem: Number(p.ordem) });
const emOrdem = (a: PinoGravado, b: PinoGravado) => a.ordem - b.ordem;

function conferirImagem(arquivo: File, o_que: string) {
    if (!TIPOS_DE_IMAGEM.includes(arquivo.type)) throw new Error(`${o_que} precisa ser uma imagem JPG, PNG ou WebP.`);
    if (arquivo.size > TAMANHO_MAXIMO) throw new Error(`${o_que} passa de 5 MB.`);
}

async function subir(organizationId: string, empreendimentoId: string, arquivo: File): Promise<{ path: string; url: string }> {
    const nome = arquivo.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60);
    const path = `${organizationId}/${empreendimentoId}/lazer/${crypto.randomUUID()}-${nome}`;
    await storageService.uploadFile(BUCKET, path, arquivo);
    return { path, url: storageService.getPublicUrl(BUCKET, path) };
}

const soltar = (paths: (string | null | undefined)[]) => {
    const lista = paths.filter((p): p is string => !!p);
    if (lista.length > 0) void storageService.remove(BUCKET, lista).catch((err) => console.warn('[mapa do lazer] arquivo não apagado:', err));
};

export const empreendimentoMapasService = {
    /** O mapa do lazer do empreendimento, com os pinos na ordem. null = ainda não cadastrado. */
    async mapaDoLazer(empreendimentoId: string): Promise<MapaGravado | null> {
        const { data, error } = await supabase
            .from('empreendimento_mapas')
            .select(`${COLS_DO_MAPA}, pinos:empreendimento_mapa_pinos(${COLS_DO_PINO})`)
            .eq('empreendimento_id', empreendimentoId)
            .eq('tipo', 'LAZER')
            .maybeSingle();
        if (error) throw falha('ler o mapa do lazer', error);
        if (!data) return null;
        const linha = data as unknown as MapaGravado;
        return { ...linha, pinos: (linha.pinos ?? []).map(numerico).sort(emOrdem) };
    },

    /** Sobe a implantação: cria o mapa ou troca a imagem (os pinos ficam onde estão, em fração da imagem). */
    async enviarImagem(entrada: { organizationId: string; empreendimentoId: string; atual: MapaGravado | null; arquivo: File }): Promise<MapaGravado> {
        conferirImagem(entrada.arquivo, 'A implantação');
        const { path, url } = await subir(entrada.organizationId, entrada.empreendimentoId, entrada.arquivo);
        const q = entrada.atual
            ? supabase.from('empreendimento_mapas').update({ imagem_url: url, imagem_path: path, updated_at: new Date().toISOString() }).eq('id', entrada.atual.id)
            : supabase.from('empreendimento_mapas').insert({ empreendimento_id: entrada.empreendimentoId, tipo: 'LAZER', imagem_url: url, imagem_path: path });
        const { data, error } = await q.select(COLS_DO_MAPA);
        if (error || !data || data.length === 0) {
            soltar([path]);
            if (error?.code === '23505') throw new Error('Este empreendimento já tem um mapa do lazer — recarregue a tela.');
            if (error) throw falha('gravar a implantação', error);
            throw new Error(`A implantação não foi gravada — ${SEM_PERMISSAO}`);
        }
        if (entrada.atual) soltar([entrada.atual.imagem_path]);
        return { ...(data[0] as unknown as Omit<MapaGravado, 'pinos'>), pinos: entrada.atual?.pinos ?? [] };
    },

    /** Remove o mapa inteiro: a linha (os pinos vão junto) e as imagens. */
    async removerMapa(mapa: MapaGravado): Promise<void> {
        const { data, error } = await supabase.from('empreendimento_mapas').delete().eq('id', mapa.id).select('id');
        if (error) throw falha('remover o mapa do lazer', error);
        if (!data || data.length === 0) throw new Error(`O mapa não foi removido — ${SEM_PERMISSAO}`);
        soltar([mapa.imagem_path, ...mapa.pinos.map((p) => p.foto_path)]);
    },

    /** Um pino novo no fim da ordem. */
    async adicionarPino(mapa: MapaGravado, pino: { x: number; y: number; area_id: string | null }): Promise<PinoGravado> {
        const ordem = mapa.pinos.reduce((m, p) => Math.max(m, p.ordem), 0) + 1;
        const { data, error } = await supabase.from('empreendimento_mapa_pinos').insert({ mapa_id: mapa.id, ...pino, ordem }).select(COLS_DO_PINO);
        if (error) throw falha('pôr o pino', error);
        if (!data || data.length === 0) throw new Error(`O pino não foi gravado — ${SEM_PERMISSAO}`);
        return numerico(data[0] as unknown as PinoGravado);
    },

    /** Move o pino ou troca a área dele. */
    async atualizarPino(pino: PinoGravado, campos: { x: number; y: number } | { area_id: string | null }): Promise<PinoGravado> {
        const { data, error } = await supabase
            .from('empreendimento_mapa_pinos')
            .update({ ...campos, updated_at: new Date().toISOString() })
            .eq('id', pino.id)
            .select(COLS_DO_PINO);
        if (error) throw falha('alterar o pino', error);
        if (!data || data.length === 0) throw new Error(`O pino não foi alterado — ${SEM_PERMISSAO}`);
        return numerico(data[0] as unknown as PinoGravado);
    },

    /** Grava a ordem da lista (1, 2, 3…): só os pinos que mudaram de lugar. */
    async reordenar(pinos: readonly PinoGravado[]): Promise<PinoGravado[]> {
        const novos = pinos.map((p, i) => ({ ...p, ordem: i + 1 }));
        for (const p of novos.filter((p, i) => pinos[i].ordem !== p.ordem)) {
            const { data, error } = await supabase.from('empreendimento_mapa_pinos').update({ ordem: p.ordem }).eq('id', p.id).select('id');
            if (error) throw falha('mudar a ordem', error);
            if (!data || data.length === 0) throw new Error(`A ordem não foi gravada — ${SEM_PERMISSAO}`);
        }
        return novos;
    },

    /** Sobe a foto do espaço e a põe no pino (a anterior é apagada). */
    async enviarFoto(entrada: { organizationId: string; empreendimentoId: string; pino: PinoGravado; arquivo: File }): Promise<PinoGravado> {
        conferirImagem(entrada.arquivo, 'A foto');
        const { path, url } = await subir(entrada.organizationId, entrada.empreendimentoId, entrada.arquivo);
        const { data, error } = await supabase
            .from('empreendimento_mapa_pinos')
            .update({ foto_url: url, foto_path: path, updated_at: new Date().toISOString() })
            .eq('id', entrada.pino.id)
            .select(COLS_DO_PINO);
        if (error || !data || data.length === 0) {
            soltar([path]);
            if (error) throw falha('gravar a foto', error);
            throw new Error(`A foto não foi gravada — ${SEM_PERMISSAO}`);
        }
        soltar([entrada.pino.foto_path]);
        return numerico(data[0] as unknown as PinoGravado);
    },

    async tirarFoto(pino: PinoGravado): Promise<PinoGravado> {
        const { data, error } = await supabase
            .from('empreendimento_mapa_pinos')
            .update({ foto_url: null, foto_path: null, updated_at: new Date().toISOString() })
            .eq('id', pino.id)
            .select(COLS_DO_PINO);
        if (error) throw falha('tirar a foto', error);
        if (!data || data.length === 0) throw new Error(`A foto não foi tirada — ${SEM_PERMISSAO}`);
        soltar([pino.foto_path]);
        return numerico(data[0] as unknown as PinoGravado);
    },

    async removerPino(pino: PinoGravado): Promise<void> {
        const { data, error } = await supabase.from('empreendimento_mapa_pinos').delete().eq('id', pino.id).select('id');
        if (error) throw falha('excluir o pino', error);
        if (!data || data.length === 0) throw new Error(`O pino não foi excluído — ${SEM_PERMISSAO}`);
        soltar([pino.foto_path]);
    },

    /**
     * O mapa do lazer de cada empreendimento no formato que os portais recebem (`fn_espelho_mapa_do_lazer`) — para o 3D
     * aberto DENTRO do app. A mesma regra: só pinos com área LAZER do mesmo empreendimento. Sem tabela = mapa vazio.
     */
    async mapasDoLazer(empreendimentoIds: readonly string[]): Promise<Map<string, MapaDoLazer>> {
        const out = new Map<string, MapaDoLazer>();
        if (empreendimentoIds.length === 0) return out;
        const { data, error } = await supabase
            .from('empreendimento_mapas')
            .select('empreendimento_id, imagem_url, pinos:empreendimento_mapa_pinos(id, x, y, ordem, foto_url, area:empreendimento_common_areas(name, description, area, category, empreendimento_id))')
            .eq('tipo', 'LAZER')
            .in('empreendimento_id', [...empreendimentoIds]);
        if (error) {
            if (tabelaDosMapasAusente(error)) return out;
            throw error;
        }
        type Linha = {
            empreendimento_id: string;
            imagem_url: string;
            pinos: { id: string; x: number; y: number; ordem: number; foto_url: string | null; area: { name: string; description: string | null; area: number | null; category: string; empreendimento_id: string } | null }[] | null;
        };
        for (const m of (data ?? []) as unknown as Linha[]) {
            const pinos = (m.pinos ?? [])
                .filter((p) => p.area?.category === 'LAZER' && p.area.empreendimento_id === m.empreendimento_id)
                .sort((a, b) => Number(a.ordem) - Number(b.ordem) || a.id.localeCompare(b.id))
                .map((p) => ({ x: Number(p.x), y: Number(p.y), nome: p.area!.name, descricao: p.area!.description, area: p.area!.area === null ? null : Number(p.area!.area), foto_url: p.foto_url }));
            const mapa = mapaDoLazerDaColuna({ imagem_url: m.imagem_url, pinos });
            if (mapa) out.set(m.empreendimento_id, mapa);
        }
        return out;
    },
};
