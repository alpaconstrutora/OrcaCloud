import MoneyCentsInput from './ui/MoneyCentsInput';
import React from 'react';
import { OpuraMarketCityConfig, OpuraMarketRule, OpuraMarketListing } from '../types';
// Fonte única das regras padrão (antes havia uma cópia aqui e outra no módulo).
import { REGRAS_PADRAO as DEFAULT_RULES, limitesDaRegua, reguaComLimites, limitesValidos, type LimitesDaRegua } from '../utils/opuraMarketVocacao';
import { sugerirLimites, rotuloDaFaixa, PERCENTIS_DA_SUGESTAO, AMOSTRA_PARA_SUGERIR, type TipoComRegua } from '../utils/opuraMarketPainel';
import { useToast } from '../hooks/useToast';
import { useConfirm } from './ui/confirm';

interface CityRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (config: OpuraMarketCityConfig) => Promise<void>;
  organizationId: string;
  cityId: string;
  cityName: string;
  initialConfig: OpuraMarketCityConfig | null;
  /** Anúncios ativos da praça: base da sugestão de limites pelos dados. */
  anuncios: OpuraMarketListing[];
}

const CHAVES_DOS_LIMITES = ['ecoToMed', 'medToMedAlt', 'medAltToAlto', 'altoToLuxo'] as const;
type ChaveDoLimite = (typeof CHAVES_DOS_LIMITES)[number];
const ROTULOS_DOS_LIMITES: Record<ChaveDoLimite, string> = {
  ecoToMed: 'Econômico ➜ Médio',
  medToMedAlt: 'Médio ➜ Médio-Alto',
  medAltToAlto: 'Médio-Alto ➜ Alto Padrão',
  altoToLuxo: 'Alto Padrão ➜ Luxo',
};
const real = (v: number) => `R$ ${Math.round(v).toLocaleString('pt-BR')}`;


