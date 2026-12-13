# Guia Unificado de UI/UX — Telas com Tabela (OrçaCloud / ÒPURA)

> **Este documento funde e substitui:**
> - `docs/ui_ux_standard_guide.md` (as 21 seções detalhadas + os dois checklists)
> - `UI UX tabela.md` (o método de auditoria, a anatomia top-to-bottom, os
>   padrões `tabsSlot`/`chromeSlot`, o alerta do `px-6`+`border-r` e o
>   checklist de fechamento)
>
> Os dois tratavam do **mesmo assunto** (tela de lista/tabela) com sobreposição
> grande. Aqui a estrutura numerada (§1–§21) vem do guia maior, e o que era
> exclusivo do `UI UX tabela.md` está injetado na seção correspondente — sem
> duplicar. Onde os dois divergiam sobre a **fonte da verdade**, esta versão
> reconcilia (ver abaixo).
>
> ✅ **Adotado como guia oficial em 2026-07-26.** Os dois arquivos antigos foram
> removidos do repo e as referências em `CLAUDE.md` (REGRA OBRIGATÓRIA #1) e em
> `scripts/check-ui-standard.sh` apontam para cá — justamente para não recriar o
> problema de "duas fontes da verdade" que esta fusão resolve. As menções aos
> nomes antigos daqui para baixo são históricas (de onde cada trecho veio), não
> arquivos que ainda existem.

---

## FONTE DA VERDADE (reconciliada)

Referência canônica hoje: **`components/BankReconciliation.tsx`, aba Extrato
Bancário** — a composição de título → abas → KPIs → botões de escopo → toolbar
acoplada à tabela é o melhor resultado que o app produziu (padrão adotado em
2026-07-16, ordem abas/KPIs corrigida em 2026-08-02), e é o alvo que telas
novas devem copiar. Complementam como
referência de **escala compacta madura**: `components/ClientList.tsx` (já
nasceu compacta), `components/SupplierList.tsx` (F4/F5: régua desaninhada,
resize, Shift+clique, sticky header) e `components/SupplyChainOrderList.tsx`
(estrutura geral de KPI/tabela/toolbar/ações).

> Este guia contém snippets reais copiados dos componentes de referência. Ao
> aplicar o padrão numa tela, **copie os snippets e adapte apenas os dados**
> (nomes de colunas, labels, ícones). Não interprete — cole.
> ⚠️ Onde um snippet ainda mostrar a escala de radius grande (`rounded-[2.5rem]`,
> `rounded-[1.25rem]`, `py-4`) — seções 4–9, mantidas como origem histórica da
> estrutura — **use a versão compacta equivalente do §16**, não o radius
> literal. O §16 manda sobre radius/altura; as seções 4–9 mandam sobre
> estrutura/tipografia/conteúdo.

---

## COMO AUDITAR (ler antes de começar)

Esta seção existe porque aplicações reais deste guia falharam por **método de
auditoria errado**, não por falta de informação. Os erros já cometidos:

1. **Auditar o arquivo em vez da tela.** Comparar nomes de classe dentro do
   `.tsx` não detecta o que salta aos olhos no navegador. Abrir a tela de
   referência (Extrato) e a tela alvo lado a lado — **print é o veredito, não
   o texto do código**. O que passou batido numa auditoria de Contas a Pagar
   (2026-07-19) foi a ausência total de separador vertical entre colunas
   (§6/§7): invisível no diff, gritante na tela.

2. **Racionalizar divergência como exceção.** "É o padrão consolidado do app",
   "a tela irmã também faz assim" **não são justificativas** — o alvo é este
   guia, não um módulo irmão que diverge igual. Se a divergência for
   intencional, documentar aqui; senão, corrigir.

3. **Auditar um arquivo quando o padrão é de módulo.** A barra de abas costuma
   morar no componente **pai**, não na tela (ver §19.3).

4. **Auditar arquivo por arquivo quando a tela é composta (pai+filho).** No
   caso `FiscalModule` (2026-07-19, quando a ordem vigente ainda era
   `título → KPIs → abas`), cada arquivo lido isoladamente estava certo, e a
   árvore composta saiu errada: `FiscalModule` (pai: título+abas+botões) e
   `FiscalDocuments` (filho: KPIs+tabela) passavam limpo cada um por si; só
   compondo os dois dava para notar que abas+botões apareciam *antes* do KPI
   do filho — inversão da ordem que valia então. (Com a ordem atual,
   §19.3/`tabsSlot`, abas antes de KPIs é o correto — mas o risco de auditar
   arquivo isolado em tela composta continua o mesmo.) **Título e abas
   raramente bastam de uma auditoria de arquivo único quando a tela é
   composta — sempre desenhar (ou pedir print) da árvore final.** Ver §19.4.

**Sempre rodar antes de reportar concluído:**

```bash
bash scripts/check-ui-standard.sh components/SuaTela.tsx
npx tsc --noEmit -p .   # build quebra com QUALQUER erro TS
```

O script pega violações mecânicas (radius proibido, pílula de status, busca sem
`usePersistedState`, `font-bold`/`font-black`/`font-mono` dentro de `<td>`,
`confirm()` nativo). **Passar no script não substitui a comparação visual** —
ele não vê ordem de blocos nem espaçamento. Se não deu para verificar
visualmente, **dizer isso** em vez de afirmar que está aplicado.

---

## ANATOMIA DA TELA (de cima para baixo)

```
1. Título (h1 + subtítulo)
2. Toolbar de abas          (só se a tela tiver abas — ver §19; costumam vir do PAI)
3. KPI cards                (os KPIs refletem a aba ativa — por isso vêm DEPOIS das abas)
4. Toolbar de botões        (só se a tela tiver controles de escopo / ação primária — §5.3)
5. Tabela com toolbar de busca acoplada (busca + filtro avançado + filtros rápidos + colunas)
```

Espaçamento vertical (ver §20.1): **24px do título até as abas**, depois
**12px** (`mb-3`) entre cada barra de cromo (abas → KPIs → botões → toolbar da
tabela).

⚠️ **A ordem não é sugestão.** O caso mais comum de quebra é a barra de abas
aparecer *antes* do título, porque o módulo pai a desenha no topo. É violação
da anatomia mesmo que cada bloco isolado esteja estilizado certo — ver §19.3
(`tabsSlot`) e §19.4 (`chromeSlot`).

> ⚠️ Ordem invertida até 02/08/2026 (KPIs antes de abas). Corrigido porque os
> KPIs mostram números da aba ativa — exibi-los antes da barra que decide qual
> aba está ativa inverte a leitura (o dado aparece antes do controle que o
> define). Referência: `BankReconciliation.tsx`.

---

## CHECKLIST DE APLICAÇÃO

Ao aplicar o padrão numa nova tela, marque cada item:

- [ ] **IMPORTS** — `ColumnConfig`, `useTableColumns`, `ColumnConfigButton`, `SortableHeader`, `usePersistedState` de `./ui/TableUtils`
- [ ] **Cabeçalho de tela (§20)** — `space-y-6` no container raiz, `<h1>` + `<p mt-1.5>` direto (sem card/hero), grid de KPI logo em seguida
- [ ] **COLUMNS const** — array `ColumnConfig[]` definido fora do componente
- [ ] **State** — `usePersistedState` para search/filtros, `useTableColumns` para colunas
- [ ] **KPI Cards** — usar o componente `components/ui/KpiCard.tsx` (não reimplementar à mão)
- [ ] **Toolbar** — search + filtros (escolha única → `FilterPopover`, §5.4) + `ColumnConfigButton` + botões grid/lista
- [ ] **`<thead>`** — `SortableHeader` em cada coluna (exceto a de ações)
- [ ] **Redimensionamento de colunas (§6.1), se usado** — `<table>` com largura explícita (soma das colunas), NUNCA `w-full`/100%; `<col />` espaçador **antes** de "Ações" (§6.1.1); botão de auto-ajuste na régua (§6.1.2)
- [ ] **`<tbody>` TDs** — classes de fonte corretas por tipo de dado; `py-2.5` em toda `<td>` (§7.2); `px-6` + `border-r border-gray-100 last:border-r-0` em toda célula
- [ ] **Campos editáveis inline (select/dropdown/LazySelect dentro de TD)** — MESMA tipografia do TD (`text-sm font-normal`), nunca `text-xs`/`font-bold`/`uppercase`
- [ ] **StatusBadge** — `text-sm font-normal` + cor de texto. ❌ sem pílula, fundo ou uppercase
- [ ] **Coluna de Ações** — sempre visível, botão "Ver Detalhes" em texto azul + ícones secundários (`<ActionIconButton>`)
- [ ] **Loading State** — spinner centralizado, `text-center py-12`
- [ ] **Empty State** — ícone grande + título + subtítulo
- [ ] **Toast de Notificação** — fixo `bottom-6 right-6`, verde=sucesso/vermelho=erro
- [ ] **Modal de Confirmação** — usar `useConfirm()` de `./ui/confirm` (nunca `window.confirm()`/`confirm()` nativo)
- [ ] **Atualização de estado após criar/editar/excluir (§22)** — atualizar o array local em vez de recarregar a tabela inteira; se a edição substitui a lista por página cheia, preservar `scrollTop` ao voltar
- [ ] **Salvar não fecha a edição (§25)** — se o formulário é multi-aba/edição longa, salvar grava e permanece aberto (só criar fecha); dirty-tracking + `useConfirm()` na saída com pendência
- [ ] **Drawer (§26)** — painel lateral vem do `Sheet` (já flutua, com respiro nos 4 lados e `rounded-[10px]`); painel feito à mão precisa das 3 peças da §26
- [ ] **Identificador técnico só-leitura (§27)** — uid/hash/código exibido como rótulo curto + `title` com o valor inteiro + `<ActionIconButton>` de copiar; nunca `<input readOnly>`, nunca o valor de 36 caracteres cru na tela
- [ ] **Valor de campo (§32)** — valor sempre escuro (`text-gray-900`), inclusive automático/só-leitura; cinza-claro só no `placeholder:`
- [ ] **`dark:` só por classe (§33)** — sem `dark:` em código novo; conferir a tela com o sistema em modo escuro (tem de ficar igual à do modo claro)
- [ ] **Fundo do campo (§37)** — campo editável `bg-white border border-gray-300 enabled:hover:border-gray-400`; cinza (`bg-gray-50`) só no campo desabilitado/só-leitura; nunca `bg-gray-50`/`bg-slate-50` nem `border-gray-200`/`border-slate-200` em campo editável
- [ ] **Malha do formulário (§30)** — rótulo→campo `space-y-1.5`, campos `gap-x-6 gap-y-4`, seção `space-y-4` com título `pb-3`, seções `space-y-8` no card; campo curto (data/select/valor) nunca em coluna única; sem `pb-10` morto
- [ ] **Cartão de recibo (§34)** — se a lista também aparece como papel: `CartaoRecibo` como alternativa à tabela (alternador persistido, padrão `'list'`), uma busca só para os dois modos
- [ ] **Animação de entrada (§35)** — modal `animate-in fade-in zoom-in-95 duration-200`, toast `slide-in-from-bottom-4`, menu `slide-in-from-top-2`; nunca `zoom-in` sem número nem classe inventada; nada em laço fora de "carregando"
- [ ] **Gráficos (§28)** — card `ChartCard` (título §21 + subtítulo com a base do dado), grade hairline sólida, marcas finas com ponta arredondada, rótulo direto só na ponta em cor de TEXTO, legenda HTML quando há 2+ séries, paleta validada, estado vazio próprio, `—`/vazio em vez de zero quando não medido

---

## CHECKLIST DE AUDITORIA COMPLETA

> Este checklist é **diferente** do `CHECKLIST DE APLICAÇÃO` acima. Aquele é
> pra quando você está construindo/corrigindo uma tela. Este é pra quando o
> pedido é um **levantamento** — "liste o que está e o que não está
> implementado", "audite 100% do padrão", "confere se bate com o guia" — e a
> resposta precisa ser confiável o suficiente pra não precisar ser refeita.
>
> **Origem:** em 2026-07-09, uma auditoria de `ClientList.tsx` pediu "liste
> 100% do padrão" e foi respondida por amostragem, pulando §6.1 e §17 inteiras.
> Quando perguntado "auditou 100%?", só o §17 foi corrigido — e mesmo assim a
> resposta declarou "18/18 seções auditadas". Uma auditoria "completa" que na
> verdade é parcial é pior que nenhuma, porque é reportada com confiança de que
> é definitiva.

**Regra mecânica:** toda seção numerada deste documento entra na saída para o
usuário, **uma por uma, sem pular nenhuma**, com veredito + evidência
(`arquivo:linha`) — inclusive as que estão OK, inclusive as que "obviamente não
se aplicam" (a razão de não se aplicar também é evidência, e tem que ser
específica da tela: "é opcional" não basta; "esta tela tem só 4 colunas e
nenhuma com dado longo, então redimensionamento não agrega" basta).

- [ ] §1 Imports obrigatórios
- [ ] §2 Columns — definição das colunas
- [ ] §3 State — filtros persistidos e colunas (+ §3.1 busca de seletor em drawer é transitória)
- [ ] §4 KPI Cards (+ §4.1 `sub` opcional, §4.2 quebra de simetria, §4.3 uppercase por `size`, §4.4 variante divisor/tendência, §4.5 `destaque` em painel analítico, §4.5.1 painel com faixas "Hoje" × "Período", §4.5.2 tendência/série/sólido só com dado medido)
- [ ] §5 Toolbar (+ §5.1 desaninhada, §5.2 acoplada à tabela, §5.3 toolbar de botões — qual das três e por quê; §5.4 filtro rápido de escolha única em popover, não pílulas soltas acima da tabela; §5.5 filtro avançado: campo com valores conhecidos traz `options` e `getValue` = o que a célula mostra)
- [ ] §6 Tabela — container e `<thead>`
- [ ] §6.1 Redimensionamento de colunas — decisão explícita
- [ ] §6.1.1 Coluna espaçadora ANTES de "Ações" (nas 3 listas: colgroup/thead/tbody)
- [ ] §6.1.2 Botão de auto-ajuste ao conteúdo (`autoFit`) — presente se a tela redimensiona
- [ ] §6.2 `<thead>` sentence case (❌ se ainda uppercase)
- [ ] §6.3 Toda coluna de valor único é ordenável — exceções documentadas
- [ ] §6.4 Sem dropdown de ordenação fora do `<thead>`
- [ ] §6.5 Cabeçalho fixo (sticky) — decisão explícita
- [ ] §6.6 `px-6` + separador vertical (`border-r`) em toda célula e todo cabeçalho
- [ ] §6.9 Se a tabela vive dentro de `Sheet`/`Modal` — `px-3`/`px-4` em vez de `px-6`
- [ ] §6.10 Tabela nova usa `StandardTable` (ou justifica hand-rolled)
- [ ] §6.11 Cabeçalho de tabela com fundo branco
- [ ] §6.12 Se a tela agrupa linhas: controle, linha de grupo com contagem+total, seleção sobre as linhas na tela
- [ ] §6.13 Se a linha abre um detalhe embaixo numa tabela que rola na horizontal: bloco interno `sticky left-6`
- [ ] §7 Tabela — `<tbody>` e TDs (tipografia por tipo de dado)
- [ ] §7.1 Campos editáveis inline dentro de TD
- [ ] §7.1.2 Se o formulário escolhe marca/modelo (catálogo criável): usa `BrandModelPicker`/`CreatableCombobox` com a org do registro, não `<select>` nem texto livre
- [ ] §7.1.3 Se o formulário aproveita um colaborador do RH: `CreatableCombobox` sem `onCreate`, opção indisponível desligada com o motivo (`getDisabledReason`), aviso sem vínculo próprio do formulário
- [ ] §7.2 Altura da linha — `py-2.5` em toda `<td>`
- [ ] §7.3 Planilha densa de itens (exceção — exige os 3 critérios)
- [ ] §8 Status Badge
- [ ] §8.1 Rótulo de diagrama (exceção — exige os 3 critérios)
- [ ] §9 Coluna de Ações (+ §9.1 ação dominante via clique na linha, §9.2 `<ActionIconButton>`)
- [ ] §10 Barra de ações em lote (+ §10.1 Shift+clique) — decisão explícita
- [ ] §11 Loading State
- [ ] §12 Empty State
- [ ] §13 Toast de notificação
- [ ] §14 Modal de confirmação (`useConfirm()`, nunca nativo)
- [ ] §15 Responsividade
- [ ] §16 Escala de radius — compacta é o padrão único
- [ ] §17 Botão primário — variante compacta é a única válida
- [ ] §18 Não duplicar contexto já visível no shell
- [ ] §19 Navegação de módulos (+ §19.1 abas canônicas, §19.1.1 hierarquia: nível 2 sublinhado, escopo neutro, resumo depois do escopo, §19.2 árvore lateral, §19.3 `tabsSlot`, §19.4 `chromeSlot`)
- [ ] §20 Cabeçalho de tela (título + subtítulo + KPIs)
- [ ] §20.1 Ritmo de espaçamento do cromo (24px → KPIs, 12px depois)
- [ ] §20.2 Gutter do container — a raiz da tela NÃO declara `px-*`/`pt-*`; full-bleed usa `-mx-4 md:-mx-6`
- [ ] §20.2.1 Se a tela é casca própria fora do `<Layout>` (portal público/token, standalone) — repete `p-4 md:p-6` à mão, não herda
- [ ] §21 Rótulo de campo e título de modal
- [ ] §22 Atualizar estado local em vez de recarregar a tabela inteira (criar/editar/excluir) + preservar scroll ao voltar de edição em página cheia
- [ ] §23 Migalha de pão — decisão explícita (usa `ui/Breadcrumb.tsx` com 3+ níveis internos, ou "Voltar" com 1 salto, ou nada por §18)
- [ ] §24 Portais externos (investidor/fornecedor) — a tela auditada está dentro ou fora do escopo da exceção? (fora = §4/§6.2/§8/§17 valem inteiras)
- [ ] §25 Salvar não fecha a edição — se é formulário multi-aba/edição longa: editar permanece aberto ao salvar (só criar fecha), dirty-tracking presente, guarda de saída via `useConfirm()`
- [ ] §26 Geometria do drawer — se a tela abre painel lateral: usa `Sheet` (herda o painel solto) ou, se é painel à mão, tem respiro + raio + deslocamento de saída somando o respiro
- [ ] §28 Gráficos — se a tela tem gráfico: cromo, marcas, rótulo, legenda, paleta e estado vazio conferidos item a item (mapa de calor 5×5: §28.8, `MatrizCalor`)
- [ ] §29 Barra de progresso segmentada — se a tela mostra proporção/percentual em barra: usa `SegmentedProgress` (percentual em texto + quadradinhos), não barra contínua à mão
- [ ] §30 Malha do formulário — se a tela tem formulário: rótulo 6px / campo 16px / seção 32px / card 24px; seções do mesmo formulário no mesmo card; campos curtos em grade
- [ ] §31 Diagrama de processo (canvas) — se a tela desenha um fluxo de nós: fundo pontilhado por `style`, cartão-nó, linha 2px com seta por costura, rótulo de aresta em chip `rounded-[6px]` sem caixa alta, caixa de grupo tracejada, controles de zoom; drawers/modais FORA da camada com `transform`
- [ ] §32 Valor de campo — nenhum `<input>`/`<textarea>` com o valor em cinza-claro (automático/só-leitura incluído)
- [ ] §33 `dark:` só por classe — a tela fica IDÊNTICA com o sistema em modo escuro e em modo claro; não escrever `dark:` em código novo (a variante é por classe e nada liga a classe)
- [ ] §34 Cartão de recibo — se a tela mostra comprovantes como papel: `CartaoRecibo`, só como alternativa à tabela, busca única nos dois modos
- [ ] §35 Animação de entrada — se a tela tem modal/toast/menu/aba que entra: classes do vocabulário da §35 (`zoom-in-95`, nunca `zoom-in` puro), duração 200–300 ms em código novo, nada em laço fora de "carregando"
- [ ] §36 Fila de exceções em lista — se a tela é fila de itens heterogêneos (não lista de registros): linha de grupo, separador por gravidade, quadro de cartões e árvore de pessoas conferidos item a item
- [ ] §37 Fundo do campo — todo campo editável (input/select/textarea/gatilho de seletor) em `bg-white border-gray-300`; cinza só no não editável

**Critério de "auditoria completa" cumprido:** todas as linhas acima aparecem
na resposta final com veredito. Não é permitido dizer "X% do padrão auditado"
ou "conforme" antes dessa lista existir por escrito, nem reaproveitar veredito
de uma auditoria anterior na mesma conversa sem revisitar o item.

---

## 1. IMPORTS OBRIGATÓRIOS

```tsx
// TableUtils — SEMPRE importar estes para qualquer tela com tabela
import { ColumnConfig, useTableColumns, ColumnConfigButton, SortableHeader, usePersistedState } from './ui/TableUtils';
import Button from './ui/Button'; // para Modal de Confirmação
```

---

## 2. COLUMNS — Definição das Colunas

Definir **fora** do componente, no topo do arquivo:

```tsx
const COLUMNS: ColumnConfig[] = [
    { key: 'number',    label: 'Número',      sortable: true  },
    { key: 'obra',      label: 'Obra',        sortable: true  },
    { key: 'orcamento', label: 'Orçamento',   sortable: true  },
    { key: 'supplier',  label: 'Fornecedor',  sortable: true  },
    { key: 'status',    label: 'Status',      sortable: true  },
    { key: 'date',      label: 'Data',        sortable: true  },
    { key: 'value',     label: 'Valor Total', sortable: true  },
    { key: 'actions',   label: 'Ações',       sortable: false },
];
```

> ⚠️ A coluna `actions` DEVE ter `sortable: false` e key `'actions'`.

---

## 3. STATE — Filtros Persistidos e Colunas

```tsx
// usePersistedState: filtros sobrevivem a navegação e reload (salvo no localStorage)
const [searchTerm, setSearchTerm] = usePersistedState<string>('nomeTela:search', '');
const [viewMode, setViewMode]     = usePersistedState<'grid' | 'list'>('nomeTela:viewMode', 'list');
const tableColumns = useTableColumns(COLUMNS, 'nomeTelaColumns'); // chave única por tela
```

> ✅ Usar `usePersistedState` para `searchTerm` e `viewMode` — nunca `React.useState` simples para esses.

### 3.1 Exceção — busca dentro de um seletor (drawer de escolha) é transitória

O §3 governa **filtro de tela**: a lista que o usuário opera. A busca dentro de
um **seletor de campo de formulário** — `SupplierSelect.tsx`, `ClientSelect.tsx`
(drawer que abre ao clicar no campo, com busca + tabela, e fecha ao escolher)
— é `React.useState` e **zera ao fechar**, de propósito: se persistisse, o
seletor reabriria já filtrado por uma busca antiga e esconderia registros sem
nenhum aviso — e "cliente não aparece na lista" viraria chamado de suporte.

**Critério (os dois, juntos):** o estado vive dentro de um `Sheet`/`Modal` de
escolha que fecha ao selecionar, **e** o que ele filtra não é a lista da tela.
Falhou um → §3 se aplica inteiro.

> ℹ️ `scripts/check-ui-standard.sh` **continua acusando** o `useState` nesses
> arquivos (o checador é textual). A saída correta é apontar para esta seção,
> não silenciar o check nem trocar por `usePersistedState`.

### 3.2 Exceção — contexto do registro aberto já é gravado no próprio registro

Registrado em 2026-10-17 (Orçamento Analítico, `BudgetEditor.tsx`). Estado,
Encargos, Referência e Base do orçamento parecem filtros de busca (o checador
os acusa pelo nome `search*`), mas são **configuração do orçamento aberto**:
nascem de `settings` e cada troca chama `onUpdateSettings`, que grava no próprio
orçamento. Eles já "sobrevivem a navegação/reload" — no banco, por orçamento. Em
`usePersistedState` (localStorage, por navegador) o valor do orçamento A
vazaria para o orçamento B ao abri-lo.

**Critério (os dois, juntos):** o valor inicial vem do registro aberto **e** a
troca é gravada no registro. Falhou um → §3 se aplica.

> ℹ️ O checador também acusa estado que não é filtro (`searchResults`,
> `selectedSearchItems`, `isSearching`) só pelo prefixo do nome. Mesma saída:
> apontar para esta seção, não renomear nem silenciar.

---

## 4. KPI CARDS (Dashboards)

**Não reimplemente este card à mão.** Existe um componente canônico —
`components/ui/KpiCard.tsx` — que já aplica exatamente o snippet abaixo,
incluindo as 14 cores de paleta. Toda tela nova (ou corrigida) deve importar e
usar `<KpiCard>`, não copiar o JSX.

```tsx
import { KpiCard } from './ui/KpiCard';

<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
  <KpiCard
    label="Label do KPI"
    value={valor}
    sub="Dica de apoio"            // opcional — ver §4.1
    icon={<IconName className="w-4 h-4" />}
    color="blue" // blue | emerald | green | amber | red | purple | gray | violet | orange | indigo | rose | teal | cyan | sky
  />
</div>
```

- Grade simétrica `grid-cols-1 md:grid-cols-2 lg:grid-cols-4` quando os KPIs têm
  o mesmo peso, com `gap-3`. **Cada KPI com sua própria cor semântica**, nunca
  monocromático — a cor pinta a bolha do ícone E o valor.
- Label em **sentence case, sem caixa alta** (desde 13/11/2026). Era `uppercase
  tracking-wide`; o card ficou para trás quando o app tirou a caixa alta de rótulos
  e títulos (PR #348, 11/11/2026) e passou a ser o único rótulo gritando na tela —
  apontado na Análise de Contratos de Serviço. A troca foi no componente: vale para
  todo `KpiCard` do app.
- O desenho é o do Calendário Financeiro (`FinancialCalendar.tsx`), propagado
  para o app inteiro em 12/09/2026: compacto, sem sombra, sem hover.

Snippet de referência (o que `KpiCard.tsx` renderiza — só para entender, não copiar):

```tsx
<div className="bg-white rounded-xl border border-gray-200 px-4 py-3 flex items-center gap-3">
  <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
    <IconName className="w-4 h-4 text-blue-600" />
  </div>
  <div className="min-w-0">
    <p className="text-xs text-gray-500 font-medium">Label do KPI</p>
    <p className="text-sm font-bold text-blue-700 truncate">{valor}</p>
    <p className="text-xs text-gray-500 truncate">Dica de apoio</p>
  </div>
</div>
```

> ℹ️ **Legenda (`sub`) em `text-xs text-gray-500` desde 26/10/2026.** Era
> `text-[11px] text-gray-400`: 2,6:1 sobre branco, abaixo dos 4,5:1 do WCAG AA —
> medido na crítica de Locações › Análise, onde a legenda é justamente a base do
> número ("12 de 35 unidades"). A troca foi no componente, então vale para todo
> `KpiCard` do app.

> ❌ Nunca reimplementar o card manualmente numa tela nova — foi assim que o
> valor de um KPI apareceu com `font-normal` em vez de `font-bold` em
> `ProjectFinancialManager.tsx`. Use o componente.
> ✅ **O valor e a legenda QUEBRAM, nunca cortam (04/12/2026).** Eram `truncate`: num tablet, com
> quatro cartões lado a lado, Contas a Pagar mostrava "R$ 2.122.3…" — o número era justamente o
> que sumia, e no toque não há `title` para recuperá-lo. O componente usa `break-words` no valor
> (quebra no espaço primeiro: "R$" / "2.122.362,98") e `[text-wrap:pretty]` na legenda. Vale para
> todo `KpiCard`; não reponha `truncate` numa tela. Teste: `__tests__/components/KpiCardValorNaoCorta.test.tsx`.
> ℹ️ **Cartão com `onClick` é `<button>` desde 15/11/2026** (era `<div onClick>` sem papel nem foco — o
> teclado não chegava nele). Passe `title` dizendo para onde ele leva. Sem `onClick`, segue `<div>`.

### 4.1 `sub` é opcional — omita quando for redundante

O prop `sub` existe para dar contexto que o `label` sozinho não dá (ex:
"Confirmados" com sub "Baseado em 12 pedidos concluídos"). Se ele só repete o
que `label`/`value` já dizem (label "Total de Fornecedores", sub "Cadastrados
na organização"), **omita**. Menos uma linha por card reduz a altura do bloco
de KPIs sem perder informação.

### 4.2 Quebra de simetria — quando um KPI é "o principal"

Quando um dos KPIs é o total do qual os outros são a decomposição (Total →
PJ/PF/Categorias, ou Total → Pendente/Aprovado/Rejeitado), não renderize todos
com largura e destaque iguais. Use `size="lg"` + `className="col-span-2"` no
principal e `size="sm"` nos demais:

```tsx
<div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
  <KpiCard shadow={false} size="lg" className="col-span-2" label="Total de Fornecedores" value={total} icon={<Truck className="w-4 h-4" />} color="blue" />
  <KpiCard shadow={false} size="sm" label="Pessoa Jurídica" value={pj} icon={<Building2 className="w-4 h-4" />} color="indigo" />
  <KpiCard shadow={false} size="sm" label="Pessoa Física" value={pf} icon={<Users className="w-4 h-4" />} color="purple" />
  <KpiCard shadow={false} size="sm" label="Categorias" value={categorias} icon={<Tag className="w-4 h-4" />} color="amber" />
</div>
```

> ℹ️ `size` aceita `'sm' | 'md' | 'lg'` (default `'md'`). Só `lg` muda algo:
> o valor sobe um degrau (`text-base` em vez de `text-sm`). `shadow` é
> ignorado — o desenho não tem sombra; ambos existem por compatibilidade.
> ℹ️ Ícone sempre `w-4 h-4` (16px) — o componente normaliza o tamanho.
> ℹ️ Se todos os KPIs têm o mesmo nível de importância, mantenha a grade
> simétrica da §4 — a quebra de simetria é para quando a hierarquia existe de
> fato.

### 4.3 `sm`/`lg` também tiram o `uppercase` do label — escopo por `size`

> ℹ️ **Histórico desde 13/11/2026:** nenhum tamanho tem mais caixa alta no
> label — ver §4. O que segue valendo desta seção é o espaçamento vertical.

Nos tamanhos `sm`/`lg`, o label sai de `uppercase tracking-wider` para sentence
case (o `md`, usado no resto do sistema, mantém uppercase). O componente decide
isso sozinho por `size`. Além disso, o espaçamento vertical usa `leading-none`
+ `mb-1.5` fixo em vez do `line-height` padrão do navegador — é essa folga de
`line-height` que normalmente infla a altura "vazia" abaixo do número.

### 4.4 Variante — divisor pontilhado + indicador de tendência (histórico; a tendência foi implementada na §4.5.2)

> ℹ️ **11/11/2026:** o indicador de tendência saiu do papel no `destaque` — ver
> **§4.5.2** (`tendencia`, `serie`, `solido`). O divisor pontilhado continua não
> implementado. O texto abaixo fica como registro de onde a ideia veio.

Inspirado num dashboard externo (FlowAI): separa o valor grande da legenda com
uma linha pontilhada fina, e troca o `sub` neutro por um indicador de tendência
colorido (↑ verde / ↓ vermelho) + texto. **Ainda não implementado** em
`KpiCard.tsx` — registrado aqui como variante proposta.

```tsx
{/* Estrutura de referência — NÃO é o KpiCard.tsx atual, é proposta de evolução */}
<div className="bg-white p-5 rounded-[1.5rem] shadow-sm border border-gray-100">
  <div className="flex items-center gap-2 mb-3">
    <div className="p-1.5 bg-gray-50 rounded-full"><IconName className="w-4 h-4 text-gray-500" /></div>
    <p className="text-sm text-gray-500 font-medium">Total Runs</p>
  </div>
  <p className="text-3xl font-bold text-gray-900">12,847</p>
  <div className="border-t border-dashed border-gray-200 my-3" />
  <div className="flex items-center gap-1.5">
    <TrendingUp className="w-3.5 h-3.5 text-emerald-500" /> {/* TrendingDown + text-red-500 quando negativo */}
    <p className="text-xs text-gray-400 font-medium">+12% from last week</p>
  </div>
</div>
```

- **Vale considerar importar:** o divisor pontilhado (reforça hierarquia
  valor↔legenda) e o ícone de tendência colorido.
- **Não copiar:** ícone genérico igual em todos os cards e ausência de cor por
  métrica (monocromático) — o sistema de `color` por KPI (§4) já é padrão
  validado.
- Enquanto não for implementado no componente, **não** reproduzir manualmente
  numa tela — isso reintroduziria o problema que o componente único resolve.
  Primeiro atualizar `KpiCard.tsx` (ex: prop `trend?: { value: string;
  direction: 'up' | 'down' }` e `divider?: boolean`), depois usar em telas novas.

### 4.5 Indicador principal de painel analítico — `destaque` (exceção à cor por KPI)

**Criado em 26/10/2026 (Comercial › Gestão de Locações › Análise), por decisão
do usuário** na crítica de design da aba (*"Variante nova no guia"*). Plano:
`docs/planos/2026-10-26-locacoes-analise-critica.md`.

O §4 manda "cada KPI com sua própria cor semântica, nunca monocromático" — e em
tela de LISTAGEM isso continua valendo. Num **painel analítico** (a tela existe
para ler números, não para operar uma lista) a crítica mediu o efeito contrário:
oito cards de mesmo peso, cada um numa cor fixa que não dizia estado
("Vencem em 30 dias: 0" saía vermelho). Quando algo é de fato alarmante, não se
destaca. Aqui a cor passa a significar **estado**, e só aparece por limiar.

```tsx
<KpiCard destaque label="Vencido há mais de 90 dias" icon={<AlertCircle />}
  value={moneyBRL(vencido90)}
  sub={`${percent1(taxa)} do lançado`}                       // a BASE do número
  tom={vencido90 > LIMIAR.vencido90Alerta ? 'alerta' : 'neutro'}
  acao={{ label: 'Cobrar em Contas a Receber', onClick: () => irPara('contas-a-receber') }} />
```

- **3–4 por leitura**, em `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3`.
  Rótulo `text-sm font-medium text-gray-600`, valor `text-2xl font-semibold
  tabular-nums`, legenda `text-xs text-gray-500`, ícone neutro `text-gray-400`.
- **`tom`**: `neutro` (padrão, `text-gray-900`) · `atencao` (`text-amber-700`) ·
  `alerta` (`text-red-700`). Fora de `neutro` o valor ganha um ícone de alerta e
  um texto `sr-only` — a cor nunca é o único sinal.
- **Limiar com nome, num lugar só** (`LIMIAR` no topo do componente da tela),
  nunca um número solto no JSX: é hipótese de gestão, e alguém vai querer mudá-la.
- **`acao`**: link de texto azul com seta para a tela onde o número se resolve.
  Só quando há o que fazer (vencido > 0, contrato vencendo) — ação morta não aparece.
- **Faixa secundária** logo abaixo, com `KpiCard size="sm" color="gray"`: no painel
  analítico os cards de apoio também são neutros, e qualquer cor que apareça
  vem de limiar (o mesmo vale para o detalhamento recolhível).

> ❌ Não usar `destaque` em tela de listagem/CRUD (Fornecedores, Contas a Pagar…):
> lá o §4 inteiro continua valendo.
> ❌ Não pintar `tom` por gosto: sem limiar escrito, é `neutro`.
> ℹ️ Em uso: `components/rentals/RentalAnalysisOverview.tsx` (leituras Operação e
> Investimento).

### 4.5.2 Destaque com tendência, linha do mês a mês e card sólido

**Criado em 11/11/2026 (Financeiro › Dashboard financeiro, faixa "Hoje"), por decisão
do usuário** — escolheu a variante A de um protótipo inspirado num dashboard externo
("Glassy Dashboard"). Plano: `docs/planos/2026-11-10-kpi-card-tendencia-e-historico.md`.

Três props opcionais do `destaque`. Sem elas o card é o da §4.5, igual.

```tsx
const serie = serieComHoje(historico, 'vencido_receber', hoje.vencido_receber); // meses fechados + hoje
const tendencia = tendenciaDaSerie(serie, 'desce', mesAnterior, eixoBRL);       // hoje × mês anterior
const tom = tomPorLimiar(hoje.vencido_receber, LIMIAR.vencidoReceberAlerta, 'alerta');

<KpiCard destaque label="Vencido a receber" icon={<ArrowDownLeft />}
  value={moneyBRL(hoje.vencido_receber)}
  contagem={primeiraCarga ? { alvo: hoje.vencido_receber, formatar: moneyBRL } : undefined}
  sub="95 títulos · desde jun/2015"
  tom={tom}
  serie={serie}
  tendencia={tendencia}
  solido={cardSolido(tom, tendencia)}
  acao={{ label: 'Cobrar em Contas a receber', onClick: irCobrar }} />
```

- **`tendencia`** — seta + texto + base no canto do rótulo: "↑ +0,4% vs. out/26".
  A cor diz se **melhorou**, não a direção: "a pagar" caindo é verde
  (`text-emerald-700`), vencido subindo é vermelho (`text-red-700`), igual é cinza.
  Texto `sr-only` "(melhorou)"/"(piorou)": a cor nunca é o único sinal. Percentual só
  sobre base positiva; base zero ou negativa (saldo no vermelho) mostra a diferença em
  reais. Sem os dois pontos medidos, **não há selo** (nunca "0%").
- **Sem pílula, sem fundo.** O selo é texto colorido, como o status do §8. Num card de
  número, um chip com fundo compete com o próprio número.
- **`serie`** — linha de 32px sob o número, área a 12%, na cor da série principal do
  §28.4 (`#3b82f6`), ponto no último valor. Só forma: sem eixo, sem rótulo, `aria-hidden`
  (o valor exato é o número do card). **Mínimo de 6 meses** (§4.5.1); `null` = mês não
  medido, e a linha **quebra** ali (nunca vira zero). O último ponto é sempre o número
  escrito no card. Não substitui o gráfico do §28: é contexto do número, não análise.
- **`solido`** — fundo `bg-red-700`, tudo em branco. **Só existe em `tom="alerta"`**
  (fora dele a prop é ignorada) e a tela decide quando: no Dashboard financeiro é
  `cardSolido` = alerta **E** piorou pelo menos `LIMIAR.pioraRelevante` (2%) desde o fim
  do mês anterior. Regra de uso: no máximo um ou dois por faixa, e por limiar escrito,
  nunca por gosto. Sem tendência medida, não fica sólido.
- **`contagem`** — o número conta de 0 até o valor (750 ms) **só na primeira carga** da
  tela; trocar de organização ou de período depois troca direto (§28.2). Respeita
  `prefers-reduced-motion`.
- **Sem hover, sem sombra** — o §4 continua valendo. O protótipo tinha elevação no
  hover para card clicável, mas nenhum card de destaque é clicável (a ação mora no
  link `acao`), então ela não entrou.
- **Histórico vem de outra consulta, que falha sozinha:** sem ela o card mostra o
  número de hoje sem linha nem selo — o presente nunca espera pelo passado.

> ❌ Não inventar série: se o passado não pode ser reconstruído com a regra de hoje,
> o card fica sem linha. "Aguardando aprovação" não tem série porque a fila mudou de
> definição em 26/10 e 09/11/2026 — 12 meses desenhariam uma fila que nunca existiu.
> ℹ️ Em uso: `components/FinancialDashboard.tsx` (faixa "Hoje": saldo, vencido a
> receber e a pagar). Histórico: `fn_financial_dashboard_history`.

### 4.5.1 Painel com duas leituras empilhadas — "Hoje" × "Período"

**Criado em 28/10/2026 (Financeiro › Dashboard financeiro, `components/FinancialDashboard.tsx`).**
Plano: `docs/planos/2026-10-28-dashboard-financeiro-hoje-e-periodo.md`.

Quando um painel analítico responde duas perguntas que não dependem do mesmo controle
— a posição de **hoje** (vencido, saldo, o que vence) e o **resultado de um período**
escolhido —, as duas viram **faixas** empilhadas, cada uma com o seu título. Nunca uma
grade única de cartões em que metade obedece ao seletor de período e metade não: o
leitor não tem como saber quais números mudaram ao trocar o mês.

```tsx
<div className="space-y-6 pb-20">
  <div>{/* h1 + p — §20 */}</div>

  <section aria-labelledby="faixa-hoje" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 id="faixa-hoje" className="text-base font-semibold text-gray-900">
        Hoje<span className="font-normal text-gray-500"> · 28/10/2026</span>
      </h2>
      {/* link de texto para o detalhe que mora em outra tela */}
    </div>
    {/* KpiCard destaque (§4.5) + faixa de apoio size="sm" color="gray" */}
  </section>

  <section aria-labelledby="faixa-periodo" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <h2 id="faixa-periodo" className="text-base font-semibold text-gray-900">Resultado do período</h2>
      {/* seletor Mês/Trimestre/Ano (alternador do §19.1, h-7 dentro de bg-gray-50 p-1)
          + ‹ rótulo › em h-9 rounded-[6px] */}
    </div>
    {/* KPIs de apoio + ChartCard (§28) */}
  </section>
</div>
```

- **Título de faixa = `<h2>` `text-base font-semibold text-gray-900`**, fora de card. Não é o
  `SecaoTitulo` (§30): aquele separa seções DENTRO de um card de formulário, com borda e
  legenda em cinza. A hierarquia fica `h1` (tela) → `h2` (faixa) → `h3` (título do `ChartCard`).
- **O seletor de período mora na linha do `<h2>` da faixa que ele recorta**, à direita — não
  numa barra §5.3 acima de tudo. Assim fica claro, sem legenda, que ele não mexe na faixa "Hoje".
- Ritmo do §20.1: 24px entre faixas (a pergunta muda), 12px dentro da faixa.
- Cada faixa carrega e falha **sozinha**: trocar o período não apaga "Hoje"; uma consulta
  que falha mostra **uma** mensagem com "Tentar de novo" na faixa, não uma por gráfico.
- Ao trocar de organização ou de período, a faixa volta ao esqueleto — nunca mostra os
  números do recorte anterior enquanto o novo carrega.
- Mês que ainda não começou não entra em série de "realizado" (seria um zero afirmado sobre
  o que não aconteceu — §28.5).
- Gráfico mensal dentro da faixa do período: **no mínimo 6 meses** (um mês sozinho é uma
  coluna, não uma tendência); os meses do período em cor cheia e os anteriores com
  `fillOpacity` 0,35, com uma frase dizendo isso. Rótulo direto na ponta nos meses do
  período e, fora dele, só em coluna visível (≥ 3% do máximo) — valor de coluna visível nunca
  só no tooltip (§28.3). Em Mês/Trimestre, os valores dos meses do período vão por extenso abaixo do
  gráfico ("out/26 · recebido R$ 0 · pago R$ 300"): movimento pequeno some na escala de um
  mês grande, e é justamente ele que a faixa pergunta.
- Ranking de "maiores credores": registro **sem** fornecedor não é credor — sai do ranking e
  aparece como linha própria, com valor, quantidade e a ação de corrigir o cadastro.
- Subtítulo da tela em `text-gray-500`, não o `text-gray-400` do snippet do §20: 2,6:1 fica
  abaixo do AA que o PRODUCT.md exige (a mesma troca já feita no `KpiCard` e no §28.5).

### 4.6 KPI numa faixa de ferramentas — `size="xs"` (21/11/2026)

**Onde:** Engenharia › Orçamento Analítico, slot `direita` do ribbon (§19.5). Pedido
*"engenharia > orçamentos: implemente menu e botões como foi implementado em incorporação >
planta inteligente"*; o usuário escolheu os KPIs **no ribbon** em vez da linha do título
(§20.4), para devolver a altura à tabela.

```tsx
<KpiCard size="xs" label="Preço Final" value="R$ 125,00" icon={<Banknote />} color="emerald" />
```

- Uma linha só, `h-9` (a altura dos botões da fileira das abas): borda `rounded-[6px]`,
  ícone colorido **sem bolha**, rótulo `text-xs text-gray-500`, valor `text-sm font-bold` na
  cor do KPI. Continua sendo o `KpiCard` — não reimplementar à mão.
- O `sub` não cabe na linha: vai para `sr-only`. Aviso que precisa ser visto (BDI zerado)
  usa `color="amber"` + ícone de alerta, com o motivo no `title`.
- ❌ Não é para grade de KPIs de tela de lista — lá vale o §4/§20.

---

## 5. TOOLBAR (Barra de Pesquisa e Controles)

Copiar integralmente e substituir apenas os filtros específicos:

```tsx
<div className="bg-white p-5 rounded-[2.5rem] border border-gray-100 shadow-sm flex flex-col md:flex-row gap-4 items-center">

  {/* Search Input */}
  <div className="flex-1 relative w-full">
    <Search className="absolute left-5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
    <input
      type="text"
      placeholder="Buscar por número ou fornecedor..."
      value={searchTerm}
      onChange={(e) => setSearchTerm(e.target.value)}
      className="w-full pl-12 pr-6 py-4 bg-gray-50 border border-transparent rounded-[1.5rem] text-sm font-medium focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
    />
  </div>

  {/* Filtros Rápidos (Toggle) + Botão Refresh */}
  <div className="flex items-center gap-2">
    <button
      onClick={() => setFiltroAtivo(f => f === 'ativo' ? 'all' : 'ativo')}
      className={`flex items-center gap-2 px-4 py-4 rounded-[1.25rem] transition-all active:scale-95 shadow-sm text-sm font-semibold uppercase tracking-wider whitespace-nowrap ${
        filtroAtivo === 'ativo' ? 'bg-amber-500 text-white' : 'bg-amber-50 text-amber-600 hover:bg-amber-500 hover:text-white'
      }`}
    >
      <IconFiltro className="w-4 h-4" />
      Label Filtro
    </button>
    <button onClick={loadData} className="p-4 bg-blue-50 text-blue-600 rounded-[1.25rem] hover:bg-blue-600 hover:text-white transition-all active:scale-95 shadow-sm">
      <Filter className="w-4 h-4" />
    </button>
  </div>

  {/* Agrupador ViewMode + ColumnConfig */}
  <div className="flex bg-white p-1.5 rounded-2xl border border-gray-100 shadow-sm gap-1.5 shrink-0">
    <ColumnConfigButton
      columns={COLUMNS.filter(c => c.key !== 'actions')}
      visibleColumns={tableColumns.visibleColumns}
      showColumnConfig={tableColumns.showColumnConfig}
      onToggleShow={() => tableColumns.setShowColumnConfig(!tableColumns.showColumnConfig)}
      onToggleColumn={tableColumns.toggleColumn}
      onReset={tableColumns.resetColumns}
    />
    <div className="w-px bg-gray-200 mx-1 my-1"></div>
    <button onClick={() => setViewMode('grid')} className={`p-2.5 rounded-xl transition-all ${viewMode === 'grid' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`} title="Visualização em Grade">
      <LayoutDashboard className="w-5 h-5" />
    </button>
    <button onClick={() => setViewMode('list')} className={`p-2.5 rounded-xl transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`} title="Visualização em Lista">
      <Table2 className="w-5 h-5" />
    </button>
  </div>
</div>
```

> ℹ️ Se a tela **não tem** modo grid/lista, omitir os dois botões de viewMode e
> deixar só o `ColumnConfigButton`.
> ✅ O botão ativo do toggle grid/lista usa só `bg-blue-600 text-white` — sem
> `shadow-lg shadow-blue-200`. A cor sólida já basta.

> ⚠️ **Este é o snippet histórico (escala grande).** Em tela nova, use a escala
> compacta do §16 — na prática isso significa preferir a variante §5.1
> (desaninhada) ou §5.2 (acoplada), ambas já compactas.

### 5.1 Variante desaninhada (sem card externo)

O snippet acima envolve a busca num card branco que por sua vez contém um
`<input>` com sua própria borda — duas molduras concêntricas. Em telas onde a
página já tem respiro (ex: logo abaixo de KPI cards), prefira a variante sem
card externo: a barra vira uma régua de controles direto sobre o fundo, mais
baixa e leve. Extraído de `components/SupplierList.tsx` (F5).

```tsx
{/* Sem card externo — controles direto sobre o fundo, todos com h-9 (36px) */}
<div className="flex flex-wrap gap-2.5 items-center">
  <div className="relative flex-[1_1_16rem] min-w-0">
    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
    <input
      type="text"
      placeholder="Buscar por nome, categoria, e-mail ou documento..."
      value={searchTerm}
      onChange={(e) => setSearchTerm(e.target.value)}
      className="w-full h-9 pl-9 pr-4 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 outline-none transition-all"
    />
  </div>

  {/* Refresh — h-9 quadrado, ícone RefreshCw (não Filter/funil, para não colidir com "Filtro avançado") */}
  <button onClick={loadData} className="h-9 w-9 flex items-center justify-center bg-blue-50 text-blue-600 rounded-[6px] hover:bg-blue-600 hover:text-white transition-all active:scale-95">
    <RefreshCw className="w-4 h-4" />
  </button>

  {/* Separador entre grupo "filtrar" e grupo "visualizar" — só nesta variante */}
  <div className="hidden md:block w-px h-6 bg-gray-200 shrink-0"></div>

  {/* ColumnConfig + Autofit + ViewMode: h-9 e radius 10px */}
  <div className="flex items-center h-9 bg-white px-1 rounded-[10px] border border-gray-100 gap-1 shrink-0">
    <ColumnConfigButton /* ...mesmas props da §5... */ />

    {/* Ajustar largura ao conteúdo — só quando a tela usa useResizableColumns (§6.1).
        Fica junto do ColumnConfigButton: os dois são "configurar as colunas".
        Ícone MoveHorizontal, neutro (não é toggle, não fica azul/ativo). */}
    <button
      onClick={() => cols.autoFit()}
      className="p-1.5 rounded-[6px] text-gray-400 hover:text-gray-600 transition-all"
      title="Ajustar largura das colunas ao conteúdo"
    >
      <MoveHorizontal className="w-4 h-4" />
    </button>

    <div className="w-px h-5 bg-gray-200 mx-0.5"></div>
    <button className={`p-1.5 rounded-[6px] transition-all ${viewMode === 'grid' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`}>
      <LayoutDashboard className="w-4 h-4" />
    </button>
    <button className={`p-1.5 rounded-[6px] transition-all ${viewMode === 'list' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-gray-600'}`}>
      <Table2 className="w-4 h-4" />
    </button>
  </div>
</div>
```

> ✅ Escolha **uma das três variantes** por tela (§5 / §5.1 / §5.2) — não misture.
> ❌ Não empilhar as duas bordas (input com borda dentro de container com borda).
> ℹ️ Esta variante usa a escala compacta (§16): `10px` em containers, `6px` em
> inputs/botões.
> ℹ️ O botão de autofit fica **dentro do bloco `viewMode === 'list'`**, junto do
> `ColumnConfigButton` — em modo grade não há coluna para ajustar. Mecânica e
> regras de uso: §6.1.

### 5.2 Variante acoplada à tabela (toolbar + conteúdo em um único card)

A toolbar e a tabela/grid abaixo dividem **um único** container —
`border`/`rounded`/`shadow`/`overflow-hidden` só no pai, e a toolbar interna
sem moldura própria. A única linha visível entre os blocos é o `border-b` da
toolbar. Extraído de `components/OpuraDocsModule.tsx` e `components/BoletoManager.tsx`.

```tsx
<div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
  <div className="p-2 border-b border-gray-100 bg-white space-y-3">
    <div className="flex flex-wrap gap-2.5 items-center">
      {/* ...busca, filtros, ColumnConfigButton, toggle grid/lista — conteúdo do §5.1... */}
    </div>
    {showFiltros && (
      <div className="bg-gray-50 border border-gray-200 rounded-[10px] p-4 space-y-4">
        {/* painel de filtros avançados */}
      </div>
    )}
  </div>

  {/* Conteúdo — SEM bg/border/rounded/shadow próprios (o card pai já supre) */}
  {loading ? (
    <div className="text-center py-12">{/* ... */}</div>
  ) : filtered.length === 0 ? (
    <div className="text-center py-12">{/* empty state */}</div>
  ) : viewMode === 'grid' ? (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4">{/* cards */}</div>
  ) : (
    <div className="overflow-auto max-h-[70vh]">
      <table className="w-full text-left border-collapse">{/* ... */}</table>
    </div>
  )}
</div>
```

> ✅ Use quando a tela quer que toolbar e tabela **leiam como um só bloco**.
> ✅ O banner de erro (`{error && (...)}`) fica **fora** do card acoplado, antes
> dele — dentro ele quebra a costura do `border-b`.
> ❌ Não deixe a tabela/empty state com sua própria `bg-white rounded-[10px]
> border shadow-sm` dentro do card acoplado — duplica a moldura.

### 5.3 Toolbar de botões (controles de escopo, separada da busca)

**Referência canônica: `components/BankReconciliation.tsx`, aba Extrato.** São
os controles que definem **qual conjunto de dados a tela está olhando** (conta,
competência, período) mais a **ação primária** (§17). Barra própria, acima da
toolbar de busca, porque muda o escopo — não o recorte.

```tsx
<div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
  <div className="flex flex-wrap items-center gap-2">
    <select className="h-9 pl-3 pr-8 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer">
      {/* ...conta, competência, período... */}
    </select>
    <input type="date" className="h-9 px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-sm font-medium" />
  </div>

  {/* Ação primária — §17, variante compacta */}
  <button className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95 shrink-0">
    <Upload className="w-[15px] h-[15px]" />
    Importar extrato
  </button>
</div>
```

> ✅ `justify-between`: escopo à esquerda, ação primária à direita. Quando a
> tela tem toolbar de botões, a ação primária mora **aqui**, não solta ao lado
> do `<h1>`.
> ✅ Todo controle em `h-9` + `rounded-[6px]`, para as três barras empilhadas
> lerem como uma escada regular.
> ❌ Não fundir escopo com busca na mesma barra ("qual conta/mês?" vs "qual
> linha?"). Se a tela não tem controles de escopo (a maioria dos CRUDs —
> Fornecedores, Clientes), ela simplesmente não tem esta barra: vai direto de
> KPIs para a toolbar de busca.
> ⚠️ **Exceção de ordem — quando um controle desta barra DEFINE o valor dos
> KPIs, a barra vem ANTES dos KPIs.** É a mesma razão que pôs as abas antes
> dos KPIs (ANATOMIA): o dado não pode aparecer antes do controle que o
> determina. Caso concreto: Engenharia › Orçamento Analítico
> (`BudgetEditor.tsx`, 2026-09-21, a pedido do usuário) — o campo BDI (%) da
> toolbar de botões é o que calcula "Preço Final" e "BDI" dos cards, então a
> ordem ali era título → toolbar de botões → KPIs → toolbar acoplada. Desde
> 2026-11-13 os KPIs foram para a linha do título (§20.4), então o cartão fica
> acima da barra que o define, sem faixa própria. Não vale
> para barra de escopo que só **recorta** (conta, competência, período): essa
> continua depois dos KPIs, como no Extrato.
> ⚠️ **Aviso persistente não vira banner acima do `<h1>`.** Um banner de
> pendência (ex.: "Memória técnica pendente", que aparecia em todo orçamento
> com item sem memória de cálculo) somado a título + KPIs + toolbar tomava
> metade da tela antes da primeira linha. Aviso que é estado normal da tela
> vira um `<ActionIconButton>` com contador na linha do título, à direita
> (`flex items-start justify-between`), com o detalhe no `title` e o clique
> abrindo o painel correspondente. Banner acima do título fica reservado a
> situação anormal que exige ação imediata (ex.: EAP perdida, no mesmo arquivo).

### 5.4 Filtro rápido de escolha única — popover na toolbar acoplada

**Referência: `components/ui/FilterPopover.tsx`**, criado em 2026-09-12 para
Pós-Obra & Garantia (`WarrantyModule.tsx`, filtro por estado do chamado).

Uma dimensão com poucas opções e **uma escolha por vez** (status, tipo,
situação) não ganha uma fileira de pílulas "Todos / A / B / C" acima da
tabela — isso é uma quarta barra de cromo que quebra o ritmo do §20.1 e some
com a largura em telas menores. Ela vira **um botão `h-9` dentro da toolbar
acoplada (§5.2)**, entre a busca e o agrupador de colunas; ao clicar, um
popover lista as opções.

```tsx
import { FilterPopover } from './ui/FilterPopover';

const STATE_FILTER_OPTIONS: { value: ClaimState | ''; label: string }[] = [
    { value: '', label: 'Todos' },
    { value: 'ABERTO', label: 'Aberto' },
    /* ... */
];

const [filterState, setFilterState] = usePersistedState<ClaimState | ''>('tela:filterState', '');

{/* dentro da toolbar acoplada, depois da busca */}
<FilterPopover<ClaimState | ''>
    label="Status"
    value={filterState}
    onChange={setFilterState}
    options={STATE_FILTER_OPTIONS}
/>
```

O que o componente já faz (não reescrever à mão):

- **Gatilho** — `h-9 px-3 rounded-[6px] border text-sm font-medium`, ícone
  `Filter` + nome da dimensão + `ChevronDown`. Neutro (`border-gray-200
  text-gray-600`) sem recorte; com recorte ativo vira `border-blue-300
  bg-blue-50 text-blue-700` **e mostra a opção escolhida** ("Status · Em
  Reparo") — o usuário sabe o que está filtrado sem abrir o popover. Mesmo
  vocabulário do botão "Filtros" de `ContasReceberManager.tsx`.
- **Painel** — `rounded-[10px] border border-gray-200 shadow-lg p-1.5`, itens
  `h-9 rounded-[6px] text-sm font-medium`, o selecionado em `bg-blue-50
  text-blue-700` + `Check`. Escolher fecha; Escape e clique fora fecham.
- **Portal + `position: fixed`** — a toolbar acoplada vive num card
  `overflow-hidden`; um `absolute` comum seria cortado na borda. Reposiciona ao
  rolar/redimensionar e encosta na borda direita da janela se não couber.
- **Semântica** — `role="menu"` / `menuitemradio` + `aria-checked`.

> ✅ Estado em `usePersistedState` (§3), como a busca.
> ✅ Primeira opção é sempre o "sem recorte" (`allValue`, default `''`).
> ❌ Não é o `AdvancedFilterPanel` (`ui/FilterUtils.tsx`): aquele é
> campo + operador + valor, com regras salvas — para recorte livre. Este é um
> `<select>` bem vestido, para **uma** dimensão com meia dúzia de valores.
> ❌ Não é o `<select>` nativo de `ContasReceberManager.tsx` (Status) — o
> nativo continua aceitável onde já está, mas tela nova usa este componente:
> gatilho legível com a escolha ativa e itens com altura/tipografia do §16.
> ⚠️ Múltipla escolha (checkbox) ainda não existe aqui — se uma tela precisar,
> estender o componente (prop `multiple`), não montar outro popover.

### 5.5 Filtro avançado — campo com conjunto conhecido de valores nunca pede digitação

**Referência: `components/ui/FilterUtils.tsx` + `components/TasksList.tsx`**, criado
em 2026-10-10 a pedido do usuário: em Minhas Tarefas, "Status · Não é · concluído"
digitado à mão não filtrava nada. *"O app sabe quais são as opções possíveis…
bastava listar os 3 para que o usuário escolhesse, sem ter que digitar e cometer
algum erro."* A causa tinha duas camadas, e as duas são regra daqui em diante:

1. **O valor comparado é o que a célula MOSTRA.** O `getValue` devolvia `t.status`
   (`open`/`done`), a tabela mostrava "Concluído" — nada do que se digitasse casava.
   O `getValue` de cada campo repete a lógica da célula (nome resolvido, rótulo do
   mapa, "Obra Própria"…), nunca o código cru.
2. **Se o app conhece os valores, o campo traz `options`:**

| O campo é… | Config | O usuário vê |
|---|---|---|
| enum pequeno (status, tipo, origem, natureza) | `type: 'select'` + `options` derivadas do mapa de rótulos da tela | lista fechada (É / Não é) |
| lookup grande (fornecedor, cliente, obra, CC, plano de contas, responsável) | `type: 'text'` + `options` da lista que a tela já carrega | **lista com busca**: clicar abre tudo, digitar recorta, escolher grava o valor exato — e Contém continua |
| sem cadastro próprio (cliente gravado como texto, etapa livre) | `type: 'text'` + `options: distinctOptions(rows, getValue)` | idem, com os valores distintos das linhas carregadas |
| texto livre (descrição, nome, documento, e-mail) | `type: 'text'` sem `options` | campo de digitação |

```tsx
// opções que dependem de dado carregado → useMemo dentro do componente, não const de módulo
const advancedFields = useMemo(() => [
  { key: 'status', label: 'Status', type: 'select', options: uniqueStatusesByName(statuses).map(s => ({ value: s.name, label: s.name })) },
  { key: 'assignee', label: 'Responsável', type: 'text', options: distinctOptions(employees, e => e.name) },
], [statuses, employees]);
```

> ✅ A comparação de texto (`is`/`is_not`/`contains`) ignora **caixa e acento**
> (`normalizarTexto`) — "concluido" casa com "Concluído".
> ✅ Opção hardcoded que copia um mapa local (`STATUS_LABELS`, `MODULE_LABEL`) é
> derivada dele (`Object.entries(...)`) — a cópia fica para trás quando o mapa
> ganha um valor (Tarefas perdeu "Ofícios" assim).
> ✅ A lista com busca sai por **portal** (`document.body`, `position: fixed`),
> pela mesma razão do §5.4; o painel ignora clique nela como "clique fora".
> ❌ Campo de valor múltiplo por linha (investidor com 2 obras numa string) fica
> `text` sem `options` — "É" falharia; precisa de casamento por item primeiro.

---

## 6. TABELA — Container e `<thead>`

```tsx
<div className="bg-white rounded-[2.5rem] shadow-sm border border-gray-100 overflow-hidden">
  <table className="w-full text-left border-collapse">

    <thead className="bg-white text-gray-700 font-semibold uppercase text-xs tracking-wider border-b border-gray-200">
      <tr>
        {/* Checkbox (só se houver ações em lote) */}
        <th className="w-10 px-4 py-2 border-r border-gray-100 text-center">
          <input type="checkbox" className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
            checked={allVisibleSelected} disabled={selectableVisible.length === 0} onChange={toggleAllVisible} />
        </th>

        {tableColumns.visibleColumns.includes('number') && (
          <SortableHeader colKey="number" label="Número"
            sortColumn={tableColumns.sortColumn} sortDirection={tableColumns.sortDirection}
            onSort={tableColumns.handleColumnSort} className="px-6 py-2 border-r border-gray-100" />
        )}
        {/* ... demais colunas seguem o mesmo padrão ... */}

        {/* Coluna de Ações — sempre a última, sem SortableHeader.
            ⚠️ precisa repetir manualmente `text-table-header font-semibold` — ver aviso abaixo. */}
        {tableColumns.visibleColumns.includes('actions') && (
          <th className="px-6 py-2 text-right text-table-header font-semibold text-gray-400 uppercase tracking-wider">Ações</th>
        )}
      </tr>
    </thead>
```

> ⚠️ **A coluna "Ações" fica menor que as outras se você esquecer o
> `text-table-header font-semibold`.** `SortableHeader` aplica `text-table-header`
> (14px, igual ao `text-sm` do corpo) em toda coluna que passa por ele — mas
> "Ações" é um `<th>` cru, então sem essa classe herda o `text-xs` (12px) do
> `<thead>` pai. Diferença de 2px quase imperceptível em CAIXA ALTA, mas visível
> em sentence case (§6.2). Cor/case acompanha a variante: `text-gray-400
> uppercase tracking-wider` no padrão, `text-gray-500` na variante sentence case.
>
> 🔴 **Causa raiz mais profunda (corrigida em `index.css`, 2026-07-10):** o
> Tailwind v4 só reconhece o namespace `--text-*` para gerar classes
> `text-{nome}`. O `@theme` declarava `--font-size-table-header` etc., então
> `text-table-header`, `text-table-body`, `text-button`, `text-form-label`,
> `text-form-input`, `text-tooltip`, `text-modal-body`, `text-card-body` e
> `text-menu` eram classes **inertes** em ~285 arquivos. Corrigido renomeando
> as 9 variáveis para `--text-*`. Se ainda parecer com tamanho errado depois
> disso, é a classe de tamanho escolhida (ex: `text-xs` onde deveria ser
> `text-sm`), caso normal de tipografia (§7).

## 6.1 REDIMENSIONAMENTO DE COLUNAS (opcional)

Use o hook `useResizableColumns` (também em `./ui/TableUtils`) — arrastar a
borda direita do cabeçalho redimensiona; duplo clique restaura. Larguras
persistidas em localStorage por tela. Extraído de `BankReconciliation.tsx`.

```tsx
import { useResizableColumns } from './ui/TableUtils';

const DEFAULT_COL_WIDTHS: Record<string, number> = { nome: 220, categoria: 140, obra: 140, data: 100, valor: 130 };
const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'minhaTelaColWidths');

// ⚠️ NÃO uses w-full/100% no <table>. A largura é a SOMA exata das colunas visíveis.
const tableTotalWidth = 40 // checkbox
  + COLUMNS.filter(c => c.key !== 'actions')
      .reduce((sum, c) => sum + (tableColumns.visibleColumns.includes(c.key) ? cols.getWidth(c.key) : 0), 0)
  + cols.getWidth('actions');

<table ref={cols.tableRef} className="text-left border-collapse" style={{ tableLayout: 'fixed', width: tableTotalWidth }}>
  <colgroup>
    <col style={{ width: '40px' }} /> {/* checkbox */}
    {COLUMNS.filter(c => c.key !== 'actions').map(c => (
      tableColumns.visibleColumns.includes(c.key) && (
        <col key={c.key} data-col-key={c.key} style={{ width: `${cols.getWidth(c.key)}px` }} />
      )
    ))}
    {tableColumns.visibleColumns.includes('actions') && <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />}
  </colgroup>
  <thead>
    <tr>
      <SortableHeader colKey="nome" label="Nome" sortColumn={...} sortDirection={...} onSort={...} className="px-6 py-2 border-r border-gray-100 overflow-hidden">
        <cols.ResizeHandle colKey="nome" />
      </SortableHeader>
    </tr>
  </thead>
```

> ✅ `table-layout: fixed` é obrigatório para o `<colgroup>` controlar a largura.
> ✅ `SortableHeader` precisa de `overflow-hidden` quando tem `ResizeHandle` filho.
> ⚠️ Ao adotar, aplique em **todas as colunas de dado** — resize parcial é
> inconsistência visível. Checkbox é a única exceção.
> ⚠️ **`<table>` NUNCA com `w-full`/`width: 100%` quando usa
> `useResizableColumns`.** Bug real em `SupplierList.tsx` (2026-07-11): com
> `table-layout: fixed` + tabela em 100%, se a soma das colunas é menor que o
> container, o navegador **redistribui o espaço sobrando** — mesmo com `width`
> em px explícito no `<col>`. Sintoma: arrastar uma borda redimensiona a vizinha
> errada. Correção: `width` explícito igual à soma exata (`tableTotalWidth`,
> recalculado a cada resize/toggle). Exige também um `<col data-col-key>` para
> **cada** `<th>`/`<td>`, na mesma ordem — um `<col>` faltando desalinha todas
> as colunas seguintes.
> ⚠️ **`minWidth: '100%'` não é a mesma coisa que `width: 100%` e é
> obrigatório** — ver §6.1.1. O que a linha acima proíbe é a tabela *ser* 100%;
> o `minWidth` só impede que ela fique **menor** que o container, e a folga vai
> inteira para o `<col />` espaçador (o único sem largura explícita), não
> redistribuída entre as colunas de dado.

#### 6.1.1 Coluna espaçadora vem ANTES de "Ações"

Quando a soma das colunas é menor que o container, a folga precisa ir para
algum lugar. Esse lugar é um `<col />` sem largura — mas a **posição** dele no
`<colgroup>` decide se a tabela fica alinhada ou não:

```tsx
// minWidth: '100%' é o que DÁ folga ao espaçador — sem ele a tabela para na soma
// exata e a folga vira faixa branca fora da tabela, à direita de "Ações".
<table ref={cols.tableRef} style={{ tableLayout: 'fixed', width: tableTotalWidth, minWidth: '100%' }}>
  <colgroup>
    {/* ...colunas de dado... */}
    <col />                                {/* espaçador: absorve a folga AQUI */}
    <col data-col-key="actions" style={{ width: `${cols.getWidth('actions')}px` }} />
  </colgroup>
```

Com o espaçador **depois** de "Ações", toda a sobra vai para a direita dela — e
como essa sobra encolhe e cresce a cada arraste, a borda de "Ações" **anda** e
desalinha da toolbar acoplada acima. Com o espaçador antes, a folga é absorvida
no meio e "Ações" fica ancorada na borda direita.

**Sem `minWidth: '100%'` o espaçador é código morto.** `width: tableTotalWidth`
é a soma exata das colunas: se ela é menor que o container, a tabela inteira para
ali e não existe folga *dentro* da tabela para o `<col />` absorver — ela aparece
como faixa branca à direita de "Ações", dentro do card. O `minWidth` estica a
tabela até o container e a folga passa a ser interna, que é o único lugar onde o
espaçador alcança.

Medido em `regulatoryMap/RegulatoryMapModule.tsx` com Playwright (viewport 1600,
sidebar 260px → 1290px úteis), colunas somando 750px:

| | tabela | espaçador | folga à direita de "Ações" |
|---|---|---|---|
| `width` só | 750px | **0px** | **540px** de branco |
| `width` + `minWidth: '100%'` | 1290px | **540px** | **0px** |

E o resize continua correto: arrastar "Cidade" +120px move só "Cidade"
(220 → 340) e é o **espaçador** que cede (540 → 420) — as vizinhas não se mexem.
É por isso que este `minWidth` não recria o bug do §6.1: lá a tabela era 100% e
*nenhuma* coluna tinha folga própria para ceder; aqui todas as colunas de dado
têm px explícito e só o espaçador é elástico. `SupplierList.tsx:552` — a tela do
bug original — usa exatamente esta combinação desde então.

> ℹ️ **Somar até o container não é obrigatório.** Numa tela de 4 colunas, esticar
> para 1290px daria 300px à coluna "Status" para escrever "Rascunho". O certo é
> dimensionar cada coluna pelo conteúdo e deixar o espaçador ficar com o resto —
> e registrar a soma alvo num comentário ao lado de `*_COL_WIDTHS`.

**Estado das ocorrências (2026-09-23).** Varredura nas 96 tabelas
`tableLayout: 'fixed'` do app: **79 têm espaçador e `minWidth: '100%'`; 17 não
têm nem um nem outro.** Zero tabelas com espaçador e sem `minWidth` — que era o
caso morto. A regra é esse par: **espaçador e `minWidth` andam juntos, ou nenhum
dos dois.** Tabela sem espaçador NÃO pode receber `minWidth` — aí não há coluna
elástica e a folga se espalha pelas colunas de dado, que é o bug do §6.1.

As 28 tabelas corrigidas na varredura (20 arquivos) mostravam faixa branca
sempre que a soma das colunas visíveis ficava abaixo do container — folga medida
de 2px (`OrganizationUsers`, soma 1288) a 540px (`RegulatoryMapModule`, soma
750). Ficaram de fora, por não terem espaçador, `OpuraAssetsModule.tsx:2232`
(rateio) e `RentalsModule.tsx:2992` (corretores).

> ⚠️ O espaçador entra nas **três** listas na mesma posição: `<col />` no
> colgroup, `<th aria-hidden="true" className="border-r border-gray-100" />` no
> thead e `<td aria-hidden="true"></td>` no tbody. Faltar em uma desalinha tudo
> daí para frente.
> ❌ **Não resolva isso com `sticky right-0` na coluna de Ações** — foi a
> primeira tentativa (2026-07-25) e não funciona: `position: sticky` só desloca
> o elemento quando ele *sairia da área visível*. Se a tabela é mais estreita
> que o container — exatamente o caso em que sobra folga — a coluna já está
> visível e o sticky vira código morto.
> ⚠️ Feche `<td aria-hidden>` com `</td>`. A tag self-closing (`<td … />`)
> quebra o parser do `check-ui-standard.sh`, que passa a tratar o resto do
> arquivo como se estivesse dentro de um `<td>` e cospe falso positivo de §7 em
> todo `font-bold` abaixo dela.

#### 6.1.2 Auto-ajuste da largura ao conteúdo (`autoFit`)

Larguras fixas em `DEFAULT_COL_WIDTHS` são chutes que não conhecem o dado real:
a mesma coluna que quebra em duas linhas numa organização sobra espaço em
outra. `cols.autoFit()` mede o conteúdo, ajusta cada coluna e distribui a folga
restante até a tabela preencher o container. Botão na régua de controles: §5.1.

```tsx
const cols = useResizableColumns(DEFAULT_COL_WIDTHS, 'minhaTelaColWidths');
cols.autoFit();                                   // padrão: 150 linhas, preenche o container
cols.autoFit({ sampleRows: 300, fill: false });   // só ajusta ao conteúdo, sem esticar
```

> ✅ **Sob comando explícito, nunca automático.** Recalcular a cada mudança de
> dado faz as colunas dançarem enquanto o usuário digita na busca — pior que a
> largura errada, porque tira a referência visual de onde cada coluna está. É a
> razão de Excel/Sheets só fazerem autofit sob gesto.
> ✅ **Não sequestre o duplo clique** no divisor: ele já significa "restaurar
> largura padrão". Autofit é botão próprio.
> ℹ️ A medição clona a tabela fora da tela com `table-layout: auto` e deixa o
> **navegador** calcular. Pega de graça o que medir texto erraria — avatar,
> ícones, célula de duas linhas, padding real — sem a tela declarar nada por
> coluna. Amostra limitada (150 linhas) porque nenhuma dessas tabelas usa
> virtualização.
> ⚠️ Colunas estruturais sem `data-col-key` mas com largura fixa (o checkbox de
> 40px de `SupplierList`) são descontadas do container — ignorá-las fazia a
> soma estourar nesses 40px e criar scroll lateral.
> ℹ️ Em uso: `ClientList.tsx`, `SupplierList.tsx`, `InvestorList.tsx`,
> `CostCenterModule.tsx` (Minha Organização › Centro de Custo, 2026-09-19).
> `BankReconciliation.tsx` usa o hook mas ainda **não** tem o botão.

#### 6.1.2 `truncate` numa célula PRECISA de `block`

Coluna de largura fixa não recorta o texto sozinha. `truncate` é
`overflow:hidden` + `text-overflow:ellipsis` + `white-space:nowrap`, e as três
**não fazem nada num elemento inline**: um `<span>` cru continua desenhando
por cima da coluna vizinha, mesmo com `table-layout: fixed` e `<col>` em px.

```tsx
// ❌ o texto atravessa a coluna ao lado
<span className="text-sm text-gray-600 truncate">{row.description}</span>

// ✅ recorta de verdade, com o texto inteiro no hover
<span className="block truncate text-sm text-gray-600" title={row.description}>
  {row.description}
</span>
```

> ✅ **Sempre com `title`.** A partir do momento em que o texto é cortado de
> verdade, o usuário perde informação — o `title` é o que a devolve.
> ⚠️ Vale para **toda** célula de texto livre: credor/cliente, descrição, obra,
> centro de custo, plano de contas. Número, valor e data não precisam.
> ⚠️ `overflow-hidden` no `<td>` **não** substitui: corta sem reticências, e o
> leitor não percebe que faltou texto.
> ℹ️ Bug real em `ContasPagarParcelas.tsx` (2026-08-23): as seis células de
> texto tinham `truncate` sem `block`. Passou despercebido enquanto as
> descrições eram curtas; apareceu quando a coluna Credor passou a receber a
> lista de colaboradores da folha ("Fulano, Beltrano, Sicrano (+2)") e a
> Descrição começou a se sobrepor à Origem no meio da tabela.
> ℹ️ Já correto em: `TributosAPagarManager.tsx`, `ClientChargesModule.tsx`,
> `DealModal.tsx`, `OpuraAssetsModule.tsx`, `SupplierList.tsx`.

### 6.2 `<thead>` sentence case (padrão único, consequência do §16)

Desde que o §16 fechou a escala compacta como padrão único, toda tela usa
`<thead>` em sentence case. O `<thead>` `uppercase text-xs tracking-wider` da §6
é o padrão **antigo**, deprecado — só aparece hoje em telas não migradas.
`SupplierList.tsx`/`ClientList.tsx` já seguem; `InvestorList.tsx` ficou pra trás
numa correção (migrou a escala mas manteve `uppercase`).

> ⚠️ **`SortableHeader` força `uppercase tracking-wider` internamente** — trocar
> só a classe do `<tr>`/`<thead>` não muda nada nas colunas ordenáveis. Use o
> prop `uppercase={false}`:
>
> ```tsx
> <SortableHeader label="Fornecedor" colKey="name" uppercase={false} ... />
> ```
>
> **Exceção — siglas ficam maiúsculas mesmo em sentence case:** `ID`, `CNPJ`,
> `CPF`, `CNO`, `INSS`, `NF-e`, `XML`. `uppercase={false}` só normaliza
> `text-transform`/`tracking` — o texto do `label` já deve estar escrito como
> quer aparecer (`label="CNPJ"` sai `CNPJ`, `label="Fornecedor"` sai
> `Fornecedor`, nunca `FORNECEDOR`).

```tsx
<tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
```

### 6.3 Toda coluna de valor único é ordenável

Se a coluna representa **um único valor comparável** (texto, número, data,
dinheiro), ela é `sortable: true`. A exceção tem que ser justificada, não
omissão.

> ✅ Exceção legítima: colunas **compostas** (ex: "Contato" = e-mail + telefone
> na mesma célula). Documente com comentário no `COLUMNS`:
> ```tsx
> // Contato = e-mail + telefone combinados — sem valor único óbvio pra ordenar.
> { key: 'contact', label: 'Contato', sortable: false },
> ```
> ❌ Não é exceção: "raramente é usada pra ordenar", "dava mais trabalho".
> ❌ **Também não é exceção:** "é tela secundária/fallback/consolidada" — foi
> essa desculpa que deixou passar `OrganizationUsers.tsx` e a tabela "Todos os
> Usuários" de `OrganizationList.tsx` sem ordenação. O critério é sobre o
> **dado**, não sobre a importância da tela.
> ℹ️ A coluna `actions` nunca é ordenável — é estrutural, não exceção.

### 6.4 Sem dropdown de ordenação fora do `<thead>`

Se toda coluna relevante já ordena pelo cabeçalho (§6.3), não crie um `<select>`
de "Ordenar por" na toolbar. Se a tela tinha um `sortBy` com fallback
(`'name-asc'`), mova para dentro do `.sort()` como default quando nenhuma coluna
estiver selecionada:

```tsx
return result.sort((a, b) => {
  if (tableColumns.sortColumn) { /* ...ordena pela coluna clicada... */ }
  return a.name.localeCompare(b.name); // default sem seleção: nome A-Z
});
```

> ❌ Não confundir com o "Filtro Rápido" da §5 — aquilo é filtro (reduz o
> conjunto), isto é ordenação (reordena o mesmo conjunto).

### 6.5 Cabeçalho fixo (sticky) em tabelas longas

Se a tabela pode crescer além da altura de tela, o container ganha rolagem
vertical própria e o `<thead>` fica fixo no topo dessa área.

```tsx
<div className="bg-white rounded-[10px] border border-gray-100 overflow-hidden">
  <div className="overflow-auto max-h-[70vh]">
    <table ref={cols.tableRef} className="text-left border-collapse" style={{ tableLayout: 'fixed', width: tableTotalWidth }}>
      <colgroup>{/* ... */}</colgroup>
      <thead>
        <tr className="sticky top-0 z-10 bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
          {/* ... */}
        </tr>
      </thead>
      <tbody>{/* ... */}</tbody>
    </table>
  </div>
</div>
```

> ✅ `sticky top-0 z-10` vai no `<tr>` do `<thead>`, com `bg-*` **opaco**
> (`bg-gray-50`), senão as linhas aparecem "por trás" ao rolar.
> ℹ️ `max-h-[70vh]` é ponto de partida — ajuste conforme KPIs/toolbar acima.

### 6.6 `px-6` + separador vertical (`border-r`) em toda célula e cabeçalho

> 🔴 **É a diferença mais visível entre uma tabela no padrão e uma fora dele, e
> a mais fácil de não enxergar lendo o diff.**
>
> - `<th>`: `px-6 py-2 border-r border-gray-100` (a última, "Ações", sem borda)
> - `<td>`: `px-6 py-2.5 border-r border-gray-100 last:border-r-0`
>
> Tabela com `px-4` e sem `border-r` **parece idêntica no código** e
> completamente diferente na tela. Conferir contra `BankReconciliation.tsx`. Em
> Contas a Pagar (2026-07-19) isso passou batido numa auditoria inteira e o
> usuário reportou "não foi aplicado nada" — com razão. Este item é o motivo
> nº 1 de "auditei o arquivo, não a tela" (ver COMO AUDITAR, erro 1).

---

### 6.7 Paginação — rodapé da tabela

Tabela que pode passar de algumas centenas de linhas tem rodapé de paginação.
Referência: `BankReconciliation.tsx`, aba Extrato.

**Regras:**

- **Nunca `.limit(N)` fixo na consulta.** O PostgREST corta em 1000 linhas por
  requisição; um `.limit()` no service vira teto silencioso e a tela some com
  dado sem avisar ninguém. Buscar o recorte inteiro paginando com `.range()`
  até a página vir incompleta; paginar depois, em memória, na renderização.
  Se paginar **no servidor**, então a contagem tem que vir de `count: 'exact'` —
  nunca do tamanho do array recebido.
- Ordenação da consulta paginada precisa de **desempate determinístico**
  (ex.: `.order('transaction_date').order('id')`). Só o campo visível empata e
  o Postgres não garante ordem estável entre páginas: linhas repetem ou somem.
- Rodapé: `flex items-center justify-between gap-4 px-6 py-3 border-t
  border-gray-100 text-sm text-gray-500`.
  - Esquerda: `"1–100 de 4.312"` + `<select>` de tamanho de página
    (50 / 100 / 200 / 500).
  - Direita: `Anterior` · `Página X de Y` · `Próxima`, botões
    `h-8 px-3 rounded-[6px] border border-gray-200 bg-white` com
    `disabled:opacity-40 disabled:cursor-not-allowed` nos extremos.
- **Tamanho da página persiste** (`usePersistedState`), **página atual não** —
  qualquer mudança de recorte (busca, filtro, período, conta) volta para a 1.
- "Selecionar todos" do `<thead>` marca **só a página visível**. Marcar linha
  que o usuário não está vendo é armadilha em ação de lote.
- Shift+clique (§10.1) recorta sobre a **lista inteira filtrada**, não sobre a
  página — passar o índice global (`pageStart + i`), não o índice da página.
- **Em `StandardTable` (§6.10) é a prop `pagination`** (opt-in, 2026-09-12):
  `pagination={{ defaultPageSize: 100 }}` liga o rodapé acima com tudo já
  embutido — corte DEPOIS da busca/ordenação internas, tamanho persistido por
  `storageKey`, página atual zerada a cada recorte, "selecionar todos" só na
  página. Sem a prop nada muda (as tabelas de RH continuam com rolagem). A
  tela precisa passar `rows` **estável** (`useMemo`): o reset de página é
  disparado pela identidade do array, e um `.filter()` inline zeraria a página
  a cada render. Em uso: `FinancialApprovalModule.tsx` (fila de aprovação,
  ~490 linhas).

### 6.8 Ícone de ordenação sempre visível, não só na coluna ativa

Toda coluna `sortable` mostra um ícone de ordenação no cabeçalho **o tempo
todo** — não só depois de clicada. Coluna inativa: `ChevronsUpDown`
(neutro, indica os dois sentidos) em `text-gray-500`, escurecendo para
`text-gray-700` no hover — `text-gray-300` some contra o `bg-gray-50` do
`<thead>` (reportado 2026-08-08); `text-gray-400` ainda era pouco perceptível
(mesmo relato, 2ª rodada). Coluna ativa: `ChevronUp`/`ChevronDown`
(direção real) em `text-blue-600`, como já era.

Automático: é comportamento do próprio `SortableHeader` (`ui/TableUtils.tsx`),
não algo que cada tela precisa montar — quem já usa o componente ganhou o
ícone sem alterar nada.

**Teclado e leitor de tela (26/10/2026).** O rótulo do `SortableHeader` é um
`<button>` (Tab chega nele, Enter/Espaço ordena, o clique sobe ao `onClick` do
`<th>`), e o `<th>` leva `aria-sort` (`ascending`/`descending`/`none`). Antes era
`<div>`: ordenar só funcionava com mouse em todas as tabelas do app. Efeito em
teste: o nome acessível do cabeçalho é "Ordenar por X" — teste que procura um
botão de filtro por `/X/` passa a achar dois; ancore no início (`/^X/`).
Trava: `__tests__/components/SortableHeaderAcessivel.test.tsx`. Existe porque, sem ele, nada no cabeçalho indica que
uma coluna que ainda não foi clicada é clicável — o cursor `pointer` sozinho
não é uma affordance visível o bastante.

### 6.9 Tabela dentro de painel lateral (`Sheet`) — `px-3`/`px-4`, não `px-6`

O `px-6` do §6.6 é medida de **tabela de página inteira**, onde a largura sobra.
Num `Sheet` (§UI_PATTERNS) a largura é o recurso escasso: um `size="2xl"` dá
~672px, e seis colunas com `px-6` gastam 288px só em respiro — sobra menos da
metade para o dado, e a tabela nasce com rolagem horizontal permanente.

Dentro de painel lateral, então:

```tsx
<Sheet open={aberto} onClose={onFechar} size="2xl">
  <SheetPanel className="px-6 py-5 space-y-5">
    <div className="overflow-x-auto rounded-[10px] border border-gray-100">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
            <th className="px-3 py-2 border-r border-gray-100">#</th>
            {/* coluna larga (texto livre): px-4 */}
            <th className="px-4 py-2">Confrontante</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          <td className="px-3 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">…</td>
        </tbody>
      </table>
    </div>
  </SheetPanel>
</Sheet>
```

> ✅ **Só o padding horizontal muda.** `py-2.5` (§7.2), `border-r border-gray-100
> last:border-r-0` (§6.6), `<thead>` em sentence case (§6.2), tipografia de
> célula e de campo editável inline (§7/§7.1) valem inteiros — a escassez é de
> largura, não de altura nem de peso de fonte.
> ✅ `px-3` como régua, `px-4` na coluna de texto livre que domina a largura.
> ✅ O `overflow-x-auto` no container é obrigatório: mesmo compacta, a tabela
> pode não caber no bottom sheet do mobile.
> ❌ Não é licença para `px-4` em tabela de página inteira. O critério é o
> container: se a tabela está dentro de `Sheet`/`Modal`, esta seção; se ocupa a
> página, §6.6.
> ℹ️ Ocorrências: `CentralObra.tsx` (drill de lançamentos, `px-4`/`px-2` — o
> precedente que já existia antes desta seção) e
> `blueprint/QuadroDeDivisas.tsx` (quadro de divisas do lote, a partir do qual
> esta seção foi escrita, em 2026-08-21).

---

### 6.10 `StandardTable` — o §5.2 + §6.1 em componente (padrão para tabela nova)

**Componente canônico: `components/ui/StandardTable.tsx`** (criado em 2026-09-10,
ao levar o botão de ajuste de colunas para as 35 tabelas de Recursos Humanos).
Copiar ~100 linhas de `colgroup` + `SortableHeader` + `ResizeHandle` + espaçador
+ toolbar à mão em cada tela é exatamente o que fez as cópias divergirem — o
mesmo motivo de `KpiCard` e `ActionIconButton` existirem. **Tabela nova nasce
com `StandardTable`**; a versão hand-rolled (`LaborEmployeeList.tsx`,
`BankReconciliation.tsx`) continua válida onde já existe.

O que ele embute (e a tela não repete): busca persistida §3 (ou escopada por
registro via `searchScope`, ou controlada via `search`/`onSearchChange` quando o
mesmo termo filtra outra visão), `ColumnConfigButton` + autofit `MoveHorizontal`
§6.1.2, largura = soma das colunas + `colgroup` + espaçador antes de "Ações"
§6.1.1, `SortableHeader` sentence case §6.2 com `ResizeHandle` e arrastar coluna,
`px-6 py-2.5 border-r` §6.6/§7.2 (`dense` → `px-3`, §6.9), cabeçalho fixo §6.5,
loading §11, empty §12, seleção em lote §10 (`selection`), linha de totais
(`renderTotals`), linha de detalhe (`renderExpanded`) e paginação §6.7
(`pagination`, opt-in).

```tsx
import StandardTable, { StandardTableColumn } from './ui/StandardTable';

const COLUMNS: StandardTableColumn[] = [                 // só colunas de DADO
  { key: 'nome',  label: 'Nome',  sortable: true, width: 240 },
  { key: 'valor', label: 'Valor', sortable: true, width: 130, align: 'right' },
];

<StandardTable<Item>
  storageKey="modulo:tela:tabela"                        // chave única (colunas, larguras, busca)
  columns={COLUMNS}
  rows={itens}                                           // já recortados pelos filtros de escopo da tela
  rowKey={i => i.id}
  searchText={i => `${i.nome} ${i.codigo}`}             // sem ele, sem busca — e diga por quê
  filters={<select className="h-9 ...">…</select>}       // selects extras da toolbar
  sortValue={(key, i) => key === 'valor' ? i.valor : i.nome}
  renderCell={(key, i) => key === 'valor'
    ? <span className="text-sm font-medium text-gray-800">{formatMoney(i.valor)}</span>
    : <span className="text-sm font-normal text-gray-700">{i.nome}</span>}
  actions={{ width: 110, render: i => <ActionIconButton kind="edit" onClick={() => editar(i)} /> }}
  empty={{ icon: <Inbox className="w-12 h-12 text-gray-300 mx-auto mb-4" />, title: 'Nenhum item' }}
/>
```

> ✅ **A tipografia da célula continua sendo da tela** (§7): `renderCell` devolve
> `text-sm font-normal text-gray-700`; `font-medium` só em valor financeiro.
> ✅ `bare` quando a tabela já vive dentro de um card do pai (o card é a moldura).
> ✅ **Total por coluna: `totaisPorColuna(key, linhas)`** (22/10/2026, RH › Encargos Sociais ›
> Encargos de INSS e Relação por Empregado). Linha `bg-gray-50 border-t-2` com UMA célula por
> coluna visível, na ordem da tela — acompanha esconder/arrastar coluna, o que o `renderTotals`
> (uma `<td colSpan>` só) não consegue. `linhas` são as que passaram pela busca: o total soma o
> que está na tela. Tipografia da célula igual à do corpo (§7): valor `font-medium`, rótulo
> "Total" `text-xs font-semibold text-gray-500`; `null` deixa a célula vazia.
> ✅ Ação primária §17: na barra §5.3/§19.1 da tela, ou em `toolbarRight` quando
> a tela não tem barra própria.
> ✅ **Desde 15/11/2026 (crítica das Áreas NBR 12721, `docs/planos/2026-11-15-areas-nbr12721-critica.md`):**
> - **`gruposDeColunas`** — cabeçalho em DOIS níveis: `[{ rotulo: 'Área privativa', colunas: ['c1','c2'] }]`.
>   O rótulo cobre as colunas visíveis e vizinhas do grupo (`colSpan`, `scope="colgroup"`); se o usuário
>   separar as colunas de um grupo, o rótulo aparece sobre cada trecho. Com dois níveis o `<thead>` inteiro
>   é que fica fixo. Uso: quadros da norma (NBR 12721), qualquer tabela que reproduz um documento com grupos.
> - **`colunaFixa`** — a 1ª coluna de dado (e a caixa de seleção) fica fixa ao rolar na horizontal: a
>   receita do §6.13.1 (border-separate, borda/sombra por `--borda-fixa`, foco nas células) dentro do componente.
> - **Seleção (§10):** toda caixa tem nome acessível (`selection.label(row)`, senão "Selecionar: " + `rowLabel`)
>   e **Shift+clique** marca o intervalo desde a última caixa clicada sem Shift (§10.1), sobre as linhas na
>   ordem da tela. Vale para TODA tabela com `selection`.
> - **Linha clicável (`onRowClick`):** o anel de foco é desenhado nas células (o Chrome não desenha no `<tr>`).
> - **`empty.acao`** — o estado vazio pode trazer o caminho para resolver (`{ rotulo, onClick }`): vazio que orienta.
> ❌ Não passe `rows` já ordenados "na mão" e depois ignore `sortValue` — a
> ordenação pelo cabeçalho é dele. Filtro de **escopo** (período, conta) fica
> fora; filtro de **recorte** (status, tipo) entra em `filters`.
> ✅ **Busca no servidor:** passe `search`/`onSearchChange` (controlada) e
> **não** passe `searchText` — o campo aparece na toolbar, o termo vai para a
> consulta, e o componente não filtra nada localmente (2026-09-17, Engenharia ›
> Composições: o modo "Palavras" do SINAPI casa palavras em qualquer ordem, coisa
> que um `includes()` local desfaria). Com `searchText`, a busca é local.
> ℹ️ Em uso: todas as tabelas de Recursos Humanos exceto as cinco hand-rolled
> anteriores a ele (`LaborEmployeeList`, `LaborAllocations`, `LaborRubrics`,
> `LaborEmployeeSalaryHistory`, `LaborValeRefeicao`) e as do Academy
> (`AcademyCatalogTab`, `AcademyAssignmentsTab`, `AcademyPanels`,
> `LaborTrainings` — hand-rolled, com resize/autofit adicionados).


### 6.11 Cabeçalho de tabela: fundo BRANCO, texto na cor das células — nunca fundo cinza

**Regra do usuário, 12/10/2026** (com print do cabeçalho do Gantt do Planejamento):
*"Nenhum header deve estar na cor cinza! cores cinzas são pessimos do ponto de vista do User
experience"*. Cinza em cabeçalho lê como "desabilitado/vazio". Plano:
`docs/planos/2026-10-12-cabecalhos-sem-cinza.md`.

⚠️ **Histórico, para não repetir:** a 1ª versão (publicada em `851ba0ee`) pintou o cabeçalho de
azul-claro, alegando que *"o app já usava essa cor em cabeçalho"*. Era falso: o `grep` que sustentava
isso contava `<tr className="hover:bg-blue-50/50">` (linha de DADO que azula ao passar o mouse);
nenhum `<thead>` era azul. O usuário perguntou onde estava o azul e decidiu: *"mesma cor do texto
ja usada nas tabelas"*. **Antes de dizer que o app "já usa" uma cor, abrir a ocorrência.**

**Fonte única: `components/ui/cabecalhoDeTabela.ts`.**

| Parte | Classe |
|---|---|
| Fundo da linha de cabeçalho | `bg-white` (sem preenchimento) |
| Linha embaixo | `border-b border-gray-200` |
| Divisória entre células | `border-r border-gray-100` |
| Rótulo | `text-gray-700 font-semibold` — o MESMO `text-gray-700` do texto das células (§7) |
| Subrótulo / ícone de ordenação em repouso | `text-gray-500` |
| Coluna ordenada / ícone de ordenação ativo | `text-blue-600` (estado, como já era) |

> ✅ `StandardTable`, `SortableHeader`, a grade do Planejamento e o cabeçalho do Gantt já
> seguem. Tela nova usa `StandardTable` (§6.10) e herda.
> ⚠️ **Os snippets antigos, de outros arquivos ou de versões anteriores deste guia, com
> `bg-gray-50`/`bg-slate-50` no `<thead>`, estão errados** — troque por `bg-white`.
> ❌ Não é cabeçalho (e segue como está): barras de resumo do Gantt, trilho de abas §19.1, barra
> de opções do ribbon.
> 🔒 **Trava:** `__tests__/cabecalhoSemCinzaGuard.test.ts` reprova cabeçalho com FUNDO cinza novo.
> O `BASELINE` do teste ficou **vazio** em 12/10/2026: os 180 arquivos / 273 linhas escritos à mão
> foram migrados (fundo branco, texto `text-gray-700`). Não adicione entrada: use `CABECALHO_TABELA`.

### 6.12 "Agrupar" — linhas em grupos recolhíveis, com contagem e total

**Referências:** `BoletoManager.tsx` (Boletos a Pagar) e `ContasReceberManager.tsx`
(Contas a Receber, 15/10/2026 — *"implemente a mesma funcionalidade agrupamentos
aplicada em financeiro > boletos a pagar"*). Origem do desenho: Minhas Tarefas
(`TasksList.tsx`). Propagado no mesmo dia para Tributos a Pagar, Cobranças, Contas
a Pagar (Parcelas e Notas) e a fila de Aprovação Financeira
(`docs/planos/2026-10-15-financeiro-agrupar-propagacao.md`). Em 17/10/2026 para Meus
Fornecedores, Meus Clientes, Gestão de Ativos (Ativos Patrimoniais, Retirada,
Manutenções), Gestão de Documentos e Ofícios (Ofícios, Recebidos, Modelos)
(`docs/planos/2026-10-17-agrupar-cadastros-ativos-documentos.md`). E em Suprimentos:
Contratos (o mesmo `SupplyChainContractList` serve Serviços/Locação/Vendas — a
escolha fica guardada por domínio), Cotações, Pedidos, Recebimento e Almoxarifado
(Saldos, Movimentos, Itens) (`docs/planos/2026-10-17-suprimentos-agrupar.md`). Em 22/10/2026 para
Recursos Humanos (Colaboradores, Ponto, Folha › Ciclos e Alocações, VR › Cálculo/Aprovados/Histórico/Feriados,
Empreiteiros › Medições, EPIs, Documentos, eSocial › Eventos e Lotes, SST › Checklists, BI › Movimentações,
Avaliação, Produtividade, Incentivos › Habitualidade, Rubricas) e Treinamentos (Registros, Atribuições,
Catálogo, Painéis, Portal) — `docs/planos/2026-10-22-rh-agrupar.md`. Ficaram de fora, de propósito, os relatórios
agregados (BI Histórico/Coortes/Desvio, Custo por Obra, Custos, eSocial Painel), as tabelas de uma linha por pessoa
sem outra categoria (Saldo de Férias, Banco de Horas, Encargos INSS, Relação por Empregado) e listas de configuração
com poucas linhas. No `StandardTable`, campo guardado que deixou de ser opção (ex.: "Organização", que só existe em
"Todas") vale como sem agrupamento.

Em 24/10/2026 para Financeiro › Conciliação Bancária › **Pendentes** (Extrato e Lançamentos, só no modo lista;
`docs/planos/2026-10-24-conciliacao-pendentes-agrupar.md`). As duas tabelas ficam lado a lado; o `AgruparControles`
nasceu numa linha própria e, desde 23/11/2026 (pedido do usuário, já com a ordem só no ícone), vai **na linha da busca**,
antes da configuração de colunas — a linha do Extrato quebra (`flex-wrap`) e a busca guarda `min-w-[14rem]`; o total
do grupo é o **saldo** (créditos − débitos), porque as listas misturam entrada e saída (`utils/pendentesGrupos.ts`).
Desde 23/11/2026 a ordem dos grupos ali é **só o ícone** (`direcaoSoIcone`): botão `h-9 w-9` que alterna
Crescente/Decrescente, com o sentido no `title` e no `aria-label` ("Ordem dos grupos: Crescente"). As demais telas
seguem com o `<select>` de texto. Na mesma data saíram da Pendentes os filtros Categoria e Cliente/credor (dos dois
lados) — os do extrato bancário seguem só na aba Extrato, e o que estiver escolhido lá não filtra a Pendentes.
Ainda em 23/11/2026 o seletor Linha/Compacto/Grade saiu de cima das tabelas (ficava solto, sobre o card de Lançamentos)
para o botão **Preferências** da barra de ações (`SlidersHorizontal`, mesmo desenho do Imovib), que abre
`reconciliation/PreferenciasPendentesSheet.tsx` — uma escolha só, gravada no navegador, valendo na hora. Sem a linha
do seletor, barra → Extrato/Lançamentos e Extrato ↔ Lançamentos respiram 12px (`space-y-3`, `gap-3`; §20.1).
Na aba **Extrato** (`docs/planos/2026-10-24-extrato-agrupar.md`) o controle vai na toolbar, logo depois do Filtro avançado, e há dois campos a mais (Plano de Contas e Status, este na ordem do fluxo). A paginação é a própria da aba: as páginas, o rodapé e o Shift+clique usam as linhas da tela sem os grupos recolhidos.

Em 24/10/2026 para Minha Organização › Centro de custo (`CostCenterModule.tsx`, `docs/planos/2026-10-24-centro-de-custo-agrupar.md`).
A tela é uma **árvore** (grupo → centro de custo): agrupar a **achata** nos centros de custo e os divide por
Centro de custo (grupo), Organização (só em "Todas"), Empreendimento ou Obra; grupo-pai sem filho não aparece
agrupado, e o expandir/recolher da árvore sai de cena (o do Agrupar faz o papel). Desde 13/11/2026 o grupo vazio
não some sem rastro: abaixo da tabela, uma linha `text-[13px] text-gray-600` diz quantos ficaram fora (com
código e nome, até 3) e um link "Ver sem agrupar" volta para a árvore — sem ela, o grupo parecia excluído aqui
e seguia no drawer de outras telas. O drawer (`CostCenterSelect`) também esconde grupo sem filho que não é escolhível.

Em 13/11/2026 para ÒPURA · Relatórios › aba **Centro de Custo** (`OpuraReports.tsx`,
`docs/planos/2026-11-13-relatorios-centro-de-custo-colunas-agrupar.md`). A árvore numa coluna só (que não ordenava)
virou lista plana com as colunas **Grupo de centro de custo** e **Centro de custo**, todas ordenáveis; a leitura por
grupo é o Agrupar com a única opção "Grupo de centro de custo", que **abre agrupado** (`agrupamento.padrao` do
`StandardTable` / 3º parâmetro do `useAgrupamento` — o campo da 1ª visita; depois vale o que o usuário escolheu).
Total do grupo = soma do realizado. Lançamento legado gravado direto no grupo aparece como "(lançado no grupo)" dentro dele.

Em 12/11/2026 para Minha Organização › Usuários › **Membros** (`OrganizationUsers.tsx`, `docs/planos/2026-11-12-usuarios-agrupar.md`).
Opções: Função (na hierarquia Proprietário → Admin → Membro → Visitante, não alfabética), Cargo (o nome que a célula mostra;
sem cargo vai para "Sem cargo") e Entrou em (mês). Só contagem, sem total (`semTotal`). Nome e e-mail ficam fora: um
grupo por pessoa não agrupa nada. Função pura em `utils/membrosGrupos.ts`. Com o topo em **"Todas as organizações"** a
mesma aba mostra outra tabela, "Todos os usuários" (`OrganizationList.tsx`, uma linha por organização × membro): ali agrupa
por Organização ou Função (a chave da organização é o id — duas com o mesmo nome não se fundem). A coluna Função dessa
tabela passou a mostrar o rótulo ("Membro"), não o código do banco (`member`), para casar com o grupo.

Em 13/11/2026 para Minha Organização › **Contas de Pagamento** (`FinancialRegistryManager.tsx` com a prop `agrupar`, só nessa aba — o Plano de Contas continua árvore por código, com o próprio expandir/recolher; `docs/planos/2026-11-13-contas-pagamento-agrupar.md`). Opções: Organização (só em "Todas"), Banco e Situação (Ativa antes de Inativa, a ordem do interruptor da coluna Ações). Só contagem (`semTotal`). Agrupar achata a árvore de códigos e o expandir/recolher da árvore sai de cena. Função pura em `utils/contasPagamentoGrupos.ts`.

Em 14/11/2026 para Engenharia › **Orçamentos** (a lista, `ProjectList.tsx`; pedido "filtro grupo + classificador do grupo + botão expandir / recolher"). Só no contexto Orçamentos e no modo lista — Obras, Planejamento e Diário usam o mesmo componente e não ganharam o controle. Opções: Status, Status Obra (na ordem do fluxo de `OBRA_STATUSES`), Pedidos ("Com pedidos" antes de "Sem pedidos", com a mesma contagem em cascata da célula; até 14/11/2026 a coluna se chamava Bloqueio, com "Bloqueado/Livre") e Tipo de Obra. Só contagem (`semTotal`). Função pura em `utils/orcamentoGrupos.ts`; a tela passa o `leitor` com o texto de cada célula.

Em 14/11/2026 para Comercial › Venda de Ativos › **Unidades do edifício** (`SalesModule.tsx`; mesmo pedido "filtro grupo + botão classificação + botão expandir / recolher"). Só com um edifício aberto e no modo lista — na visão mestre as linhas são edifícios, e grade/torres não têm linha. Opções: Bloco, Andar (ordem numérica, subsolo antes do térreo, rótulo igual à célula: "Térreo", "3º") e Status (o texto da célula — a etapa da negociação que ocupa a unidade — na ordem do fluxo: Disponível → Proposta … Concluído → rótulos do cadastro). Total do grupo = soma do Preço. Função pura em `utils/unidadeVendaGrupos.ts`; Shift+clique sobre as linhas da tela sem os grupos recolhidos.

Em 14/11/2026 para Comercial › **Condomínios** (`components/condominio/CondominiosModule.tsx`, tabela feita à mão; `docs/planos/2026-11-14-condominios-organizacao-agrupar.md`). Junto veio a coluna **Organização** = quem OPERA o condomínio (`orgDoCondominio`), visível também com uma org no topo (a lista traz os que ela opera e os que ela construiu). Opções: Organização (chave = id), Cidade e Centro de custo (combinação, `chavePorCombinacao`). Só contagem (`semTotal`). O controle vai logo depois da busca (a tela não tem Filtro avançado). Função pura em `utils/condominioGrupos.ts`.

Em 21/11/2026 para Comercial › **Empreendimentos** (`components/empreendimento/EmpreendimentoModule.tsx`, tabela feita à mão; pedido "implementar botão expandir/recolher"; `docs/planos/2026-11-21-empreendimentos-objetivo-servico-agrupar.md`). A tela tinha um Agrupar próprio (`FilterPopover` + botão de ordem A→Z) sem o recolher/expandir todos; passou às peças comuns. Opções: Tipo, Objetivo (na ordem do seletor, Serviço e Imobilizado por último), Status (ciclo de vida) e Organização (chave = id). Total do grupo = soma do VGV, só com a coluna VGV visível (`semTotal` quando oculta). O controle vai logo depois da busca. Função pura em `utils/empreendimentoGrupos.ts`; a escolha mora numa chave nova (`empreendimentoList:agrupar`), porque a antiga guardava `""` como sem grupo.

Em 25/11/2026 para Empreendimento › Torres e Unidades › seção **Unidades** (`components/empreendimento/UnitEditor.tsx`, pedido "implemente filtro Grupo + classificacao + expandir / ocultar"; `docs/planos/2026-11-25-unidades-agrupar.md`). A tabela agrupava sempre por pavimento, sem escolha; passou ao `useAgrupamento` + `AgruparControles` e **abre por Pavimento** (3º parâmetro do hook). Opções: todas as colunas menos Unidade (desde 25/11/2026, pedido "esta faltando muitas colunas no filtro grupo") — Pavimento, Elevação (pelos milímetros), áreas, Dormitórios, Banheiros, Suítes e Vagas em ordem numérica; Tipo do pavimento, Posição, Vista e Orientação na ordem do seletor; Tipologia A→Z. Na mesma data a tabela ganhou `useResizableColumns` (espaçador antes de Ações) e o botão de ajustar a largura ao conteúdo (`MoveHorizontal`). Ainda em 25/11/2026 veio o seletor de colunas ("adicione seletor de colunas"): `useTableColumns` só para a visibilidade (a ordenação segue a da tela), `ColumnConfigButton` + autofit juntos num bloco `h-9` logo depois do recolher todos (§5.1); Unidade e Ações ficam sempre. O cabeçalho do grupo e o total recalculam o `colSpan` do rótulo e do resto pelas colunas visíveis, e as áreas seguem na coluna delas. O cabeçalho do grupo é o da própria tabela, não o `LinhaDeGrupo`: traz o checkbox do grupo e a soma das áreas privativa e comum alinhadas às colunas; o andar, a elevação e o "Ordenar por número" só aparecem agrupado por Pavimento. As setas ↑↓ da ordem no pavimento ficam desligadas, com o motivo, em outro agrupamento — a vizinha na tela deixaria de ser a do pavimento. Função pura em `utils/unidadesGrupos.ts`; a escolha fica em `empreendimentoUnidades:agrupar`, a mesma para todas as torres.

Em 28/11/2026 para Empreendimento › **Espelho de Vendas** (`components/empreendimento/EspelhoVendasTab.tsx`, pedido "filtro grupo na tabela + classificação + expandir/recolher + ajuste automatico de largura de coluna"; `docs/planos/2026-11-28-espelho-vendas-agrupar.md`). A tabela não agrupava nem ordenava. Agora: `useAgrupamento` + `AgruparControles` + `LinhaDeGrupo` (abre sem grupo), com Publicar, Vendável, Torre/Pavimento (ou Quadra no Lote), Área privativa, Dormitórios, Vagas, Banheiros, Status (Empr., na ordem do ciclo) e Status (Comercial, pelo texto da coluna); total do grupo = soma do preço de tabela. "Classificação" foi lida como as duas coisas: Crescente/Decrescente dos grupos e cabeçalho clicável nas colunas de dado (asc → desc → ordem original, `aria-sort`, guardado em `espelhoVendas:ordem`). Colunas redimensionáveis (`useResizableColumns`, espaçador antes de Ações) e botão de ajustar largura na barra do Agrupar. Cabeçalho no padrão §6.11 e divisórias `divide-y gray-200` / `border-r gray-100`. Funções puras em `utils/espelhoVendasGrupos.ts`.

**Total do grupo só onde há dinheiro.** Tela de cadastro/documento (fornecedores,
clientes, documentos, ofícios, retiradas) mostra só a contagem — `LinhaDeGrupo` com
`semTotal`; no `StandardTable`, basta não passar `agrupamento.valor`. "R$ 0,00" num
grupo de fornecedores lê como dado errado.

**Exceção: total que não é dinheiro, quando a soma É o dado que a tela confere**
(07/12/2026, Planta · Ambientes: a linha da unidade mostra "3 ambientes · 45,20 m²").
Passar `agrupamento.formatarTotal` (a unidade no texto — nunca um número solto) e,
se o número sozinho não diz o que conta, `agrupamento.rotuloDaContagem`
("3 ambientes"). Sem as duas props, o padrão continua `formatMoney` e só o número.

**Fora das opções de propósito:** coluna que é relatório agregado (Custos & Rateio,
Fechamento por CC). O grupo precisa de UM valor por linha.

**Coluna com vários valores por linha** (ex.: "Empreendimento Vinculado" em Meus
Clientes — um cliente pode ter vários) ficou fora até 13/11/2026, quando o usuário
pediu ("Filtro grupo falta empreendimento"). Desde então agrupa pela **COMBINAÇÃO**
— `chavePorCombinacao` em `utils/agruparLinhas.ts`: quem tem só X cai em "X"; quem
tem X e Y cai em "X, Y" (o mesmo texto que a célula lista), em ordem alfabética para
"X, Y" e "Y, X" caírem juntos, chave pelos ids. A linha **nunca** é duplicada em
dois grupos — contagem, seleção, Shift+clique e paginação seguem contando cada
registro uma vez. Sem nenhum valor → "Sem …". Use o mesmo caminho em outra coluna
multivalorada antes de inventar outro.

**Peças compartilhadas — tela nova usa estas, não copia o markup:**

| Peça | O que faz |
|---|---|
| `utils/agruparLinhas.ts` | `agruparLinhas` (genérico), `chavePorNome`/`chavePorMes`/`chavePorRotulo`, `linhasDaTela`, `entradasDaPagina` (cabeçalhos + linhas de uma página) |
| `hooks/useAgrupamento.ts` | campo persistido, grupos recolhidos em memória, alternar/alternar todos/expandir; `onReorganizar` zera a âncora do Shift+clique |
| `components/ui/Agrupamento.tsx` | `AgruparControles` (seletor + recolher/expandir todos) e `LinhaDeGrupo` |
| `StandardTable` prop `agrupamento` | tudo acima embutido (§6.10) — a tela passa só opções, `chave`, `semRotulo`, `ordem`, `valor` |
| `DocumentsTable` props `grupos`/`gruposRecolhidos`/`onAlternarGrupo` | opt-in; a tela calcula os grupos sobre a lista ordenada. Sem elas (Portal do Parceiro, lotes) nada muda. O `index` de `onToggleRow` passa a ser a posição na lista DA TELA |

Em tabela feita à mão, o `<tbody>` itera as entradas e o corpo da linha não muda:
`{entradas.map(e => { if (e.tipo === 'grupo') return <LinhaDeGrupo …/>; const r = e.item; … })}`.
`BoletoManager.tsx` ainda tem o markup próprio (anterior às peças) — ao tocar nele, migrar.

- **Controle:** `<select>` `h-9 pl-8 rounded-[6px] text-[13px] font-medium` com ícone
  `Layers` à esquerda, primeira opção "Agrupar" (= sem grupo), na toolbar acoplada
  logo depois do Filtro avançado. Ativo vira `bg-blue-600 text-white` (é estado, como
  o toggle grade/lista) com `[&>option]:bg-white [&>option]:text-gray-900`. Ao lado,
  **sempre visível**, um botão `h-9 w-9` que recolhe/expande todos
  (`ChevronsDownUp`/`ChevronsUpDown`); sem agrupamento ele fica desligado
  (`disabled:opacity-40`) com o motivo no `title` — `MOTIVO_SEM_AGRUPAMENTO`, "Escolha um
  campo em "Agrupar"…" (pedido de 15/10/2026: até então só aparecia ao agrupar, e não
  se descobria que existia). Escolha em `usePersistedState`; grupos recolhidos só em
  memória.
- **Ordem dos grupos — Crescente/Decrescente (molde ClickUp, 21/10/2026; nasceu em Contas a
  Receber e no mesmo dia foi para TODAS as telas com "Agrupar";
  `docs/planos/2026-10-21-receber-agrupar-ordem-dos-grupos.md`).** Faz parte do controle:
  toda tela passa `direcao`/`onDirecao` ao `AgruparControles` (estado em
  `useAgrupamento().direcao`, persistido em `<storageKey>:direcao`) e `direcao` ao
  `agruparLinhas`; o `StandardTable` já faz isso sozinho. `<select>` logo depois do "Agrupar", mesmo
  `h-9 pl-8 rounded-[6px] text-[13px] font-medium`, neutro (não fica azul — o azul é do
  "agrupando"), ícone `ArrowUpNarrowWide`/`ArrowDownWideNarrow`. Sempre visível; sem
  agrupamento, desligado com `MOTIVO_SEM_ORDEM_DOS_GRUPOS` no `title`. Ordena **os
  grupos** pelo valor do campo — nome A→Z (`ordem: 'rotulo'`, pt-BR, número natural),
  status na ordem do fluxo, mês cronológico; Decrescente inverte; o "Sem …" fica no fim
  nos dois. As linhas **dentro** do grupo seguem a coluna do `<thead>`. ⚠️ Não é o
  "Ordenar por" proibido no §6.4 — aquele reordena linhas, que o cabeçalho já ordena;
  este reordena grupos, que não têm cabeçalho para clicar. Com `direcao` informada,
  `agruparLinhas` trata `ordem: 'aparicao'` como `'rotulo'` (ordem de 1ª aparição não tem
  sentido ao lado de "Crescente") — a tela não precisa trocar nada.
- **Agrupamento é função pura em `utils/`** (`boletoGrupos.ts`, `recebivelGrupos.ts`):
  recebe a lista **já filtrada e ordenada** e devolve `{ key, label, itens, total }`.
  Grupos em ordem alfabética do rótulo (ou o inverso, pelo seletor do item acima); status na ordem do mapa
  de rótulos da tela; mês de vencimento cronológico ("Julho/2026"); o grupo "Sem …"
  sempre por último. Nomes que só diferem na caixa caem no mesmo grupo. O rótulo é o
  MESMO texto que a célula mostra (nome resolvido, não id).
- **Linha de grupo:** `<tr>` sem classe, um `<td colSpan={todas as células da linha}
  className="p-0">` (checkbox + dados + espaçador §6.1.1 + Ações) com um `<div>`
  clicável `px-6 py-2 bg-slate-50 hover:bg-slate-100 border-b border-slate-200`:
  chevron, rótulo `font-semibold text-sm text-slate-800`, contagem em chip
  `text-xs bg-slate-200 rounded-[6px]`, **total logo depois da contagem** em
  `text-sm font-medium text-gray-800` (no fim da linha ele cai fora da tela numa tabela
  larga) e um filete `flex-1 h-px bg-slate-200`. O `bg-slate-50` é do separador de
  grupo, não de cabeçalho — o §6.11 vale para `<thead>`.
- **Seleção:** "selecionar todos" e Shift+clique (§10.1) trabalham sobre as linhas
  **na ordem da tela, sem os grupos recolhidos** — com a lista plana, o intervalo
  marcaria títulos fora do trecho clicado ou escondidos. Já o **lote** usa tudo que
  está marcado no recorte, inclusive o que ficou num grupo recolhido depois de marcado.
- Deep-link (`viewFocus`) para uma linha num grupo recolhido **expande o grupo** antes
  de rolar até ela.
- **Com paginação (§6.7)** a página continua contando **linhas de dado** (não
  desligar a paginação ao agrupar: Contas a Pagar › Parcelas voltaria a desenhar
  2.000 linhas). O cabeçalho vem antes da 1ª linha do grupo na página e, se o grupo
  começou na página anterior, repete com "(continua)"; contagem e total são do grupo
  INTEIRO. Grupo recolhido aparece na página em que cairia. Trocar o campo volta para
  a página 1; recolher não. O "1–100 de N" do rodapé conta as linhas visíveis.

> ❌ Não agrupar no servidor nem reconsultar ao trocar o agrupamento — é recorte de
> exibição sobre a lista que já está na tela.
> ℹ️ Travas: `__tests__/agruparLinhas.test.ts` (função pura, páginas que cortam
> grupo), `components/ContasReceberAgrupar.test.tsx`, `FinanceiroAgrupar.test.tsx`
> (Tributos, Cobranças, Notas), `ContasPagarParcelasAgrupar.test.tsx` (paginação,
> deep-link em grupo recolhido, Shift+clique) e `StandardTableAgrupar.test.tsx`.

### 6.13 Linha de detalhe (composição) numa tabela larga — `sticky` à esquerda

**Criado em 2026-10-21 (Contas a Pagar › linha do DARF,
`docs/planos/2026-10-21-agrupar-tributos-em-darf.md`).** Quando uma linha abre um detalhe logo
abaixo (`<tr>` extra com `colSpan` de todas as células — o `renderExpanded` do `StandardTable`, §6.10,
ou o mesmo desenho em tabela feita à mão) e o botão que abre fica em **Ações, na ponta direita** de
uma tabela que rola na horizontal, o clique deixa a rolagem à direita e o detalhe, ancorado à
esquerda da `<td>`, abre **fora da vista**. Medido no Playwright: só a coluna "Valor" da composição
aparecia.

```tsx
<tr className="bg-gray-50/50">
  <td colSpan={totalColunas} className="px-6 py-3">
    {/* acompanha a rolagem horizontal: fica sempre na borda visível */}
    <div className="sticky left-6 max-w-3xl overflow-x-auto rounded-[10px] border border-gray-100 bg-white">
      <table className="w-full text-left border-collapse">{/* tabela densa §6.9 (px-3/px-4) */}</table>
    </div>
  </td>
</tr>
```

> ✅ `sticky left-6` no **bloco interno**, não na `<td>` (a célula ocupa a largura toda; o bloco é que
> precisa ficar à vista). `max-w-*` para o bloco não esticar até a largura da tabela.
> ✅ Tabela interna segue §6.9 (`px-3`/`px-4`, `py-2.5`, `border-r`, cabeçalho branco §6.11).
> ℹ️ Em uso: `ContasPagarParcelas.tsx` (composição do DARF). A aba DARFs de Tributos usa o
> `renderExpanded` do `StandardTable`, que cabe na tela e não precisou.
> ℹ️ **Detalhe que repete o `title` por escrito** (Configurações › Rotinas automáticas,
> `RotinasAutomaticasSettings.tsx`, 16/11/2026): informação que só morava no `title` (erro, contagem,
> texto cortado) some para teclado e toque. O botão de abrir fica na **1ª coluna** (chevron
> `h-6 w-6`, `aria-expanded` + `aria-controls`, nome FIXO "Detalhes de <linha>" — o estado é só o
> `aria-expanded`), nunca numa coluna da ponta direita. O detalhe é `renderExpanded` com o bloco
> `sticky left-3` levando `role="region"` + `aria-label`, e dentro um `<dl>` simples (role no `<dl>`
> quebra `dt`/`dd`). Sem `font-mono` dentro da célula (§7).
> ⚠️ **A largura máxima vem do contêiner que rola, medida** (`clientWidth` do `.overflow-auto` − 24,
> teto 768, com `ResizeObserver`) — `calc(100vw-…)` não serve: a área da tabela é menor que a tela
> (menu lateral + menu da página) e o texto passava ~100 px da vista num notebook de 1280.

---

### 6.13.1 Coluna de identificação fixa à esquerda — quando a tabela é mais larga que a tela

> ℹ️ **Automática desde 04/12/2026 (§15.1, item 4):** no `StandardTable` (sem a prop `colunaFixa`) e
> nas tabelas escritas à mão (classe `tabela-fixa` + `data-fixas`), a 1ª coluna fica fixa só quando
> a tabela transborda a área. A receita abaixo é a que as duas aplicam — não reescreva à mão.

**Criado em 2026-11-14 (Engenharia › Orçamentos, `ProjectList.tsx`; crítica `/impeccable critique`
20/40).** A tabela tinha 1777px numa área de 1122px: quem rolava até Status/Bloqueio/Ações perdia o
nome da linha. Código e Orçamento passaram a ficar fixos (`position: sticky; left`), só quando a
coluna do nome está entre as duas primeiras (a ordem é arrastável).

Três armadilhas, todas medidas no navegador — cada uma passa limpa em teste de unidade:

1. **`border-collapse` vaza texto na costura entre duas células fixas** (Chrome): as colunas roladas
   aparecem em fragmentos nos últimos ~3px da 1ª coluna fixa, mesmo com `elementFromPoint` dizendo
   que a célula fixa está por cima. Faixa branca por `box-shadow` não cobre. A tabela com coluna fixa
   usa `border-separate border-spacing-0` — e então a borda do `<tr>` (`divide-y`) deixa de ser
   desenhada: a divisória vai para a célula (`border-b border-gray-200 group-last:border-b-0`), no
   `<th>` também. A borda direita da célula fixa vai por `box-shadow: inset -1px 0 0`, e a última
   fixa leva uma sombra curta (`6px 0 8px -6px`) marcando o conteúdo que rola por baixo.
2. **A alça de redimensionar (`ResizeHandle`) é `z-20`** e, vindo depois no DOM, corta o rótulo do
   `<th>` fixo. O `<th>` fixo usa `zIndex: 30` (inline — o `SortableHeader` aceita `style`, porque
   a classe `relative` dele impede pôr `sticky` por classe). Célula fixa do corpo: `zIndex: 1`,
   fundo opaco (`bg-white` + `group-hover:` com a cor do hover da linha já composta sobre o branco).
3. **Linha de grupo (§6.12) ficava vazia ao rolar** — o rótulo está à esquerda. Corrigido na peça
   compartilhada: em `LinhaDeGrupo`, seta + rótulo + contagem + total ficam num `div`
   `sticky left-0 -ml-6 pl-6 bg-inherit`. Vale para toda tabela com Agrupar; sem rolagem, nada muda.

4. **Linha clicável precisa de teclado** (PRODUCT.md: AA com teclado completo): `<tr tabIndex={0}>` +
   Enter/Espaço (só quando o foco está na própria linha — `e.target === e.currentTarget` —, para não
   abrir a linha ao apertar Enter no lápis). **O Chrome não desenha `outline` no `<tr>`** (medido
   14/11/2026): o anel de foco vai nas CÉLULAS, por `group-focus-visible:` — fundo `blue-50` + linhas
   azuis de 2px em cima e embaixo (à esquerda na 1ª célula, à direita na última). A célula fixa passa a
   borda dela por variável (`--borda-fixa`), porque `box-shadow` inline venceria a classe do foco.
   Linha de grupo (§6.12) ganhou `role="button"`, `tabIndex`, `aria-expanded` e Enter/Espaço.
   ⚠️ Ao conferir foco no Playwright, espere ~300 ms: o `index.css` dá `transition: all 0.2s` a todo
   `button`, e o anel lido no mesmo instante do Tab sai transparente (parece defeito e não é).

5. **Total fixo à DIREITA** (Orçamento Analítico, 14/11/2026 — "Preço total a 1280 ainda exige
   rolar"): com a identificação fixa à esquerda e a coluna do total fixa à direita (`sticky right:0`,
   sombra para a esquerda `-6px 0 8px -6px`), só o meio rola. Só fixa quando o total é a última
   coluna (com M.O/Mat/Equip ligados ele não é). Abaixo de 768px **nenhuma** coluna fica fixa: no
   celular elas tomariam a largura toda.
6. **Menu ⋮ em célula de tabela** (`InlineDisclosureMenu`): o painel vai para o `<body>` com
   `position: fixed` e abre PARA CIMA quando não cabe embaixo — antes, nas últimas linhas, abria
   para baixo e a área de rolagem o cortava; numa célula fixa (`zIndex: 1`) as linhas seguintes
   ainda o cobriam. Dentro de diálogo Radix (`[role="dialog"]`) fica no lugar (portal para o body
   ali seria inclicável), virando para cima pela classe. Rolar/redimensionar fecha; Esc devolve o
   foco ao botão. Teste que procurava o item `within(linha)` passa a usar `screen`.

> ℹ️ A largura padrão de uma coluna pode ser própria do contexto (`DEFAULT_COL_WIDTHS_ORCAMENTO`):
> `useResizableColumns` grava só o que o usuário arrastou, então mudar o padrão não pisa em ninguém.
> ℹ️ Junto: célula de texto longo (Cliente) numa linha só (`block truncate` + `title`), nome com
> `line-clamp-2`, e Status/Bloqueio com `whitespace-nowrap` — a linha caiu de 73px para 53px.

### 6.14 NADA abaixo da tabela — o que não é a lista fica ACIMA dela

Pedido do usuário (24/11/2026): *"Pare de colocar coisas abaixo de tabelas. Tabelas podem ficar
enormes e o usuário não vai ver nada no fim de tabela."* Painel, card, sugestão, aviso ou lista
auxiliar **nunca** vai depois de uma tabela que pode crescer. Ele vai:

- **acima da tabela**, recolhido numa linha só com título + contagem
  (`components/reconciliation/SecaoRecolhivel.tsx`: nasce recolhido, a escolha fica guardada por
  seção, e a seção **some** quando não tem nada a mostrar); ou
- num **botão da toolbar com contagem** que abre um `Sheet` (ex.: "Regras (3)").

Só é exceção o **rodapé da própria tabela**: paginação (§6.7), totais e a linha "N ficaram fora do
filtro". Isso é parte da tabela, não conteúdo depois dela.

> ℹ️ Referência: Conciliação › Central. "Agrupamentos sugeridos", "Sequência de parcelas" e
> "Regras sugeridas" ficavam depois da tabela de sugestões, que passa de centenas de linhas. O
> usuário não achou o card. Agora são três linhas recolhíveis acima da tabela.

---

## 7. TABELA — `<tbody>` e TDs

### Linha (`<tr>`)

```tsx
<tbody className="divide-y divide-gray-200">
  {filteredItems.map(item => (
    <tr
      key={item.id}
      className={`hover:bg-blue-50/50 transition-colors cursor-pointer group ${selectedIds.has(item.id) ? 'bg-blue-50/60' : ''}`}
      onClick={() => onViewDetails(item.id)}
    >
```

### Tipos de TD por Dado

| Tipo de dado | Classe |
|---|---|
| Texto padrão (nome, descrição, obra) | `text-sm font-normal text-gray-700` |
| Texto atenuado (data, contagem, número) | `text-sm font-normal text-gray-600` |
| Link / item relacionado | `text-sm font-normal text-blue-600` |
| Valor financeiro (único caso com `font-medium`) | `text-sm font-medium text-gray-800` |
| Select/LazySelect inline dentro de `<td>` | `text-sm font-normal` — mesma tipografia da célula de texto |
| Status | texto colorido simples `text-sm font-normal` + cor — sem pílula/fundo/uppercase |

```tsx
{/* Texto básico */}
<td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-700">{item.nome}</td>
{/* Texto atenuado */}
<td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-gray-600">{item.number}</td>
{/* Link / Item relacionado */}
<td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal text-blue-600">{item.orcamento}</td>
{/* Valor financeiro — ÚNICO caso com font-medium */}
<td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-medium text-gray-800">{formatMoney(item.value)}</td>
```

> ❌ **NUNCA usar `font-mono`, `font-bold` ou `font-black` em TDs de dados comuns.**
> ✅ `font-medium` SOMENTE para valores financeiros.

### 7.1 Campos editáveis inline dentro de TD (select / dropdown / LazySelect)

Quando a célula é um campo editável, a regra de tipografia é **a mesma do TD de
texto comum**. Ser interativo não é motivo para `text-xs`, `font-bold` ou
`uppercase` — isso quebra a leitura horizontal da linha.

```tsx
<select
  className={`text-sm font-normal px-2 py-1 rounded border transition-all appearance-none cursor-pointer ${
    value ? 'text-gray-900 bg-gray-50 border-gray-100' : 'text-gray-400 bg-white border-dashed border-gray-200'
  }`}
  ...
/>
```

> ✅ Pode variar `bg-*`/`border-*` para indicar estado preenchido vs. vazio (funcional).
> ❌ **NUNCA** `text-xs`, `font-bold`, `font-black` ou `uppercase tracking-wider`
> num campo editável dentro de TD, mesmo que pareça um "chip". Para badge visual
> de verdade, use §8.
> ⚠️ **O `text-gray-400` do estado vazio vaza para o popup de opções.** Em
> `<select>` nativo o Chromium herda a `color` do campo para cada `<option>` —
> com o campo vazio em cinza-placeholder, a lista inteira abria em cinza claro
> (Credor no Extrato, 2026-09-15: "prejudica a leitura"). Resolvido de uma vez
> em `index.css` (`@layer base`): `select option { color: gray-900 }`, só a
> opção de `value=""` fica gray-500, `optgroup` em gray-500 semibold. Não é
> preciso (nem correto) repetir classe de cor em cada `<option>`; se um select
> novo abrir cinza, é o `index.css` que foi quebrado, não a tela.

### 7.1.1 Escolher cliente / fornecedor / centro de custo / plano de contas = drawer, não `<select>`

Campo de formulário ou célula que escolhe uma dessas quatro entidades usa o
componente de drawer correspondente — `ClientSelect`, `SupplierSelect`,
`CostCenterSelect`, `PlanoContasSelect` (os dois últimos sobre
`HierarchicalSelect`, accordion por grupo/organização). Todos têm gatilho `h-9`
para formulário (`size="sm"`) e `compact` + `triggerClassName` para célula de
tabela; `fallbackLabel` mostra um valor que não está na lista (nome fora do
cadastro, id de outra organização) em vez de cair no placeholder.

> ✅ Propagado em 2026-09-15 (pedido: "propague no app"): Extrato e Pendentes
> (células), Edição em lote, Folha (ciclo e detalhe), Colaborador, Alocações,
> Dívidas, Sala de crédito, Almoxarifado (item), ProOrçamento (cliente).
> ✅ 2ª propagação, 2026-09-15 à noite (regra do usuário: *"plano de contas e
> centro de custo sempre abre em drawer padrao do app"*): Venda de Ativos ›
> Parcelas (célula e lote — sem `<select>` de modo na frente do drawer),
> Extrato › Pendentes (barra de lote escura), Obra › Centros de custo
> ("vincular existente"), Condomínio › Financeiro ("vincular existente").
> ❌ **Nunca** pôr um `<select>` "Não alterar / Definir / Limpar" na frente do
> drawer numa edição em lote: o campo É o drawer, vazio = não alterar (modelo:
> `BankTxEdicaoEmLoteModal.tsx`).
> ❌ Continua `<select>` de propósito: filtro de escopo na toolbar (§5.3 — "qual
> obra/conta/mês estou vendo", não "qual entidade gravar") e listas com opção
> especial embutida ("Autor do projeto" com "Outro", "Fornecedor / Prestador"
> com sufixo de portal). **Obra** ainda não tem drawer padrão (`ProjectSelect`).

### 7.1.2 Campo de catálogo criável (marca, modelo) = combobox com "Cadastrar", não drawer

**Criado em 2026-10-13** com Configurações › Marcas e Modelos
(`docs/planos/2026-10-13-marcas-e-modelos.md`). Catálogo **pequeno e criável
pela própria pessoa** — marca e modelo de equipamento, componente ou material —
não é entidade de §7.1.1 (não tem documento, endereço nem tabela própria para
escolher). O campo é **`components/ui/CreatableCombobox.tsx`**, e o par
Marca → Modelo em cascata é **`components/catalog/BrandModelPicker.tsx`**.
Em uso: Gestão de Ativos (cadastro do bem), Condomínio › Ativos do edifício
(cadastro e edição em lote) e Almoxarifado (item do catálogo).

```tsx
<BrandModelPicker
  organizationId={orgDoRegistro}            // a org DO REGISTRO; null = campo desligado com o motivo
  value={{ brandId, brandName, modelId, modelName }}
  onChange={(v, modelo) => ...}             // `modelo` vem junto para autopreencher (utils/catalogoAutopreencher)
  itemTypes={['equipamento', 'componente']} // recorte do catálogo pela tela
  defaultItemType="equipamento"             // tipo do modelo cadastrado daqui
  labelClassName={ROTULO} inputClassName={CAMPO}   // a régua da tela que usa
/>
```

O que o componente garante (não reescrever na tela):

- **Nunca bloqueia.** Digitar sem escolher deixa o texto no campo, com o aviso
  "será cadastrada ao salvar"; o salvar chama `brandModelService.resolverMarcaModelo`,
  que cadastra o que faltar. Clicar em `+ Cadastrar "X"` cadastra na hora e já
  seleciona.
- **Não duplica:** não oferece cadastrar o que já existe ignorando caixa **e
  acento** (o UNIQUE do banco pega a caixa, não o acento); sair do campo com um
  texto igual a um item existente vincula o item.
- **A organização é a do registro**, nunca perguntada aqui (REGRA #5): ativo do
  edifício = org do empreendimento; bem patrimonial = org do formulário; item de
  estoque = org do almoxarifado. Sem org, os dois campos ficam desligados com
  "Escolha a organização proprietária" (botão desligado sempre diz o motivo).
- **Lista por portal** em `document.body`, `position: fixed` — dentro do
  `SheetPanel` (rolável, com `transform`) um `absolute` seria cortado. Mesmo
  motivo do §5.4.
- **Esc fecha só a lista** (`stopPropagation`): o `Sheet` em volta escuta
  `keydown` em `document` e fecharia junto (UI_PATTERNS §4.4).
- Modelo desligado ("Escolha a marca primeiro") até haver marca; trocar de
  marca solta o modelo e mantém o texto digitado.
- A busca é estado **transitório** (§3.1): filtra o seletor, não a tela.

> ✅ **Edição em lote:** aqui o seletor "Não alterar / Definir / Limpar" na
> frente do campo **continua** (`AtivosEdicaoEmLoteSheet.tsx`) — a proibição do
> §7.1.1 é para os drawers de entidade, em que o campo vazio já significa "não
> alterar". Um combobox vazio não diz se é "não mexer" ou "limpar", e "Definir"
> grava marca **e** modelo juntos (marca nova com modelo de outra marca seria par
> impossível).
> ✅ O texto `brand`/`model` dos registros é **derivado no banco** a partir dos
> ids (gatilho `fn_catalogo_espelho`); renomear em Configurações chega a todo
> ativo/item vinculado. A tela grava ids — nunca reescreve o texto à mão.
> ❌ Não usar `<select>` nativo listando o catálogo (era o "Selecione a Marca..."
> da Gestão de Ativos): sem busca, sem cadastrar, e gravava o NOME.

### 7.1.3 Escolher colaborador (pessoa do RH) num formulário = `CreatableCombobox` sem `onCreate`

**Criado em 2026-11-16** com Minha organização › Usuários › Convidar membro
(`docs/planos/2026-11-16-usuarios-convidar-colaborador.md`). Colaborador não é
entidade de drawer do §7.1.1 nem catálogo criável do §7.1.2: o formulário só
**aproveita** quem o RH já cadastrou (para preencher nome, e-mail…), e digitar sem
escolher continua valendo (o campo é opcional). O campo é o mesmo
`components/ui/CreatableCombobox.tsx`, **sem `onCreate`** — não se cadastra
colaborador daqui.

```tsx
<CreatableCombobox<OpcaoColaborador>
  ariaLabel="Colaborador"
  value={texto} selectedId={escolhido?.id ?? null}
  options={opcoesDeColaborador(colaboradores, membros)}   // lib/convidarColaborador.ts
  onSelect={o => { setEscolhido(o); setTexto(o.name); /* preenche os outros campos */ }}
  onTextChange={t => { setTexto(t); setEscolhido(null); }}  // digitar desvincula
  getHint={o => o.email || 'sem e-mail'}
  getDisabledReason={o => o.motivoDesligado}                // "Já é usuário desta organização"
  avisoSemVinculo="Nenhum colaborador escolhido — o convite não fica vinculado ao RH."
/>
```

- **Opção que não pode ser escolhida aparece desligada, com o motivo** (`getDisabledReason`):
  some da escolha por clique, Enter e pelo vínculo automático ao sair do campo — mas
  continua na lista, porque sumir sem explicação vira "a pessoa não aparece" (o mesmo
  argumento de "botão desligado sempre diz o motivo").
- **`avisoSemVinculo`** troca o "Não vinculado ao catálogo." pelo que o texto solto
  significa NAQUELE formulário; **`vazio`** diz o que a lista vazia significa (sem
  `onCreate`, nunca "digite para cadastrar"). Enquanto a lista carrega, o campo fica
  desligado com "Carregando…" no lugar de mostrar uma lista vazia que mente.
- **Enter nunca envia o formulário em volta** e a opção ativa é anunciada
  (`aria-activedescendant`) — o componente já garante; não reescrever na tela.
- A lista vem de `laborService.listEmployees(orgId)` — colaboradores da organização **e**
  os disponibilizados para ela (`employee_org_shares`).

> ❌ Não usar `<select>` nativo listando colaboradores: sem busca, e não tem como dizer
> por que uma opção está desligada.

### 7.2 Altura da linha — padding vertical padrão

Todo `<td>` de dado usa `py-2.5` (10px), inclusive a célula de checkbox. Não é
"escolha por tela": é o mesmo valor em toda tabela do sistema. Achado real
(2026-07-11): `SupplierList.tsx` estava em `py-4`, sobra de antes de migrar pra
escala compacta, deixando a linha visivelmente diferente de Clientes/Investidores
no mesmo módulo.

```tsx
<td className="px-6 py-2.5 border-r border-gray-100 last:border-r-0">...</td>
```

> ℹ️ A altura final da `<tr>` ainda varia por conteúdo (avatar, duas linhas
> empilhadas) — a régua é sobre o **padding**, não trava altura fixa em px.
> ❌ Não é exceção "esta tabela é mais densa"/"tem menos colunas" — se houver
> motivo real, documente aqui como seção própria antes de aplicar.

### 7.3 Exceção — planilha densa de itens (grid CSS, não `<table>`)

O §6/§7 governam **tabela de listagem de registros** (uma linha = um registro,
texto em prosa, `<table>`/`<td>`). Existe uma segunda família de tela no app —
`BudgetEditor.tsx`/`BudgetRow.tsx` (Orçamento Analítico), e qualquer tela
equivalente de composição de custos (WBS/CPU) — que é **planilha de
engenharia**, não lista de registros: 12-15 colunas numéricas fixas por linha
(`grid grid-cols-[20px_0.8fr_...]`, não `<table>`), onde cada célula é um valor
calculado, não um atributo de entidade. Aplicar §6/§7/§8 ao pé da letra nessa
tela **piora** a leitura em vez de padronizar — instrumentos de takeoff
(Excel, AutoCAD QTO) usam exatamente as convenções que o §7 proíbe, e por bom
motivo: é o vocabulário que profissional de orçamento já lê.

> ⚠️ **Revogado em 17/10/2026 (decisão do usuário):** a exceção TIPOGRÁFICA — código em
> `font-mono`, total em `font-black`, pílulas de tipo (Composição/Serviço/Insumo) e de origem
> (Própria/SINAPI). O `BudgetRow.tsx` já era `<table>`/`<td>` e não cumpria mais o critério 1;
> perguntado, o usuário escolheu aplicar o §7/§8 inteiro: código `text-sm font-normal
> text-gray-600`, total `font-medium`, tipo e origem como texto colorido sem fundo. Sobrou
> como exceção só a LARGURA (padding/separador) abaixo.

**O que continua diferente do padrão de lista, e por quê:**

| Item | Nesta planilha | §6/§7/§8 pediria | Por quê foge |
|---|---|---|---|
| Separador entre colunas | `divide-x divide-gray-100` no container do grid | `border-r` + `px-6` por `<td>` | `px-6` (24px de cada lado) é maior que várias colunas inteiras (a de drag-handle tem 20px) — a mesma sobra de espaço que o `px-6` cria numa lista normal aqui estouraria a largura fixa. `divide-x` cumpre a mesma função visual (linha entre colunas) sem exigir padding incompatível com a largura da coluna. |

**Critério (os três, juntos) — mesmo molde do §8.1:**
1. A tela é uma planilha de cálculo com colunas numéricas fixas (`grid-cols-[...]`
   com frações), não `<table>` com linhas de registro;
2. Cada "célula" é um valor derivado (quantidade × preço × BDI), não um atributo
   solto de uma entidade (nome, status, data);
3. O padrão do guia, aplicado literalmente, **quebraria a largura da coluna**
   (padding maior que o espaço disponível) ou **removeria a única pista visual**
   que diferencia tipos de linha numa grade de 12+ colunas.

> ❌ Não é exceção: "é uma tabela grande", "tem muita informação", "o usuário é
> avançado". Falhou qualquer um dos três critérios → §6/§7/§8 se aplicam inteiro.
> ✅ **O que NÃO é exceção mesmo nessa tela** — aplicado normalmente: tamanho de
> texto (`text-sm`, não `text-xs`), `py-2.5` de altura de linha, `gap-1.5` entre
> ícones de ação (§9.2), ações sempre visíveis (§9). A densidade da planilha
> come largura, não altura nem peso de fonte fora dos dois itens da tabela acima.
> ℹ️ `scripts/check-ui-standard.sh` e a verificação estrutural **continuam
> acusando** essas linhas — o checador é textual/heurístico. A saída correta é
> apontar para esta seção, não silenciar o check nem reverter a exceção.
> Ocorrências: `BudgetRow.tsx` (`px-3` em vez de `px-6` nas células; `divide-x` no
> grid das linhas de composição).

---

## 8. STATUS BADGE

**Texto simples colorido — sem pílula, sem fundo, sem uppercase.**

```tsx
const StatusBadge = ({ status }: { status: string }) => {
    const colors: Record<string, string> = {
        'Confirmado': 'text-gray-800', 'Separação': 'text-blue-700', 'Em Trânsito': 'text-indigo-800',
        'Entregue': 'text-amber-800', 'Recebido': 'text-green-800', 'Divergência': 'text-red-600',
        'Rascunho': 'text-gray-600', 'Enviado': 'text-blue-600', 'Cancelado': 'text-red-600',
    };
    return <span className={`text-sm font-normal ${colors[status] || 'text-gray-600'}`}>{status}</span>;
};
```

> ❌ **NUNCA usar** `rounded-full`, `uppercase`, `font-black`, `bg-*` ou `px-2 py-1` no StatusBadge.
> ✅ Apenas `text-sm font-normal` + cor de texto.

### 8.1 Rótulo de diagrama não é status badge (exceção)

O §8 governa **status de registro**. Um **rótulo de diagrama** é legenda de
eixo/face dentro de um desenho técnico (planta baixa, matriz de torres) — não
descreve o estado de nenhum registro, descreve **posição no espaço do desenho** —
e não vive em `<td>` nem em card. Aí a pílula separa a legenda do conteúdo
desenhado.

```tsx
{/* ✅ Rótulo de diagrama — legenda de face na planta baixa (PropertyModal.tsx) */}
<div className="text-[9px] font-black text-blue-400 uppercase tracking-[0.2em] border border-blue-200/50 bg-white px-4 py-1 rounded-full shadow-sm">
  Lado A (Topo/Frente)
</div>
```

**Critério (os três, juntos):**
1. O texto nomeia parte do **desenho** (face, eixo, torre, quadrante), não o estado de uma entidade;
2. Está **dentro** de um container de diagrama — nunca em `<td>`, card ou coluna;
3. Se virar texto solto colorido, **perde a função**.

> ❌ Não é exceção: "é um chip", "fica bonito", "é pequeno demais", "está num
> modal". Status dentro de modal continua §8 puro (ver §21). Falhou qualquer um
> dos três critérios → §8 se aplica inteiro.
> ℹ️ `scripts/check-ui-standard.sh` **continua acusando** essas linhas (o
> checador é textual). A saída correta é justificar apontando para esta seção,
> não silenciar o check. Ocorrências: `PropertyModal.tsx`, aba "Gestão de
> Unidades" (as 11 legendas da matriz geradora).

### 8.2 Avatar de inicial não é pílula de status (16/11/2026)

Círculo pequeno com a **inicial de uma pessoa** (autor de um registro, membro de
equipe) é avatar, não badge: `rounded-full` é a forma dele, e ele não descreve estado
de registro nenhum. A inicial é **conteúdo** — vai maiúscula no próprio texto
(`email.substring(0, 1).toUpperCase()`), nunca por `uppercase` na classe. Assim a
checagem do §8 no `check-ui-standard.sh` (`rounded-full` + `uppercase` no mesmo
className) continua acusando só pílula de verdade.

```tsx
<div className="w-4 h-4 rounded-full bg-slate-200 flex items-center justify-center text-xs font-black text-slate-500">
  {log.user_email?.substring(0, 1).toUpperCase()}
</div>
```

> ❌ Não vale para mais de uma letra: "ADM", "RH", "PJ" num círculo é selo → §8 inteiro.
> Primeira ocorrência: `PayrollEventModal.tsx` (histórico de lançamentos da folha).

### 8.3 Contagem de ocorrências numa lista de card — texto colorido, não chip (24/11/2026)

Quando um card lista registros com **contagens de ocorrência** ao lado ("2 furos",
"1 paga com atraso", "2 pagas juntas"), cada contagem é §8 puro: `text-sm font-normal` +
cor, separadas por `gap-x-3`, sem fundo nem borda. Vermelho (`text-red-600`) para o que
falta ou venceu, âmbar (`text-amber-800`) para atraso, índigo (`text-indigo-700`) para
agrupamento e azul (`text-blue-700`) para pista de ação ("com movimento parecido"). A linha
inteira é um `<button>` que abre o detalhe no `Sheet` (tabela no padrão do §6.9).

> ℹ️ Referência: Conciliação › Central › card **Sequência de parcelas**
> (`reconciliation/SequenciaParcelasPanel.tsx` + `SequenciaParcelasSheet.tsx`): contratos cuja
> série de parcelas quebrou contra o extrato (furo, vencida, paga com atraso, pagas juntas),
> com "Conciliar juntas" quando um movimento pendente = soma de parcelas abertas e seguidas.
> Regra em `utils/sequenciaParcelas.ts`.
>
> ℹ️ Mesma regra na tabela de sugestões da Central, coluna **Sequência sugerida** (24/11/2026):
> "Parcela 05 de 30" em texto §8 e, quando há parcela ANTERIOR do contrato em aberto,
> " · 04 em aberto" em `text-amber-800` (o `title` lista quais). Ordenar pela coluna agrupa
> por contrato na ordem da série. Repete na tabela "outros candidatos" do "+N".
>
> ℹ️ Quando a parcela aberta MAIS ANTIGA do contrato tem o mesmo valor esperado da sugerida, o
> aviso âmbar vira o botão de texto **"usar a NN"** (`text-blue-600`, `font-medium`): concilia
> o movimento com ela depois do `useConfirm` (variant `warning`, mostrando as duas datas).
>
> ℹ️ A mesma célula (`reconciliation/CelulaSequencia.tsx`) está na Pendentes › **Extrato
> Bancário**, entre Data e Valor: a parcela da sugestão-topo do motor para aquele movimento, com o
> "usar a NN". Nos Lançamentos Internos NÃO entra — ali o número da parcela o app já gera; a
> pergunta "este movimento pagou qual parcela?" é do extrato (decisão do usuário, 24/11/2026).

---

## 9. COLUNA DE AÇÕES

**Sempre visível.** Nunca usar `opacity-0 group-hover:opacity-100`.

```tsx
{tableColumns.visibleColumns.includes('actions') && (
  <td className="px-6 py-2.5 text-right">
    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>

      {/* Ação primária — botão de texto azul */}
      <button
        onClick={(e) => { e.stopPropagation(); onViewDetails(item.id); }}
        className="text-blue-600 hover:text-blue-800 text-sm font-medium p-1.5 hover:bg-blue-50 rounded-lg transition-all"
      >
        Ver Detalhes
      </button>

      {/* Ação secundária — apenas ícone (§9.2) */}
      <ActionIconButton kind="edit" onClick={(e) => { e.stopPropagation(); onEdit(item.id); }} />

      {/* Menu de ações terciárias */}
      <InlineDisclosureMenu
        menuItems={[
          { icon: <Truck className="w-[18px] h-[18px]" />, label: 'Logística', onClick: () => onViewLogistics(item.id) },
          { icon: <HugeiconsIcon icon={Copy01Icon} size={18} />, label: 'Duplicar', onClick: () => handleDuplicate(item.id) },
        ]}
        showDelete
        onDelete={async () => { await deleteItem(item.id); await loadData(); }}
        deleteDisabled={!canDelete(item.status)}
        deleteDisabledTitle={!canDelete(item.status) ? `Item "${item.status}" não pode ser excluído` : undefined}
      />
    </div>
  </td>
)}
```

> **Variante — bandeja de ícones (`InlineActionTray`).** Quando o objetivo é só
> **ocultar ícones secundários** de forma compacta (não transformá-los em texto),
> use `components/ui/InlineActionTray.tsx`. O gatilho é um `MoreVertical` (⋮)
> com o estilo de `<ActionIconButton>` neutro; ao clicar, os filhos aparecem num
> painel `absolute` que abre para baixo (não altera a largura da tabela).
> Mantenha ações primárias sempre visíveis, fora da bandeja. Em uso em
> `OpuraDocsModule.tsx`.

### 9.1 Ação dominante via clique na linha — quando não sobra "Ver Detalhes"

Quando clicar na linha já abre a única ação relevante (ex: editar, num CRUD
simples), não duplique como botão de texto — a linha inteira já é clicável. A
coluna de ações fica só com o que **não** é a ação dominante (tipicamente
exclusão, isolada de propósito):

```tsx
<td className="px-6 py-2.5 text-right">
  <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
    <InlineDisclosureMenu showDelete onDelete={() => performDelete(item.id)} />
  </div>
</td>
```

> ✅ Use **só quando o clique na linha já é inequívoco** (uma única ação óbvia).
> Se a linha tem múltiplas ações prováveis, volte para o padrão da §9.
> ❌ Não deixe um botão "Editar" fazendo a mesma coisa que o clique na linha.

### 9.2 Estilo do botão-ícone — usar sempre `<ActionIconButton>`

**Componente único e obrigatório:** `components/ui/ActionIconButton.tsx`. Não
escrever `className` de botão-ícone à mão — os dois estilos hand-rolled antigos
(o flat sem borda, e o `p-2.5 rounded-xl border-slate-200`) estão **ambos
deprecados**. Estilo canônico (já embutido no componente): `bg-white` + `border
border-gray-200` + `shadow-sm` + `rounded-[6px]` + `p-1.5` + `active:scale-95`,
cor neutra `text-gray-500`, mudando no hover conforme o `tone`:
- `neutral`: `hover:text-blue-600 hover:border-blue-200`
- `attention` (ex: `share`): `hover:text-orange-600 hover:border-orange-200`
- `danger` (ex: `delete`): `border-red-100 text-red-500 hover:bg-red-50`

```tsx
import ActionIconButton from './ui/ActionIconButton';

{/* kinds prontos: download · edit · settings · history · delete · view · share · qrcode · move · duplicate · annotate */}
<ActionIconButton kind="download" onClick={() => handleDownload(item)} />
<ActionIconButton kind="edit" onClick={() => onEdit(item.id)} />
<ActionIconButton kind="delete" onClick={() => onDelete(item.id)} />

{/* override pontual — só quando a semântica diverge do default do kind */}
<ActionIconButton kind="edit" title="Configurar" icon={<Settings className="w-4 h-4" />} onClick={() => onConfig(item.id)} />

{/* desligado: o MOTIVO vai num invólucro (motivo = null → ligado, sem title) */}
<span className="inline-flex" title={motivo ?? undefined}>
  <ActionIconButton kind="delete" disabled={!!motivo} onClick={() => onDelete(item.id)} />
</span>
```

> ✅ Use `kind` sempre que existir um dos 11 tipos prontos — resolve ícone,
> `title` e tom de hover.
> ⚠️ **Desligado sempre diz o motivo, no invólucro.** A base do componente tem
> `disabled:pointer-events-none`: o botão desligado não recebe o mouse e o `title`
> dele nunca aparece. Modelos: Contas a Pagar (Editar do avulso) e Colaboradores
> (colaborador disponibilizado por outra organização: "Disponibilizado por X: só
> quem é membro de X altera este colaborador").
> ℹ️ `gap-1.5` (não `gap-2`/`gap-3`) entre os botões da coluna de ações.
> ℹ️ **No dedo o botão cresce** (`pointer-coarse:p-2`, 04/12/2026, §15.1): 34 px no `md`, 32 px no
>  `sm`. Não fixe `w-*`/`h-*`/`p-*` no `className` dele — isso desfaz o tamanho do toque.
> ℹ️ Esta seção define só o **estilo/componente**. A **estrutura** continua a da
> §9 (texto azul para a ação dominante, 1-2 ícones secundários, `InlineDisclosureMenu`
> para o resto) — não transformar toda ação terciária em botão solto.
> Ações terciárias (3+): agrupar em `<InlineDisclosureMenu>` (kebab).

---

## 10. BARRA DE AÇÕES EM LOTE (F3)

**Fixa no rodapé, fora do fluxo normal da lista** (`position: fixed`), não
inline no topo. Colocar dentro do fluxo forçaria reflow de toda a lista a cada
seleção (visível em listas grandes). Paleta **azul**, não vermelha — vermelho
fica reservado para ações destrutivas específicas.

```tsx
{selectedIds.size > 0 && (
  <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 p-4 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-900/20">
    <span className="flex-1 text-sm font-bold whitespace-nowrap">
      {selectedIds.size} selecionado{selectedIds.size !== 1 ? 's' : ''}
      <span className="ml-2 font-normal opacity-75">· {formatMoney(totalSelecionado)}</span>
    </span>
    <Button variant="secondary" size="sm" onClick={() => setIsLoteEditOpen(true)} className="text-blue-700 border-none hover:bg-blue-50">
      <Pencil className="w-3.5 h-3.5" />
      Editar em Lote
    </Button>
    <button onClick={clearSelection} className="flex items-center gap-2 px-3 py-2 bg-blue-500 rounded-xl font-bold text-button uppercase tracking-widest hover:bg-blue-400 transition-colors">
      <X className="w-3.5 h-3.5" />
      Desmarcar
    </button>
  </div>
)}
```

> ✅ A edição em lote deve abrir um **modal dedicado** ("Editar em Lote") — não
> empilhar múltiplos `<select>` inline na barra. Ver `BoletoEdicaoEmLoteModal.tsx`
> e `BankTxEdicaoEmLoteModal.tsx`.
> ℹ️ Checkboxes SÓ nas linhas que permitem ações em lote:
> `{canDelete(item.status) ? <input type="checkbox" ... /> : null}`

### 10.1 Seleção de intervalo com Shift+clique

Clicar num item define uma âncora; segurar **Shift** e clicar em outro seleciona
todos entre os dois — padrão universal de Explorer/Gmail/planilhas. Extraído de
`SupplierList.tsx` (F4).

```tsx
const [lastCheckedIndex, setLastCheckedIndex] = React.useState<number | null>(null);

const handleRowCheck = (id: string, index: number, shiftKey: boolean, visibleRows: Item[]) => {
  if (shiftKey && lastCheckedIndex !== null) {
    const [start, end] = lastCheckedIndex < index ? [lastCheckedIndex, index] : [index, lastCheckedIndex];
    const rangeIds = visibleRows.slice(start, end + 1).map(r => r.id);
    setSelectedIds(prev => new Set([...prev, ...rangeIds]));
  } else {
    toggleSelected(id);
    setLastCheckedIndex(index);
  }
};

<input
  type="checkbox"
  title="Dica: segure Shift e clique para selecionar um intervalo"
  checked={selectedIds.has(item.id)}
  onChange={(e) => handleRowCheck(item.id, rowIndex, (e.nativeEvent as MouseEvent).shiftKey, visibleRows)}
/>
```

> ✅ A âncora só é atualizada em cliques **sem** Shift.
> ℹ️ Adicionar `title` no checkbox com a dica — a interação não é descobrível visualmente.

---

## 11. LOADING STATE

```tsx
{loading && (
  <div className="text-center py-12">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
    <p className="mt-2 text-gray-500">Carregando...</p>
  </div>
)}
```

---

## 12. EMPTY STATE

```tsx
{!loading && filteredItems.length === 0 && (
  <div className="text-center py-12 bg-white rounded-[2.5rem] shadow-sm border border-gray-100">
    <IconName className="w-12 h-12 text-gray-300 mx-auto mb-4" />
    <h3 className="text-lg font-bold text-gray-900 mb-2">Nenhum registro encontrado</h3>
    <p className="text-sm text-gray-500">Tente ajustar seus filtros de busca.</p>
  </div>
)}
```

> ℹ️ Dentro da variante acoplada (§5.2) o empty state vai **sem** `bg-white
> rounded shadow border` próprios (o card pai já supre) — só `text-center py-12`.

---

## 13. TOAST DE NOTIFICAÇÃO

```tsx
// State: const [notification, setNotification] = React.useState<{ message: string; type: 'success' | 'error' } | null>(null);
// Helper: const notify = (message, type = 'success') => { setNotification({ message, type }); setTimeout(() => setNotification(null), 4500); };

{notification && (
  <div className={`fixed bottom-6 right-6 z-[300] flex items-center gap-3 px-5 py-4 rounded-2xl shadow-xl text-sm font-medium animate-in slide-in-from-bottom-4 duration-300 ${
    notification.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
  }`}>
    <AlertCircle className="w-4 h-4 shrink-0" />
    {notification.message}
  </div>
)}
```

---

## 14. MODAL DE CONFIRMAÇÃO (Destrutivo)

**Padrão oficial: `useConfirm()`** (`components/ui/confirm.tsx`), não um estado
`pendingConfirm` local. É um hook global Promise-based, substitui
`window.confirm()`/`confirm()` nativo, e evita reimplementar o modal em cada tela.

```tsx
import { useConfirm } from './ui/confirm';

const confirm = useConfirm();

async function handleDelete(id: string) {
  const ok = await confirm({
    title: 'Excluir item?',
    message: 'Essa ação não pode ser desfeita.',
    variant: 'danger', // 'danger' | 'warning' | 'default'
    confirmLabel: 'Excluir',
  });
  if (!ok) return;
  await deleteItem(id);
}
```

> ❌ **NUNCA usar `window.confirm()`/`confirm()` nativo** — quebra a identidade
> visual e não é acessível.
> ❌ Não reimplementar um modal local (`pendingConfirm`/`askConfirm`).
> ✅ `variant="danger"` para exclusão, `"warning"` para ações reversíveis mas
> sensíveis, `"default"` para confirmações neutras.

### 14.1 Pergunta com mais de duas saídas: `useEscolha()`

Quando a resposta não é sim/não (ex.: excluir vão livre → *Fechar com parede · Trocar
por separador · Juntar os ambientes*), usar `useEscolha()` do mesmo arquivo — nunca um
modal local. Cada opção é um botão em lista vertical, com rótulo e descrição; o Cancelar
fica no rodapé com o foco; Cancelar/Esc resolvem `null`.

```tsx
const escolher = useEscolha();
const r = await escolher({
  title: 'Excluir o vão VL4',
  message: 'O que fica no lugar?',
  opcoes: [
    { valor: 'PAREDE', rotulo: 'Fechar com parede', descricao: 'A parede continua por baixo do vão.' },
    { valor: 'JUNTAR', rotulo: 'Juntar os ambientes', desligadaPor: 'Vão de fachada: não há ambiente do outro lado' },
  ],
});
if (r == null) return;
```

> ✅ Opção que não se aplica fica **visível e desligada**, com `desligadaPor` (o motivo
> aparece no título e no texto — botão desligado sempre diz por quê).

---

## 15. RESPONSIVIDADE

> ℹ️ **Menu lateral fixo só a partir de `lg` (1024 px), desde 04/12/2026.** Abaixo disso (celular e
> tablet) o MESMO menu do computador abre em gaveta pelo botão do topo — a lista própria do celular
> saiu. Por isso, entre 768 e 1023 px a tela tem a largura inteira da janela. Teste:
> `__tests__/components/LayoutMenuGaveta.test.tsx`.

- **KPI Cards:** `grid-cols-1 md:grid-cols-2 lg:grid-cols-4`
- **Toolbar:** `flex flex-wrap` + busca `relative flex-[1_1_16rem] min-w-0` (§15.1) — não mais `flex-col md:flex-row`
- **Tabela:** envolver em `overflow-x-auto` se necessário (ou `overflow-auto` no container quando usa sticky header, §6.5)

### 15.1 Tablet e toque — quatro regras (04/12/2026)

Medição em 768×1024 e 1024×768 com toque ligado (plano `docs/planos/2026-12-04-tablet-responsivo.md`):
barras de filtro vazando, tabelas de 1.250–2.450 px em 720 px úteis, 71 de 113 alvos < 32 px numa
tela, 17 ações invisíveis em Minhas tarefas. Cada regra abaixo veio de um desses números.

1. **Barra de filtros quebra linha, não empilha nem esmaga.** Container `flex flex-wrap gap-2.5
   items-center`; a busca `relative flex-[1_1_16rem] min-w-0` (cresce, cede até 16rem, depois desce
   para a linha de baixo). ❌ `flex-col md:flex-row` — em 768 px o `md:` já é linha única, e os
   botões passavam da borda por cima da busca. (`md:flex-nowrap` explícito = escolha da tela, fica.)
2. **Ação que só aparece ao passar o mouse leva `sem-mouse:`.** No Tailwind v4, `hover:` e
   `group-hover:` só existem sob `@media (hover: hover)`: `opacity-0 group-hover:opacity-100` fica
   invisível para sempre no toque — e segue recebendo o toque (Diário de Reformas: tocar a foto a
   apagava). Escreva `opacity-0 group-hover:opacity-100 sem-mouse:opacity-100` (variante em
   `index.css`). Camada escura sobre foto: os botões aparecem, o escurecimento não
   (`sem-mouse:bg-transparent`). Catraca: `__tests__/acaoSoNoHover.test.ts` — enfeite (dica
   flutuante, ícone de ampliar sobre a foto que já é o botão) entra na lista `DECORATIVO` com motivo.
3. **Alvo de toque ≥ 32 px no dedo.** `ActionIconButton` já cresce sozinho (`pointer-coarse:p-2`:
   34 px no `md`, 32 px no `sm`; com mouse continua 30/24 px). Botão-ícone escrito à mão em linha
   de tabela: mesma receita (`pointer-coarse:`), ou troque pelo componente (§9.2).
   - **Feito à mão (sobras, 05/12):** ícone `p-1.5 rounded-[6px]` (Ajustar largura das colunas,
     grade/lista) leva `pointer-coarse:p-2`; aba/segmento `px-3 h-7 rounded-[6px]` (`Tabs`,
     `TabsBar` e as cópias) leva `pointer-coarse:h-8` — 269 botões em 129 arquivos. Catraca:
     `__tests__/alvoNoDedo.test.ts` reprova a cópia sem o `pointer-coarse:`.
   - **Qualquer botão `p-1`/`p-1.5`, classes em qualquer ordem (rodada 2, 06/12):** leva
     `pointer-coarse:p-2` (ou área por `::before`) — mais 337 botões em 189 arquivos. A catraca
     olha a classe da própria tag (`button`, `a`, `label`), não a ordem das classes.
   - **Botão-ícone dentro de linha que não pode crescer** (caixa de seleção do Plano de Aquisições):
     `p-2 -m-2` (ícone de 16 px) — 32 px de toque, a margem negativa devolve o espaço.
   - **Link de texto baixo** (20 px, em linha de tabela ou rodapé de cartão — `LinkDeAcao`, ação do
     `KpiCard`, recibo, documento do boleto): `pointer-coarse:py-1.5 pointer-coarse:-my-1.5` — a
     caixa cresce para 32 px e a margem negativa devolve o espaço, o layout não mexe.
   - **Desenho que não pode crescer** (interruptor, cujo trilho colorido é o próprio botão): a
     área cresce por `::before` absoluto (`before:absolute before:inset-x-0 before:-inset-y-1
     before:content-['']`), o desenho fica igual.
   - **Caixa de seleção e opção:** no dedo o `index.css` as desenha com 20 px e área de 32 px
     (`::before`, inset -6px); no mouse, nativas. Desenhada não lê `accent-color`: cada `accent-*`
     usado tem de estar mapeado para `--caixa-cor` no bloco `@media (pointer: coarse)` — catraca
     `__tests__/caixaNoDedo.test.ts` reprova cor nova sem mapa.
   - Cabeçalho de ordenação não conta como alvo pequeno: o toque vale no `<th>` inteiro.
   `hover: none` (`sem-mouse:`) decide o que APARECE; `pointer: coarse` (`pointer-coarse:`) decide o
   TAMANHO — há aparelho com mouse impreciso e sem hover, e vice-versa.
4. **Tabela larga fixa a 1ª coluna sozinha.** `useResizableColumns` mede se a tabela transborda a
   área que a rola (`cols.transborda`); cabe → nada muda.
   - `StandardTable`: automático (sem a prop `colunaFixa`); `colunaFixa` / `colunaFixa={false}` forçam.
     Teste: `StandardTableColunaFixaAuto.test.tsx`.
   - **Tabela escrita à mão** (publicação 3, 104 tabelas em 79 arquivos): troque `border-collapse` pela classe do
     `index.css` e diga quantas células da esquerda ficam presas —
     ```tsx
     <table ref={cols.tableRef} data-fixas={2}
       className={`text-left ${cols.transborda ? 'tabela-fixa' : 'border-collapse'}`}>
     ```
     `data-fixas={1}` = só a 1ª coluna; `{2}` = caixa de seleção (40 px) + identificação; até `{4}`
     (Tarefas: alça + seleção + concluir + nome), com o deslocamento de cada uma em
     `--fixa-esq-2/3/4` no `style` da tabela. A classe cuida do resto (bordas por célula, fundo
     opaco, sombra da última fixa, cabeçalho acima da alça de redimensionar); célula com `colspan`
     (linha de grupo, detalhe) não fixa. Catraca: `__tests__/tabelaFixaManual.test.tsx` reprova
     tabela nova com `cols.tableRef` + `border-collapse` sem a troca.
   - **O tom da linha (selecionada, vencida, hover) aparece na célula fixa** (05/12): duas camadas
     abaixo do conteúdo — `::before` branco opaco (o que rola não vaza) e `::after` com
     `background-color: inherit` (o tom do `<tr>`); a borda e a sombra vão no `::after`. Na tabela
     à mão a `.tabela-fixa` faz sozinha; no `StandardTable` a célula leva `celula-fixa bg-inherit`, e o
     anel de foco da linha chega ao `::after` por `--sombra-fixa`.

---

## 16. ESCALA DE RADIUS — compacta (padrão único do app)

**Critério fechado em 2026-07-10:** a escala compacta é o padrão único. Não é
mais "decisão por tela". A escala antiga (`rounded-[2.5rem]`) fica
**deprecated**: só existe nas telas não migradas e aparece nas §4–§9 por ser a
origem histórica da estrutura.

**Motivo da virada:** com duas escalas ambas "corretas" e a decisão por tela, o
app acabou com módulos vizinhos parecendo dois produtos diferentes — mesmo cada
tela batendo com alguma seção do guia. Consistência *entre* telas importa tanto
quanto conformidade *dentro* de uma tela.

| Elemento | Escala compacta (padrão único) | Escala antiga (deprecated) |
|---|---|---|
| Containers (tabela, cards, toolbar agrupada) | `rounded-[10px]` | `rounded-[2.5rem]` / `rounded-2xl` |
| Inputs, botões, chips | `rounded-[6px]` | `rounded-[1.25rem]` / `rounded-xl` |
| Altura dos controles da toolbar | `h-9` (36px) uniforme | `py-3`/`py-4` (variável) |

> ✅ Migrar da escala antiga para a compacta não é decisão de design — é correção
> de padrão. O único julgamento é de sequenciamento (qual migrar primeiro).
> ✅ Referência: `SupplyChainOrderList.tsx` (migrado) e `ClientList.tsx` (nasceu compacta).
> ⚠️ Não misturar as duas escalas dentro da mesma tela.
> ℹ️ Telas não migradas não são "N/A" numa auditoria — são ❌ pendentes de migração.

---

## 17. BOTÃO PRIMÁRIO — variante compacta (padrão único, consequência do §16)

O CTA primário antigo (`px-6 py-3 rounded-[1.25rem] uppercase tracking-widest
shadow-xl`) fica ~265×50px — pesado o bastante para competir com o próprio
título. **É o único botão primário válido**, ~150×40px (ou `h-9` se mora dentro
da régua de controles da §5.1/§5.3):

```tsx
<button className="flex items-center gap-1.5 h-9 px-3.5 bg-blue-600 text-white rounded-[6px] hover:bg-blue-700 font-medium text-[13px] transition-all active:scale-95">
  <Plus className="w-[15px] h-[15px]" />
  Novo fornecedor
</button>
```

Diferenças: `font-medium` (não `font-black`), sentence case (não uppercase — o
`tracking-widest` da caixa alta inflava a largura), sem `shadow-xl`/glow, radius
`6px` alinhado aos inputs.

> ℹ️ **Onde colocar** depende da frequência: ação rara → dentro da régua (§5.1)
> ou na toolbar de botões (§5.3); ação frequente → isolado e alinhado ao título,
> mas no tamanho compacto — 50px de altura nunca se justifica só pela frequência.
> ✅ É o único elemento azul sólido da tela — já é ênfase suficiente. Caixa alta
> e sombra por cima é redundância.

---

## 18. NÃO DUPLICAR CONTEXTO JÁ VISÍVEL NO SHELL

Antes de um header de tela mostrar "onde estou" (logo + nome + filtro ativo),
confira se essa informação já não está persistente no shell (ex:
`activeContextLabel` no sidebar de `Layout.tsx`). Um segundo bloco de identidade
— geralmente puxando de fonte diferente (`nome_fantasia` vs `organizations.name`)
— ocupa altura à toa e pode divergir do primeiro. Extraído da simplificação do
header em `OrganizationList.tsx`: o bloco "logo + Minha Organização + Filtro
Ativo: X" foi removido, sobrando só um ícone-âncora com `title`.

### 18.1 Uma operação, um lugar

**Regra do usuário, 25/11/2026** — *"Mesmo assunto em dois lugares diferentes.
Sugiro concentrar em um local para renovações e um local para reajustes."*

Criar, editar e excluir uma coisa acontece em **uma tela só**. As outras telas
que precisam do assunto mostram a **situação, só leitura**, e um **atalho** para
o lugar onde se age. Nunca um segundo formulário, nem um segundo histórico com
Editar/Excluir.

| Assunto | Onde se age | Onde só se vê |
|---|---|---|
| Renovação de locação | Gestão de Unidades › Renovações (fila + Histórico, gaveta `RenovacaoSheet`; documentos do aditivo no Ver) | Negociação › Contrato › Dados do contrato (`SituacaoDaVigencia`) |
| Reajuste de locação | Gestão de Unidades › Reajustes | Negociação: só as **condições** (índice, periodicidade, aviso), que são regra do contrato, não a operação |

✅ Condição ≠ operação: o índice de reajuste é campo do contrato e fica na
negociação; *decidir* o reajuste é operação e fica na aba Reajustes.
❌ Não "aponte" de uma tela para a outra e deixe as duas editáveis: era o caso
da fila de Renovações que levava para a sub-aba Renovações da negociação, e as
duas acabaram com Editar e Excluir.

Plano: `docs/planos/2026-11-25-renovacoes-e-reajustes-um-lugar.md`.

---

## 19. NAVEGAÇÃO DE MÓDULOS (histórico: abas superiores → sidebar)

**Estado atual (2026-07-11): não existe mais barra de abas superior no módulo
Minha Organização.** A navegação foi movida para um dropdown na sidebar
(`Layout.tsx`, `NavDropdown label="Minha Organização"`). Cada item navega direto
pra aba (`onChangeView('organization')` + `setManagementTab(id)`), sem renderizar
barra dentro da tela. `OrganizationList.tsx` teve o bloco de abas removido.

> ⚠️ Consequência direta do §18: a barra de abas era navegação redundante — a
> sidebar já mostra "onde você está".
> ℹ️ Se um módulo novo precisar de barra de abas superior compartilhada por
> telas irmãs, aplique o vocabulário do §5.1/§16 (compacto) — mas prefira
> sidebar quando a navegação for de nível de módulo inteiro.

### 19.1 Toolbar de abas — anatomia canônica

Quando a barra de abas local **é** a escolha certa (sub-fluxos de uma mesma
tela, não navegação de módulo), esta é a forma canônica. **Referência:
`BankReconciliation.tsx`** (2026-07-16).

```tsx
{/* Toolbar de abas — card próprio, mb-3 pelo ritmo do §20.1 */}
<div className="flex flex-col lg:flex-row gap-3 items-center justify-between bg-white p-2 rounded-[10px] border border-gray-100 shadow-sm mb-3">
  <div className="flex flex-wrap items-center bg-gray-50 p-1 rounded-[10px] border border-gray-100 gap-1 max-w-full">
    {VIEWS.map(v => (
      <button
        key={v.id}
        onClick={() => setActiveView(v.id)}
        className={`px-3 h-7 rounded-[6px] text-sm font-medium whitespace-nowrap transition-all ${
          activeView === v.id ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-700 hover:text-gray-900'
        }`}
      >
        {v.label}
      </button>
    ))}
  </div>
</div>
```

> ✅ **Aba ativa = `bg-white text-blue-600 shadow-sm` sobre trilho `bg-gray-50`.**
> Não é o azul sólido do toggle grid/lista (§5) nem do botão primário (§17) —
> aba ativa é *estado de navegação*, não ação.
> ✅ **Aba inativa = `text-gray-700 hover:text-gray-900`.** Este trecho já pediu
> `text-gray-400 hover:text-gray-600`, e isso reprova WCAG AA: cinza 400 sobre o
> trilho claro dá ~2.5:1, contra os 4.5:1 mínimos para texto normal. Corrigido a
> pedido do usuário em 2026-08-04 (`RentalsModule.tsx`, commit `1b098fd`), mas o
> guia ficou para trás e passou a acusar como divergência justamente o código
> certo. **`text-gray-400` continua válido para os toggles de ÍCONE** (grade/
> lista/torre, autofit — §5.1/§5.2): ali não há texto, e o alvo de contraste é
> outro. A regra vale para rótulo de aba, que é texto.
> ✅ **`flex-wrap`, nunca `overflow-x-auto`.** Com muitas abas (o Extrato tem
> 11), rolagem horizontal corta o texto sem indício de que há mais abas.
> ✅ Abas em `h-7` dentro de um card `p-3` — mais baixas que o `h-9` do resto:
> navegação é secundária à tarefa.
> ℹ️ O título da tela (`<h1>`, §20) deve **mudar junto com a aba ativa** — um
> `Record<View, {title, subtitle}>` no topo do arquivo (como `VIEW_HEADERS` em
> `BankReconciliation.tsx`). Aba que troca o conteúdo inteiro sem trocar o título
> deixa o `<h1>` mentindo.
> ℹ️ O trilho interno é o que `components/ui/tabs.tsx` (`TabsList`/`TabsTrigger`)
> já renderiza — o que costuma faltar é o card branco em volta.
> ✅ **Componente canônico: `components/ui/TabsBar.tsx`** (2026-09-10). Card +
> trilho + `mb-3` num só lugar; a tela declara `tabs={[{ id, label, icon?, badge? }]}`,
> `value`, `onChange`, e o que vai à direita (ação primária §17, toggle grade/lista
> §5.1, seletor de escopo §5.3) entra como `children`. Foi criado porque 17 telas
> de RH tinham cada uma o próprio trilho (`bg-slate-100 rounded-2xl`, aba ativa
> indigo em caixa alta) — barra nova usa o componente, não copia o snippet.
> ✅ **`accent="orange"`** (2026-10-17) pinta a aba ativa e o contador de laranja —
> só para o **Portal do Parceiro**, cuja casca inteira (botão primário, filtro
> ativo, foco, abas do contrato) é laranja. Padrão `blue` = o app; mesmo racional
> do `accent` de componente compartilhado da §24, com as classes por extenso num
> mapa `ACCENTS`. Primeiro uso: Documentos › Recebidos/Enviados (`PartnerPortal.tsx`).
> ✅ **`accent="indigo"` / `accent="portal"`** (2026-10-19) — os dois acentos do
> detalhe do pedido de compra (`SupplyChainOrderDetails`), cuja barra principal é
> índigo no app e coral no link do fornecedor (§24). Sub-aba usa o MESMO acento da
> barra logo acima; azul embaixo de índigo parece outra tela. Primeiro uso:
> Recebimento › Rastreamento logístico / Conferência de entrega / 3-way match.
> ✅ **`badgeTom: 'novo'`** pinta o contador na cor de destaque, em `font-semibold`
> — novidade ainda não vista (ex.: "1 atualizado" em Enviados). Vermelho
> (`'alerta'`) fica para o que pede ação/erro.
> ✅ **Contador com contraste AA (15/11/2026):** era `text-blue-400` na ativa e `text-gray-400` nas
> outras (2,5–2,6:1); agora o tom do rótulo ativo e `text-gray-500`. Mudou no componente: vale para todo `TabsBar`.
> ✅ **`grupo` (15/11/2026):** abas com `grupo` vêm juntas e o trilho escreve o nome do grupo antes da 1ª
> (texto `aria-hidden`, não aba — as setas pulam ele), com divisória entre grupos. Para telas com abas de
> natureza diferente lado a lado — ex.: Áreas NBR 12721, **Entrada** (o que se preenche) | **Quadros** (o
> que sai calculado). Não é árvore (§19.2): continua um trilho só, um nível.
>
> ✅ **Sub-abas DENTRO de uma aba que já é card — `bare` (25/11/2026):** Empreendimento › Torres & Unidades
> (`components/empreendimento/TowerEditor.tsx`, `docs/planos/2026-11-25-torres-unidades-sub-abas.md`). A tela empilhava
> Terreno, Torres (com Pavimentos, Unidades e Vista dentro de cada torre), Plantas e Decorado — com 200 unidades por
> torre, uma página sem fim. Virou o trilho `TabsBar bare` (só o trilho: a aba do empreendimento já é o card) com
> **Terreno · Torres · Unidades · Vista da janela · Tipologias**. Seção que é **por torre** (Unidades, Vista) mostra
> UMA torre por vez, com um seletor de botões `h-9` ("Torre A · 17", `aria-pressed`) que some com uma torre só.
> A sub-aba escolhida fica no navegador e a troca passa pela mesma guarda de saída (`haPendenciaDeSaida`) da aba
> de cima. Os dados que mais de uma aba usa (pavimentos e unidades das torres) são carregados no pai — antes só
> existiam depois de abrir o card da torre.
> ⚠️ Desde 29/11/2026 esta tela usa `nivel={2}` (§19.1.1), não `bare`: o trilho repetido embaixo do trilho era a
> causa de a tela "parecer confusa, sem divisão clara e hierarquia".
>
> ```tsx
> <TabsBar tabs={[{ id: 'ciclos', label: 'Ciclos', badge: cycles.length }, { id: 'pdi', label: 'PDI' }]}
>          value={tab} onChange={setTab}>
>   <button className="… h-9 px-3.5 bg-blue-600 …">Novo ciclo</button>
> </TabsBar>
> ```

### 19.1.1 Hierarquia das barras: nível 2 sublinhado, escopo neutro, resumo depois do escopo (29/11/2026)

**Onde nasceu:** Empreendimento › Torres & Unidades › Unidades. Pedido do usuário: *"Abaixo do título temos uma
barra de abas. logo abaixo uma barra de subabas e depois um dashboard, compacto e por fim mais duas subabas. Me
parece confuso sem divisão clara e hierarquia."* Diagnóstico: seis faixas de cromo antes da tabela e nenhuma
diferença visual entre os níveis. As duas barras de abas usavam o mesmo trilho, ícone e altura. Os KPIs `xs` com
borda pareciam botões. O seletor de torre (filtro) era azul sólido, mais forte que as duas barras de navegação.
Mais 4 bordas aninhadas.

**Onde já vale (29/11/2026, "Propague o mesmo para as demais abas do Empreendimentos"):** as sub-abas de
Torres & Unidades: **Unidades** e **Áreas comuns** (seletor de torre → `ResumoDoEscopo`; Áreas comuns perdeu os 4
cards que vinham ANTES do seletor), **Terreno** (`TerrenoSecao naSubAba`: sem caixa e sem o título que a sub-aba já
mostra; na unidade única a seção segue com os dois — da Visão Geral ela saiu em 29/11/2026, por estar duplicada), **Torres**, **Vista da janela**, **Tipologias** e **Decorado** (sem caixa; as duas últimas ganharam o seletor de torre em 29/11/2026).
**Espelho de Vendas** (30/11/2026, *"adotar na tabela … o padrão de botão para cada torre adotado em torres e
unidades > unidades"*): `SeletorDeTorre` com 2 torres ou mais (fora do loteamento); tabela da torre escolhida, sem
coluna nem grupo Torre. **Sem KpiCards** (30/11/2026, *"o padrão que definimos para empreendimento é que os dash cards
fossem movidos para a linha das torres em formato de texto alinhado à direita … esses dashs são tratados no módulo
comercial. Então aqui em empreendimento são informações técnicas"*): VGV e contagens por status viram `partes` do
`ResumoDoEscopo` (zeradas não entram; vendido × a vender e % no `title`), com o complemento "empreendimento R$ VGV".
Com uma torre só, a linha fica só com o resumo, à direita.
- ❌ **Aba do Empreendimento COM sub-abas não usa `KpiCard`** — os botões de torre contam como sub-aba: o número
  vai em texto na linha do escopo. ✅ **Aba SEM sub-abas** (ex.: Documentos) segue a ANATOMIA, com KpiCards em grade
  (30/11/2026, *"essa regra aplica-se somente quando temos subabas. em documento não temos"*).
As outras abas do Empreendimento (Mapa Regulatório, Documentos, Vinculações, Sincronização,
Histórico) **não têm segundo nível nem seletor de escopo**: seguem a ANATOMIA (KPIs em grade §4 → tabela), sem
mudança. **Torres** tem o mesmo desenho de Unidades desde 29/11/2026 (seletor, resumo à direita e "Nova torre" no fim); sem o cabeçalho do card da torre desde 29/11/2026: o que descreve a torre (pavimentos, un/pav, pé-direito, térreo) abre o resumo pela prop `antes` do `ResumoDoEscopo` (separado por `·`, nunca somado), e obra vinculada + editar/excluir ficam antes de "Nova torre".

**No resto do app (29/11/2026, "levar tambem para o restante do app"** — `docs/planos/2026-11-29-hierarquia-das-barras-no-app.md`):
sub-abas em `nivel={2}` em Pedido › Recebimento, cotação do Portal do Fornecedor, Contrato › Itens / Financeiro /
Emissão, Condomínio › Financeiro / Manutenção, Vendas › Planos de vendas, Imovib › Receitas, Qualidade › Lista
controlada, Dados mestres › Geografia, Treinamentos › Painéis, Documentos › transcrição, Operacional › OE e
Negociação › Como assinar, Negociação › Financeiro (30/11/2026: Condições · Plano de pagamento · Análise de crédito; tributos e crédito saíram de baixo da tabela do plano; o resumo "total do contrato · no plano · excede/faltam" vai como `children` à direita da faixa, porque total e plano ficam em sub-abas diferentes; painéis montados com `hidden`, para não perder a edição do plano ao trocar — `docs/planos/2026-11-30-negociacao-financeiro-subabas.md`), Imovib › Orçamento (CAPEX), Premissas, Sensibilidade e Risco, Capital e Versões (30/11/2026: "Comparar" e os cartões que ficavam embaixo de tabelas viraram sub-aba; a linha de resumo em texto fica acima do trilho); escopo neutro no cartão Caixa da Central, no Calendário financeiro (horizonte), nos
Índices de contrato e na Gestão Comercial (Geral | Vendas | Locações). Aba nova dentro de aba nasce `nivel={2}`.
- `nivel={2}` aceita `children` à direita, na mesma linha de base (ex.: filtro de competência do Condomínio), e
  `rotulo` (o `aria-label` do tablist, quando nada à volta nomeia as abas).

| Papel da faixa | Forma | Componente |
|---|---|---|
| Navegação nível 1 | trilho cinza + aba ativa branca, com ícone (§19.1) | `TabsBar` |
| Navegação nível 2 (aba dentro de aba) | **faixa cinza** `bg-gray-100 px-4 rounded-[10px]` (desde 30/11/2026, *"aplique uma cor (cinza) na barra de subabas para melhorar o ux"* — cantos nos 4 lados como o trilho do nível 1, sem linha de base), aba ativa com traço de 2px azul no pé da faixa (`::after`, não `border-b` — assim a aba tem canto e o anel de foco sai arredondado e com folga), **sem ícone, sem pílula branca, sem card**; inativa `text-gray-600` (AA). Dentro de card com `px-4`, a faixa vai a 8 px das bordas como o trilho de cima (`className="-mx-2 mt-1"`, Torres & Unidades) | `TabsBar nivel={2}` |
| Escopo (qual torre, qual período…) | botões neutros: ativo `border-gray-400 bg-gray-100 text-gray-900 font-semibold`, `aria-pressed`. **Nunca azul sólido**: azul sólido é a ação primária (§17) | `SeletorDeEscopo` (`components/ui`, com `rotulo`); `SeletorDeTorre` é ele com "Torre" |
| Resumo numérico do escopo | **texto** na MESMA linha do escopo, **alinhado à direita** (seletor à esquerda = o que se clica; resumo à direita = o que se lê). **Enxuto**: só o que não está em outro lugar da tela; **uma cor** nos valores (`text-gray-900`); soma escrita como soma (`partes` com `+`, `total` depois de `=`, em negrito); `aviso` em âmbar; complemento (o total do qual o escopo é parte) em `text-gray-500` depois de um divisor | `ResumoDoEscopo` (`components/ui/ResumoDoEscopo.tsx`) |

- ✅ **O número segue o escopo** (pedido confirmado pelo usuário em 29/11/2026). Com Torre A escolhida:
  `1.456 m² privativa + 880 m² comum = 2.336 m²  │ empreendimento 4.952 m²`. Com uma torre só, não há seletor nem
  complemento, e o resumo é o do empreendimento.
- ❌ **Não repetir na linha o que a tela já mostra** (29/11/2026, *"essa informações … na linha das abas das torres
  não ficou poluído e confuso?"*). A 1ª versão tinha "14 unidades" (já no botão "Torre A · 14"), "de 38 unidades"
  (já no contador da sub-aba), "(2 torres)" (já no seletor) e quatro cores: dez pedaços de dado com o mesmo peso,
  que repetiam o problema original em texto. Parte zerada não entra; com uma parte só, não há `=`.
- ✅ Detalhe que não cabe enxuto vai para o `title` do valor (ex.: Áreas comuns mostra `880,00 m² de áreas comuns`,
  e a quebra horizontal · vertical · demais e o gravado nas unidades ficam no `title`).
- ✅ **Uma caixa por nível.** A aba de nível 1 abre UM card; sub-abas, escopo, toolbar e tabela moram nele sem
  borda própria (o card da tabela §5.2 é a única caixa interna).
- ❌ Não usar `KpiCard size="xs"` com borda numa linha que já tem abas ou botões de escopo: lado a lado, tudo tem
  cara de botão. `xs` continua valendo no ribbon (§4.6).
- ℹ️ `bare` continua existindo para trilho dentro de barra de escopo (§5.3) ou de toolbar (`toolbarTop`). `nivel={2}`
  é para **aba dentro de aba**.
- ⏳ Ainda azul sólido nesta tela: o "Agrupar" ativo (`AgruparControles`, §6.12), usado em ~40 telas. Trocar é
  propagação, e a decisão fica com o usuário.

```tsx
<TabsBar nivel={2} tabs={abas} value={aba} onChange={setAba} />
<div className="flex flex-wrap items-center gap-x-5 gap-y-2">
  <SeletorDeTorre … />
  <ResumoDoEscopo                                     {/* ml-auto: à direita */}
    partes={[
      { valor: '1.456 m²', rotulo: 'privativa' },
      { valor: '880 m²', rotulo: 'comum', titulo: 'Das áreas comuns desta torre' },
    ]}
    total={{ valor: '2.336 m²' }}                      {/* opcional: liga as partes com + e = */}
    aviso="Faltam 880 m² do rateio"                    {/* opcional, âmbar */}
    complemento="empreendimento 4.952 m²"              {/* opcional, cinza, depois de um divisor */}
  />
</div>
```

### 19.2 Árvore lateral dentro de uma tela (2 níveis, sem tocar no sidebar global)

Quando uma tela tem **muitas seções irmãs e pelo menos um grupo com sub-seções**
(ex: `Settings.tsx` — 6 seções, uma reagrupando 5 sub-telas), a barra horizontal
do §19.1 deixa de caber bem. Use uma coluna de navegação à esquerda **dentro do
conteúdo da tela** — não confundir com o sidebar global nem com o §19: aqui é
sub-navegação de uma única tela, então o racional do §18 não se aplica.

Referência: `Settings.tsx` (2026-07).

```tsx
<div className="flex flex-col lg:flex-row gap-6 items-stretch lg:items-start">
  <aside className="w-full lg:w-64 shrink-0 bg-gray-50 border border-gray-100 rounded-[10px] p-2">
    {/* abaixo de lg: a árvore recolhe atrás deste botão (ver a nota "Abaixo de lg") */}
    <button type="button" onClick={() => setMenuAberto(a => !a)}
      aria-expanded={menuAberto} aria-controls="secoes-da-tela"
      className="lg:hidden flex items-center justify-between gap-2 w-full min-h-9 px-3 py-2 rounded-[6px] text-sm font-medium text-left text-gray-700 hover:bg-white/60 transition-all">
      <span className="flex items-center gap-2.5 min-w-0">
        <Menu className="w-4 h-4 shrink-0" />
        <span>Seção: <span className="text-blue-600">{secaoAtual /* "Grupo › Folha" */}</span></span>
      </span>
      <ChevronDown className={`w-4 h-4 shrink-0 transition-transform duration-200 ${menuAberto ? 'rotate-180' : ''}`} />
    </button>
    <nav id="secoes-da-tela" aria-label="Seções de …"
      className={`${menuAberto ? 'flex mt-1 pt-1 border-t border-gray-200' : 'hidden'} lg:flex lg:mt-0 lg:pt-0 lg:border-t-0 flex-col gap-0.5`}>
    {/* nó de raiz (folha navegável) — onClick: ativa a folha E fecha o menu */}
    <button className={`flex items-center gap-2.5 w-full px-3 h-9 rounded-[6px] text-sm font-medium transition-all ${
      isActive ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700 hover:bg-white/60'
    }`}>
      <Icon className="w-4 h-4" /> {label}
    </button>

    {/* nó de grupo (toggle, nunca navega sozinho) */}
    <button className={`flex items-center w-full px-3 h-9 rounded-[6px] text-sm font-medium justify-between transition-all ${
      hasActiveChild ? 'text-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-white/60'
    }`}>
      <span className="flex items-center gap-2.5"><Icon className="w-4 h-4" />{label}</span>
      <ChevronRight className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`} />
    </button>
    {isOpen && (
      <div className="mt-0.5 ml-4 pl-4 border-l border-gray-200 flex flex-col gap-0.5">
        <button className={`px-3 h-8 rounded-[6px] text-sm font-medium text-left transition-all ${
          isActive ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-400 hover:text-gray-600'
        }`}>{label}</button>
      </div>
    )}
    </nav>
  </aside>

  <div className="flex-1 min-w-0 space-y-6">{/* conteúdo da folha ativa */}</div>
</div>
```

> ✅ **Abaixo de `lg` (celular e tablet) a árvore recolhe** (17/11/2026). Ao lado da folha, ela tomava
> 256 dos 358 px úteis de um celular de 390. Num tablet de 768, com o menu global aberto, sobravam
> ~180 px para a folha. Por isso o ponto de quebra é `lg`, não `md`. Abaixo de `lg`:
> - a caixa vira largura total, acima da folha;
> - a lista fica atrás de um botão `lg:hidden` que diz a seção atual, com o grupo junto ("Seção:
>   Tributos e Impostos › INSS"), e tem `aria-expanded`/`aria-controls`;
> - escolher uma folha fecha a lista; abrir um grupo não fecha;
> - o nome da seção **quebra linha** (`min-h-9 py-2`), nunca `truncate`: o que fica só no `title`
>   some no toque;
> - pelo teclado, escolher uma folha devolve o foco ao botão, porque a lista some e levaria o foco
>   junto;
> - em qualquer largura, a folha ativa leva `aria-current="page"` e o nó de grupo leva
>   `aria-expanded`. Com a lista recolhida, o leitor de tela depende disso.
>
> De `lg` para cima nada muda. Referência: `Settings.tsx`; teste
> `__tests__/components/SettingsMenuCelular.test.tsx`.

> ✅ Folha ativa sempre `bg-white text-blue-600 shadow-sm` — mesma cor de "ativo"
> do §19.1. Nó de grupo nunca ganha `bg-white`/`shadow-sm` — só o texto vira
> `text-blue-600` quando algum filho está ativo.
> ✅ Indentação/chevron reaproveitam o vocabulário de `NavDropdown` (`Layout.tsx`):
> `ml-4 pl-4 border-l`, `ChevronRight` que gira `rotate-90`.
> ⚠️ **Quando usar cada um:** abas horizontais (§19.1) quando as seções são
> poucas (até ~6) e planas; árvore lateral (esta) quando há hierarquia de 2
> níveis na mesma tela; sidebar global (§19) quando é navegação entre módulos.

### 19.3 `tabsSlot` — abas do pai posicionadas antes dos KPIs do filho

**O conflito estrutural:** a anatomia exige `título → abas → KPIs`, mas as abas
costumam ser do componente **pai** enquanto título e KPIs são da tela filha.
Renderizar no pai põe as abas *antes* do título — fora de ordem. Foi exatamente
o erro em Contas a Pagar (2026-07-19): auditou-se `ContasPagarManager.tsx`
isolado, concluiu-se "tela sem abas", e a barra estava em
`ProjectFinancialManager.tsx` o tempo todo.

Antes de concluir que a §19 não se aplica, **procurar quem renderiza a tela**:

```bash
grep -rn "SuaTela" components/ --include=*.tsx | grep import
```

**Solução — `tabsSlot`** (implementada em `ProjectFinancialManager` →
`ContasPagarManager`, commit `cb6b0bd`): o pai monta a barra e passa como prop;
a tela a posiciona entre o título e os KPIs.

```tsx
// No pai: monta a barra uma vez
const tabsBar = ( /* card branco §19.1 com <Tabs>/<TabsList> + ação de export */ );

const TABS_RENDERED_BY_CHILD: TabKey[] = ['contas_pagar'];
const childOwnsTabsBar = TABS_RENDERED_BY_CHILD.includes(activeTab);

return (
  <div className="p-2 space-y-6">
    {!childOwnsTabsBar && tabsBar}
    {activeTab === 'contas_pagar' && <ContasPagarManager tabsSlot={tabsBar} … />}
  </div>
);
```

```tsx
// Na tela: prop opcional (ausente = usada fora do módulo, sem abas)
interface Props { tabsSlot?: React.ReactNode; }

<div className="space-y-6">
  <div>{/* 1. título */}</div>
  {tabsSlot}                       {/* 2. abas, na posição correta */}
  <div className="grid … mb-3">{/* 3. KPIs */}</div>
  <div className="… mb-3">{/* 4. escopo */}</div>
  <div>{/* 5. card da tabela */}</div>
</div>
```

> - Migrar mais uma aba = aceitar `tabsSlot` + listar em `TABS_RENDERED_BY_CHILD`.
> - **Efeito colateral na migração parcial:** ao alternar entre aba migrada e não
>   migrada, a barra "pula" de posição. É esperado e some quando todas migrarem —
>   vale avisar o usuário.
> - Alternativa (a que o Extrato usa): **um único componente dono de tudo** —
>   título via `Record<Aba, {titulo, subtitulo}>`, KPIs e abas no mesmo arquivo.
>   É o alvo final; `tabsSlot` é o caminho incremental quando os filhos já existem
>   separados.

### 19.4 `chromeSlot` — quando o pai monta abas §19.1 **e** botões §5.3

`FiscalModule.tsx` foi auditado, declarado "100% conforme" (cada arquivo lido
isoladamente estava certo) e mesmo assim saiu fora de ordem (na regra vigente
em 2026-07-19, `título → KPIs → abas`): abas e botões (ambos no pai)
apareciam *antes* dos KPIs, que vivem em cada filho
(`FiscalDocuments`/`FiscalJobs`/`FiscalRules`). O usuário só pegou com um print.
Com a ordem atual (`título → abas → KPIs`) esse arranjo específico passaria a
estar correto — mas a lição do episódio continua valendo: **auditar arquivo
por arquivo não basta quando título/abas e KPIs/botões pertencem a
componentes diferentes — o que importa é a ordem no HTML final.**

Generalização do `tabsSlot`: quando o pai monta **mais de um bloco de cromo**
(abas §19.1 + botões §5.3), combine num único `chromeSlot` e passe pronto — não
dois props separados, para não arriscar o filho renderizá-los fora de ordem:

```tsx
// No pai: um único nó combina abas + botões, na ordem entre eles que o §19.3/§5.3 pede
const chromeSlot = (
  <>
    <div>{/* abas §19.1 */}</div>
    <div>{/* botões §5.3 — escopo à esquerda, ação primária à direita */}</div>
  </>
);

{page === 'documents' && <FiscalDocuments chromeSlot={chromeSlot} … />}
{page === 'admin'     && <FiscalJobs      chromeSlot={chromeSlot} … />}
{page === 'rules'     && <FiscalRules     chromeSlot={chromeSlot} … />}
```

```tsx
// Em CADA filho — não só no que está sendo editado no momento
<div className="grid … mb-3">{/* 2. KPIs desta aba */}</div>
{chromeSlot}                  {/* 3+4. abas e botões do pai, nesta posição */}
<div>{/* 5. toolbar acoplada + tabela */}</div>
```

> Diferença para o `tabsSlot` (§19.3): lá só a aba migrada tinha KPI puxando a
> barra pra baixo, então dava para migrar uma de cada vez. Aqui, **se todas as
> abas do módulo têm KPI próprio**, não existe posição neutra para o cromo — ele
> tem que ir para dentro de **todas** de uma vez, ou nenhuma fica certa.

---

### 19.5 Ribbon de editor — comandos por disciplina em abas (2026-09-13)

Quando uma tela é um **editor** com dezenas de comandos de naturezas diferentes
(a Planta Inteligente tinha ~25 controles numa barra que quebrava em três
linhas e 15 seções empilhadas no painel lateral), a barra única e o acordeão
deixam de servir. O componente canônico é **`components/blueprint/Ribbon.tsx`**
— **genérico** (importa só React; é parametrizado por `Id extends string`) e
importável de qualquer tela, apesar da pasta. Em uso: Planta Inteligente
(13/09) e Engenharia › Planejamento (`schedule/ScheduleHeader.tsx`, 21/09 —
*"se inspire na implementacao de ícones e organizacao de menu bar utilizado em
incoporação < planta inteligente e aplique em Gestão de Planejamento"*) e
Engenharia › Orçamento Analítico (`BudgetRibbon.tsx`, 21/11/2026 — *"engenharia >
orçamentos: implemente menu e botões como foi implementado em incorporação >
planta inteligente"*; sem seletor de vista: abas Estrutura · Orçamento · Análise ·
Vista, acesso rápido com Expandir/Recolher, Análises e Arquivo com tela cheia; nome e
base de preço na `cauda` do acesso rápido; KPIs `size="xs"` (§4.6), pendências e
"Novo grupo" no slot `direita`):

- **linha 1** — trilho de abas do §19.1 (`role="tab"`, ativa `bg-white
  text-blue-600 shadow-sm`), com um slot `esquerda` para o que se usa o tempo
  todo (o seletor de vista) e o slot `direita` (o estado/aviso e a ação
  primária §17, encostados na borda). O **acesso rápido** — botões só de
  ícone, sempre visíveis em qualquer aba — vai no slot `acessoRapido`: linha
  própria sob as abas, alinhada à esquerda, em grupos com alça que o usuário
  arrasta (`blueprint/AcessoRapido.tsx`, ordem persistida por editor). A Planta
  tem ~30 (desfazer, refazer, copiar, colar, vistas, zoom…); o Planejamento
  (16/11/2026 — *"implemente menu e botões em engenharia > planejamento como
  foi implementado em incorporação > planta inteligente"*) tem as 12 vistas em
  três grupos, Expandir/Recolher a EAP (só em Tabela/Gantt) e Arquivo
  (importar, PDF, Excel, CSV, **tela cheia**). O botão é o
  **`BotaoDoAcessoRapido`** de `Ribbon.tsx` (borda, `p-1.5`, `title` +
  `aria-label` = rótulo, `aria-pressed` só em modo; desligado com
  `cursor-not-allowed`, **sem** `pointer-events-none`, para o `title` com o
  motivo aparecer). Grupo que a vista não admite não é passado. A tela cheia
  mora no acesso rápido nos três editores: à vista em qualquer aba;
- **recolher a faixa** — `recolhido`/`onRecolher` no `Ribbon`: a setinha ao
  lado das abas, ou duplo clique numa aba, deixa só a fileira das abas (o
  clique numa aba devolve tudo). Estado persistido por editor
  (`blueprint:ribbonRecolhido`, `schedule:ribbonRecolhido`,
  `orcamento:ribbonRecolhido`). A barra de opções
  (linha 3) fica fora do `Ribbon` e continua à vista recolhida;
- **linha 2** — o painel da aba ativa: `GrupoDoRibbon`s com o rótulo em caixa
  alta `text-[10px] text-slate-400` **embaixo** dos controles, divisória à
  direita, `flex-wrap`; `BotaoDoRibbon` (ícone lucide `h-4 w-4` + rótulo,
  `aria-pressed` quando é modo, `contagem`, `perigo` vermelho);
- **linha 3** — `BarraDeOpcoes`: só o que a ferramenta ATIVA pergunta, começando
  pelo NOME dela (é o que responde "por que está saindo janela?" quando o
  ribbon está noutra aba). Sempre presente enquanto se desenha, para o canvas
  não pular de altura. No Planejamento a "ferramenta" é a vista: em Tabela e
  Gantt a barra traz a escala de tempo e o período; nas demais não existe.
  ⚠️ No Planejamento ela **não fica no card do ribbon**: é a faixa de topo do
  card da Tabela/Gantt (`BarraDeOpcoesDaGrade`, 21/11/2026 — *"A barra (Gantt;
  Dia; Sem; Mês; Ano; Início; Término) inves de estar acoplada ao menu deve
  estar acoplada a tabela no timeline"*). Escala e período comandam a grade,
  então moram colados nela; o card do ribbon termina nas abas/painel.

Companheiros genéricos, em `components/ui/`:

- **`MenuDeVistas.tsx`** — o seletor do slot `esquerda`: botão fechado com
  ícone + nome da vista atual, popover `role="menu"`/`menuitemradio`, itens em
  **grupos** com cabeçalho em caixa alta (doze vistas corridas não se leem).
  A Planta ainda usa o próprio `blueprint/SeletorDeVista.tsx` (acoplado a
  `VistaBlueprint`) — consolidar sobre este quando alguém tocar lá.
- **`MenuDoRibbon.tsx`** — o botão do painel que, em vez de agir, pergunta:
  lista de itens ligáveis (`menuitemcheckbox` + `aria-checked`, bolinha de cor
  opcional), contagem no gatilho para o menu fechado não esconder o estado,
  `cabecalho` e `rodape` para ações da lista ("Ver todas", "Focar Gantt").
  Substituiu os três dropdowns feitos à mão que viviam no cabeçalho das
  grades do Planejamento (Colunas, Níveis, Natureza).

> ✅ **Aba vazia não aparece.** As abas vêm filtradas pelo estado (vista, modo);
> a persistida que deixou de existir cai na primeira (`abaEfetiva`).
> ✅ Aba **contextual** (a "Modificar" do Revit) usa verde (`emerald`), não azul:
> ela aparece e some com a seleção, e não pode se confundir com navegação.
> ✅ O `role="toolbar"` envolve as DUAS primeiras linhas — quem procura "a barra
> de ferramentas" acha o seletor de vista e o desfazer dentro dela.
> ⚠️ Comandos moram no ribbon; **propriedades da seleção e navegação** ficam no
> painel lateral; **relatórios** (tabelas largas) vão para um dock inferior —
> não misturar as quatro naturezas num acordeão só, que foi o defeito de origem.
> ✅ **Visibilidade por disciplina é navegação** e mora no painel lateral: a
> seção **Camadas** da Planta (`blueprint/PainelCamadas.tsx`, 04/10/2026 —
> *"cada um destes módulos … como se fossem camadas … exibir/ocultar …
> localizado no painel lateral direito"*). Uma linha por disciplina (as com
> subcamadas expandem com o chevron do §19.2), contagem em `bg-slate-100
> rounded-[6px] text-[11px]`, e três toggles por linha — meio-tom, olho,
> isolar — no **botão plano** `p-1 rounded-[6px] hover:bg-slate-100` com ícone
> `h-3.5`, o mesmo `Olho` do painel Componentes. ⚠️ Não é o `<ActionIconButton>`
> (§9.2): aquele é ação de linha de tabela, com borda e sombra; aqui são
> toggles de estado numa lista densa (`aria-pressed`, `mixed` no grupo parcial),
> e três botões com borda por linha num painel de ~320px virariam uma grade de
> caixinhas. Ação de lote da seção ("Mostrar todas"/"Ocultar todas") segue o
> "Mostrar tudo" de Componentes; desligada quando não teria efeito, com o
> motivo no `title`.
> ✅ **Vista ≠ comando.** As doze "abas" do Planejamento (Tabela, Gantt, Curva
> S, Recursos…) eram VISTAS num trilho §19.1, com três emojis de ícone; no
> ribbon elas são o seletor da esquerda (ícone lucide, três grupos), e as abas
> viram comandos por natureza (Estrutura · Cronograma · Orçamento · Vista; a
> aba Exportar existiu até 16/11/2026 e virou o grupo Arquivo do acesso
> rápido). Comando que só faz sentido com a grade na tela (Estrutura, Vista)
> some nas outras vistas; a aba salva cai na `preferida` (Cronograma).
> ✅ Numa **página** (não num editor de tela inteira), o ribbon vai dentro do
> card de cromo do §19.1 (`rounded-[10px] border shadow-sm`) — **sem
> `overflow-hidden`**, porque os menus são `absolute` e seriam cortados.
> ❌ Nenhum comando escondido num menu `···` de overflow: foi assim que oito
> comandos do Planejamento (baseline, what-if, exportações, auto equipe,
> cargos, limpar) ficaram invisíveis. Se não cabe na barra, a resposta é uma
> aba, não um `···`.

## 20. CABEÇALHO DE TELA (título + subtítulo + KPIs)

Todo container raiz usa `space-y-6` (não `space-y-4/5/8`). O bloco de título é
uma `<div>` simples — nunca embrulhado em card, banda colorida ou "hero" —
contendo só `<h1>` + `<p>`, seguido **imediatamente** pelo grid de `KpiCard`:

```tsx
<div className="space-y-6">
  <div>
    <h1 className="text-3xl font-black text-gray-900 tracking-tight">Meus Fornecedores</h1>
    <p className="text-gray-500 text-sm mt-1.5 font-medium">Gerencie sua rede de parceiros e fornecedores.</p>
  </div>

  <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
    <KpiCard ... />
  </div>
  {/* ...toolbar, tabela... */}
</div>
```

Referência: `SupplierList.tsx`, `ClientList.tsx`, `InvestorList.tsx`.

> ℹ️ **Subtítulo em `text-gray-500` desde 28/10/2026.** Era `text-gray-400`: medido em
> produção a 2,49:1 sobre o fundo da página, abaixo dos 4,5:1 do WCAG AA (Financeiro ›
> Conciliação Bancária, `docs/planos/2026-10-28-conciliacao-dashboard-confianca.md`, passo 6).
> Mesma troca já feita na legenda do `KpiCard` (§4). As telas que ainda têm `text-gray-400`
> no subtítulo migram ao serem tocadas — não é varredura.

> ✅ `<h1>` solto, **nunca dentro de card/hero/banda colorida**. Subtítulo sempre
> `mt-1.5` (não `mt-1`, não `mt-0.5`, não ausente).
> ✅ Nenhum componente de listagem deve embrulhar seu título num card só porque o
> resto é card — o título é conteúdo de página. Corrigido em
> `FinancialRegistryManager.tsx` (estava dentro do card com `h2 text-2xl`).
> ✅ Toda tela com título tem que TER um título — `OrganizationUsers.tsx` (aba
> Usuários) não tinha `<h1>`, ia direto pra barra de sub-abas. Corrigido em 2026-07-11.
> ✅ Se a tela tem abas (§19.1) e cada aba muda o assunto, título/subtítulo mudam
> junto (um `Record<Aba, {titulo, subtitulo}>` no topo do arquivo).
> ❌ **Não é a mesma coisa que os cabeçalhos "hero"** (fundo escuro/gradiente,
> `h1` branco `text-4xl`, ex: `RentalsModule.tsx`, `SalesModule.tsx`,
> `ProjectOverview.tsx`) — são linguagens visuais deliberadamente
> diferentes, não inconsistência a corrigir aqui. Não migre sem decisão
> explícita (seria redesign). Já migrados por decisão explícita:
> `LaborModule.tsx`; `OpuraAssetsModule.tsx` (2026-09-20 — card + breadcrumb
> "Corporativo / Gestão de Bens" viraram `h1` + `p`; os botões ficaram à
> direita do título no tamanho compacto do §17); `EmpreendimentoModule.tsx`
> (a lista já é `h1` + `p`); `empreendimento/EmpreendimentoDetail.tsx`
> (2026-11-21, pedido do usuário: *"o título da tela esta em padrão diferente do
> restante do app. Parece que esta dentro de um card"* — saíram o card branco, o
> ícone-bolha e o `h1 text-2xl`; ficou seta §23.1 + `h1 text-3xl` + subtítulo
> `ml-12`, status/tipo na linha do título, ações à direita).

### 20.0.1 Título com botões à direita — os botões descem, o título nunca é espremido (04/12/2026)

Quando a linha do título também leva botões (exportar, ação primária §17), **quem cede é a fila de
botões**: ela desce para baixo do título quando não cabe. O título nunca encolhe abaixo da própria
largura.

```tsx
<div className="flex flex-wrap items-center gap-x-6 gap-y-3">
  <div className="min-w-0 flex-[1_1_20rem]">
    <h1 className="text-3xl font-black text-gray-900 tracking-tight">Contas a Pagar</h1>
    <p className="text-gray-500 text-sm mt-1.5 font-medium">…</p>
  </div>
  <div className="flex flex-wrap items-center gap-2 ml-auto">{/* botões */}</div>
</div>
```

> ❌ **Não use `flex flex-col md:flex-row … justify-between`** em linha nova. Entre 768 e ~1100 px
> (tablet) o bloco do título encolhia até a palavra mais longa e o `<h1>` quebrava palavra por
> palavra ("Contas / a / Pagar", "Pedidos / de / Compra"). Corrigido em Contas a Pagar, Pedidos,
> Obras, Tarefas, Boletos a Pagar e Gestão de Documentos; as demais telas migram quando forem tocadas.
> ℹ️ `flex-[1_1_20rem]`: o título pede 20rem (320 px, cabe um `<h1>` de três palavras) e cresce com
> o que sobrar. `ml-auto` mantém os botões à direita mesmo quando descem para a linha de baixo.

### 20.1 Ritmo de espaçamento do cromo — 24px até as abas, 12px depois

O `space-y-6` (24px) do container raiz governa o **conteúdo** — título → abas, e
o último bloco de cromo → tabela. Já as barras de cromo empilhadas entre abas e
tabela (KPIs §4 → botões §5.3 → toolbar acoplada §5.2) respiram **12px** entre
si: são controles da mesma tarefa.

```tsx
<div className="space-y-6">
  <div>{/* h1 + p — §20 */}</div>

  {/* mb-3 quebra o ritmo de 24px a partir daqui: abas e cromo são um bloco só */}
  <div className="... rounded-[10px] border border-gray-100 shadow-sm mb-3">{/* abas — §19.1 */}</div>
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-3">{/* KpiCard — §4 */}</div>
  <div className="... rounded-[10px] border border-gray-100 shadow-sm mb-3">{/* botões — §5.3 */}</div>

  <div>{/* toolbar acoplada + tabela — §5.2 */}</div>
</div>
```

> ✅ **`mb-3` no filho, não `space-y-3` no pai.** No Tailwind v4 o `space-y-6`
> compila com `:where()`, que zera a especificidade, então qualquer `mb-*` no
> filho vence limpo. **Não** vale para o Tailwind v3 (a técnica quebraria
> silenciosamente).
> ✅ O `mb-3` vai no **elemento de cima** de cada par: abas, KPIs e botões
> carregam `mb-3`; a toolbar acoplada não carrega nada (usa o `space-y-6`).
> ❌ Não aplicar `mb-3` no bloco de título — o respiro de 24px entre `<h1>` e
> abas separa "identidade da tela" de "controle da tela". Regra rápida: 24px
> sempre que a pergunta muda; 12px enquanto for a mesma pergunta.
> ℹ️ Referência: `BankReconciliation.tsx` (aba Extrato), 2026-07-16; ordem
> abas/KPIs corrigida em 2026-08-02.

### 20.2 Gutter do container — 16px no mobile, 24px no desktop

O respiro entre a moldura do app (sidebar, barra superior) e o conteúdo da tela
**não é decisão da tela**. Ele mora num lugar só:

```tsx
// components/Layout.tsx — <main>
<main className="flex-1 overflow-y-auto [scrollbar-gutter:stable] p-4 md:p-6 relative">
```

> ✅ **A área de conteúdo mostra a barra de rolagem** (15/10/2026). Até então era
> `scrollbar-hide`, e tela longa ficava sem o indicador de quanto falta. A barra é a
> do app (8px, alarga ao se aproximar). `[scrollbar-gutter:stable]` reserva o espaço
> sempre, para o conteúdo não pular 8px entre tela curta e longa — a borda direita
> do conteúdo fica a 24px + 8px da moldura. O menu lateral continua `scrollbar-hide`:
> é curto e quase nunca rola.

| | Gutter |
|---|---|
| Mobile (< 768px) | **16px** — piso; abaixo disso o conteúdo cola na borda |
| Desktop | **24px** — régua de app denso de dados; casa com o `px-6` das células (§6.6) |

> ✅ **A tela não declara padding lateral nem superior própria.** A raiz é
> `space-y-6 pb-20` e nada mais. Se você escreveu `px-*`/`pt-*` na raiz de uma
> tela, ou está duplicando o gutter ou está brigando com ele.
> ✅ **Full-bleed** (banner sangrando até a borda) é o único caso que cancela o
> gutter, e os valores **têm que acompanhar** o `<main>`: `-mx-4 md:-mx-6`.
> Com `md:-mx-8` contra um `md:p-6` sobra margem negativa e nasce scroll
> lateral. Origem do caso: `SupplierDashboard.tsx` (casca do portal público)
> — que em 2026-08-19 deixou de precisar do full-bleed, porque a casca passou
> a ser dona do gutter (§20.2.1). A regra continua valendo para quem cancelar
> o gutter do `<main>` de verdade.
> ❌ Não mexer no `<main>` para consertar UMA tela — é o container de todas.
> ℹ️ **Por que 24px e não 32px:** o vão do topo pesa mais do que mede. O `h1`
> de §20 é 30px numa caixa de linha de 36px, então ~8px de meia-entrelinha
> entram no espaço percebido — os 32px antigos liam como ~40px, e a tela
> gastava 324px (32% de um viewport de 1000px) antes da primeira linha de
> dado. Medido em `RentalsModule.tsx` com Playwright, 2026-08-07; a razão
> resultante entre o vão acima do título (~32px ópticos) e o de baixo (24px,
> §20.1) é 1,33:1, dentro da faixa saudável de 1,3–1,8:1.

### 20.2.1 Fora do `<Layout>` — Portais e acesso por link público NÃO herdam o gutter

O gutter de §20.2 só existe porque o `<main>` do `Layout.tsx` embrulha a tela.
Existe uma classe inteira de telas que **nunca passa por ali**: os guards de
acesso público em `App.tsx` (`if (portalToken) return <PortalTokenGate ... />`
e os equivalentes de corretor/parceiro/fornecedor/investidor/cliente) rodam
**antes** de `<Layout>` ser montado. O mesmo vale para `BrokerPortal.tsx` e
`partner/PartnerPortal.tsx` em modo standalone: são casca própria (`h-screen`,
header e `<main>` inclusos), não filhos do `<main>` do Layout.

> ✅ Cada uma dessas cascas próprias **repete o mesmo valor** à mão —
> `p-4 md:p-6` (ou `-mx-4 md:-mx-6` se for cancelar um pai que já tem
> padding). Não existe herança automática aqui; é responsabilidade de quem
> escreve a casca.
> ❌ **Não copie o padding "que já estava lá" sem checar contra este valor.**
> Foram encontrados três desvios reais, nenhum causado pela mesma pessoa/dia —
> prova de que sem um valor de referência escrito, cada wrapper novo inventa
> o próprio número:
>   - `App.tsx` (Portal do Fornecedor, guard de token) — era `md:p-8`, o padrão
>     **antigo** (32px), nunca migrado por viver fora do Layout. Desde
>     2026-08-19 o guard não aplica padding nenhum: quem carrega o
>     `p-4 md:p-6` é a casca standalone do `SupplierDashboard`, como no
>     Portal do Investidor. Com isso o full-bleed `-mx-4 -mt-4` que existia
>     na casca deixou de ser necessário e foi removido.
>   - `App.tsx` (Portal do Investidor, guard de token) e `BrokerPortal.tsx`
>     (standalone) — `p-6` fixo, sem o piso `p-4` do mobile.
>   - `fiscal/FiscalModule.tsx` — `px-7 py-6` (28px, valor que não existe em
>     nenhuma outra tela) num wrapper que já vive **dentro** do `<main>` do
>     Layout — chegava a somar com o gutter do Layout em vez de substituí-lo,
>     deixando Fiscal com MAIS respiro que qualquer outra tela do sistema.
> ⚠️ **`h-full` não convive com `-mt`/`-mb` de cancelamento.** `h-full` mede
> 100% do conteúdo já com o padding do pai descontado; uma margem negativa no
> eixo vertical desloca a caixa sem esticar a altura, sobrando um vão do
> tamanho da margem na borda oposta (medido com Playwright em
> `fiscal/FiscalModule.tsx`, 2026-08-08). Nesse caso cancele só o eixo
> horizontal (`-mx`) e aceite o padding vertical duplicado — invisível numa
> caixa que rola, ao contrário do lateral, que dobra a margem visível.
> ℹ️ Referência: `App.tsx:204,344`, `BrokerPortal.tsx:586`,
> `partner/PartnerPortal.tsx:1084`, `fiscal/FiscalModule.tsx`, 2026-08-08.
> ℹ️ Também é casca própria a **página de login exclusiva dos portais** —
> `portal/PortalLogin.tsx` (2026-10-16; um componente, cinco entradas em
> `lib/entradasDoPortal.ts`): o `<main>` do formulário carrega `p-4 md:p-6` à
> mão. O vocabulário dessa tela (painel de identidade a partir de `lg`, logo na
> coluna do formulário, inputs `h-10 rounded-[6px]`, botão §17 na cor do portal,
> rótulo §21, botão desabilitado com o motivo) vive no componente — tela de
> entrada nova de portal usa `PortalLogin` com uma entrada nova, não copia.

### 20.3 Exceção — saudação da Central ("Bom dia", 11/11/2026)

**Decidido com o usuário em 10/11/2026** (`docs/planos/2026-11-10-central-bom-dia.md`,
referência: reel do CarePath AI). A tela de entrada (`components/CentralControle.tsx`)
abre com "Bom dia, {nome}" em vez do par `h1 font-black` + subtítulo:

```tsx
<h1 className="text-[32px] md:text-[40px] leading-tight font-medium text-gray-900 tracking-[-0.02em] [text-wrap:balance]">
  Bom dia, Ana
</h1>
<p className="text-gray-500 text-base mt-1.5 max-w-[60ch]">12 itens precisam de você hoje: …</p>
```

- **Maior e mais leve** que o §20 (40px, peso médio): é uma saudação, não o rótulo de
  uma lista. Continua **solto** — nada de card, banda colorida ou hero.
- O subtítulo é a **frase-resumo do dia** (só as partes ≠ 0), não uma descrição da tela.
- Aparece **sem esperar o banco** (nome + hora); a frase mostra esqueleto até a contagem.
- Entrada curta uma vez (`.central-entra`, `index.css`), nenhuma com `prefers-reduced-motion`.
- **Movimento da tela** (classes `.central-*` em `index.css`; 11/11/2026) — o movimento
  explica o que mudou, nunca se repete ao atualizar:
  - **Item resolvido** (concluir tarefa, aprovar/rejeitar): o ícone enche de verde na
    hora, a linha recolhe em 220ms (`.central-recolhe` + `data-saindo`) e só então o
    item sai do estado — é aí que "Seu dia" acende um segmento. A gravação no banco
    NÃO espera a animação. O novo "Mais urgente" entra no lugar (`.central-troca`).
  - **Grupo da fila** abre/fecha deslizando (grade `1fr ↔ 0fr`); fechado fica no DOM
    com `inert`. Trocar de pílula esmaece a fila; esqueleto → dado esmaece (200ms).
  - **Primeira carga:** medidor varre o arco (máscara) e barras de Obras crescem, no
    tempo e curva do número que sobe (700ms, expo-out). Atualizar não repete.
  - **Contadores** das pílulas e dos grupos trocam descendo de cima quando o valor
    MUDA (`NumeroQueTroca`); a frase-resumo esmaece no lugar (o `<p aria-live>` fica).
  - **Dia fechado:** quando o último pendente sai (havia >0, agora 0), os quadradinhos
    de "Seu dia" sobem e voltam em onda, uma vez (`.central-dia-fechado`). Abrir a tela
    com o dia já zerado não comemora.
  - **Foco:** se o item resolvido sai e o foco ficou perdido (`<body>`), ele vai para
    quem ocupou o lugar — mesmo grupo e índice, ou o novo "Mais urgente"; senão o
    cabeçalho do grupo. Foco que está em outro lugar não é tocado.
  - **O que mudou ao Atualizar** (`Realce`): o número de cartão que mudou desde o
    último "Atualizar" ganha fundo âmbar que esmaece em ~1,4s (no cartão azul,
    branco translúcido). A primeira carga e o "Tentar de novo" não marcam; se nada
    mudou, nada pisca. É cor, não movimento: fica com menos movimento também.
  - **Caixa 30/60/90:** o período anterior fica esmaecido (`opacity-40`) até o novo
    chegar e volta em 150ms — sem esqueleto, sem a linha crescer, sem mudar a altura.
    Organização nova volta ao esqueleto (o dado velho é de outra empresa).
  - `prefers-reduced-motion`: nada desloca nem cresce; o item resolvido só esmaece
    no lugar e sai; contadores só esmaecem; sem onda.

> ❌ Não copiar para outras telas: a exceção é da tela de entrada. Lista, cadastro e
> painel analítico seguem o §20.

### 20.4 Exceção — KPIs na linha do título, à direita (13/11/2026)

> ⚠️ **Superada em 21/11/2026 no próprio Orçamento Analítico:** a tela ganhou o ribbon
> (§19.5); o título virou `sr-only` e os KPIs foram para o slot `direita` em
> `KpiCard size="xs"` (§4.6). O formato abaixo fica registrado para outra tela que peça
> KPIs na linha do título.

**Onde:** Engenharia › Orçamento Analítico (`BudgetEditor.tsx`), por pedido
explícito do usuário. Os três cards (Preço Final, Custo Direto, BDI) deixaram a
faixa própria abaixo da toolbar de botões e passaram a ocupar a linha do
`<h1>`, alinhados à direita. Antes era "Preço Venda"; o nome agora é **Preço Final**.

```tsx
<div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
  <div>{/* h1 + p — §20, intactos */}</div>
  <div className="flex flex-wrap items-center justify-end gap-3 ml-auto">
    <KpiCard size="lg" className="shrink-0" label="Preço Final" ... />
    <KpiCard size="sm" className="shrink-0" label="Custo Direto" ... />
    <KpiCard size="sm" className="shrink-0" label="BDI (25%)" ... />
    {/* indicador de pendências (ícone + contador), se houver, fecha a fila */}
  </div>
</div>
```

> ✅ Os KPIs continuam sendo `KpiCard` (§4) com quebra de simetria (§4.2): o
> principal em `size="lg"`, os outros em `sm`. Só mudou **onde** moram.
> ✅ `flex-wrap` + `ml-auto`: sem largura para os quatro lado a lado, o grupo da
> direita quebra para baixo do título, ainda à direita — nunca espreme o card
> nem corta o valor (`shrink-0` em cada um).
> ❌ Não é regra geral: telas de lista/cadastro seguem o §20 (KPIs em grade
> abaixo do título). Esta forma só vale onde o pedido for explícito e a tela
> tiver poucos KPIs (≤ 3 + um indicador).

---

## 21. RÓTULO DE CAMPO E TÍTULO DE MODAL (formulários)

**Origem:** até 2026-07-15 os modais de formulário usavam `font-black uppercase
tracking-wider/widest` no título (`<h3>`/`<h4>`) e em todo `<label>` — o mesmo
estilo "gritado" que as §6.2/§8/§17 já removeram de tabela/badge/botão.
`SupplierModal.tsx` ainda usa o estilo antigo — **não é referência**, é o padrão
sendo deprecado a partir de `OpuraDocsModule.tsx`.

**Título de modal (`<h3>`):** sentence case, sem `uppercase`/`tracking-wider`. O
peso continua `font-black`:

```tsx
<h3 className="font-black text-slate-800 text-lg">Editar Metadados</h3>
```

**Rótulo de campo (`<label>`):** troca `text-form-label font-black uppercase
text-slate-400 tracking-wider` por `text-xs font-semibold text-slate-500` —
mesmo vocabulário do `<thead>` sentence case (§6.2):

```tsx
<label className="text-xs font-semibold text-slate-500">Nome do Documento</label>
```

> ✅ O texto do rótulo já deve estar em capitalização normal no código.
> ✅ **Badge/pill dentro de modal também segue §8** — histórico de versões,
> pareceres e trilha de auditoria de `OpuraDocsModule.tsx` viraram texto colorido
> simples.
> ✅ **Barra de sub-abas dentro de um modal** segue o vocabulário do §19: `h-9`,
> `text-sm font-medium`, sem `uppercase`/`tracking-wider`/`font-black`.
> ❌ Não é exceção "é só um modal" — o critério é sobre o elemento, não onde mora.
> ℹ️ **Exceção real:** token literal de máscara (`OBRA`, `DISCIPLINA`, `NUMERO`,
> `REVISAO`) continua em caixa alta porque é o nome exato do placeholder (como as
> siglas do §6.2). Também não se aplica a preview de impressão (etiqueta QR de
> canteiro em `#printable-qr-label`).
> ✅ **Caixa alta saiu do app inteiro (11/11/2026).** Nasceu de correção pontual em
> `OpuraDocsModule.tsx`; depois da padronização da altura dos campos (§30), uma
> varredura achou 470 `<label>` e 293 títulos (`<h2>`/`<h3>`/`<h4>`) com `uppercase`
> (ex.: "CONDIÇÃO DE PAGAMENTO" na Nova cotação). Regra aplicada por codemod:
> - `<label>` → `text-xs font-semibold text-slate-500`, mantendo as classes de layout
>   (`block`, `mb-*`, `flex`…) e a cor de destaque quando o painel é colorido
>   (`text-emerald-700`, `text-blue-100`…);
> - `<label>` que é botão (`cursor-pointer`: upload, checkbox) e títulos → só perdem
>   `uppercase`/`tracking-*` (peso, tamanho e cor ficam; `text-[8–11px]` vira `text-xs`).
>
> 🔒 Trava: `__tests__/rotuloSemCaixaAltaGuard.test.ts` (catraca — o BASELINE só
> diminui). Fora dela, por vocabulário próprio: portais §24, páginas públicas, Torres
> (§31) e `CartaoRecibo`. No BASELINE, de propósito: folhas de relatório para
> impressão (`ReportViewer`, `DiaryReportViewer`), cabeçalhos de seção dos painéis
> laterais da Planta e os trechos de `InvestorDashboard`/`SupplierDashboard`
> compartilhados com o portal.
> ✅ **Um estilo só (11/11/2026, pedido do usuário):** sem a caixa alta, a Nova cotação
> ficou com dois estilos de rótulo no mesmo formulário. Os 548 rótulos de campo em outro
> estilo (`text-sm font-medium text-gray-700`, `text-xs font-bold text-gray-600`,
> `text-form-label …`) viraram o §21. **Não muda:** `<label>` que envolve
> checkbox/radio/input (texto de OPÇÃO, fica `text-sm`), `<label>` sem classe de
> tipografia (herda do bloco), `cursor-pointer`/`sr-only` e cor de destaque.
> 🔒 Trava: `__tests__/rotuloPadraoGuard.test.ts` (catraca).

---

## 22. ATUALIZAR ESTADO LOCAL EM VEZ DE RECARREGAR A TABELA INTEIRA

**Origem:** `BoletoManager.tsx` (Captura de Boletos) recarregava a lista
inteira — boletos + centros de custo + obras + fornecedores, 4 consultas —
depois de qualquer criação, edição ou exclusão de **um único** item. Além do
custo de rede desnecessário, isso tinha um efeito colateral visível: abrir a
edição substitui a lista pelo formulário (página cheia); ao voltar, a `<div
overflow-auto>` da tabela é **recriada do zero** e o navegador zera o
`scrollTop` — na prática, "depois de editar, a tela sempre volta pra primeira
linha". Corrigido em 2026-07-28 trocando os três `carregar()` (criar/editar,
excluir 1, excluir em lote) por atualização direta do array em estado, e
restaurando o `scrollTop` salvo antes de abrir a edição.

### Criar/editar (formulário retorna o registro salvo)

```tsx
function handleSaved(updated: Item) {
    // Se a lista já é filtrada no servidor (status, obra, etc. — ver carregar()),
    // um item que deixou de bater com o filtro atual tem que ser removido, não
    // inserido, senão ele "vaza" para a aba/filtro errado.
    const combinaComFiltro = filtroStatus === 'todos' || updated.status === filtroStatus;
    setItens(prev => {
        const existe = prev.some(i => i.id === updated.id);
        if (!combinaComFiltro) return prev.filter(i => i.id !== updated.id);
        return existe ? prev.map(i => (i.id === updated.id ? updated : i)) : [updated, ...prev];
    });
}
```

### Excluir (1 item ou em lote)

```tsx
// 1 item
setItens(prev => prev.filter(i => i.id !== deletedId));

// Lote — só remove os que o backend confirmou (Promise.allSettled)
const excluidosIds = new Set(alvos.filter((_, i) => resultados[i].status === 'fulfilled').map(a => a.id));
setItens(prev => prev.filter(i => !excluidosIds.has(i.id)));
```

### Preservar scroll ao abrir edição em página cheia

Quando a edição substitui a lista por um componente de página cheia (em vez de
modal sobreposto), guardar o `scrollTop` do container rolável antes de trocar,
e restaurar depois de fechar (o container só existe de novo no próximo frame):

```tsx
const scrollContainerRef = useRef<HTMLDivElement>(null);
const savedScrollTopRef = useRef(0);

function abrirEdicao(item: Item) {
    savedScrollTopRef.current = scrollContainerRef.current?.scrollTop ?? 0;
    setEditing(item);
    setIsModalOpen(true);
}

function fecharModal() {
    setIsModalOpen(false);
    setEditing(undefined);
    requestAnimationFrame(() => {
        if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = savedScrollTopRef.current;
    });
}
```

> ✅ Só recarregue a lista inteira quando o backend não devolve o registro
> completo, ou quando a operação afeta muitos itens de forma não previsível
> (ex: importação em lote que não retorna os itens criados).
> ⚠️ **Pendência de propagação:** corrigido em `BoletoManager.tsx` e, em
> 18/09/2026, em `ContasReceberManager.tsx` (baixa, estorno, troca de status,
> exclusão e baixa em lote atualizam a linha local via
> `aplicarStatusLocal` — espelho do CASE da view — e só o KPI de inadimplência
> é reconsultado, sem spinner; criar/editar continua recarregando porque o
> modal não devolve o registro). Outras telas do sistema (Contas a Pagar,
> Fornecedores, Clientes, Obras, Locações etc.) ainda chamam recarga completa
> depois de criar/editar/excluir um item — não tratar como "resolvido no app
> inteiro". Ao tocar em qualquer tabela com esse padrão, aplicar a mesma
> correção.
>
> **Corolário (mesma família, 18/09/2026 — Contas a Receber lenta):** busca e
> filtro rápido de status que a tela já aplica em memória **não entram nas
> dependências do `load()`**. Com `search` como dependência do carregamento,
> cada tecla refazia 8 requisições e trocava a tabela pelo spinner. E uma
> coluna derivada por cadeia de consultas (Empreendimento, resolvido por
> contrato → negócio → unidade) **não segura a lista**: a tabela aparece com o
> que a view devolveu e a coluna preenche depois. O guarda de resposta fora de
> ordem (`loadSeq`) protege as duas etapas.

---

## 23. MIGALHA DE PÃO (trilha de navegação) — escopo restrito

**Componente único e obrigatório: `components/ui/Breadcrumb.tsx`.** Não escrever
a trilha à mão — foi assim que o app acumulou quatro variantes diferentes de
`<span>/</span>` antes desta seção existir (2026-08-03).

```tsx
import Breadcrumb from './ui/Breadcrumb';

<Breadcrumb
  items={[
    { label: 'Estruturas', onClick: () => { setAssembly(null); setElement(null) } },
    ...(assembly ? [{ label: assembly.nome, onClick: () => setElement(null) }] : []),
    ...(element ? [{ label: element.nome }] : []),
  ]}
/>
```

### Quando usar (os três critérios, juntos)

1. **A profundidade é interna à tela** — lista → item → sub-item, tudo no mesmo
   `view` do `AppRouter`. A trilha começa no nível da própria tela.
2. **Há pelo menos 2 saltos de profundidade** (3 crumbs). Com 1 salto, o padrão
   é o **botão "Voltar"** — não a trilha.
3. **Todo ancestral é clicável e pula direto para aquele nível.** Se os
   ancestrais são texto morto, a trilha vira legenda: use título + "Voltar".

### 23.1 Botão "Voltar" de 1 salto — seta ao lado do `<h1>`, não numa linha própria

**Mudança de padrão em 2026-10-25, a pedido do usuário** (RH › Folha ›
`PayrollRunDetail.tsx`, Detalhes da Folha): *"o que foi que eu te pedi? para
que o botao voltar nao ficasse em cima do titulo"*. O padrão antigo — botão
`<ArrowLeft /> Voltar` numa linha própria, `mb-2`/`mb-3` acima do `<h1>` —
gastava uma linha inteira (~32–40px) só para a navegação, o mesmo problema que
motivou a exceção de migalha do `CondominioDetail.tsx` (§23, "Exceção
autorizada" abaixo). Apresentadas as três opções já catalogadas ali (seta à
esquerda do h1 · "Voltar" à direita na linha do título · migalha), desta vez a
escolha foi a seta — e, por ser a segunda vez que o mesmo incômodo aparecia, o
usuário decidiu que ela vira o **padrão geral** para telas de 1 salto, não uma
exceção local.

```tsx
<div>
  <div className="flex items-center gap-3">
    <button
      onClick={onBack}
      title="Voltar"                                 {/* ou o rótulo específico: "Voltar à lista" etc. */}
      className="flex items-center justify-center h-9 w-9 -ml-2 rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 transition-all shrink-0"
    >
      <ArrowLeft className="w-5 h-5" />
    </button>
    <h1 className="text-3xl font-black text-gray-900 tracking-tight">{titulo}</h1>
  </div>
  <p className="text-gray-500 text-sm mt-1.5 font-medium ml-12">{subtitulo}</p>
</div>
```

> ✅ **Ícone só, sem o texto "Voltar".** `title` (tooltip nativo) cobre a
> descoberta; o alvo de clique é `h-9 w-9` (36px), maior que o antigo `h-8`
> porque agora é só ícone — texto ao lado ajudava a mirar, ícone sozinho
> precisa de alvo maior.
> ✅ `-ml-2` alinha opticamente a borda esquerda da seta com a borda esquerda
> do texto do título (compensa o padding interno do botão) — mesma lógica que
> o botão antigo já usava com `-ml-2.5`/`-ml-3`.
> ✅ **Subtítulo ganha `ml-12`** (36px do botão + 12px do `gap-3`) para alinhar
> com o título, não com a seta — só quando o botão é condicional
> (`onVoltarParaPlanta`, `onBack` opcional de portal) o `ml-12` também fica
> condicional, senão o subtítulo desalinha nas renderizações sem botão.
> ✅ **Cabeçalho em card com elemento à esquerda do título** (ícone-bolha, badge
> de status; o exemplo era `empreendimento/EmpreendimentoDetail.tsx`, que virou
> cabeçalho solto do §20 em 2026-11-21) — a seta entra
> ANTES desse elemento, na mesma linha `flex items-center gap-3`, sem alterar
> o resto do desenho do card. Não é a mesma coisa que migrar um cabeçalho hero/
> card para o padrão plano do §20 (isso continua exigindo decisão explícita) —
> é só reposicionar a navegação dentro do cabeçalho que já existe.
> ❌ Não é mudança retroativa automática: cada arquivo migra quando tocado.
> Estado das ocorrências migradas em 2026-10-25:
> `PayrollRunDetail.tsx`, `debt/DebtDetail.tsx`, `credit/CreditRoomDetail.tsx`,
> `empreendimento/EmpreendimentoDetail.tsx`, `AppraisalModule.tsx`,
> `BrokerPortal.tsx`, `DataTablePrototype.tsx`,
> `condominio/PortalCondominoAdmin.tsx` (3 ocorrências),
> `regulatoryMap/RegulatoryMapModule.tsx`, `regulatoryMap/RegulatoryMapDetail.tsx`.
> Deliberadamente fora desta migração: `condominio/CondominioDetail.tsx`
> (exceção nomeada de migalha, abaixo — não tem botão "Voltar" para migrar),
> `TasksMobileApp.tsx` (chrome mobile, fora do escopo do guia),
> `OpuraAssetsModule.tsx` (pendência diferente: remover trilha estática, não
> adicionar seta), `fiscal/FiscalDocuments.tsx` (o botão já vive na mesma
> linha do `<h1>` desde antes — não tinha o problema desta seção),
> `public/PublicOpportunityDetail.tsx` (os dois "Voltar" do arquivo são passo
> de formulário multi-etapa e link de breadcrumb com o nome da organização,
> não cabeçalho de tela) e
> `regulatoryMap/RegulatoryMapExcelImportModal.tsx` (rodapé de passo de modal
> wizard, não cabeçalho de página). Telas novas de 1 salto nascem já com este
> padrão; as demais telas do histórico anterior a 2026-10-25 migram ao serem
> tocadas, não em varredura.

O componente **renderiza `null` com menos de 2 itens** de propósito — é a trava
mecânica do critério 2.

### ❌ Quando NÃO usar

- **Caminho de módulo** (`Financeiro / Contas a Receber`, `Corporativo / Gestão
  de Bens`). É o §18 puro: a sidebar (`activeContextLabel` + item ativo de
  `Layout.tsx`) já diz onde o usuário está. Foi por isso que a barra de
  breadcrumb de `SalesManagementModule.tsx:77` foi removida.
- **Como navegação global.** O app **não tem roteamento por URL** (zero
  `react-router`/`useNavigate`): a navegação é estado em `AppRouter`. Trilha sem
  URL não é linkável, não sobrevive a F5 e não alimenta o Voltar do navegador —
  cada nível precisa de handler manual. Ampliar o escopo desta seção só faz
  sentido **depois** de existir roteamento por URL; até lá, é decisão explícita,
  não aplicação de padrão.
- **Chrome de app mobile** (`TasksMobileApp.tsx:797`) — lá o cabeçalho é
  botão-voltar + título, vocabulário de app nativo, fora do escopo deste guia.

### Estilo (já embutido no componente — não reescrever)

`text-xs font-medium text-gray-400`, separador `<ChevronRight className="w-3.5
h-3.5 text-gray-300" />`, ancestral clicável com `hover:text-blue-600`, nível
atual `text-gray-600 font-semibold` + `aria-current="page"`. `truncate
max-w-[16rem]` por crumb — nome de obra/unidade estoura a linha sem isso.
Semântica: `<nav aria-label="Trilha de navegação">`.

> ✅ Azul só no hover. A trilha é orientação, não ação — não compete com o botão
> primário (§17), que é o único azul sólido da tela.
> ✅ Quando existe, a trilha fica **acima do `<h1>`** dentro do mesmo bloco de
> título (§20), não numa barra própria.
> ⚠️ **Exceção — módulo casca que troca sub-telas inteiras.** Quando quem conhece
> a pilha é um componente **casca** e cada nível é uma sub-tela que traz o
> próprio título, não existe bloco de título onde injetar a trilha: é o mesmo
> conflito estrutural do `tabsSlot` (§19.3). Aí ela vai numa barra fina própria,
> `px-4 py-3 border-b border-gray-100 bg-white`, acima da área de conteúdo.
> Referência: `ServicesCommercialModule.tsx`. Só vale para casca — tela que tem
> `<h1>` próprio não usa a barra.
> ℹ️ `text-xs` aqui (e não o `text-sm` do corpo) é deliberado: a trilha é
> secundária ao título que vem logo abaixo.

### Exceção autorizada — 1 salto, por decisão do usuário

**`condominio/CondominioDetail.tsx` (Ficha do condomínio), 2026-09-23.** O
critério 2 acima pede 2 saltos (3 crumbs) e manda resolver 1 salto com
"Voltar". Aqui há **1 salto** (Condomínios → um condomínio) e mesmo assim a
tela usa a migalha, porque o usuário pediu — *"botao voltar nao pode ficar
acima do título da tela"* — e escolheu a migalha depois de ver as três opções
(seta à esquerda do h1, "Voltar" à direita na linha do título, migalha).

O que motivou: o botão "Voltar" gastava **32px de altura inteiros** acima do
`<h1>`, numa tela que já tem título + subtítulo + barra de 8 abas antes do
primeiro dado. A migalha ocupa uma linha de 16px e ainda diz de onde se veio.

> ⚠️ Isto **não** reabre a §23 para 1 salto em geral. É uma ocorrência
> nomeada, como as exceções da §8.1 e da §7.3. Tela nova com 1 salto continua
> usando "Voltar" — a menos que o usuário decida o contrário, e aí a decisão
> entra aqui.

### Estado das ocorrências (2026-08-03)

| Arquivo | Veredito |
|---|---|
| `StructuralModule.tsx:368` | ✅ migrado — 3 níveis (Estruturas → estrutura → elemento), caso canônico |
| `OpuraCnoModule.tsx:810` | ✅ migrado — trilha navegável (o crumb raiz limpa a obra selecionada) |
| `OfficesDashboard.tsx:192` | ✅ N/A — era só um botão "Voltar" com comentário errado; comentário corrigido |
| `TasksMobileApp.tsx:797` | ✅ N/A — chrome mobile (exceção acima) |
| `ServicesCommercialModule.tsx:110` | ✅ migrado — **o caso canônico do app** (Comercial › CRM Serviços): Pipeline → Oportunidade → Visita/Orçamento/Proposta/Contrato. A trilha anterior pulava o nível "Oportunidade" e omitia `contract-detail` por inteiro; ver nota abaixo. |
| `OpuraAssetsModule.tsx:802` | ❌ pendente — `Corporativo / Gestão de Bens` é caminho de módulo estático, sem navegação: a correção é **remover**, não migrar. Não feito aqui porque mexe no cabeçalho em card que o §20 marca como "não migre sem decisão explícita". |

> 🔴 **A trilha ad hoc pode mentir sobre a pilha — confira contra os `onBack`.**
> Em `ServicesCommercialModule` a trilha renderizava `Pipeline / Visita` enquanto
> o `onBack` da própria sub-tela voltava para `opportunity`. O nível do meio —
> obrigatório no caminho, já que visita/orçamento/proposta só são alcançáveis de
> dentro da oportunidade — não aparecia, então o único destino clicável era o
> topo: exatamente a ambiguidade que a migalha deveria resolver. Ao migrar
> qualquer trilha, derive os níveis do **destino dos `onBack`**, não da lista de
> views que por acaso estava no `includes()`.

---

## 24. PORTAIS EXTERNOS — vocabulário próprio (exceção autorizada)

**Escopo — e só ele:** as abas que o **investidor** e o **fornecedor** veem no
acesso por link público (`isPublicExperience` em `InvestorDashboard.tsx` e em
`SupplierDashboard.tsx`), mais a casca standalone (§20.2.1).

| Portal | Abas no vocabulário | Arquivos |
|---|---|---|
| Investidor (desde 2026-08-15) | as 10 do módulo (Resumo, Simulador, Carteira, Financeiro, Fiscal, Oportunidades, Documentos, Comunicados, SPE, Relatórios) | `components/investor/portal/*` + trechos de `InvestorDashboard.tsx` sob `isPublicExperience` |
| Fornecedor (desde 2026-08-19) | as 5 do módulo (Estatísticas, Lances, Cotações, Pedidos, Nota Fiscal) | `components/supplier/portal/*` + trechos de `SupplierDashboard.tsx` sob `isPublicExperience` |
| Parceiro (desde 2026-09-30) | **só a aba Financeiro** — as demais abas do Portal do Parceiro seguem fora do §24 | `components/partner/PartnerPortalFinanceiro.tsx` (montado por `PartnerPortal.tsx`) |
| Corretor (desde 2026-10-17) | **só a aba Comissões**, no desenho do Financeiro do Parceiro (faixa de KPIs, abas, tabela de parcelas) — as demais abas do Portal do Corretor seguem fora do §24 | `components/broker/BrokerCommissions.tsx` (desktop e `compacto` do celular) |
| Síndico (desde 2026-10-20) | o portal inteiro (`/portal-sindico`) — decisão do usuário ao criar o portal: *"Sim, mesmo visual"*. Os painéis reusados da aba Condomínio do Portal do Cliente vêm como estão; o card "Síndico" da tela de gestão (Portais › Portal do Condomínio) é tela interna e segue o guia | `components/sindico/*` |

O kit vive em **`components/portal/PortalKit.tsx`** (era
`components/investor/portal/PortalKit.tsx` até virar de dois portais).

**Fora do escopo:** todo o resto do app, inclusive a visão do **gestor** sobre os
mesmos módulos — `InvestorSummaryDashboard`/`HoldingsList`/`OpportunitiesTab`/
`ReportsTab` do lado do investidor, e os `render*` do `SupplierDashboard` quando
`isPublicExperience` é falso, do lado do fornecedor. Nada aqui autoriza um
segundo vocabulário numa tela interna.

**Telas de detalhe compartilhadas.** Quando um componente serve o app E o portal,
o caminho é uma prop `accent={'indigo' | 'portal'}` com **padrão `indigo`** (o
app não muda) e um mapa `ACCENTS` no topo do arquivo, com cada variante escrita
por extenso — o JIT do Tailwind não enxerga classe montada em runtime.
**Não duplique o componente.** Já migrados: `OrderLifeline.tsx`,
`NegotiationHub.tsx`, `SupplyChainOrderDetails.tsx` (este repassa o `accent`
para os dois primeiros) e `QuotationResponseForm.tsx` (2026-09-09 — era a
última pendência; junto com o `accent` ela saiu do overlay de tela cheia e
passou a viver no fluxo da página, com cabeçalho §20, abas §19.1 e escala
compacta §16, para ler igual à tela de detalhe do pedido dentro do portal).

⚠️ **Cor semântica não entra no `accent`**: emerald de confirmação, âmbar de
divergência, vermelho de erro e a cor do status do pedido valem igual nos dois
contextos. O teste é: a cor significa alguma coisa, ou é só a identidade da
seção? Se for identidade, entra no `accent` — foi o caso do âmbar de
"Documentos Fiscais" em `SupplyChainOrderDetails`.

**Origem:** 2026-08-15, a pedido explícito do usuário, a partir de um desenho de
referência externo (dashboard estilo Shakuro). Perguntado se queria o layout do
print no vocabulário do guia ou o print fiel, respondeu *"Fiel ao print,
inclusive pílulas e laranja"* e *"vamos abrir exceção neste caso. vamos testar
esse novo UI UX"*. Em 2026-08-19 o usuário pediu *"portal do fornecedor (visão do
fornecedor): aplicar UI UX igual ao portal do investidor (visão do investidor)"*
— daí a extensão ao segundo portal, com o MESMO acento coral (é uma linguagem só
de "portal externo", não uma cor por portal). É um **experimento de produto
delimitado aos portais**, não a nova régua do app.

### 24.1 Painel de vidro do investidor (15/11/2026)

**Onde:** só a aba "Viabilidade & Investimento" da oportunidade com estudo do Imovib, no acesso por
link (`components/investor/portal/ImovibPainelDoInvestidor.tsx`, `accent="portal"`). A prévia do
gestor usa o mesmo componente com `accent="indigo"` (padrão), no vocabulário do guia.

**Origem:** pedido do usuário em 15/11/2026, com um vídeo de referência (painel de vidro fosco,
acentos luminosos, hover animado); perguntado, escolheu *"referência com a cor do portal"*. Plano:
`docs/planos/2026-11-15-imovib-investidor-relatorio-e-dashboard.md`, Fase 4.

**Peças (no kit):** `VIDRO.card`/`VIDRO.interativo`, `PortalVidro` e `FundoDeVidro` em
`components/portal/PortalKit.tsx`, mais `P.mutedText` (#5F6573, 5,9:1) para texto secundário — o
`P.muted` (#8A8F9A) dá 3,3:1 e fica para ícone e traço.

- O vidro só existe com algo atrás: `FundoDeVidro` (brilhos coral e azul desfocados) no pai
  `relative isolate`. Vidro sobre fundo liso é decoração — não usar fora deste painel.
- Hover: o cartão sobe 2px e a sombra ganha brilho coral (300ms ease-out); `motion-reduce` desliga.
- Números principais em `text-2xl` tabular sem quebra; uma coluna no celular, duas no `sm`, quatro no `lg`.
- Gráficos: os de `components/ImovibGraficos.tsx`, com `corPrincipal` coral; no celular, rótulos de
  eixo mais estreitos e os marcos em lista (a linha do tempo em SVG fica ilegível em 390 px).

### 24.2 Movimento do Portal do Investidor (16/11/2026)

**Origem:** pedido do usuário, "/impeccable animate portal do investidor (visão do investidor - link)".
As classes vivem em `index.css` (bloco "Portais externos (§24) › movimento"), no mesmo molde da tela
"Bom dia": o movimento explica o que mudou e nada se repete ao atualizar.

| Momento | Classe | O que faz |
|---|---|---|
| Abrir "Ver viabilidade" (o momento do portal) | `portal-luz` (no `FundoDeVidro`), `portal-foco` (4 indicadores), `portal-assenta` (resto) | os brilhos acendem atrás do vidro (900 ms) e os cartões entram em foco — desfoque curto que assenta, cascata por `--atraso` com teto de ~420 ms |
| Trocar de aba (casca do link e abas do detalhe) | `portal-troca` + `key` da aba | o conteúdo novo sobe 4 px e aparece (220 ms) |
| Realce da aba ativa (barra lateral e barra do celular) | `useRealceDaAbaAtiva` + `portal-indicador` | um realce só, que desliza até a aba nova (280 ms); ao abrir a tela não desliza |
| Linha expandida da tabela | `portal-desdobra` no `Td` | revela de cima para baixo (`clip-path`, 260 ms) |
| Detalhe da oportunidade | `portal-entra` | abre abaixo da lista (340 ms) |
| Depois da ação | `portal-confirma` | "Interesse registrado" assenta no lugar do botão |
| Menu da conta, gaveta "Mais opções" | `portal-menu`, `portal-veu` + `portal-gaveta` | abrem do canto / sobem do pé |
| Apresentação da oportunidade — o momento da tela (30/11/2026) | `apresentacao-coluna-cima` / `-baixo` (com `--atraso` pela ordem dos meses), depois `apresentacao-janela` | o caixa acumulado se desenha no tempo: as colunas crescem a partir da linha do zero, da esquerda para a direita (teto de ~560 ms de atraso), e a faixa "capital exposto" corre depois |
| Apresentação — números | `portal-foco` com `--atraso` nos cartões; `MedidorDoPortal animar` (`portal-arco`); `portal-enche` na barra da captação | os cartões entram em foco em cascata de 70 ms; o arco da TIR (e o do avanço da obra) varre de 0 até o valor; a barra de integralizado enche da esquerda |
| Capa — troca de mídia | `apresentacao-midia-assenta` na mídia à vista | a imagem/vídeo que entra chega de 104% para 100% (1,4 s) enquanto esmaece por cima da anterior |

- **Curva única:** `cubic-bezier(0.16, 1, 0.3, 1)`. Sem bounce, sem laço, nada em loop.
- **`backwards`, nunca `both`:** o fim de toda entrada é o estado natural; `both` deixaria o fim da
  animação por cima do hover do vidro.
- **Menos movimento (`prefers-reduced-motion`):** nada se desloca, cresce ou desfoca; os esmaecimentos
  que mostram o que chegou continuam (200 ms); o realce pula; os brilhos não animam.
- **Hover do vidro:** `transition-[translate,box-shadow]` — no Tailwind v4 o `-translate-y-*` é a
  propriedade `translate`; com `transform` na lista o cartão subia num salto.
- ✅ **`animate-in`, `fade-in`, `slide-in-from-*` e `zoom-in-*` passaram a valer em 16/11/2026** (§35,
  `tw-animate-css`). Até então não geravam CSS nenhum, e no portal do investidor foram trocadas pelas
  classes acima — que continuam sendo as do portal.

### Os quatro desvios (e só eles)

| Elemento | Guia | Portais externos | Por quê |
|---|---|---|---|
| Status | §8 texto colorido, sem pílula | pílula `rounded-[6px]` + fundo, `text-xs font-semibold`, **sem caixa alta** (`StatusPill`) | é a âncora visual do desenho de referência; o portal é leitura passiva, sem coluna de ações competindo pelo olho |
| `<thead>` | §6.2 sentence case | sentence case `text-xs font-medium` `#5F6573`, sem `border-r` (`Th`) — o desvio que sobra é a cor e a falta de linha vertical | separa cabeçalho de dado sem linha divisória vertical (o portal não usa `border-r`) |

> ℹ️ **Sem caixa alta desde 29/11/2026** (decisão do usuário, plano `docs/planos/2026-11-28-portal-investidor-captacao.md`,
> item 10): até então `StatusPill` e `Th` eram `uppercase tracking-*` `text-[11px]`. Vale para todos os portais (a troca é
> no kit); o selo "Portal do Síndico" (`SindicoPortal.tsx`) perdeu a caixa alta junto.
| Cor de ação | §17 azul sólido | coral `#E1553C` (`PrimaryButton`, aba ativa, série do gráfico, barra de progresso) | identidade própria dos portais externos, distinta do app interno |
| Faixa de KPIs | §4 `KpiCard` com ícone colorido por métrica | card único com divisores verticais, sem ícone, com delta de tendência (`KpiStrip`) | é a variante que a §4.4 registrou como proposta; aqui ela existe **só** neste vocabulário, não no `KpiCard.tsx` |

### O que continua valendo (não é exceção)

- Tamanho de texto `text-sm`/`text-[13px]` — nada de `text-xs` em dado;
- `py-2.5` de altura de linha (§7.2), aplicado no `Td` do kit;
- Ações sempre visíveis (§9) — nunca `opacity-0 group-hover`;
- `useConfirm()` para destrutivo (§14) — o portal não tem ação destrutiva hoje;
- Gutter `p-4 md:p-6` reaplicado à mão pela casca (§20.2.1);
- Estados de loading e vazio explícitos (§11/§12) — `PortalLoading`/`PortalEmpty`;
- Datas nunca via `new Date('YYYY-MM-DD')` cru (âncora de meio-dia em `parseDate`).

### Regra de manutenção

Toda cor/medida do vocabulário mora em `components/portal/PortalKit.tsx`.
Tela do portal **não escreve `bg-[#E1553C]` à mão** — usa a primitiva. Se
precisar de um elemento novo, ele nasce no kit.

> ⚠️ A casca standalone (banner, header, sidebar, barra inferior) e os mapas de
> `accent` dos componentes compartilhados ainda escrevem os hex à mão — são
> `className` de layout, fora do alcance das primitivas. Se um terceiro portal
> entrar, extraia a casca antes de copiá-la pela terceira vez.

> ℹ️ `scripts/check-ui-standard.sh` **continua acusando** esses arquivos (§8 pílula
> e afins) — o checador é textual. A saída correta é apontar para esta seção, não
> silenciar o check nem "corrigir" o portal para o padrão do app.
> ⚠️ Se o experimento for aprovado e o app inteiro for migrar, isto vira o padrão
> e as §4/§6.2/§8/§17 é que precisam ser reescritas — não se espalha o vocabulário
> tela a tela sem essa decisão.

---

## 25. SALVAR NÃO FECHA A EDIÇÃO (formulários multi-aba)

**Origem:** RH > Colaboradores (2026-08-27) — o formulário de edição tem 9 abas
(`LaborEmployeeForm.tsx`), e salvar uma delas (até só marcar um item do
Checklist) fechava a tela e devolvia o usuário para a lista. Quem estava
conferindo o cadastro aba por aba precisava reabrir o colaborador a cada
gravação pontual. O mesmo acoplamento existia em `ProjectModal.tsx`,
`SupplierModal.tsx` e `EmpreendimentoForm.tsx`: o filho devolve o registro
salvo via `onSaved`/`onSubmit`, e era o **pai** quem decidia fechar — por uma
ação que é do filho.

### A regra

| Situação | Ao salvar |
|---|---|
| **Criar** registro novo | grava → toast → **fecha** (a tarefa acabou) |
| **Editar** registro existente | grava → toast → **permanece**, na mesma aba, com o form limpo de pendências |
| Sair com alterações pendentes | `useConfirm()` — "Sair sem salvar?" |
| Sair sem pendências | sai direto, sem atrito |

**Contrato:** o handler do pai que recebe o registro salvo (`onSaved`/
`handleXSaved`) **nunca fecha nada** — só sincroniza o cache/lista local (§22).
Quem fecha é o **filho**, chamando `onClose()`, e só no caminho de criação. Em
telas onde o pai é quem decide (ex: `SupplierList.handleEdit`/`handleAdd`,
`EmpreendimentoModule.handleSaved`), o pai distingue os dois caminhos
explicitamente — nunca um único `setIsModalOpen(false)` incondicional.

### Peças reutilizáveis

- **`hooks/useUnsavedChanges.ts`** — dirty-tracking + guarda de saída:
  ```tsx
  const { dirty, markDirty, markSaved, confirmDiscard } = useUnsavedChanges();
  const setField = (key, value) => { setForm(prev => ({ ...prev, [key]: value })); markDirty(); };
  const handleBack = async () => { if (await confirmDiscard()) onClose(); };
  ```
  Chame `markDirty()` em **todo** ponto que grava no form — inclusive os que não
  passam pelo `setField`/`set` central (selects com lógica própria, integrações
  como `CityStateSelect`). Depois de salvar com sucesso em modo edição, chame
  `markSaved()`. **Não** marque dirty quando o dado já foi persistido por um
  sub-componente que grava direto no banco (ex: histórico salarial em
  `LaborEmployeeForm.tsx` — `onSalaryApplied` já é fato consumado).
- **`components/ui/SaveStatus.tsx`** — indicador de pendência no rodapé:
  `<SaveStatus dirty={dirty} savedAt={savedAt} className="mr-auto" />` (só em
  modo edição). `savedAt` é um `Date.now()` setado a cada save concluído — um
  timestamp, não um boolean, porque saves consecutivos precisam reabrir a
  janela de "Salvo" mesmo sem `dirty` mudar no meio.
- **`Sheet`** (`components/ui/sheet.tsx`) já usa `useConfirm()` internamente
  quando recebe `dirty={true}` — ESC e clique no backdrop ganham a guarda de
  graça. Um botão explícito de "Cancelar"/"Voltar"/X no header **não** passa
  pelo `requestClose` do Sheet: precisa do próprio `confirmDiscard()`.

### Rodapé canônico (edição)

```tsx
<SaveStatus dirty={dirty} savedAt={savedAt} className="mr-auto" />
<button onClick={handleBack} className="h-9 px-3.5 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-[6px]">
  Voltar
</button>
<button onClick={handleSave} disabled={saving || !dirty} className="...bg-indigo-600...">
  {saving ? 'Salvando...' : 'Salvar Alterações'}
</button>
```

> ✅ `mr-auto` no indicador funciona porque o rodapé usa `justify-end` sem os
> botões terem `flex-grow` próprio. Se os botões do rodapé forem `flex-1`/
> `flex-[2]` (como em `SupplierModal.tsx`), embrulhe os dois num
> `<div className="flex-1 flex gap-3">` para o indicador não ser espremido.
> ✅ Botão primário desabilitado quando `!dirty` — não há o que gravar de novo.
> ✅ Rótulo do botão secundário vira **"Voltar"** em edição (não "Cancelar" —
> cancelar sugere descartar; aqui só se sai da tela, o que já foi salvo fica
> salvo). Criação mantém "Cancelar".

> ✅ **Variante — ações na linha do título (2026-10-28, a pedido do usuário,
> `SupplierForm.tsx`):** *"mover os botões de salvar e voltar para a linha do
> título da tela, alinhado à direita"*. O indicador `SaveStatus` + "Voltar" +
> "Salvar" saem do rodapé do card e vão para a mesma linha do `<h1>`, num grupo
> `flex items-center gap-3 shrink-0` à direita (`justify-between` com o título).
> Como ficam fora do `<form>`, o botão de salvar leva `type="submit"` +
> `form="<id do form>"`. A mensagem de erro de validação desce para logo abaixo
> do subtítulo (não há mais rodapé para abrigá-la). Regras de dirty/rótulo
> ("Voltar" em edição, salvar desligado sem pendência) seguem iguais. Outras
> telas migram ao serem tocadas, não em varredura. Já migradas: `SupplierForm.tsx`
> (28/10/2026) e `ClientForm.tsx` (13/11/2026, Meus Clientes — o erro de
> organização continua ao lado do campo, então não desce para o subtítulo).

### Pendência de propagação

Aplicado em `LaborEmployeeForm.tsx`/`LaborModule.tsx`, `ProjectModal.tsx`/
`hooks/useProjectOperations.ts`, `SupplierModal.tsx`/`SupplierList.tsx` e
`EmpreendimentoForm.tsx`/`EmpreendimentoModule.tsx`. `ProjectModal.tsx` é um
form de ~2200 linhas sem um `setField` único (cada campo grava via
`setFormData` direto) — ali o dirty-tracking usa diff por `JSON.stringify`
contra um snapshot do último save/carregamento, em vez de instrumentar cada
`onChange`; use essa variante quando o form não tiver um funil central de
escrita. **Não tratar como "resolvido no app inteiro"** — outras telas
multi-aba que fecham ao salvar (ex: `ClientRequestsAdminModal.tsx`,
`ContractModal.tsx`) ainda não migraram. Ao tocar em qualquer formulário de
edição longa que fecha ao salvar, aplicar esta seção.

---

## 26. GEOMETRIA DO DRAWER — painel solto, não colado na borda

**Critério fechado em 2026-09-04, a pedido do usuário (com print de referência):
no desktop o drawer flutua.** 16px de respiro em cima, embaixo e no lado em que
ele entra, e cantos `rounded-[10px]` — a mesma escala dos demais containers
(§16). Não existe mais drawer colado na borda por default.

Isso já é o comportamento do `components/ui/sheet.tsx`: o default de `variant`
é `'floating'`. **Tela nenhuma precisa passar nada** — quem usa `Sheet` herda a
geometria. O `variant="flush"` (desenho antigo, colado) continua existindo só
como escape, e exige motivo escrito no código.

```tsx
<Sheet open={open} onClose={close} size="md">   {/* já flutua */}
```

No mobile **nada muda**: continua bottom sheet de largura total, subindo de
baixo, com handle (UI_PATTERNS.md §4.3). O respiro é só `sm:` para cima.

### Painel feito à mão (sem `Sheet`)

Se por algum motivo o painel não usa o `Sheet`, as três peças que ele precisa
ter para não destoar:

```
sm:top-4 sm:bottom-4 sm:right-4          respiro nos 4 lados
sm:rounded-[10px] sm:overflow-hidden     cantos — sem overflow-hidden o header
                                         e o rodapé quadram os cantos de volta
sm:translate-x-[calc(100%_+_2rem)]       estado FECHADO: o deslocamento tem de
                                         somar o respiro. Com `translate-x-full`
                                         puro sobra uma fatia de 16px à mostra.
```

Ocorrências vivas: `FinancialCalendar.tsx` (títulos do dia) e `OfficesAI.tsx`
(assistente). Ao criar painel novo, use o `Sheet` — estas duas são legado.

### Painel fechado NÃO projeta sombra

**Criado em 2026-10-19, a pedido do usuário** — *"parece que existe uma camada cinza em cima da
barra de rolagem"*. O painel solto fechado é só empurrado para fora da tela (`translate-x`), e o
desfoque de `shadow-2xl` (50px) vazava ~20px para DENTRO da tela, por cima da barra de rolagem do
`<main>`. Cada painel montado fechado soma a sua sombra: a tela de contrato monta 13, e a borda
ficou de 255 a 183 (de 0 a 100% de cinza) — medido no Chrome com o código antigo × o novo.

```tsx
// ✅ a sombra acompanha o estado, e a transição cobre `box-shadow` (some junto com o deslizar)
className={`fixed bg-white transition-[transform,box-shadow] duration-300 ${open ? 'shadow-2xl' : 'shadow-none'}`}
// ❌ sombra fixa: o painel fechado, fora da tela, ainda a projeta sobre a borda
className="fixed bg-white shadow-2xl transition-transform duration-300"
```

> ✅ O `Sheet` já faz isso (`ui/sheet.tsx`) — quem usa `Sheet` não precisa fazer nada.
> ✅ Vale para o painel feito à mão acima: sombra só no ramo aberto do ternário.
> ❌ Esconder o painel fechado com `translate` e deixar a sombra fixa. Conferir com
> `getComputedStyle(painel).boxShadow` nos painéis fechados, e olhar a borda direita da janela.
> 🔒 Trava: `__tests__/components/SheetSombraFechado.test.tsx`.

---

## 27. IDENTIFICADOR TÉCNICO SÓ-LEITURA (copiável)

**Criado em 2026-09-04 (Planta Inteligente › identidade de elemento).** Vale para
todo valor que identifica um registro para FORA da tela e que o usuário nunca
digita: uid de elemento, hash de versão, `GlobalId` de IFC, id de integração.

O problema que resolve: 36 caracteres não se leem nem se transcrevem, mas
precisam sair da tela inteiros — para conferir no Revit, colar num chamado,
casar com uma linha do banco. Um `<input readOnly>` sugere edição; o valor cru
em `text-sm` ocupa a linha inteira e ninguém lê mesmo.

### Anatomia (componente de referência: `components/blueprint/IdentificadorDoElemento.tsx`)

```tsx
<div className="mt-1.5 flex items-center gap-2">
  <span className="text-xs font-semibold text-slate-500">Identificador</span>   {/* rótulo §21 */}
  <span className="font-mono text-[10px] text-slate-400" title={valorInteiro}>
    {rotuloCurto}                                                               {/* P-1A2B */}
  </span>
  <ActionIconButton kind="duplicate" size="sm" title="Copiar identificador completo"
    icon={copiado ? <Check .../> : <Copy .../>} onClick={copiar} />            {/* §9.2 */}
</div>
```

1. **Rótulo curto na tela, valor inteiro no `title`** — o curto é o que o olho
   compara (e tem de ser o MESMO nome usado nas outras saídas: IFC `Tag`, diff,
   relatório); o `title` mantém o valor exato ao alcance sem ocupar espaço.
2. **Botão-ícone de copiar (§9.2), `size="sm"`** — copia o valor INTEIRO, nunca
   o rótulo. Confirmação é a troca do ícone por `Check` por ~2 s. **Sem toast**:
   é ação que o usuário vê acontecer, e o toast §13 é para o que acontece longe.
3. **`font-mono text-[10px] text-slate-400`** — mesma tipografia do hash em
   `PainelVersoes.tsx`. É a única exceção legítima a "sem `font-mono`": aqui a
   fonte monoespaçada diz "isto é um código, não uma palavra". Fora de `<td>` —
   dentro de célula continua valendo §7.
4. **Sem valor, sem linha.** Registro que ainda não tem identificador não mostra
   "Identificador: —"; a linha simplesmente não existe.

❌ `<input value={uid} readOnly />` · ❌ uid inteiro como texto corrido ·
❌ botão "Copiar" em texto (ocupa o que o valor economizou) · ❌ toast "copiado".

---

## 28. GRÁFICOS (Recharts) — cromo, marcas, rótulo, paleta

**Criado em 2026-09-12 (Locações › Análise).** Até aqui cada tela com gráfico
inventava o próprio vocabulário: `RentalsDashboard.tsx` tem grade tracejada,
linha de 4px e legenda em `text-[9px] font-black uppercase`; `PortalOverview.tsx`
tem outro; o comparativo da aba Análise tinha um terceiro. Esta seção fecha o
vocabulário para gráfico **dentro do app** (portais externos: §24). Referência:
`components/rentals/RentalAnalysisOverview.tsx`.

### 28.1 Escolher a forma antes da cor

| O leitor precisa… | Forma | Não |
|---|---|---|
| ler UM número atual | `KpiCard` (§4) — o número é o gráfico | barra única, pizza de 2 fatias |
| comparar magnitude entre itens nomeados | barras **horizontais** (nome longo no eixo Y) | colunas com rótulo girado |
| ver quando algo acontece no tempo | colunas por mês, **todos os meses presentes** (mês vazio = 0) | eixo que pula meses |
| ver parte-do-todo com ≤ 5 fatias | donut com a figura-herói no centro + legenda com números | pizza sem legenda; > 6 fatias |
| comparar uma série com o contexto dela | **ênfase**: 1 matiz + cinza (`#3b82f6` + `#94a3b8`) | dois azuis |
| ordenar faixas (atraso, idade) | rampa de UM matiz, claro → escuro | arco-íris |

Nunca dois eixos Y no mesmo gráfico: duas grandezas de escala diferente viram dois
gráficos, ou uma delas vai para o `sub` do KPI.

### 28.2 O card e o cromo (copiar, não interpretar)

```tsx
{/* Card: mesmo container do §16; título §21 + subtítulo que diz a BASE do dado */}
<div className="bg-white rounded-[10px] border border-gray-100 shadow-sm p-4">
  <h3 className="text-sm font-semibold text-gray-700">Vencimento de contratos — próximos 12 meses</h3>
  <p className="text-xs text-gray-400 mt-0.5">Aluguel mensal dos contratos vigentes que terminam em cada mês.</p>
  <div className="mt-3" style={{ height: 200 }}>   {/* altura inclui o eixo X — sem scroll interno */}
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={meses} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="#f1f5f9" />                       {/* hairline SÓLIDA, nunca strokeDasharray */}
        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} />
        <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={compactBRL} width={64} />
        <RechartsTooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ backgroundColor: '#fff', borderRadius: '10px', border: '1px solid #e2e8f0', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', fontSize: 12 }} />
        <Bar dataKey="value" fill="#3b82f6" radius={[4, 4, 0, 0]} maxBarSize={24} />  {/* ≤ 24px, ponta arredondada, base reta */}
      </BarChart>
    </ResponsiveContainer>
  </div>
</div>
```

- **Barras ≤ 24px** (`barSize`/`maxBarSize`), raio 4 só na ponta de dado, base reta.
  Linhas 2px. Grade e eixos em `#f1f5f9`/`#64748b`, sem `axisLine`/`tickLine`.
- **Eixo de valor em unidade compacta** (`R$ 12 mil`, `R$ 1,2 mi`) — o eixo é
  régua; o valor exato mora no tooltip e no rótulo direto.
- **Altura do container** inclui a faixa do eixo X. Barras horizontais: altura
  **por linha** (`rows.length * 44 + 16`), nunca fixa — com 2 itens as barras engordam.
- **Sem animação de entrada** em gráfico que re-renderiza ao trocar filtro
  (`isAnimationActive={false}` no donut) — a barra que "cresce" a cada clique no
  seletor lê como dado mudando.

### 28.3 Rótulo, legenda e tooltip

- **Rótulo direto só na ponta** (`label={{ position: 'right' }}`), `fontSize 11`,
  **`fill: '#64748b'` — cor de texto, nunca a cor da série.** Um número por
  barra em série única; em 2 séries, só a principal leva rótulo.
- **Legenda em HTML, não a do Recharts**, sempre que há 2+ séries: quadrado
  `w-2.5 h-2.5 rounded-[2px]` + `text-xs text-gray-500`, acima do gráfico. Série
  única não tem legenda — o título já a nomeia.
- **Donut leva a legenda com os números ao lado** (`text-sm`, contagem em
  `font-medium text-gray-800`, % em `text-gray-400`) — é a "vista de tabela" do
  gráfico: quem não distingue as cores lê ali. A figura-herói no centro é o KPI
  que o gráfico explica (`text-2xl font-bold`), com o rótulo em `text-[11px]`.
- Tooltip: valor lidera em `font-medium text-gray-800`, rótulo em `text-gray-500`.
  Nunca é o único lugar onde um valor existe.

### 28.4 Paleta — validar, não achar

Toda paleta categórica ou ordinal passa por
`~/.claude/…/dataviz/scripts/validate_palette.js "<hex,…>" --mode light --surface "#ffffff"`
(`--ordinal` para rampa). Aprovadas até agora:

| Uso | Cores | Nota |
|---|---|---|
| Série principal + contexto | `#3b82f6` + `#94a3b8` | forma "ênfase"; o cinza é recessivo de propósito |
| Status de unidade | alugada `#9333ea` · disponível `#059669` · reservada `#d97706` · manutenção `#94a3b8` · outros `#cbd5e1` | as mesmas famílias do texto de status na tabela (§8); ΔE 7,9 exige a legenda com números como codificação secundária |
| Faixas de atraso | a vencer `#94a3b8` · `#f87171` · `#ef4444` · `#b91c1c` · `#7f1d1d` | rampa de um matiz, ponta clara 2,77:1 |
| Situação do prazo (barra empilhada) | em dia `#3b82f6` · atrasada `#ef4444` · sem prazo `#94a3b8` | Minhas Tarefas › Painel, 16/11/2026. Validador: ΔE 15,0 no pior par para daltonismo (deutan), 24,3 em visão normal. O cinza reprova o piso de croma e tem 2,56:1 sobre branco **de propósito** (é o estado neutro, como o "contexto" e o "a vencer"). Por isso a legenda leva os totais ("Atrasadas (6)") e a ponta da barra leva o número em texto |
| Capacidade de pagamento (Sala de crédito › mês a mês e recebido 12m) | **app**: vendas `#3b82f6` · aluguéis `#d97706` · **portal**: vendas `#E1553C` · aluguéis `#2563eb` · serviço da dívida = **linha** 2px `#1e293b` nas duas · renda estressada = linha 2px `#94a3b8` | 22/11/2026, `validate_palette.js` em `--mode light --surface "#ffffff"`: ALL PASS nas duas paletas. A linha escura é de FORMA diferente (traço, não quadrado) e a legenda HTML nomeia as três; o cinza da renda estressada é recessivo de propósito (cenário, não série) e só aparece com cenário ≠ Base. Hex mora só no mapa `ACCENTS` de `components/credit/CreditRoomCapacity.tsx` (acento `portal`, §24) |

> ℹ️ **Barra horizontal empilhada** (16/11/2026, `components/TasksDashboard.tsx` › "Quem está
> com o quê"): segmentos **retos**, com `stroke="#ffffff" strokeWidth={2}` para o respiro de 2px
> na cor da superfície entre eles. Não usa raio na ponta, porque o último segmento muda de linha
> para linha. O total vai na ponta, em cor de texto, desenhado pelo último segmento NÃO VAZIO
> da linha (`<LabelList content>` em cada `<Bar>`, ver `totalNaPonta`). Um `LabelList` só no
> último `<Bar>` some quando esse segmento é zero, e a linha fica sem número. A legenda HTML
> leva a contagem de cada parte.
> ❌ Cor de status (vermelho/verde de bom/ruim) como "série 4". ❌ Paleta gerada
> por índice (`COLORS[i % n]`) — a 9ª cor é indistinguível. ❌ Cor atribuída pela
> posição: filtrar não pode repintar quem sobrou.

### 28.5 Estado vazio e "não medido"

Gráfico cujo insumo é `null` ("não medido") mostra **texto explicando o motivo**
dentro do card — `min-h-[160px] text-sm text-gray-500`, sem ícone de 48px (o card
é pequeno) — nunca um gráfico zerado, que afirma "zero" sobre o que não foi medido.
Insumo presente mas vazio (nenhum contrato vigente) também ganha frase própria.
(Era `text-gray-400`, 2,6:1; trocado em 26/10/2026, junto com o subtítulo do card
e as legendas, que também passaram a `text-gray-500`.)

**Carregando e falhou não são "não medido"** (26/10/2026). Quando o insumo vem de
consulta própria, o card tem três caras além do gráfico: esqueleto
(`animate-pulse`, três barras `h-3 bg-gray-100`, `aria-busy`) enquanto carrega;
"Não foi possível carregar X. **Tentar de novo**" se a consulta falhou; e só
então a frase de "não medido". Referência: `ChartSourceState` em
`RentalAnalysisOverview.tsx`. O spinner do §11 continua sendo o de TABELA.

**Poucos pontos viram lista.** Série temporal com 1 ou 2 meses preenchidos em 12
é um gráfico de colunas vazias: mostre a lista "mês · contagem · valor" no lugar
(mesmo card, mesmo título).

**Nome acessível.** O contêiner do gráfico leva `role="img"` e um `aria-label`
que diz os números (não "gráfico de barras"); o gráfico vai com
`accessibilityLayer={false}` — sem isso o Recharts deixa o SVG focável com
`role="application"` e nenhum nome.

> ℹ️ `scripts/check-ui-standard.sh` não olha gráfico. A conferência desta seção é
> visual: abrir a tela e comparar com `RentalAnalysisOverview.tsx`.

### 28.6 Espelho de unidades — a carteira desenhada como prédio

**Criado em 26/10/2026 (Locações › Análise, `/impeccable overdrive`, direção escolhida
pelo usuário: "Espelho vivo").** Referência: `components/rentals/RentalUnitMirror.tsx`
sobre `lib/rentalUnitMirror.ts`. Plano: `docs/planos/2026-10-26-locacoes-analise-espelho-vivo.md`.

Quando a pergunta é **qual** unidade (e não quanto), o painel desenha o empreendimento:
torres lado a lado, andares de cima para baixo (térreo "T", subsolo "S1"), uma célula
`w-16 h-11 rounded-[6px] border` por unidade com o rótulo curto ("301") e uma linha
de leitura embaixo. Em "Todos", uma **rua de prédios**: células de 18px sem rótulo,
um prédio por empreendimento sobre a linha do chão, o prédio inteiro é um botão que
recorta a aba.

- **A cor segue a leitura.** Operação = status nas famílias do donut (§28.4) em tom
  claro (`bg-*-50 border-*-200`), vaga envelhecida com `ring-2 ring-amber-500`, ponto
  vermelho para parcela vencida (maior quando > 90 dias). Investimento = contratado ÷
  valor base em 5 degraus de UM azul; vaga = célula branca tracejada.
- **"Destacar"** (rádios `h-8`, uma escolha, contagem ao lado, desligado com o motivo
  quando é 0): o que não casa vai a `opacity-25 saturate-0`. Clicar numa faixa de atraso
  do gráfico (§28) faz o mesmo — o caminho por teclado são os rádios.
- **Teclado:** Tab entra UMA vez (roving tabindex), setas andam pela unidade/andar,
  Home/End no andar, Enter abre a torre no inventário. O cartão de detalhe aparece no
  foco e no mouse, `aria-hidden` (a frase inteira já é o nome acessível do botão),
  abre embaixo quando não cabe em cima e nunca passa das bordas do espelho.
- **Movimento:** um só momento — ao trocar de recorte, os andares sobem do térreo
  para cima (Web Animations, 320ms, `cubic-bezier(.22,1,.36,1)`, passo ≤ 45ms, total
  < 0,5s). Trocar de leitura só repinta. `prefers-reduced-motion` = nenhum movimento.
- **Partição:** as células saem do MESMO balde dos indicadores (`scope.units`); o
  teste de `rentalUnitMirror` confere que o atraso por contrato fecha com o gráfico.

> ❌ Não usar o `PropertyUnitMap` (Imóveis › Torre) aqui: aquele é ferramenta de
> cadastro/venda, com outro vocabulário; o espelho é leitura analítica.
> ❌ Andar não quebra linha (`flex-wrap` mentiria sobre o prédio): torre larga rola na
> horizontal dentro do card.

### 28.7 Medidor semicircular — distribuição de UM total em 2–3 faixas

**Criado em 11/11/2026** (Central › cartão Contas a pagar,
`components/central/CartaoContasSemana.tsx`). Use quando o número que importa é o
**total** e a pergunta é "quanto disso é urgente": títulos atrasados / vencem em até 2
dias / vencem de 3 a 7 dias.

- SVG próprio (não Recharts): arco de raio 80 e espessura 16 sobre um trilho
  `#f1f5f9` (`.central-trilho`, que o Escuro Total escurece). Fatias na ordem da
  urgência, da esquerda para a direita, com respiro de 1,5% entre elas; faixa vazia
  não ocupa espaço.
- **Total no centro** (número grande, `tabular-nums`) e **legenda em texto** com
  quantidade e valor de cada faixa — a cor nunca carrega a informação sozinha (§28.3).
- O `<svg>` tem `role="img"` e um `aria-label` com as três quantidades.
- Cores semânticas fixas: vermelho = atrasado, âmbar = perto, verde = em dia.

> ❌ Não usar para série no tempo nem para mais de 3 faixas (vira donut ilegível): aí é
> barra (§28.1).

### 28.8 Mapa de calor 5×5 — probabilidade × impacto (`MatrizCalor`)

**Criado em 14/11/2026** (módulo Riscos › aba Matriz,
`docs/planos/2026-11-13-modulo-riscos.md` F1.9). Componente único:
**`components/riscos/MatrizCalor.tsx`**, extraído do mapa que vivia em
`ImovibRiscosCard.tsx` — o Imovib passou a usá-lo no tamanho `compacto` com o HTML
idêntico ao de antes (conferido por `renderToStaticMarkup` lado a lado). Tela nova
não desenha a grade 5×5 à mão.

- **Eixos fixos:** impacto nas linhas, de 5 (topo) a 1; probabilidade nas colunas, de
  1 a 5, com "Probabilidade →" abaixo. A tela decide a contagem e a cor de cada
  célula (`contagem`, `corDaCelula`) — o mapa só desenha.
- **Cor = faixa da organização** (no Riscos, `COR_CELULA_NIVEL` por
  `nivelDaPontuacao(p × i, faixas)`), sempre com **legenda em texto** dos níveis e
  das faixas ao lado (§28.3: a cor nunca é o único sinal), e `title` em cada célula
  com o cruzamento, o nível e a contagem.
- **`compacto`** (células de 36px, `span`): leitura dentro de card. **`amplo`**
  (página inteira) + `onSelecionar`: cada célula vira `button` com `aria-pressed`;
  a selecionada ganha anel azul (estado), o fundo continua sendo o nível; clicar de
  novo tira o recorte. A lista abaixo mostra o recorte com a contagem no título.
- É diagrama, não tabela de registro: o `font-semibold` do número da célula vem do
  desenho original e fica fora de `<td>` (§7 não se aplica).

> ❌ Não pintar a célula pelo nível do RISCO (gatilho crítico escala o risco, não a
> célula): o mapa é posição P × I. O gatilho é dito numa frase abaixo do mapa e
> aparece na lista como "Crítico · gatilho".

### 28.9 Quadro de leitura dentro de card analítico (13/12/2026)

**Onde:** ÒPURA Market › Painel do mercado (`components/market/MarketPainelMercado.tsx`),
cards "Produto típico" e "Viabilidade por bairro". Plano:
`docs/planos/2026-12-13-opura-market-painel-do-mercado.md`.

Quando o card compara **vários números por linha** (área, preço, R$/m² por dormitório;
terreno × casa × apartamento × venda ÷ CUB por bairro), barras viram 3–4 gráficos com
escalas diferentes (§28.1 proíbe dois eixos). A saída é um quadro curto **dentro do
`ChartCard`**:

- `div` com `role="table"`/`row`/`columnheader`/`cell` e `grid-cols-[minmax(0,1.6fr)_repeat(N,minmax(0,1fr))]`,
  não `<table>`: não é lista de registros, não ordena, não pagina, não tem ações (§6/§7
  não se aplicam).
- Cabeçalho `text-xs text-gray-500` com `border-b border-gray-100`; linhas `py-2 text-sm
  text-gray-800`, número à direita em `tabular-nums`.
- Base da mediana entre parênteses em `text-xs text-gray-500` ("R$ 6.143 (74)"); amostra
  insuficiente escrita como tal ("amostra pequena (2)"), nunca zero nem número (§28.5).
- Só leitura curta (≤ ~20 linhas). Se o usuário precisa buscar, ordenar ou agir, é tabela
  de verdade (§6.10) em tela própria.

---

## 29. BARRA DE PROGRESSO SEGMENTADA (`SegmentedProgress`)

**Criado em 2026-09-13 (ÒPURA · Relatórios › coluna Progresso), a partir de um
print de referência do usuário** (card de exportação agendada: "Report
accuracy — 25%" com quadradinhos âmbar; "78%" com quadradinhos verdes).
Componente único: **`components/ui/SegmentedProgress.tsx`** — não desenhar a
fileira de quadradinhos à mão numa tela.

```tsx
import { SegmentedProgress } from './ui/SegmentedProgress';

<SegmentedProgress percent={78} />                                  {/* verde: ≥ 50 */}
<SegmentedProgress percent={25} hint={<span className="text-red-600">↓4% vs últimos 5</span>} />
<SegmentedProgress percent={pct} tone="blue" title="Base do cálculo" />   {/* semântica própria */}
```

Anatomia (já embutida): percentual `text-sm font-medium text-gray-800
tabular-nums` à esquerda, `hint` opcional `text-xs text-gray-500` à direita, e
abaixo N quadradinhos `h-2.5 w-2 rounded-[2px]` com `gap-0.5` — os
`round(pct/100·N)` primeiros na cor, o resto `bg-gray-200`. N = 12 por padrão
(cabe em coluna de 170px com `px-6`).

- **Cor = "está bom?"**: `emerald-500` de 50% para cima, `amber-400` abaixo. É a
  leitura do desenho de referência. Quando a tela tem semântica própria (a
  proporção não é "bom/ruim" — ex.: peso relativo de uma linha), passe `tone`
  explicitamente; `blue` é o neutro.
- **Nunca só a cor**: o percentual em texto é obrigatório — é o que quem não
  distingue verde de âmbar lê (mesmo princípio do §28.3).
- Dentro de `<td>` vale o §7: nada de `font-bold`; o percentual é número, por
  isso `font-medium`.
- Não é a barra fina contínua (`h-1.5 rounded-full`) usada como "mini-gráfico"
  em algumas telas antigas — ao tocar numa dessas, migrar para este componente.

---

## 30. MALHA DO FORMULÁRIO — espaçamento por nível (rótulo · campo · seção · card)

**Criado em 2026-09-19 (Suprimentos › Contratos › aba Resumo), a pedido do
usuário** ("parece estar com muitos espaços"). O §20.1 governa o cromo da tela
e o §21 a tipografia do rótulo; nenhum deles dizia **quanto** respira um
formulário por dentro — e sem número escrito, `ContractModal.tsx` tinha
acumulado 24px entre campos, 24px entre título de seção e primeiro campo, 40px
entre seções e mais 40px de `pb-10` morto antes da borda do card. Tudo igual
= o olho não vê hierarquia, e a tela "parece vazia" mesmo com valores
moderados.

**A régua — cada nível ≈ o dobro do anterior:**

| Relação | Valor | Classe |
|---|---|---|
| Rótulo → campo | **6px** | `space-y-1.5` no par `<div>` |
| Campo ↔ campo (mesmo grupo) | **16px** vertical, 24px horizontal | `grid grid-cols-2 gap-x-6 gap-y-4` |
| Título de seção → primeiro campo | 12px + linha + 16px | título `border-b border-gray-100 pb-3`; seção `space-y-4` |
| Seção ↔ seção (mesmo card) | **32px** | `space-y-8` no card |
| Card ↔ card | 24px | `space-y-6` — já é o §20.1 |
| Padding do card | 24px | `p-6` |

```tsx
<div className="bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-8">
  <div className="space-y-4">                                       {/* seção */}
    <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
      <Tag className="w-4 h-4 text-blue-600" />
      <h3 className="text-sm font-semibold text-gray-900">Identificação do Contrato</h3>
    </div>
    <div className="grid grid-cols-2 gap-x-6 gap-y-4">
      <div className="space-y-1.5">                                 {/* par rótulo+campo */}
        <label className="text-xs font-semibold text-slate-500">Número do Contrato</label>
        <input className="w-full px-3 h-9 bg-gray-50 border border-gray-100 rounded-[6px] text-sm ..." />
      </div>
    </div>
  </div>
  <div className="space-y-4">{/* próxima seção — 32px acima */}</div>
</div>
```

**Card ou título+linha?** Card = unidade de leitura/decisão, não = título de
seção. Bloco com estado ou ação próprios (resumo calculado, valor do contrato,
aviso de divergência) ganha card. Campos editáveis que o usuário preenche em
sequência (Identificação → Obra → Cronograma) são **um** formulário: mesmo
card, seções separadas por título + `border-b`. Três cards empilhados obrigam
o olho a "entrar e sair" três vezes e gastam 3× padding + 3× gap só de
moldura.

> ✅ **Campo curto não ocupa a linha inteira.** `<input type="date">` ou
> `<select>` de 1600px não ganha nada em largura — data/select/valor vão em
> `grid-cols-2`/`grid-cols-3` como os outros; só texto livre longo (descrição,
> objeto) merece `col-span-2`.
> ✅ Rodapé de formulário embutido numa aba: linha solta abaixo do card
> (`flex items-center justify-end gap-4`), sem card cinza próprio — o card
> em volta de um único botão é moldura sem conteúdo.
> ❌ `pb-10`/`mb-10` "para dar respiro" no último bloco de um card que já tem
> `p-6` — é espaço morto duas vezes.
> ❌ Não repetir num banner de rodapé um valor que já está num card da mesma
> tela (era o caso da faixa azul "Exposição Financeira" abaixo de "Valor
> Atual do Contrato") — §18. Se precisa ficar à mão em toda aba, vira texto
> `text-xs text-gray-500` ao lado do botão de salvar.
> ℹ️ Medido com Playwright em `ContractModal.tsx` (modo `inline`, 2026-09-19):
> título→rótulo 34px, rótulo→campo 3–6px, último campo→próximo título 32px; o
> formulário (3 seções + rodapé) passou de ~2 telas para 1 em 1600×1000.
> ℹ️ **Exceção pedida pelo usuário (17/10/2026):** a aba **Resumo** do contrato
> (`ContractModal` embutido com `cardPorSecao`) mostra cada bloco — Identificação do
> Contrato, Identificação da Obra, Cronograma (e Escopo/Partes/Locação quando há) — no seu
> próprio card (`space-y-3`, o ritmo da coluna da tela), como a aba Itens do Contrato; e o "Salvar alterações" mora na barra de ações
> do topo (§5.3), à esquerda, não no rodapé. Desde 17/10/2026 (2º pedido) a aba **Financeiro ›
> Dados Gerais** segue o mesmo desenho: Valores, Condições de Pagamento, Centro de Custo e
> Orçamento e Retenção de Garantia, cada um no seu card (`space-y-3`), e o Salvar na barra do
> topo logo depois das sub-abas. Emissão segue com card único.
> ℹ️ **Exceção pedida pelo usuário (13/10/2026):** `BoletoFormModal.tsx` mostra
> Cobrança, Quem recebe, Classificação e Observações cada uma em seu próprio
> card (`Secao` renderiza um `Painel`, `space-y-6` entre eles). A regra geral
> acima continua valendo para as demais telas; só vira card por seção quando o
> usuário pedir.
> ⚠️ **Pendência de propagação:** aplicado em `ContractModal.tsx` (drawer e
> embutido) e, em 2026-10-11, nas abas Cliente/Unidade/Financeiro/Partes do
> `DealModal.tsx` (Gerenciar Negociação) — junto com a largura toda em duas
> colunas `xl:`. As abas Parcelas/Contrato/Garantias do `DealModal`, e
> `SupplierModal.tsx`, `ClientModal.tsx`, `ProjectModal.tsx` etc. ainda usam
> `space-y-2`/`gap-6`/`space-y-10` — ao tocar em qualquer formulário, aplicar
> esta régua.
> ✅ **2026-11-10 — Suprimentos › Pedido de Compra** (`SupplyChainOrderForm.tsx`:
> abas Dados Gerais e Financeiro + modal de item avulso), a pedido do usuário com
> print lado a lado da Negociação: os campos eram `p-2.5 rounded-lg` sem altura
> fixa (**~46px** contra os 36px da Negociação). A régua virou constantes no topo
> do arquivo (`ROTULO`, `CAMPO`, `AREA_DE_TEXTO`, `SELETOR_DO_FORM`), e os
> seletores de drawer (Fornecedor, Centro de custo, Plano de contas) recebem
> `triggerClassName` — o padrão `md` deles ainda é o gatilho antigo `py-4
> rounded-2xl`. ⚠️ Rótulo em `space-y-1.5` precisa de `block`: `<label>` é
> inline e ignora a margem que o `space-y` põe nele.
> ✅ **2026-11-10/11 — o app inteiro em h-9.** A varredura (resolvendo as
> constantes de classe do arquivo, `className={inputCls}`, e contando também o
> `<MoneyCentsInput>`) achou **1.344 campos** `<input>`/`<select>` sem altura fixa em
> 194 arquivos: 882 altos (`p-2.5`/`py-3`, ~42–54px) e 462 médios (`py-2`, ~38–40px).
> Migrados por módulo em #338 (RH), #340 (Financeiro), #342 (Suprimentos), #343
> (Obras), #344 (Comercial) e #345 (Geral). O gatilho `md` de `SupplierSelect`/
> `HierarchicalSelect` também virou h-9 (#337). Regras usadas:
> - padding vertical → `h-9`; `rounded-xl/lg/2xl` → `rounded-[6px]`; `text-sm` se
>   faltar tamanho de fonte;
> - **`<textarea>` não leva h-9.** Quando a constante de classe é compartilhada,
>   ela vira h-9 e a área de texto passa a usar a irmã `inputClsArea` com o valor
>   antigo;
> - ícone `absolute … top-3` dentro do campo → `top-1/2 -translate-y-1/2` (o `top-3`
>   foi calculado para o campo de ~46px e fica até 4px abaixo do centro no de 36px);
> - fica fora: campo dentro de `<td>` (§7.1) e número de destaque `text-lg`+.
> 🔒 **Trava:** `__tests__/campoAlturaGuard.test.ts` — catraca sobre `<input>`,
> `<select>` e `<MoneyCentsInput>` com padding vertical ≥ 2 e sem `h-*`. O
> `BASELINE` guarda só os 3 números de destaque e as 3 telas fora do app (login,
> senha, página pública) e só pode diminuir.
> ✅ **Componente do título de seção: `components/ui/SecaoTitulo.tsx`** (ícone +
> `h3` + `resumo` opcional + `acoes` à direita, já com `border-b pb-3`). Criado
> em 2026-10-14 para Comercial › Empreendimentos › Torres & Unidades, onde cada
> bloco tinha um título próprio derivado (`h4 text-xs`, rótulo de 10px) e o
> usuário achou a tela "sem separação clara". Seção nova usa o componente, não o
> markup copiado; `ContractModal.tsx` ainda tem o markup inline.

---

## 31. DIAGRAMA DE PROCESSO (canvas) — nós, linhas, grupos, biblioteca e painel

**Criado em 2026-10-16 (Suprimentos › Torre de Controle — Fluxo P2P), a partir de
dois prints de referência do usuário** (editor de workflow com biblioteca
"Trigger & Conditions" à esquerda; pipeline com grupos, zoom e painel
"Metrics & Insights" à direita). Referência: `components/P2PFlowBoard.tsx` +
`components/p2p/*`, `utils/p2pLayout.ts`, `hooks/usePanZoom.ts`. Plano:
`docs/planos/2026-10-16-torre-p2p-processo-visual.md`.

Vale para tela que **desenha um fluxo de nós ligados por linhas** dentro do app.
Não é a Planta Inteligente (desenho técnico em `<canvas>`, §19.5) nem o Gantt.

> ✅ **Fluxo novo usa o shell, não copia a página** (16/10/2026, Financeiro › Torre de
> Controle — Fluxo Financeiro, `docs/planos/2026-10-16-torre-fluxo-financeiro.md`). A
> página inteira — KPIs de costura, biblioteca, canvas, painel, drawers, editor de
> gatilho — é `components/fluxo/ProcessFlowBoard.tsx`, configurada por
> `FlowBoardConfig`: textos do cabeçalho, o serviço (`FlowService` de
> `types/processFlow.ts`: `getSnapshot`/`getStageRecords`/`getStageProcesses`/`listProjects`),
> o mapa de células (`utils/p2pLayout.ts`, um `CELULAS_*` por fluxo), os ícones por
> etapa e as duas chaves de `usePersistedState`. A tela do fluxo é um wrapper de ~20
> linhas (`P2PFlowBoard.tsx`, `FinanceiroFlowBoard.tsx`). O serviço reaproveita
> `services/processFlowShared.ts` (contagem que não derruba o quadro, leitura do
> motor, `montarArestas`). A biblioteca lista só os eventos que as arestas DO FLUXO
> conduzem — o motor tem eventos de vários fluxos.

### 31.1 Anatomia

```
título §20 · KPIs §4
grade  [biblioteca 256px] [canvas 1fr] [painel 360px, fechável]    (lg+; abaixo: lista vertical)
drawers (Sheet) · editor (Modal) · modal de organização   ← irmãos da grade, FORA do canvas
```

- **Canvas** — container `relative overflow-hidden bg-white` com `touch-action: none`
  e fundo pontilhado **por `style`** (Tailwind v4 não gera valor dinâmico):
  `backgroundImage: radial-gradient(circle, #cbd5e1 1px, transparent 1px)`,
  `backgroundSize: ${20·escala}px`, `backgroundPosition: ${dx}px ${dy}px` — os
  pontos acompanham pan/zoom. Dentro, UMA camada `absolute` com
  `transform: translate(dx, dy) scale(escala)` e `transformOrigin: 0 0`.
- **Pan/zoom** — `hooks/usePanZoom.ts`: escala 0,25–2 (passo ×1,2) ancorada no
  cursor; roda por `useRodaNaoPassiva` (o `onWheel` do React é passivo e rola a
  página junto); arraste no FUNDO = pan, com limiar de 4 px; nós, rótulos e
  controles levam `data-no-pan`. Controles no canto inferior esquerdo, empilhados
  num card `rounded-[6px] border bg-white`: `+`, `%`, `−`, enquadrar (`h-8 w-8`).
- **Cartão-nó** (`P2PNodeCard`) — 240×184, `rounded-[10px] border bg-white
  shadow-sm`; selecionado = `ring-2 ring-blue-400`. Cabeçalho: ícone em bolha
  `w-7 h-7 rounded-[6px] bg-indigo-50 text-indigo-600` e título `text-sm
  font-semibold text-gray-800` — **sem o dono** (16/10/2026: à direita ele
  truncava o nome da etapa; vai no `title` do cartão, no drawer e no painel).
  Altura 184, não 148: com a linha "Processos" o corpo tem quatro pares e, em
  148, o último ficava escondido atrás do rodapé (código estava 208×148). Corpo:
  `<dl>` de pares `text-xs text-gray-500` → `text-sm` (valor principal
  `font-medium text-gray-800`; pendência `text-amber-600`; atraso `text-red-600`).
  Situação da entrada = **texto colorido (§8)**, nunca pílula. Rodapé: um botão
  `h-8 rounded-[6px] border` com a ação secundária. O corpo é um `button` (nome
  acessível = título) e o rodapé é OUTRO `button`, fora dele.
- **Linha** (`P2PEdges`) — `<svg absolute pointer-events-none>` do tamanho do
  desenho; por aresta um `<path>` 2 px na cor da situação (`p2pSeam.ts`:
  automática `#10b981`, orquestrada `#6366f1`, semi-manual `#f59e0b`, lacuna
  `#ef4444`) com `<marker markerUnits="userSpaceOnUse">` 12×8 na mesma cor, e um
  segundo `<path>` transparente de 14 px (`pointer-events: stroke`) que recebe o
  clique. Caminho ortogonal: `M H` na mesma linha; `M H V H` em linhas diferentes,
  com a curva nunca antes de 24 px do cartão (`caminhoOrtogonal`). Selecionada =
  3 px. Em modo de escolha, `strokeDasharray 6 4` + `animate-pulse` + cursor `copy`.
- **Rótulo de aresta** (`P2PEdgeLabel`) — HTML absoluto no `meio` que
  `caminhoOrtogonal` escolhe (`translate(-50%, -50%)`): meio do traço na mesma
  linha; meio do 1º trecho horizontal quando ele comporta o rótulo (aresta que
  atravessa colunas); senão meio do trecho VERTICAL, no centro do vão. Nunca
  "sempre o 1º trecho": entre colunas vizinhas ele tem meio vão e o chip
  invadia o cartão (16/10/2026, print do usuário com "Orquestrada" escondido).
  Medidas: chip `max-w-[112px]`, rótulo inteiro (chip + "+") `ROTULO_W` 140,
  vão `COL_GAP` 152; o teste `p2pLayout` confere, nas duas Torres, que nenhum
  rótulo encosta em cartão, em outro rótulo ou no nome de grupo. Não `<text>` SVG: é botão
  acessível e não borra com o `scale`. Chip `h-6 px-2 rounded-[6px] border
  bg-white text-[11px] font-medium shadow-sm` com o texto na cor da situação.
  **Não é §8** (não é status de registro) **nem §8.1** (não nomeia posição no
  desenho): é a legenda da transição. Por isso `rounded-[6px]` e sentence case —
  sem `rounded-full`, sem `uppercase`. Ação de criar na transição = segundo
  chip `+ Gatilho` ao lado.
- **Caixa de grupo** — `absolute rounded-[10px] border-2 border-dashed
  border-slate-200`, envolvendo os nós com 20 px de respiro; o nome do grupo é o
  mesmo chip do rótulo de aresta, no canto superior esquerdo (`-top-3 left-3`).
- **Biblioteca** (esquerda) — card `rounded-[10px] border p-3`; títulos de seção
  `h3 text-[11px] font-semibold uppercase tracking-wide text-gray-400` (rótulo de
  seção, como "TRIGGER/CONDITIONS" do desenho de referência — não é status, e não
  tem `rounded-full`); itens `h-8 rounded-[6px] text-sm`, ativo `bg-blue-50
  text-blue-700`; ação de criar em botão secundário `h-9` no fim da seção.
- **Painel direito** — card `rounded-[10px] border` com cabeçalho `px-4 py-3
  border-b` (`h3 text-sm font-semibold` + `ActionIconButton` de fechar); dentro,
  gráfico §28 (barras horizontais, ênfase na seleção: `#3b82f6` + `#94a3b8`),
  `StandardTable bare dense` (§6.10) e o detalhe do item selecionado. Abre/fecha
  por um botão secundário no cabeçalho da tela com `aria-pressed`, estado
  persistido (`usePersistedState`).

### 31.2 Regras

> ✅ **Drawers e modais ficam FORA da camada com `transform`.** `Sheet` e `Modal`
> são `fixed inset-0` sem portal (`ui/sheet.tsx`, `ui/modal.tsx`): dentro de um
> ancestral transformado, `fixed` vira relativo a ele e o painel nasce preso e
> escalado no canvas. No `ProcessFlowBoard` eles são irmãos da grade.
> ✅ **Desktop × celular decidido por JS** (`window.matchMedia('(min-width:
> 1024px)')`, desktop quando não existe), não por `hidden lg:block`: renderizar
> canvas e lista ao mesmo tempo duplica o nome de cada nó no DOM. Abaixo de `lg`
> o fluxo é uma lista vertical com a transição de entrada como linha de texto.
> ✅ **Posições são fixas por id** (`utils/p2pLayout.ts`), não um algoritmo: são
> poucas etapas conhecidas e o arranjo à mão lê melhor. Id desconhecido cai numa
> grade de reserva (abaixo da linha mais baixa do mapa) — nunca some. Mapa novo
> leva teste de "nenhuma caixa de grupo encosta na de outro grupo nem cobre cartão
> alheio" (`__tests__/financeiroFlowService.test.ts`): a caixa tem 20 px de respiro
> e um grupo que termina na coluna N e outro que começa na mesma coluna se tocam.
> ✅ Nó NÃO repete a nota da transição — ela mora no rótulo da aresta e no painel.
> ✅ Títulos da biblioteca e do painel são `h3` — `h2` é do `SheetTitle`.
> ❌ Nada de `reactflow`/`dagre`: o app não tem dependência de grafo e não precisa.
> ❌ Pan/zoom no celular; arrastar nós e persistir posições — fora do padrão.
> ℹ️ `scripts/check-ui-standard.sh` não olha SVG nem o fundo: a conferência do
> desenho é visual, ao lado dos prints de referência do plano.

---

## 32. VALOR DE CAMPO NUNCA EM CINZA-CLARO (inclusive automático / só-leitura)

**Criado em 2026-10-17 (Suprimentos › Contratos), a pedido do usuário** — *"mais uma
vez voltamos ao tema do texto cinza"*, com print do **Número do Contrato** numerado
automaticamente: o campo é `readOnly` e o valor `CTS-010-036-0002` saía em
`text-gray-400`, ao lado do Título em cor normal. Cinza-claro dentro de campo é a
linguagem do **placeholder** — o olho lê "vazio", e o usuário não enxerga o dado.
É o mesmo argumento do §6.11 (cabeçalho cinza lê como desabilitado). Plano:
`docs/planos/2026-10-17-recibo-contrato-objeto-itens.md`.

```tsx
// ✅ valor escuro sempre; o cinza é só do placeholder
<input readOnly={automatico} className="... text-sm text-gray-900 placeholder:text-gray-400" />

// ❌ o valor some
<input readOnly={automatico} className={`... ${automatico ? 'text-gray-400' : ''}`} />
```

> ✅ "É automático / não editável" se diz por **outro** sinal: botão ao lado (regerar),
> texto de apoio `text-xs` abaixo com o motivo, cursor, fundo `bg-gray-50`. Nunca
> apagando o valor.
> ✅ Estado vazio continua podendo ser cinza — mas pelo `placeholder:`, não pela cor do
> campo (o Tailwind v4 deriva o placeholder do `currentColor`, então `text-gray-400` no
> ramo vazio "funciona", mas confunde com o defeito).
> ✅ `<select>` não entra: o cinza do estado vazio dele é o §7.1.
> ✅ Campo desabilitado também: o `disabled` do navegador já esmaece o texto se não houver
> cor explícita — declarar `text-gray-900`/`text-slate-800` e marcar o estado pelo fundo
> (`disabled:bg-gray-50`, §37) e pelo cursor.
> 🔒 **Trava:** `__tests__/valorDeCampoSemCinzaGuard.test.ts` — catraca sobre `<input>`,
> `<textarea>` e `<MoneyCentsInput>` com `text-{gray|slate|zinc|neutral|stone}-{300|400}` (sem
> variante, ou `disabled:`/`read-only:`). Os 10 casos de valor real em cinza achados em
> 17/10/2026 foram corrigidos; o `BASELINE` guarda só 3 legítimos (cinza no ramo VAZIO e um
> CARREGANDO com `animate-pulse`) e só pode diminuir.

---

## 33. `dark:` SÓ POR CLASSE — o modo escuro do sistema não pode mexer na tela

**Criado em 2026-10-19 (Contratos › Emissão › Gerar pelo modelo), a pedido do usuário** — *"A gaveta
(Gerar pelo modelo) não está no design padrão do app"*, com print: aviso de marcadores em fundo rosado com
texto amarelo, título "Pré-visualização" quase invisível, valores dos campos ausentes e bordas escuras.
Depois, a pedido dele ("aplicar a linha global"), a regra virou configuração. Planos:
`docs/planos/2026-10-19-gerar-pelo-modelo-padrao.md` e `docs/planos/2026-10-19-dark-so-por-classe.md`.

**O defeito.** Sem `@custom-variant dark`, o Tailwind v4 gera `dark:` como
`@media (prefers-color-scheme: dark)` — **segue o modo escuro do Windows/navegador do usuário**, não um
tema do app. A gaveta tinha 10 classes `dark:` (`dark:text-white`, `dark:text-gray-200`,
`dark:bg-amber-900/20`…) sobre uma gaveta BRANCA: com o sistema em modo escuro o valor de cada campo saía
**branco sobre branco** (medido no Chrome com `colorScheme: 'dark'`: `rgb(255,255,255)`; no modo claro,
`oklch(0.21 …)`). Outros 10 arquivos tinham o mesmo (CRM Serviços, agendador do BI, status de solicitação de
compra): a tela de detalhe da oportunidade diferia em **9,94% dos pixels** entre o sistema claro e o escuro —
título invisível, painéis azul-marinho soltos numa página clara. Quem usa o sistema claro nunca viu nada: por
isso o defeito passou despercebido por quem escreveu e por quem revisou.

**A regra, agora no `index.css`:**

```css
@custom-variant dark (&:where(.dark, .dark *));
```

`dark:` só vale **dentro de um elemento com a classe `dark`** — e nada no app liga essa classe. Resultado:
as classes `dark:` ficaram inertes (o CSS publicado passou de 1 bloco `@media (prefers-color-scheme: dark)`
para 0). Nada muda para quem usa o sistema claro (0 pixel de diferença, medido).

**O modo escuro do app é outro mecanismo.** O "Escuro Total" (botão de lua da barra lateral,
`Layout.tsx`) liga `.theme-midnight` na raiz do documento e é feito por **sobrescritas globais de classes
neutras** no `index.css` (`.theme-midnight .bg-white { … }`, 84 regras) — **não usa `dark:`**. Os modos
"claro/escuro" da barra lateral só trocam a própria barra. Não confundir: tela nova NÃO precisa de `dark:` para
funcionar no Escuro Total; as sobrescritas globais cuidam das cores neutras.

```tsx
// ✅ uma cor só, a do tema claro; o Escuro Total é resolvido pelas sobrescritas globais
<p className="text-sm font-semibold text-gray-700">Pré-visualização</p>
// ❌ sem efeito (inerte) e engana quem lê: parece que a tela tem um tema escuro próprio
<p className="text-sm font-semibold text-gray-700 dark:text-gray-200">Pré-visualização</p>
```

> ✅ Para conferir uma tela: abrir com o sistema em modo escuro (DevTools › Rendering › *Emulate CSS media
> feature prefers-color-scheme: dark*) ou `colorScheme: 'dark'` no Playwright — tem que ficar IDÊNTICA à do
> modo claro. Foi assim que o defeito foi medido; uma tela sem nenhuma classe `dark:` visível no estado
> aberto (lista vazia, por exemplo) dá 0 nos dois lados e NÃO prova nada — abra um registro.
> ❌ Escrever `dark:` em código novo: não faz mal, mas não faz nada, e o próximo leitor acha que o tema escuro
> do app passa por ali. Use as cores do tema claro.
> ✅ Se um dia o app ganhar um tema escuro por `dark:`, é uma decisão de produto: ligar a classe `dark` na raiz
> (ou apontar a variante para `.theme-midnight`) e então migrar as telas — aí as classes `dark:` que já existem
> (210 em 10 arquivos) passam a valer de uma vez, sem revisão. Ninguém as revisou nesse modo.
> ℹ️ Arquivos que ainda têm `dark:` (inertes): `services/ServicesOpportunityDetail`, `ServicesProposal`,
> `ServicesVisit`, `ServicesBudget`, `ServicesPipelineConfigModal`, `ServicesWonModal`,
> `ServicesOpportunityModal`, `ServicesEngineeringPicker`, `BIReportScheduler` e `utils/solicitacaoCompra.ts`.
> 🔒 Trava: `__tests__/darkSoPorClasse.test.ts` — compila o Tailwind com o `index.css` real e confere que o
> CSS gerado não tem `prefers-color-scheme` (com controle negativo) e que nada liga a classe `dark`;
> `__tests__/components/EmitDocumentModalPadrao.test.tsx` — a gaveta não tem `dark:`.

---

## 34. CARTÃO DE RECIBO (`CartaoRecibo`) — comprovante visto como papel

**Criado em 2026-11-09, a pedido do usuário** (Suprimentos › Pedido de compra › Recebimento ›
Documentos): *"lista de recibo em formato de cards imitando um recibo real"* — e, na mesma
conversa, *"não é para substituir e sim criar uma opção de visualização para o usuário escolher
como preferir"*. Componente: **`components/ui/CartaoRecibo.tsx`**. Referência de uso:
`components/suprimentos/PedidoDocumentos.tsx`.

**Quando usar:** lista de comprovantes/anexos (recibo, nota, boleto) que o usuário quer ver como
papel. É **sempre uma visualização alternativa à tabela**, nunca no lugar dela: alternador
cartões/lista (§5.1, `LayoutGrid`/`List`, `usePersistedState` com padrão `'list'`) e **uma busca
só** para os dois modos (`StandardTable` com `search`/`onSearchChange` **e** `searchText`; a grade
filtra com a mesma função).

**Anatomia (já embutida — não reescrever).** Desde 14/11/2026 o desenho é o da ilustração de
nota fiscal enviada pelo usuário (*"substituir é esse desenho de recibo do cartão"*): o antigo
papel creme com picote e serrilha saiu. Cores todas em `COR` dentro do componente, por `style`.

| Peça | Como |
|---|---|
| Maço | duas folhas cinza atrás (`-rotate-[3deg]` / `rotate-[2deg]`), folha principal `#FAFAFA` com sombra; o cartão ocupa a altura da linha da grade (`h-full`) e o rodapé desce (`mt-auto`) |
| Título | laranja `text-xl font-extrabold uppercase` + sublinhado salmão; abaixo, duas faixas cinza decorativas |
| Cupom | canto superior direito, `rotate-[3deg]`, preso por clipe (SVG): "Nº" curto `font-mono` com o id inteiro no `title` (§27), data, código de barras e serrilha escura |
| Linhas | tabela `<dl>` de células: rótulo `text-xs text-gray-600` em cinza-claro, valor escuro (`#2D3A4E`, §32) em cinza-médio à direita, cortado com `title`; `numerico` → `font-mono tabular-nums` |
| Observação | itálico entre aspas, `text-sm text-gray-700`, filete salmão à esquerda |
| Decoração | faixas salmão no pé do papel, código de barras — tudo `aria-hidden`; barras determinísticas pelo id (`barrasDoCodigo`) |

```tsx
<div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 p-6 bg-gray-50">
  <CartaoRecibo
    titulo="Recibo"
    numero={codigoCurto(id)} numeroTitulo={id} subtitulo={formatDateTimeBR(criadoEm)}
    linhas={[{ rotulo: 'Arquivo', valor: nome, titulo: nome }, { rotulo: 'Tamanho', valor: '120 KB', numerico: true }]}
    observacao={descricao} barras={barrasDoCodigo(id)}
    rodape={<>{botaoAbrir}{botaoExcluir}</>}
  />
</div>
```

> ✅ A grade mora no card acoplado (§5.2), logo abaixo da régua; vazio e "busca sem resultado"
> seguem o §12 dentro dele (sem moldura própria).
> ✅ Continuam valendo: ação dominante em texto + `ActionIconButton` (§9/§9.2; desligado, o motivo
> num `<span title>` em volta), `useConfirm()` (§14), valor escuro (§32), sem `dark:` (§33).
> ❌ Não é status badge: nada de carimbo/pílula de status no cartão (§8).
> ❌ `font-mono` aqui é do papel (números do cupom) — não vale como licença para `font-mono` em `<td>` (§7).

---

## 35. ANIMAÇÃO DE ENTRADA — `animate-in` (tw-animate-css)

**Origem (16/11/2026):** a pendência anotada no §24.2 — as classes `animate-in`, `fade-in`,
`zoom-in-95` e `slide-in-from-*` estavam em ~437 lugares do app e **não geravam CSS nenhum**: vêm do
plugin de animação, que o `index.css` não importava (no Tailwind v4 não há `tailwind.config` com
plugin; o build não reclama de classe desconhecida). Pedido do usuário: *"Corrija pendência"*. Hoje o
`index.css` importa o **`tw-animate-css`** (sucessor oficial do `tailwindcss-animate` para o v4) e
as entradas valem. Plano: `docs/planos/2026-11-16-animacoes-de-entrada.md`.

**Vocabulário — o que o app já usa; código novo usa igual:**

| Onde | Classes |
|---|---|
| Painel do modal | `animate-in fade-in zoom-in-95 duration-200` |
| Véu do modal (`fixed inset-0 bg-black/…`) | `animate-in fade-in duration-200` |
| Toast / aviso no pé da tela (§13) | `animate-in slide-in-from-bottom-4 duration-300` |
| Menu ou popover que abre para baixo | `animate-in fade-in slide-in-from-top-2 duration-200` |
| Conteúdo de aba ou de tela | `animate-in fade-in duration-300` |
| Painel que entra pela lateral | `animate-in slide-in-from-right duration-300` (100% da largura) |

- **Duração = o `duration-*` da mesma linha** (o mesmo que já vale para a transição); sem ele, 150 ms.
  Código novo: 200–300 ms. Os 500/700 ms que já existiam em conteúdo de aba ficaram como estavam —
  não é varredura.
- **`zoom-in` sem número cresce do ZERO** (escala 0). Modal e menu entram de 95%: `zoom-in-95`.
  Os 12 que havia foram trocados.
- **Só classe que existe.** `__tests__/animacoesDeEntrada.test.ts` compila o `index.css` com o mesmo
  compilador do build e exige regra para TODA classe `animate-*`, `fade-in*`, `zoom-in*` e
  `slide-in-from-*` usada no código. Nome inventado quebra o CI — havia três (`animate-fade-in`,
  `animate-slide-up`, `animate-pulse-subtle`). Tirar o `@import "tw-animate-css"` também quebra.
- **Só entrada.** O app não usa `animate-out`/`slide-out-to-*`: sair é desmontar.
- **Nada em laço para destacar estado.** `animate-spin`/`animate-pulse` só para "carregando" (§11).
  O marcador da etapa atual do pedido (`OrderLifeline`) tinha `animate-pulse-subtle`, que nunca
  funcionou; ficou parado, como sempre foi visto.
- **Menos movimento (`prefers-reduced-motion`):** o `index.css` zera deslocamento e escala de toda
  `.animate-in` — fica só o esmaecimento.
- **Compõe com `-translate-x-1/2`:** a animação mexe em `transform`, e o Tailwind v4 centraliza com a
  propriedade `translate`; as duas somam. Medido no Chromium: o aviso centralizado fica no centro
  durante a entrada.
- **Durante a entrada, um `fixed` DENTRO do elemento que anima se posiciona por ele, não pela janela**
  (`transform` cria bloco de contenção). Dura a entrada (≤ 0,7 s). Overlay de modal vai como irmão do
  conteúdo da tela ou por portal, não dentro de um `animate-in` que acabou de montar.
- **PDF por `html2canvas`:** a cópia fotografada sai sem animação — `coresCompativeisNaCopia` (que toda
  captura chama no `onclone`) injeta `animation: none`. O html2canvas 1.4 lê o estilo da cópia antes
  de zerar a animação, então sem isso um `fade-in` dentro da área capturada sairia transparente.
  Captura nova passa por ele.

> ❌ Portais externos (§24.2) e a tela "Bom dia" (§20.3) têm movimento próprio (`portal-*`,
> `central-*`, curva e tempos deles). Não trocar pelas classes desta seção, nem o contrário.

---

## 36. FILA DE EXCEÇÕES EM LISTA — linha de grupo, quadro de cartões e árvore de pessoas

**Criado em 17/11/2026 (Diretoria / ÒPURA CEO, `components/diretoria/*`)**, a partir do protótipo
das três visões aprovado pelo usuário. Plano: `docs/planos/2026-11-17-opura-ceo.md`.

Vale quando a tela não é lista de REGISTROS homogêneos (uma linha = um registro, colunas
comparáveis — aí é tabela, §6/§7/`StandardTable`), e sim uma **fila de coisas a resolver de
naturezas diferentes** (conta vencida, entrega atrasada, documento vencido), cada uma com frase
própria e ações. Numa tabela, "Valor" ficaria vazio para documento e "Conta" para tarefa.

- **Linha do grupo** (`GrupoExcecao.tsx`): `<li aria-labelledby>` com o título. Chevron
  `h-6 w-6` na 1ª posição, como o §6.13 (`aria-expanded` + `aria-controls`, nome fixo
  "Detalhes de <título>"). Bolinha da gravidade `w-2 h-2 rounded-full` com o nome em `sr-only`
  (a cor nunca é o único sinal). Título `text-sm font-medium text-gray-900`; frase de detalhe
  `text-sm text-gray-600`; metadados em `text-xs text-gray-500` (tipo com a regra no `title`,
  organização quando há mais de uma, responsável). Ações à direita, em bloco `flex-wrap` que
  desce para baixo do texto no celular: a dominante em texto azul (`h-8 px-2 rounded-[6px]
  text-sm font-medium text-blue-600`, §9); as outras em `ActionIconButton` com ícone próprio
  (§9.2). Desligada, a ação diz o motivo num `<span title>`. Ação já feita ("cobrado em 16/11")
  **substitui** o botão, em `text-emerald-700` com ícone.
- **Separador por gravidade**: o desenho da linha de grupo do §6.12 (`bg-slate-50 border-b
  border-slate-200`, contagem em chip `rounded-[6px] bg-slate-200`) num `<h2>`, com a bolinha.
  Não é cabeçalho de tabela (§6.11 não se aplica).
- **Itens do grupo**: bloco recolhido sob a linha (`hidden` fechado), `divide-y`, valor
  `font-medium text-gray-800`, "há N dias". Mostrando menos que o total, uma linha diz quantos e
  um link "Abrir em <tela de origem>" leva à lista inteira.
- **Quadro de cartões** (2×2, `grid-cols-1 sm:grid-cols-2`): coluna `bg-gray-50 rounded-[10px]
  border border-gray-100 p-2` com `<h3>` (bolinha + nome + contagem); cartão branco
  `rounded-[10px] border-gray-200 p-3`; prazo como texto colorido (§8 — vencido `text-red-700`,
  até 3 dias `text-amber-700`); coluna vazia escreve que está vazia.
- **Árvore de pessoas** (quem responde a quem): `role="tree"` PLANO, cada nó `role="treeitem"`
  com `aria-level` e `aria-selected`, foco itinerante (Tab entra uma vez; ↑/↓/Home/End andam; a
  escolha acompanha o foco), recuo de 20px por nível. Avatar com UMA inicial (§8.2). Contagens em
  chip `rounded-[6px] text-xs` (`bg-slate-100` neutro, `bg-red-50 text-red-700` para o que pede
  decisão), com o que contam no `title` e em `sr-only` — é contagem, não status (§8 não se aplica).
  Não é a árvore de navegação do §19.2: aqui o nó escolhe o assunto do painel ao lado.

> ❌ Não usar para lista de registros homogêneos (contas a pagar, fornecedores, pedidos): é tabela.
> ✅ Continua valendo: §9.2 (motivo do desligado no invólucro), §14 (`useConfirm`), §30 nos
> formulários, §32 (valor escuro), §35 (popover `animate-in fade-in slide-in-from-top-2`).

---

## 37. FUNDO DO CAMPO — branco com borda gray-300; cinza é "não editável"

**Criado em 2026-11-30, a pedido do usuário**, com dois prints lado a lado: em RH ›
Colaboradores › Editar Colaborador o campo editável era cinza (`bg-slate-50` +
`border-slate-200`); em Incorporação › Empreendimento era branco (`bg-white` +
`border-gray-200`). Pergunta: *"Do ponto de vista de UI e UX, qual é a melhor opção para
padronizarmos no app?"* — resposta aceita: **branco**, com a borda um tom mais forte.
Plano: `docs/planos/2026-11-30-campo-fundo-branco.md`.

| Estado | Classes |
|---|---|
| Editável | `bg-white border border-gray-300` |
| Mouse em cima | `enabled:hover:border-gray-400` |
| Foco | `focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20` (cor de destaque do módulo vale) |
| Desabilitado / só leitura | `disabled:bg-gray-50` · `read-only:bg-gray-50` (só `<input>`/`<textarea>`) — valor continua escuro (§32) |

```tsx
// ✅ campo editável
<input className="w-full h-9 px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-sm
                  focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none disabled:bg-gray-50" />

// ❌ cinza no campo editável — o cinza passa a não dizer nada
<input className="w-full h-9 px-3 bg-slate-50 border border-slate-200 rounded-[6px] text-sm" />
```

**Por quê:**
- **Branco = "pode digitar"; cinza = "não pode".** Com todo campo editável cinza, não sobra
  sinal visual para o desabilitado/só-leitura. É a convenção dos sistemas de design
  maduros (Material, Apple, Stripe, shadcn).
- **Foco aparece mais** — o anel azul sobre branco é a mudança de estado mais nítida.
- **Borda `gray-300`, não `gray-200`:** com campo branco sobre card branco, só a borda
  desenha o campo. A `gray-200` dá ~1,2:1 contra o branco e o campo vazio quase some; o
  cinza `slate-50` dá ~1,05:1. Nenhuma das duas telas de origem chegava perto dos 3:1 da
  WCAG 1.4.11; a `gray-300` (~1,5:1) com o `hover` `gray-400` (~2,5:1) é o passo que não
  pesa a tela.
- **Paleta `gray`, não `slate`** — o primeiro print tinha os dois tons lado a lado no mesmo
  formulário (Centro de Custo branco, Plano de Contas `gray-50`, o resto `slate-50`).

> ✅ Vale para `<input>`, `<select>`, `<textarea>`, `<MoneyCentsInput>` e o **gatilho** dos
> seletores de drawer (`HierarchicalSelect` → Centro de Custo/Plano de Contas,
> `SupplierSelect`, `ClientSelect`, `UnitSelect`, `CreatableCombobox`) — o padrão
> desses componentes já é o do §37, e o `disabled` deles marca pelo fundo
> (`disabled:bg-gray-50`), não por `opacity` (que apagava o valor — §32).
> ✅ Campo sobre fundo cinza (painel de filtro avançado `bg-gray-50`, §5.2) continua branco.
> ✅ Fica fora: campo dentro de `<td>` (§7.1 — preenchido × vazio pode variar o fundo),
> edição em linha sem moldura (`bg-transparent`, sublinhado `border-b`), painel escuro e
> borda colorida de destaque (`border-amber-300` num campo de atenção).
> ✅ Estilo "não editável" declarado na própria classe (`bg-gray-50 … cursor-not-allowed`)
> é o certo e continua cinza.
> ✅ **2026-11-30 — o app inteiro.** Codemod (mesma leitura da trava do §30: tag multi-linha,
> constantes de classe do arquivo resolvidas) padronizou **3.904 campos em 662 arquivos**:
> `bg-{gray|slate}-{50|100}` → `bg-white`; `border-{gray|slate}-{100|200|300}` →
> `border-gray-300`; campo cinza sem borda (`border-none`) ganhou `border`; `focus:bg-white`
> sobrando saiu; `enabled:hover:border-gray-400` em todos; `disabled:bg-gray-50` /
> `read-only:bg-gray-50` onde o elemento tem `disabled`/`readOnly`.
> 🔒 **Trava:** `__tests__/campoFundoBrancoGuard.test.ts` — catraca sobre campo editável
> com fundo `bg-{gray|slate}-{50|100}` ou borda `border-{gray|slate}-{100|200}`/
> `border-slate-300`. O `BASELINE` guarda só uma pílula de status (`rounded-full`) e só
> pode diminuir.

---

## CHECKLIST DE FECHAMENTO

Percorrer antes de dizer "aplicado". Reportar item a item, não em bloco.

| # | Verificar | Erro comum |
|---|---|---|
| 1 | `h1` solto + subtítulo `mt-1.5` (§20) | título dentro de card/hero |
| 2 | Abas em card branco, **antes dos KPIs** (§19.1/§19.3) | "tela sem abas" sem olhar o pai |
| 3 | `KpiCard`, cor semântica por KPI (§4) — em painel analítico, `destaque` com cor por limiar (§4.5) | card reimplementado à mão |
| 4 | Escopo em barra própria (§5.3) | escopo fundido na barra de busca |
| 5 | Toolbar acoplada; **`px-6` + `border-r` nas células** (§5.2/§6.6) | `px-4` sem separador |
| 5b | Se redimensiona: espaçador antes de "Ações" + botão de autofit (§6.1.1/§6.1.2) | borda de "Ações" anda ao arrastar coluna |
| 6 | `rounded-[10px]`/`rounded-[6px]`, controles `h-9` (§16) | `rounded-2xl`/`rounded-xl` sobrando |
| 7 | Tipografia da tabela (§7) | `font-bold`/`text-xs` em célula de dado |
| 7b | Cabeçalho com fundo branco e texto `gray-700` (§6.11) | `bg-gray-50`/`bg-slate-50` no `<thead>` |
| 8 | Ações como link de texto; destrutiva com `useConfirm()` (§9/§14) | botão com borda+sombra na linha |
| 9 | Criar/editar/excluir atualiza o array local, sem recarregar tudo; scroll preservado ao voltar de edição em página cheia (§22) | `carregar()`/refetch completo por 1 item; foco "volta pra primeira linha" |

Depois:

```bash
bash scripts/check-ui-standard.sh components/SuaTela.tsx   # violações mecânicas
npx tsc --noEmit -p .                                      # build quebra com QUALQUER erro TS
```

E abrir a tela no navegador ao lado do Extrato. Se não deu para verificar
visualmente, **dizer isso** em vez de afirmar que está aplicado.

---

*(Documento unificado e autocontido. Atualizar aqui diretamente quando o padrão
do Extrato / `SupplyChainOrderList.tsx` mudar. Fusão de
`docs/ui_ux_standard_guide.md` + `UI UX tabela.md`.)*
