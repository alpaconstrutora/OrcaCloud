import React from 'react';
import { Building2, Loader2 } from 'lucide-react';
import Espelho3D from '../espelho3d/Espelho3D';
import ChamarCorretor from './ChamarCorretor';
import FachadaQueAcende from '../paginaDeVenda/FachadaQueAcende';
import { espelhoPublicoService, type EspelhoPublico as DadosDoEspelhoPublico } from '../../services/espelhoPublicoService';
import { PALETA_DO_CORRETOR } from '../../utils/espelhoDoEstoque';
import { montarEspelhoPublico, resumoDoComprador } from '../../utils/espelhoPublico';
import { paginaDeVendaPublica } from '../../utils/paginaDeVenda/fachadaQueAcende';

/**
 * A PÁGINA DO COMPRADOR: `/espelho/<token>`, sem login (E2 de docs/planos/2026-12-02-espelho-publico-do-comprador.md).
 *
 * O link é do corretor, por empreendimento. Mostra o prédio em 3D colorido pela situação (Disponível, Reservada,
 * Vendida) — antes dele, a página de venda (F2 de docs/planos/2026-12-15-pagina-de-venda.md), se publicada —, a ficha com preço de tabela e a condição do Plano de vendas, planta, vista e decorado, e o "Chamar corretor"
 * (E3: vira lead do corretor dono do link). Sem WebGL, o próprio `Espelho3D` mostra a lista por andar.
 */

type Estado =
    | { fase: 'carregando' }
    | { fase: 'invalido' }
    | { fase: 'erro' }
    | { fase: 'pronto'; dados: DadosDoEspelhoPublico };

export const EspelhoPublico: React.FC<{ token: string }> = ({ token }) => {
    const [estado, setEstado] = React.useState<Estado>({ fase: 'carregando' });

    React.useEffect(() => {
        let vivo = true;
        setEstado({ fase: 'carregando' });
        espelhoPublicoService.ler(token)
            .then((dados) => { if (vivo) setEstado(dados ? { fase: 'pronto', dados } : { fase: 'invalido' }); })
            .catch((e) => { console.error('[EspelhoPublico]', e); if (vivo) setEstado({ fase: 'erro' }); });
        return () => { vivo = false; };
    }, [token]);

    const dados = estado.fase === 'pronto' ? estado.dados : null;
    const espelho = React.useMemo(() => (dados ? montarEspelhoPublico(dados) : null), [dados]);
    const paginaDeVenda = React.useMemo(() => (dados ? paginaDeVendaPublica(dados.pagina_de_venda) : null), [dados]);

    React.useEffect(() => {
        if (dados) document.title = `${dados.empreendimento.nome} · Espelho de vendas`;
    }, [dados]);

    if (estado.fase === 'carregando') {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center" role="status">
                <Loader2 className="w-6 h-6 animate-spin text-gray-400" aria-hidden="true" />
                <span className="sr-only">Carregando o empreendimento…</span>
            </div>
        );
    }
    if (estado.fase !== 'pronto' || !dados || !espelho) {
        return (
            <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
                <div className="max-w-sm text-center bg-white rounded-[10px] border border-gray-100 shadow-sm p-6" role="alert">
                    <Building2 className="w-8 h-8 text-gray-400 mx-auto" aria-hidden="true" />
                    <p className="mt-3 text-base font-semibold text-gray-900">
                        {estado.fase === 'invalido' ? 'Este link não está mais ativo' : 'Não foi possível abrir o empreendimento'}
                    </p>
                    <p className="mt-1 text-sm text-gray-600">
                        {estado.fase === 'invalido'
                            ? 'Peça um novo link ao seu corretor.'
                            : 'Confira a sua conexão e tente de novo em alguns instantes.'}
                    </p>
                </div>
            </div>
        );
    }

    const { empreendimento, corretor } = dados;
    const semTorre = espelho.cena.prismas.every((p) => !p.unitId);

    return (
        <div className="min-h-screen bg-gray-50">
            <header className="bg-white border-b border-gray-100">
                <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-3">
                    {empreendimento.logo_url && (
                        <img src={empreendimento.logo_url} alt="" className="w-10 h-10 rounded-[6px] object-contain border border-gray-100 bg-white shrink-0" />
                    )}
                    <div className="min-w-0">
                        <h1 className="text-lg font-semibold text-gray-900 truncate">{empreendimento.nome}</h1>
                        {empreendimento.incorporadora && <p className="text-[13px] text-gray-500 truncate">{empreendimento.incorporadora}</p>}
                    </div>
                </div>
            </header>

            {paginaDeVenda && (
                <FachadaQueAcende pagina={paginaDeVenda.pagina} unidades={paginaDeVenda.unidades} plantas={paginaDeVenda.plantas}
                    nomeDoEmpreendimento={empreendimento.nome} />
            )}

            <main className="max-w-5xl mx-auto px-4 py-4 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <p className="text-sm font-semibold text-gray-900" data-testid="espelho-publico-resumo">{resumoDoComprador(espelho.cena)}</p>
                    {corretor.nome && (
                        <p className="text-[13px] text-gray-600" data-testid="espelho-publico-corretor">
                            Seu corretor: {corretor.nome}{corretor.creci ? ` · CRECI ${corretor.creci}` : ''}
                        </p>
                    )}
                </div>

                {semTorre ? (
                    <p className="bg-white rounded-[10px] border border-gray-100 shadow-sm p-4 min-h-[160px] flex items-center justify-center text-sm text-gray-600 text-center">
                        As unidades deste empreendimento ainda não têm andar cadastrado, então não há como desenhar o prédio. Fale com o seu corretor.
                    </p>
                ) : (
                    <Espelho3D
                        cena={espelho.cena}
                        dados={espelho.dados}
                        paleta={PALETA_DO_CORRETOR}
                        mostrarPreco
                        textoSemPreco="Consulte o corretor"
                        acoesDaFicha={(prisma) => (
                            <ChamarCorretor
                                key={prisma.unitId ?? prisma.chave}
                                token={token}
                                corretor={corretor}
                                empreendimento={empreendimento.nome}
                                propertyId={prisma.unitId}
                                unidade={prisma.rotulo ?? null}
                            />
                        )}
                    />
                )}

                <p className="text-xs text-gray-500">
                    Imagens ilustrativas. Preços e condições de tabela, sujeitos a alteração sem aviso; confirme com o seu corretor.
                </p>
            </main>
        </div>
    );
};

export default EspelhoPublico;
