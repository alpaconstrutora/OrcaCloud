# Massa da Planta: unidade com elevação digitada desenhada em desnível

## Pedido original

> implementar o que Ficou de fora (avalie se vale a pena abrir frente nova): a elevação manual não entra na planilha e não muda o desenho da massa na Planta Inteligente, que segue a elevação dos pavimentos.

> Sua decisão sobre a massa: Desenhar aquela unidade deslocada na altura, como um desnível.

Alcance escolhido pelo usuário: **"Planta + Espelho + portais"** (Planta Inteligente: 3D, cortes, elevações, prancha e DXF; Espelho de Vendas 3D no app; portais do Corretor e do Investidor).

> Sessão: VS Code · 29/11/2026, depois do #834 (elevação manual da unidade — `empreendimento_units.elevacao_m`). A planilha entrou no #834.

## O que o código diz (mapeado antes de planejar)

- A massa é **derivada a cada render**: o bloco persistido (`Bloco` do kernel: `cotaBaseMm`, `pavimentos`, `peDireitoMm`) tem pisos uniformes, e a unidade é só um anel 2D (fatia) do piso. Nada de unidade/fatia vai para o payload canônico. **Não muda kernel, canonical nem comando.**
- Caminho: `useUnidadesDoEmpreendimento` → `estruturasDoEmpreendimento` (`PisoDaTorre.unidades: UnidadeDoPiso[]`, cópia em `unidadesDoAndar`) → `arranjoDoPiso` (BlueprintEditor) → `massa3dPorUnidade` (3D), `pisosDaMassa` → `unidadesNaVista` (cortes/elevações, prancha, DXF).
- Espelho de Vendas 3D: `espelhoDeVendas3d.prismasDoPiso` (baseMm/topoMm por fatia), dados por `espelhoDeVendasService` (`UNIT_COLS` próprio) ou, nos portais, pelas RPCs `fn_broker_portal_get_espelho` (SECURITY DEFINER, por token — ACL inclui anon, de propósito) e `fn_espelho_de_vendas_das_obras` (helper do Portal do Investidor; ACL só postgres/service_role).

## Decisões

| Decisão | Por quê |
|---|---|
| Desnível = elevação efetiva da unidade − elevação do piso (mm); a altura da fatia é a do piso | "deslocada na altura": a unidade sobe/desce inteira, não muda de pé-direito |
| `null` (segue o pavimento) = 0 de desnível — nada muda para quem não digitou | compatibilidade: toda unidade de hoje |
| Uma regra pura em `utils/` (`desnivelDaUnidadeMm`) usada pelo 3D, vistas e espelho | hoje são `useMemo` dentro do BlueprintEditor, sem teste |
| Vistas: a fatia usa o próprio vMin/vMax (também na oclusão "só o que está na frente"); a caixa (bbox) cresce se a unidade sair do bloco | senão a unidade desnivelada some/é cortada |
| Unidade que sai do envelope do bloco (acima do topo ou abaixo da base): **aviso** no painel do bloco, sem bloquear | o gabarito/altura máxima é conferido pelo bloco; o usuário precisa saber |
| Concepção (`blocosDaConcepcao`) e rótulo do bloco: conferir o efeito do min/max; a Concepção continua pelo bloco (sem o desnível) | a Concepção junta as fatias de volta no volume do bloco |
| Portais: migration recria as duas funções com `'elevacao_m'` a mais no JSON da unidade, mesmas assinaturas e o REVOKE/GRANT da ACL de hoje repetido | REGRA #7 (quem executa) e a lição "SECURITY DEFINER recriada repete REVOKE"; só acrescenta um campo |

## Plano

1. `utils/blueprintEstruturaDaTorre.ts`: `elevacao_m` em `TorreParaEstrutura.units`; `UnidadeDoPiso.elevacaoDigitadaMm`; cópia em `unidadesDoAndar`. Regra pura do desnível + testes.
2. Vistas: `FatiaDoPiso.desnivelMm`; `unidadesNaVista` aplica (vMin/vMax, oclusão); `comMassa` alarga o bbox. Testes em `blueprintMassaNaVista.test.ts`.
3. BlueprintEditor: `pisosDaMassa` e `massa3dPorUnidade` levam o desnível; aviso no painel do bloco.
4. Espelho 3D: `prismasDoPiso` por fatia; `espelhoDeVendasService.UNIT_COLS` e `UnidadeDaEstrutura` com `elevacao_m`. Testes em `espelhoDeVendas3d.test.ts`.
5. Migration `aplicar_<prefixo>_espelho_portais_elevacao.sql`: as duas funções com `elevacao_m` (definição tirada do banco, `pg_get_functiondef`, não do arquivo antigo). Usuário aplica; conferência pelo token de um corretor de teste (só leitura).
6. Conferência no app real (Garden, só leitura): digitar elevação numa unidade **exige escrita** → combinar com o usuário qual unidade e voltar ao valor de antes.

## Estado

- Código: `UnidadeDoPiso.desnivelMm` (calculado em `estruturaDaTorre`, um lugar só); vistas (`unidadesNaVista`, oclusão por altura, bbox); 3D (`massa3dPorUnidade`); Espelho (`prismasDoPiso`); aviso no painel do bloco (`avisosDeDesnivel`); `elevacao_m` no `espelhoDeVendasService`, `espelhoDoEstoque` e `espelhoDoInvestidor`.
- Migration `aplicar_20271129200000_espelho_portais_elevacao_da_unidade.sql` (as duas RPCs dos portais, a definição do banco + `elevacao_m`, ACL repetida) — **aplicar antes do merge não é obrigatório** (o cliente trata `elevacao_m` ausente como 0), mas os portais só mostram o desnível depois dela.
- Testes: `__tests__/blueprintDesnivelDaUnidade.test.ts` (estrutura, avisos, corte, fachada, caixa da vista, espelho).

