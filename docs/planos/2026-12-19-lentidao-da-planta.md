# Lentidão da Planta em prédio grande

## Pedido original
> Sim
>
> Sessão: 87c16518-beec-406a-84b2-ff19ccec060e · 19/12/2026

Resposta a esta proposta do assistente: *"Posso começar por essa medição da lentidão, usando plantas de teste descartáveis no site publicado?"*. A pendência foi pedida em 18/12/2026:

> Anote como pedencia a lentidão para tratarmos depois
> Inicie f4 quando puder

## Decisões tomadas com o usuário
| Data | Pergunta | Resposta |
|---|---|---|
| 19/12/2026 | Posso começar por essa medição da lentidão, usando plantas de teste descartáveis no site publicado? | "Sim" |
| 19/12/2026 | Posso começar pela etapa 1 (tirar o trabalho repetido da Planta), já incluindo a correção da chuva nas marcas do desenho? | "Sim" |

## O que foi medido
Versão de produção do commit `fb74e0131`, servida na máquina (o perfil de conferência não tem sessão no endereço do site). Prédios do gerador com todas as instalações. Tempo com a tela travada:

| | 4 andares | 8 andares | 12 andares |
|---|---|---|---|
| Desenhar uma parede | 0,4 s | 3,4 s | 16 s |
| Travadas seguintes, somadas | 0,2 s | 1,3 s | 4,6 s |
| Um passo de zoom, ou um redesenho da seleção | 0,06 s | 0,4 s | 1,3 s |

Os ~40 s anotados em 18/12 eram do servidor de desenvolvimento, que roda quase toda conta em dobro (StrictMode).

## Plano

### Etapa 1 — tirar o trabalho repetido
- `hooks/useBlueprintEditor.ts` — a assinatura do desenho sai uma vez por desenho, e não por redesenho; exposta em `hashDoDesenho`. Pronto quando: selecionar e trocar de ferramenta não chamam `snapshotHash`.
- `utils/blueprintEletricaExecutivo.ts` — `hashDaBaseEletrica` aceita a assinatura já calculada. Pronto quando: mesmo resultado, sem recalcular.
- `utils/blueprintLinhaFrigorigena.ts` e `utils/blueprintMarcasClimatizacao.ts` — cada caminho de dreno é procurado uma vez. Pronto quando: um cálculo por par evaporadora × destino e marcas idênticas nos três prédios.
- `components/blueprint/BlueprintCanvas.tsx` — deixa de calcular marca; recebe `marcas` prontas e só filtra pavimento e ocultos. Pronto quando: zoom e seleção não travam.
- `components/blueprint/BlueprintEditor.tsx` e `TelaAmbientes.tsx` — uma lista só para o desenho. **Corrige um erro:** o desenho calculava calhas e condutores com a chuva padrão, e não com a do estudo. Pronto quando: a marca do desenho é a da lista de verificação.

### Etapa 2 — conferir em segundo plano (espera o ok do usuário)
NBR 5410, climatização, rede, quantitativos, eletrodutos e conflitos num Web Worker (`useContaNoWorker`): a edição libera a tela e os avisos chegam depois, com "Conferindo…". Copiar o desenho de 12 andares para o worker custa 25 a 35 ms. Estimativa: 14 s → 2 a 3 s. Pronto quando: avisos idênticos aos de hoje nos três prédios e a trava medida em produção.

### Etapa 3 — acelerar as contas (decidir depois de medir a etapa 2)

## Estado
- [x] Medição — 19/12/2026
- [x] Etapa 1 — 19/12/2026
- [ ] Etapa 2
- [ ] Etapa 3

### Resultado da etapa 1 (12 andares, mesma medição)
| | Antes | Depois |
|---|---|---|
| Zoom, selecionar, trocar de aba | 1,3 s | sem trava |
| Travadas depois da edição, somadas | 4,6 s | 0,8 a 0,9 s |
| Desenhar uma parede | 16 s | 14 s |
| Abrir a planta | 22 a 24 s | 16 s |

## Verificação
- `npx vitest run __tests__/blueprintTrabalhoRepetido.test.ts`
- Saída de `marcasDaClimatizacao`, `marcasDeVerificacao` (inteira e por pavimento), drenos e base elétrica comparada antes × depois nos três prédios: idêntica byte a byte.
- No app: telhado de 12 × 10 m com calha ø100 e cidade São Paulo (T = 25). Antes o desenho não marcava nada; agora marca "calha leva 129 < 220 L/min", na Planta e em Ambientes.
