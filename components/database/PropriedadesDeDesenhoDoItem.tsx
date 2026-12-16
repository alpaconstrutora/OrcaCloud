import React from 'react';
import { Palette } from 'lucide-react';
import ActionIconButton from '../ui/ActionIconButton';
import CamposDeDesenhoDoMaterial, { ROTULO_DA_FUNCAO } from '../blueprint/CamposDeDesenhoDoMaterial';
import { customDatabaseService } from '../../services/customDatabaseService';
import { ROTULO_DO_PADRAO_DE_MATERIAL, type HachuraDaCamada } from '../../utils/blueprintKernel';
import { dadosDeDesenhoDoJson, jsonDosDadosDeDesenho, validarDadosDeDesenho, type DadosDeDesenho } from '../../utils/blueprintMateriais';

/**
 * PROPRIEDADES DE DESENHO DO INSUMO (16/12/2026, materiais em Composições — C1) — Composições › Ver detalhes.
 *
 * "concentrarmos os materiais em apenas um lugar. Em engenharia > composições […] é de lá que todo material (insumo) é
 * gerenciado." O insumo da base própria passa a levar o que a Planta Inteligente desenha: cor, hachura, função,
 * espessura padrão, densidade, condutividade, opacidade, fabricante (`custom_items.propriedades_desenho`). Nome,
 * unidade e preço continuam os do item. Insumo do SINAPI ganha propriedades pela cópia na base própria.
 *
 * Grava sozinha (como a equivalência de unidades), sem passar pelo "Salvar" do item.
 * Plano: docs/planos/2026-12-16-materiais-em-composicoes.md.
 */
interface Props {
    code: string;
    databaseId: string | null | undefined;
    /** Por que não dá para editar (insumo do SINAPI, item novo); `null` = editável. */
    motivoSemEditar: string | null;
    notify: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const fmt = (n: number, casas = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

function resumo(d: DadosDeDesenho): string[] {
    const partes: string[] = [];
    if (d.funcao) partes.push(ROTULO_DA_FUNCAO[d.funcao]);
    if (d.espessuraPadraoMm != null) partes.push(`e ${fmt(d.espessuraPadraoMm)} mm`);
    if (d.densidadeKgM3 != null) partes.push(`ρ ${fmt(d.densidadeKgM3)} kg/m³`);
    if (d.condutividadeWmK != null) partes.push(`λ ${fmt(d.condutividadeWmK, 3)} W/m·K`);
    const corte = d.propriedades?.hachura as HachuraDaCamada | undefined;
    if (corte) partes.push(`corte: ${ROTULO_DO_PADRAO_DE_MATERIAL[corte.padrao]}`);
    const superficie = d.propriedades?.hachuraSuperficie as HachuraDaCamada | undefined;
    if (superficie) partes.push(`superfície: ${ROTULO_DO_PADRAO_DE_MATERIAL[superficie.padrao]}`);
    if (typeof d.propriedades?.opacidadePct === 'number') partes.push(`opacidade ${d.propriedades.opacidadePct} %`);
    if (d.fabricante) partes.push(d.fabricante);
    return partes;
}

export const PropriedadesDeDesenhoDoItem: React.FC<Props> = ({ code, databaseId, motivoSemEditar, notify }) => {
    const [dados, setDados] = React.useState<DadosDeDesenho | null>(null);
    const [erroDeLeitura, setErroDeLeitura] = React.useState<string | null>(null);
    const [form, setForm] = React.useState<DadosDeDesenho | null>(null);
    const [erros, setErros] = React.useState<string[]>([]);
    const [salvando, setSalvando] = React.useState(false);

    React.useEffect(() => {
        let vivo = true;
        setDados(null); setErroDeLeitura(null); setForm(null); setErros([]);
        customDatabaseService.getPropriedadesDeDesenho(code, databaseId)
            .then(json => { if (vivo) setDados(dadosDeDesenhoDoJson(json)); })
            .catch(e => { if (vivo) setErroDeLeitura(e instanceof Error ? e.message : String(e)); });
        return () => { vivo = false; };
    }, [code, databaseId]);

    const salvar = async () => {
        if (!form) return;
        const e = validarDadosDeDesenho(form);
        if (e.length) { setErros(e); return; }
        setSalvando(true);
        try {
            const json = jsonDosDadosDeDesenho(form);
            await customDatabaseService.salvarPropriedadesDeDesenho(code, databaseId, json);
            setDados(dadosDeDesenhoDoJson(json));
            setForm(null); setErros([]);
            notify('Propriedades de desenho salvas.', 'success');
        } catch (err) {
            setErros([err instanceof Error ? err.message : String(err)]);
        } finally {
            setSalvando(false);
        }
    };

    const partes = dados ? resumo(dados) : [];
    const motivoDoEditar = motivoSemEditar ?? (erroDeLeitura ? `Não foi possível ler as propriedades: ${erroDeLeitura}` : !dados ? 'Carregando…' : null);

    return (
        <div className="mb-6 rounded-[10px] border border-gray-100 p-4 space-y-3" data-testid="propriedades-de-desenho">
            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                <Palette className="w-4 h-4 text-blue-600" />
                <h4 className="text-sm font-semibold text-gray-900">Propriedades de desenho</h4>
                <span className="ml-auto inline-flex" title={motivoDoEditar ?? undefined}>
                    <ActionIconButton
                        kind="edit"
                        size="sm"
                        title={motivoDoEditar ?? 'Editar propriedades de desenho'}
                        disabled={!!motivoDoEditar || !!form}
                        onClick={() => { if (dados) { setForm({ ...dados, propriedades: { ...dados.propriedades } }); setErros([]); } }}
                        data-testid="editar-propriedades-de-desenho"
                    />
                </span>
            </div>

            {!form && (
                erroDeLeitura ? (
                    <p className="text-sm text-red-700">{erroDeLeitura}</p>
                ) : !dados ? (
                    <p className="text-sm text-gray-500">Carregando…</p>
                ) : partes.length === 0 && !dados.cor ? (
                    <p className="text-sm text-gray-500" data-testid="sem-propriedades-de-desenho">Nenhuma propriedade de desenho.</p>
                ) : (
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-gray-900" data-testid="resumo-propriedades-de-desenho">
                        {dados.cor && <span className="inline-block h-3.5 w-3.5 rounded-sm border border-slate-300" style={{ backgroundColor: dados.cor }} aria-label={`Cor ${dados.cor}`} />}
                        <span>{partes.join(' · ')}</span>
                    </p>
                )
            )}

            {form && (
                <>
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                        <CamposDeDesenhoDoMaterial valor={form} onMudar={setForm} />
                    </div>
                    {erros.length > 0 && (
                        <ul className="list-disc pl-5 text-xs text-red-700" data-testid="erros-propriedades-de-desenho">
                            {erros.map(e => <li key={e}>{e}</li>)}
                        </ul>
                    )}
                    <div className="flex items-center gap-2">
                        <button type="button" onClick={salvar} disabled={salvando} className="inline-flex h-9 items-center rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:bg-slate-300" data-testid="salvar-propriedades-de-desenho">
                            {salvando ? 'Salvando…' : 'Salvar'}
                        </button>
                        <button type="button" onClick={() => { setForm(null); setErros([]); }} className="inline-flex h-9 items-center rounded-[6px] border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">
                            Cancelar
                        </button>
                    </div>
                </>
            )}
        </div>
    );
};

export default PropriedadesDeDesenhoDoItem;
