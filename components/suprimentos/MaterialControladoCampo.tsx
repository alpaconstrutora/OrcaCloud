import React from 'react';
import CreatableCombobox from '../ui/CreatableCombobox';

/**
 * Campo "Material controlado" do item do pedido (Qualidade SiAC fase 3a) — seletor pesquisável
 * (`CreatableCombobox` sem `onCreate`, guia §7.1.3: aproveita um registro que já existe, não
 * cadastra). Usado na edição de item que já existia: o modal de item do formulário do pedido e a
 * edição em linha da tabela "Itens do pedido" do detalhe ("uma operação, um lugar").
 *
 * - SGQ sem materiais controlados → o campo NÃO aparece (nem desligado). Exceção: item que já tem
 *   marca — o campo aparece para mostrar e deixar desmarcar.
 * - Carregando / erro → desligado, com o motivo (botão desligado sempre diz por quê).
 * - Marca de material fora da lista (arquivado, SGQ que o usuário não lê) aparece com um rótulo
 *   genérico em vez de sumir.
 */

const ROTULO_FORA_DA_LISTA = 'Material controlado do sistema da qualidade';

/**
 * O que o campo precisa da lista. `MateriaisControlados` (pedido) serve, e a conferência do
 * recebimento passa os `materiais_do_sgq` que o `recebimento_abrir` devolve.
 */
export interface ListaDeMateriais {
    materiais: ReadonlyArray<{ id: string; nome: string; codigos: string[] }>;
    carregando: boolean;
    erro: string | null;
}

/** O campo aparece? Só com material no SGQ, com erro a mostrar, ou com marca a mostrar. */
export function campoMaterialVisivel(lista: ListaDeMateriais, valor: string | null): boolean {
    return lista.materiais.length > 0 || lista.erro !== null || valor !== null;
}

/** Nome do material marcado, para o `title` do selo. */
export function nomeDoMaterial(lista: ListaDeMateriais, id: string): string {
    return lista.materiais.find(m => m.id === id)?.nome ?? ROTULO_FORA_DA_LISTA;
}

interface CampoProps {
    lista: ListaDeMateriais;
    /** O que o campo mostra: a marca decidida ou, sem decisão, a sugestão. */
    valor: string | null;
    /** `valor` veio da sugestão (ninguém confirmou ainda). */
    sugerido: boolean;
    onChange: (id: string | null) => void;
    id?: string;
    /** Com rótulo, desenha `<label>` acima (formulário); sem, só o `aria-label` (célula de tabela). */
    rotuloClassName?: string;
    className?: string;
    inputClassName?: string;
}

export const MaterialControladoCampo: React.FC<CampoProps> = ({
    lista, valor, sugerido, onChange, id, rotuloClassName, className, inputClassName,
}) => {
    const idBase = React.useId();
    const idDoCampo = id ?? `${idBase}-material`;
    const opcoes = React.useMemo(() => {
        const base = lista.materiais.map(m => ({
            id: m.id,
            name: m.nome,
            hint: m.codigos.length > 0 ? `códigos: ${m.codigos.join(', ')}` : undefined,
        }));
        if (valor !== null && !base.some(o => o.id === valor)) base.unshift({ id: valor, name: ROTULO_FORA_DA_LISTA, hint: undefined });
        return base;
    }, [lista.materiais, valor]);

    const nomeDoValor = valor === null ? '' : (opcoes.find(o => o.id === valor)?.name ?? ROTULO_FORA_DA_LISTA);
    const [texto, setTexto] = React.useState(nomeDoValor);
    // Digitar desvincula (`onChange(null)`): a volta do `valor` nulo não pode apagar o que está
    // sendo digitado. Qualquer outra mudança do valor (sugestão nova, outro item) reescreve o texto.
    const digitando = React.useRef(false);
    React.useEffect(() => {
        if (digitando.current) { digitando.current = false; return; }
        setTexto(nomeDoValor);
    }, [nomeDoValor]);

    if (!campoMaterialVisivel(lista, valor)) return null;

    const motivoDesligado = lista.carregando
        ? 'Carregando os materiais controlados…'
        : lista.erro ? `Não foi possível carregar os materiais controlados: ${lista.erro}` : undefined;

    return (
        <div className={className}>
            {rotuloClassName && <label htmlFor={idDoCampo} className={rotuloClassName}>Material controlado</label>}
            <CreatableCombobox
                id={idDoCampo}
                ariaLabel="Material controlado"
                value={texto}
                selectedId={valor}
                options={opcoes}
                onSelect={o => { setTexto(o.name); onChange(o.id); }}
                onTextChange={t => {
                    setTexto(t);
                    if (valor !== null) { digitando.current = true; onChange(null); }
                }}
                getHint={o => o.hint}
                placeholder="Não é material controlado"
                disabled={motivoDesligado !== undefined}
                disabledReason={motivoDesligado}
                avisoSemVinculo="Nenhum material escolhido — o item não fica marcado como controlado."
                {...(inputClassName ? { inputClassName } : {})}
            />
            {sugerido && valor !== null && (
                <p className="mt-1 text-xs font-medium text-blue-700">Sugerido pelo código ou por recebimentos anteriores — confirme ao salvar o item</p>
            )}
            {motivoDesligado && !lista.carregando && (
                <p className="mt-1 text-xs text-gray-500">{motivoDesligado}</p>
            )}
        </div>
    );
};

/** Selo "controlado" ao lado da descrição do item (§8: texto colorido, sem pílula). */
export const SeloControlado: React.FC<{ nome: string }> = ({ nome }) => (
    <span className="ml-2 text-sm font-normal text-emerald-700 whitespace-nowrap" title={`Material controlado: ${nome}`}>controlado</span>
);

export default MaterialControladoCampo;
