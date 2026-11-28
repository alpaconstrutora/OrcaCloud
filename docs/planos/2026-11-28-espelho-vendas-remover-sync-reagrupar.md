# Espelho de Vendas: remover "Sync endereço" e "Reagrupar"

## Pedido original (28/11/2026)

> Verifique a utilidade dos botões sync endereço e reagrupar

### Decisão do usuário (AskUserQuestion)
**Remover os dois.** As funções do serviço continuam no código, sem botão.

## Por que não servem mais (conferido no código e no banco)

- **Sync endereço** copiava o endereço do empreendimento para o edifício e as unidades no Comercial.
  - `empreendimentoService.update` já faz isso ao salvar com endereço alterado: atualiza o edifício e todas as
    unidades publicadas, nos dois canais. O próprio código diz que o botão era o jeito antigo.
  - Publicar já grava o endereço.
  - Defeito do botão: não conferia o `error` do `update` e avisava sucesso mesmo quando falhava.
- **Reagrupar** punha sob o edifício as unidades publicadas soltas. Publicar já cria a unidade com `parent_id` no
  edifício, então o botão só servia para publicações anteriores a essa regra.
- No banco, nas **50 unidades publicadas em 6 empreendimentos**: 0 com endereço diferente, 0 fora do edifício e
  0 vínculos quebrados. O canal de Locações dá o mesmo: 31 unidades em 5 empreendimentos, tudo 0.

## Correção
`components/empreendimento/EspelhoVendasTab.tsx` e `EspelhoLocacoesTab.tsx` perdem os dois botões, os handlers, os
estados e os ícones que só eles usavam. Locações entrou a pedido do usuário ("sim"), depois de conferido que publicar lá
também já grava `parent_id` no edifício de locação e o endereço.

*Pronto quando:* tsc limpo, os testes do Espelho de Vendas passam e o `check-ui-standard.sh` fica limpo. ✅

## Estado
- [x] Código e verificação
- [ ] Publicação