export const CityRulesModal: React.FC<CityRulesModalProps> = ({
  isOpen,
  onClose,
  onSave,
  organizationId,
  cityId,
  cityName,
  initialConfig,
  anuncios,
}) => {
  const { showToast } = useToast();
  const confirm = useConfirm();
  // Régua do apartamento (`rules`, com tipologias; a Vocação do terreno usa esta)
  // e régua da casa (`rulesCasa`, só faixas). Casa sem régua = null.
  const [rules, setRules] = React.useState<OpuraMarketRule[]>([]);
  const [rulesCasa, setRulesCasa] = React.useState<OpuraMarketRule[] | null>(null);
  /** A régua da casa só vai para o banco se foi mexida: nada é salvo sozinho. */
  const [casaAlterada, setCasaAlterada] = React.useState(false);
  const [tipoDaRegua, setTipoDaRegua] = React.useState<TipoComRegua>('Apartamento');
  const [selectedStandard, setSelectedStandard] = React.useState<OpuraMarketRule['standard']>('Médio');
  const [saving, setSaving] = React.useState(false);

  // Inicializa o estado quando abre o modal ou muda o config inicial
  React.useEffect(() => {
    if (isOpen) {
      if (initialConfig && initialConfig.rules && initialConfig.rules.length > 0) {
        // Clona as regras para evitar mutação direta
        setRules(JSON.parse(JSON.stringify(initialConfig.rules)));
      } else {
        setRules(JSON.parse(JSON.stringify(DEFAULT_RULES)));
      }
      setRulesCasa(initialConfig?.rulesCasa?.length ? JSON.parse(JSON.stringify(initialConfig.rulesCasa)) : null);
      setCasaAlterada(false);
    }
  }, [isOpen, initialConfig]);

  const sugestao = React.useMemo(() => (isOpen ? sugerirLimites(anuncios, tipoDaRegua) : null), [isOpen, anuncios, tipoDaRegua]);

  if (!isOpen) return null;

  const ehCasa = tipoDaRegua === 'Casa';
  // Casa ainda sem régua: os campos partem da sugestão pelos dados (ou da régua do
  // apartamento, sem dados), mas nada vale até o usuário mexer e salvar.
  const limitesDoTipo = (tipo: TipoComRegua): LimitesDaRegua =>
    tipo === 'Apartamento' ? limitesDaRegua(rules)
      : rulesCasa ? limitesDaRegua(rulesCasa)
      : (tipo === tipoDaRegua && sugestao?.limites) || limitesDaRegua(rules);
  const valores = limitesDoTipo(tipoDaRegua);
  const limits: Record<ChaveDoLimite, number> = {
    ecoToMed: valores[0], medToMedAlt: valores[1], medAltToAlto: valores[2], altoToLuxo: valores[3],
  };

  const aplicarLimites = (novos: LimitesDaRegua) => {
    if (ehCasa) {
      setRulesCasa(reguaComLimites(novos, []));
      setCasaAlterada(true);
    } else {
      setRules(prev => reguaComLimites(novos, prev));
    }
  };

  // Atualiza um limite e reconstrói as faixas contíguas da régua do tipo escolhido.
  const handleLimitChange = (limitKey: ChaveDoLimite, val: number) => {
    const novos = [...valores] as LimitesDaRegua;
    novos[CHAVES_DOS_LIMITES.indexOf(limitKey)] = val;
    aplicarLimites(novos);
  };

  // Funções para gerenciar tipologias de um padrão selecionado
  const activeRule = rules.find(r => r.standard === selectedStandard);
  const mixSum = activeRule ? activeRule.tipologias.reduce((sum, t) => sum + t.mix, 0) : 0;

  const handleUpdateTipologia = (index: number, key: 'tipo' | 'area' | 'mix', value: any) => {
    setRules(prevRules => {
      const copy = JSON.parse(JSON.stringify(prevRules)) as OpuraMarketRule[];
      const rule = copy.find(r => r.standard === selectedStandard);
      if (rule && rule.tipologias[index]) {
        if (key === 'tipo') {
          rule.tipologias[index].tipo = value;
        } else if (key === 'area') {
          rule.tipologias[index].area = Number(value);
        } else if (key === 'mix') {
          rule.tipologias[index].mix = Number(value);
        }
      }
      return copy;
    });
  };

  const handleAddTipologia = () => {
    setRules(prevRules => {
      const copy = JSON.parse(JSON.stringify(prevRules)) as OpuraMarketRule[];
      const rule = copy.find(r => r.standard === selectedStandard);
      if (rule) {
        rule.tipologias.push({ tipo: 'Nova Tipologia', area: 60, mix: 0 });
      }
      return copy;
    });
  };

  const handleRemoveTipologia = (index: number) => {
    setRules(prevRules => {
      const copy = JSON.parse(JSON.stringify(prevRules)) as OpuraMarketRule[];
      const rule = copy.find(r => r.standard === selectedStandard);
      if (rule) {
        rule.tipologias.splice(index, 1);
      }
      return copy;
    });
  };

  // Restaura regras padrão
  const handleRestoreDefaults = async () => {
    const ok = await confirm({
      title: 'Restaurar regras padrão?',
      message: ehCasa
        ? 'A régua de casa desta praça deixa de existir: o Painel do mercado não classifica casas até uma nova ser salva.'
        : 'As alterações feitas na régua de apartamento desta praça serão perdidas.',
      confirmLabel: 'Restaurar',
      variant: 'warning',
    });
    if (!ok) return;
    if (ehCasa) {
      setRulesCasa(null);
      setCasaAlterada(true);
    } else {
      setRules(JSON.parse(JSON.stringify(DEFAULT_RULES)));
    }
  };

  // Salvar
  const handleSave = async () => {
    // 1. Validações de faixas de preço/m² (as duas réguas)
    if (!limitesValidos(limitesDaRegua(rules))) {
      showToast('Na régua de apartamento, cada limite deve ser maior que o anterior, e o primeiro maior que R$ 0.', 'error');
      return;
    }
    if (casaAlterada && rulesCasa && !limitesValidos(limitesDaRegua(rulesCasa))) {
      showToast('Na régua de casa, cada limite deve ser maior que o anterior, e o primeiro maior que R$ 0.', 'error');
      return;
    }

    // 2. Validações de mix de tipologias por padrão construtivo
    for (const r of rules) {
      if (r.tipologias.length === 0) {
        showToast(`O padrão "${r.standard}" deve conter pelo menos uma tipologia cadastrada.`, 'error');
        return;
      }

      const sum = r.tipologias.reduce((s, t) => s + t.mix, 0);
      if (sum !== 100) {
        showToast(`A soma das porcentagens do Mix para o padrão "${r.standard}" deve ser exatamente igual a 100%. (Soma atual: ${sum}%)`, 'error');
        return;
      }

      for (const t of r.tipologias) {
        if (!t.tipo.trim()) {
          showToast(`As tipologias do padrão "${r.standard}" não podem ter nomes vazios.`, 'error');
          return;
        }
        if (t.area <= 0) {
          showToast(`A metragem da tipologia "${t.tipo}" no padrão "${r.standard}" deve ser maior que zero.`, 'error');
          return;
        }
        if (t.mix < 0 || t.mix > 100) {
          showToast(`A porcentagem da tipologia "${t.tipo}" no padrão "${r.standard}" deve estar entre 0% e 100%.`, 'error');
          return;
        }
      }
    }

    try {
      setSaving(true);
      await onSave({
        organizationId,
        cityId,
        rules,
        ...(casaAlterada ? { rulesCasa } : {}),
      });
      onClose();
    } catch (err: any) {
      console.error(err);
      showToast('Erro ao salvar configurações de vocação da praça: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-4xl shadow-2xl flex flex-col overflow-hidden max-h-[92vh]">
        
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
          <div>
            <h3 className="text-sm font-black">
              ⚙️ Regras de Vocação Imobiliária
            </h3>
            <p className="text-xs text-slate-400 font-semibold mt-0.5">
              Cidade: <span className="text-white font-bold">{cityName}</span>
            </p>
          </div>
          <button 
            onClick={onClose} 
            className="text-slate-400 hover:text-white transition-colors text-lg"
          >
            ✕
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          
          {/* Alerta explicativo */}
          <div className="p-4 bg-indigo-50/50 border border-indigo-100/50 rounded-2xl flex items-start gap-3 text-xs">
            <span className="text-base">💡</span>
            <div>
              <p className="font-bold text-indigo-900">Como funciona a inteligência de vocação?</p>
              <p className="text-indigo-700/80 leading-relaxed mt-0.5">
                Defina os limites de R$/m² que separam cada padrão construtivo na praça de <strong>{cityName}</strong>, um para apartamento e outro para casa.
                A Vocação do terreno usa a régua de apartamento e as tipologias para calcular o VGV potencial. O Painel do mercado usa as duas réguas para classificar a oferta por padrão, escolher o CUB de cada bairro e comparar o mix ofertado com as tipologias.
              </p>
            </div>
          </div>

          {/* Seção de Limites de Preço/m² */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-1.5">
              <h4 className="text-xs font-black text-slate-400">
                Limites de transição por padrão construtivo (R$/m²)
              </h4>
              {/* Uma régua por tipo: casa e apartamento têm R$/m² muito diferentes. */}
              <div role="tablist" aria-label="Régua do tipo" className="inline-flex rounded-[6px] border border-gray-300 overflow-hidden">
                {(['Apartamento', 'Casa'] as const).map(t => (
                  <button key={t} type="button" role="tab" aria-selected={tipoDaRegua === t} onClick={() => setTipoDaRegua(t)}
                    className={`px-3 h-8 text-xs font-semibold ${tipoDaRegua === t ? 'bg-indigo-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {ehCasa && !rulesCasa && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
                A régua de casa ainda não foi definida: o Painel do mercado não classifica casas por padrão. Os campos abaixo
                partem {sugestao ? 'da sugestão pelos anúncios' : 'da régua de apartamento'}; ao mexer em um deles (ou usar a sugestão) e salvar, a régua passa a valer.
              </p>
            )}

            {/* Sugestão pelos anúncios da praça: hipótese, quem decide é o usuário. */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-50/50 border border-indigo-100/50 rounded-2xl px-4 py-3 text-xs">
              {sugestao ? (
                <>
                  <p className="text-indigo-900 min-w-0">
                    <span className="font-bold">Sugestão pelos {sugestao.n} anúncios de {tipoDaRegua.toLowerCase()} da praça: </span>
                    <span className="tabular-nums">{sugestao.limites.map(real).join(' · ')}</span>
                    <span className="block text-indigo-700/80 mt-0.5">
                      São os percentis {PERCENTIS_DA_SUGESTAO.map(p => `P${Math.round(p * 100)}`).join(', ')} do R$/m²: um quarto da oferta fica em Econômico, um quarto em Médio, um quarto em Médio-Alto, 15% em Alto Padrão e 10% em Luxo.
                    </span>
                  </p>
                  <button type="button" onClick={() => aplicarLimites(sugestao.limites)}
                    className="shrink-0 px-3 h-8 rounded-[6px] border border-indigo-200 bg-white text-indigo-700 font-semibold hover:bg-indigo-50">
                    Usar sugestão
                  </button>
                </>
              ) : (
                <p className="text-indigo-900">
                  Sugestão pelos dados indisponível: a praça precisa de {AMOSTRA_PARA_SUGERIR} anúncios de {tipoDaRegua.toLowerCase()} com R$/m².
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-slate-50 p-4 rounded-2xl">
              {CHAVES_DOS_LIMITES.map(chave => (
                <div key={chave}>
                  <label htmlFor={`limite-${chave}`} className="block text-xs font-semibold text-slate-500 mb-1">
                    {ROTULOS_DOS_LIMITES[chave]}
                  </label>
                  <div className="relative rounded-xl shadow-sm">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                      <span className="text-slate-400 text-xs">R$</span>
                    </div>
                    <MoneyCentsInput
                      id={`limite-${chave}`}
                      value={limits[chave]}
                      onChange={(v) => handleLimitChange(chave, v === '' ? 0 : Number(v))}
                      className="block w-full pl-8 pr-3 h-9 bg-white border border-gray-300 rounded-[6px] text-form-input font-semibold text-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 enabled:hover:border-gray-400"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Abas e Mix de Tipologias (só apartamento: a régua da casa não sugere tipologia) */}
          {!ehCasa && (
          <div className="space-y-4">
            <h4 className="text-xs font-black text-slate-400 border-b border-slate-100 pb-1.5">
              Personalização do Mix de Tipologias Recomendadas
            </h4>

            {/* Abas dos Padrões */}
            <div className="flex flex-wrap gap-2">
              {rules.map((r) => {
                const sum = r.tipologias.reduce((s, t) => s + t.mix, 0);
                const isOk = sum === 100;
                
                let tabBorder = 'border-slate-200';
                let tabBg = 'bg-white text-slate-600 hover:bg-slate-50';
                if (selectedStandard === r.standard) {
                  tabBorder = 'border-indigo-600';
                  tabBg = 'bg-indigo-600 text-white';
                }

                // Faixa descritiva de preço
                const descPrice = rotuloDaFaixa(r);

                return (
                  <button
                    key={r.standard}
                    onClick={() => setSelectedStandard(r.standard)}
                    className={`px-4 py-2.5 rounded-2xl border text-button font-bold transition-all text-left flex items-center gap-2.5 ${tabBorder} ${tabBg}`}
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span>{r.standard}</span>
                        <span 
                          className={`w-2 h-2 rounded-full ${isOk ? 'bg-emerald-500' : 'bg-rose-500'}`}
                          title={isOk ? 'Soma do mix é 100%' : `Soma do mix incorreta (${sum}%)`}
                        />
                      </div>
                      <div className={`text-[9px] mt-0.5 ${selectedStandard === r.standard ? 'text-indigo-200' : 'text-slate-400'}`}>
                        {descPrice}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Editor de Tipologias do Padrão Selecionado */}
            {activeRule && (
              <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
                <div className="px-5 py-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between flex-wrap gap-3">
                  <div>
                    <span className="text-xs font-black uppercase text-slate-700 tracking-wider">
                      Tipologias para o Padrão {activeRule.standard}
                    </span>
                    <p className="text-xs text-slate-400 font-semibold mt-0.5">
                      Adicione as tipologias de venda e distribua a porcentagem que cada uma representa.
                    </p>
                  </div>

                  {/* Status da soma */}
                  <div className={`text-xs font-semibold flex items-center gap-1.5 ${
                    mixSum === 100 ? 'text-emerald-700' : 'text-rose-700'
                  }`}>
                    <span>{mixSum === 100 ? '✓' : '⚠️'}</span>
                    <span>Soma do Mix: {mixSum}%</span>
                  </div>
                </div>

                {/* Lista */}
                <div className="p-5 space-y-3">
                  {activeRule.tipologias.length === 0 ? (
                    <div className="text-center py-8 text-slate-400 text-xs font-semibold">
                      Nenhuma tipologia cadastrada para este padrão. Clique abaixo para adicionar.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="hidden md:grid grid-cols-12 gap-3 text-xs font-black uppercase text-slate-400 tracking-wider px-3">
                        <div className="col-span-6">Nome da Tipologia / Descrição</div>
                        <div className="col-span-3">Área Privativa (m²)</div>
                        <div className="col-span-2">Mix Recomendado (%)</div>
                        <div className="col-span-1 text-center">Ações</div>
                      </div>

                      {activeRule.tipologias.map((t, index) => (
                        <div 
                          key={index}
                          className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center p-3 border border-slate-100 rounded-xl hover:bg-slate-50/20 text-xs transition-colors"
                        >
                          {/* Nome */}
                          <div className="col-span-1 md:col-span-6">
                            <label className="block text-xs font-semibold text-slate-500 md:hidden mb-1">
                              Nome da Tipologia
                            </label>
                            <input
                              type="text"
                              value={t.tipo}
                              onChange={(e) => handleUpdateTipologia(index, 'tipo', e.target.value)}
                              className="w-full px-3 h-9 border border-gray-300 rounded-[6px] text-form-input font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white enabled:hover:border-gray-400"
                              placeholder="Ex: 2 Dorms c/ Suíte"
                            />
                          </div>

                          {/* Área */}
                          <div className="col-span-1 md:col-span-3">
                            <label className="block text-xs font-semibold text-slate-500 md:hidden mb-1">
                              Área Privativa (m²)
                            </label>
                            <div className="relative rounded-lg shadow-sm">
                              <input
                                type="number"
                                value={t.area}
                                onChange={(e) => handleUpdateTipologia(index, 'area', e.target.value)}
                                className="w-full pr-8 pl-3 h-9 border border-gray-300 rounded-[6px] text-form-input font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white enabled:hover:border-gray-400"
                                placeholder="65"
                              />
                              <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
                                <span className="text-xs text-slate-400 font-bold">m²</span>
                              </div>
                            </div>
                          </div>

                          {/* Mix */}
                          <div className="col-span-1 md:col-span-2">
                            <label className="block text-xs font-semibold text-slate-500 md:hidden mb-1">
                              Mix Recomendado (%)
                            </label>
                            <div className="relative rounded-lg shadow-sm">
                              <input
                                type="number"
                                value={t.mix}
                                onChange={(e) => handleUpdateTipologia(index, 'mix', e.target.value)}
                                className="w-full pr-6 pl-3 h-9 border border-gray-300 rounded-[6px] text-form-input font-semibold text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500 bg-white enabled:hover:border-gray-400"
                                placeholder="60"
                              />
                              <div className="absolute inset-y-0 right-0 pr-2.5 flex items-center pointer-events-none">
                                <span className="text-xs text-slate-400 font-bold">%</span>
                              </div>
                            </div>
                          </div>

                          {/* Ações */}
                          <div className="col-span-1 md:col-span-1 text-center mt-2 md:mt-0">
                            <button
                              onClick={() => handleRemoveTipologia(index)}
                              className="text-rose-500 hover:text-rose-600 font-black text-xs uppercase tracking-wider py-1.5 px-3 md:p-1 md:hover:bg-rose-50 rounded-lg transition-colors border border-rose-100 md:border-0"
                            >
                              Remover
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Botão de Adicionar */}
                  <div className="pt-2 border-t border-slate-100 flex justify-end">
                    <button
                      onClick={handleAddTipologia}
                      className="px-4 py-2 border border-slate-200 hover:bg-slate-50 text-indigo-600 rounded-xl text-button font-black uppercase tracking-wider transition-all"
                    >
                      ➕ Adicionar Tipologia
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
          )}

        </div>

        {/* Footer */}
        <div className="p-6 border-t border-slate-100 bg-slate-50/50 flex flex-wrap gap-3 items-center justify-between">
          <button
            onClick={handleRestoreDefaults}
            className="px-4 py-2.5 border border-slate-200 hover:bg-slate-100 text-slate-600 rounded-xl text-button font-black uppercase tracking-wider transition-all"
            disabled={saving}
          >
            🔄 Restaurar Padrões
          </button>
          
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="px-6 py-2.5 border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-xl text-button font-black uppercase tracking-wider transition-all"
              disabled={saving}
            >
              Cancelar
            </button>
            <button
              onClick={handleSave}
              className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-button font-black uppercase tracking-wider transition-all shadow-md active:scale-98 flex items-center gap-2"
              disabled={saving}
            >
              {saving ? 'Salvando...' : '💾 Salvar Regras da Praça'}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
