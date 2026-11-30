# Espelho de Vendas: uma torre por vez (seletor de Torres & Unidades) e o "Sync do Comercial"

## Pedido original (30/11/2026)

> incorporação > empreendimento:
> 1. Aba espelho de vendas, botão sync do comercial esta duplicado com a aba sincronizacao? Se sim remover botão.
> 2. Adotar na tabela da Aba espelho de vendas o padrão de botão para cada torre adotado em torres e unidades > unidades ( veja print)

(Print: Torres & Unidades › Unidades, com "Torre  [Torre A · 14] [Torre B · 24]" e o resumo à direita.)

## 1. "Sync do Comercial" — NÃO está duplicado (botão fica)

- A aba Sincronização (`SyncCenterTab.tsx`) não tem mais ponte com o Comercial: o cabeçalho do arquivo diz que as
  pontes com Venda de Ativos / Locações saíram de lá por estarem duplicadas com os Espelhos, e ficou só o sync dos
  estudos (Arquitetura e Viabilidade).
- `empreendimentoService.pullStatusFromCommercial` só é chamado pelo `EspelhoVendasTab`. O botão é o único lugar da
  ação, então a condição do pedido ("se sim") não se cumpre e nada foi removido.

## 2. Seletor de torre no Espelho de Vendas

*O que muda* (`components/empreendimento/EspelhoVendasTab.tsx`, `utils/espelhoVendasGrupos.ts`):
- `SeletorDeTorre` (o mesmo de Unidades), com 2 torres ou mais e fora do loteamento, ANTES dos KpiCards. A 1ª torre
  vem escolhida.
- Tabela e KpiCards são da torre escolhida (guia §19.1.1, "o número segue o escopo"). O VGV do empreendimento
  aparece no complemento da linha do seletor (`ResumoDoEscopo`).
- Sai a coluna Torre e a opção "Torre" do Agrupar. Ordem/Agrupar por Torre que ficou gravado no navegador vale
  como "sem".
- As caixas "todas" do cabeçalho (Publicar, Vendável) valem para a torre escolhida. "Sync do Comercial" e
  "Publicar/Aplicar" continuam valendo para o empreendimento inteiro.
- Guia §19.1.1 atualizado: o Espelho de Vendas saiu da lista de abas "sem seletor de escopo".

*Pronto quando:* Vitest `EspelhoVendasAgrupar` (seletor, filtro, sem coluna/grupo Torre, complemento do VGV) e
`espelhoVendasGrupos` passam; tsc limpo; `check-ui-standard.sh` limpo. ✅

## Estado
- [x] Código e verificação automática
- [ ] Conferência visual no app (não feita nesta sessão)
- [x] Publicação (#883)

## 3. Dash cards viram texto na linha das torres (30/11/2026, pedido seguinte)

> O padrão que definimos para empreendimento é que os dash cards fossem movidos para a linha das torres em formato de
> texto alinha a direita (veja print). apesar de se tratar de espelho de vendas, esses dashs são tratados no modulo
> comercial. Então aqui em empreendimento são informacoes tecnicas

(Print: Áreas comuns, "Torre [Torre A · 7] [Torre B · 0]" e à direita "882,70 m² de áreas comuns · Faltam … do rateio".)

*O que muda:* os 5 KpiCards (VGV, Disponíveis, Reservadas, Vendidas, Permutadas) saem. Na linha do seletor, à
direita, o `ResumoDoEscopo` diz "R$ X de VGV · N disponíveis · N reservadas · N vendidas · N permutadas · N não
vendáveis │ empreendimento R$ Y". Parte zerada não entra; vendido × a vender, % das vendáveis e "sem negociação"
ficam no `title`. Com uma torre só (ou loteamento) a linha tem só o resumo. Guia §19.1.1: aba do Empreendimento com
sub-abas (torre conta) não usa `KpiCard` (#885).

*Pronto quando:* Vitest `EspelhoVendasAgrupar` (resumo segue a torre, sem `kpis-espelho`) passa; tsc limpo;
`check-ui-standard.sh` limpo. ✅

- [x] Código e verificação automática
- [ ] Conferência visual no app
- [x] Publicação (#884)
- ✅ Documentos mantém os KpiCards: a regra vale só para aba com sub-abas (torre conta como sub-aba), e Documentos
  não tem (usuário, 30/11/2026).

## 4. Barra de pesquisa acoplada à tabela (30/11/2026, pedido seguinte)

> aba espelho de vendas: aplique o barra de pesquisa acoplada a tabela e mova os filtro grupo + axpandir/ecolber  +
> ajuste de coluna + classicacao para a nova barra acoplada

*O que muda* (`EspelhoVendasTab.tsx`): a linha solta acima da tabela (Agrupar, Crescente/Decrescente, recolher/expandir
e ajustar largura) sai. Entra a barra §5.2 DENTRO do card da tabela, com o mesmo desenho da barra do `StandardTable`:
busca persistida (§3, `espelhoVendas:busca`; unidade, pavimento, quadra, lote, área, status e status comercial),
`AgruparControles` e o autofit no grupo de ferramentas. Sem resultado: linha "Nenhuma unidade encontrada". As caixas
"todas" (Publicar, Vendável) valem só para as linhas que a busca mostra. O resumo da linha da torre não segue a busca.
A tabela não migrou para o `StandardTable`: o cabeçalho dele só aceita texto, e as colunas Publicar/Vendável têm a
caixa "todas" no cabeçalho (o guia §6.10 mantém válida a tabela à mão onde já existe).

*Pronto quando:* Vitest `EspelhoVendasAgrupar` (barra no card da tabela, busca, "todas" só na busca, vazio) passa;
tsc limpo; `check-ui-standard.sh` limpo. ✅

- [x] Código e verificação automática
- [ ] Conferência visual no app
- [x] Publicação (#886)

## 5. Linha da torre acoplada à tabela (30/11/2026, pedido seguinte)

> emprendimento > espelho de vendas: veja no print que os botoes de torre acopla na tabela. Na aba espelho de vendas
> isso nao esta acontecendo. corrija

(Print: Torres & Unidades › Unidades — sub-abas, linha "Torre [A · 14] [B · 24] … resumo" e a tabela no MESMO card.)

*Por quê:* em Unidades a linha da torre e a tabela estão no card branco da aba (`space-y-3`). No Espelho a linha ficava
solta no fundo cinza (`space-y-6` da aba), 24 px acima do card da tabela.
*O que muda:* linha da torre + card da tabela dentro de um card `bg-white p-4 … space-y-3` (`card-do-espelho`); o
card da tabela é a única caixa interna (§19.1.1). Alerta de órfãos e estado vazio continuam fora.
*Pronto quando:* Vitest `EspelhoVendasAgrupar` (linha da torre e barra no mesmo card) passa; tsc e
`check-ui-standard.sh` limpos. ✅

- [x] Código e verificação automática
- [ ] Conferência visual no app
- [ ] Publicação
