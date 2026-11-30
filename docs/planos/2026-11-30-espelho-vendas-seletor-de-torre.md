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
- [ ] Publicação
