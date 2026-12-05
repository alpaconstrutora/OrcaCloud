# Guarda-corpo fecha ambiente (05/12/2026)

## Pedido original

> 1. verifique por que onde existe guarda corpo o ambiente não esta sendo criado

Decisão do usuário, diante da causa (pergunta de 05/12): **"Fechar ambiente (Recomendado)"** — o
guarda-corpo (não o corrimão) passa a fechar ambiente, a ponta que encosta numa parede vai até o eixo dela,
e na importação as linhas paralelas do mesmo guarda-corpo viram uma só.

## Causa

Decisão de 19/09/2026 (E7.3): o guarda-corpo ficava FORA do arranjo planar ("não fecha ambiente, não é
parede"). Só parede, limite (não de terreno) e ponte estrutural fechavam face. A varanda em U fechada por
guarda-corpo ficava aberta: sem ambiente, sem piso no quantitativo.

Achado junto, ao simular nas plantas reais: a importação fazia 2–3 guarda-corpos para cada um (o desenho tem
3–4 linhas — corrimão de 30 mm dentro de uma faixa de 150–200 mm, ou dois perfis de 50 mm a 100 mm). O
tipo-limpa v3 dava 27 trechos para 12 guarda-corpos: o quantitativo comprava os metros 2–3 vezes.

## O que muda

1. **Kernel 0.111.0** (`utils/blueprintKernel/arrangement.ts`, `trechosDoGuardaCorpo`): entra no arranjo o
   `GUARDA_CORPO` preso nas DUAS pontas — numa parede (até a face + 50 mm; a ponta ganha ponte até o eixo; ponta
   de trecho paralelo só liga no canto) ou noutro guarda-corpo preso (canto de dois trechos importados). Trecho
   que corre dentro do corpo de uma parede (sobre a mureta, rente à face) não entra. O preso numa ponta só não
   entra — não muda nada, nem um vértice do contorno. `tocouPlanta` passa a recalcular ambientes quando muda
   guarda-corpo. Bundle da planta-api regerado.
2. **Importação DXF** (`juntarTrechosParalelos` em `utils/dxfParaKernel.ts`, usada pela tela): trechos
   paralelos a até 200 mm e sobrepostos em ≥ metade do menor viram um, no meio da faixa.

## Prova nas plantas reais (simulação com o código da importação)

- tipo-limpa v3: 12 guarda-corpos; 122 → 133 ambientes (11 varandas de 5,9 a 16,5 m²); nenhum sumiu.
- tipo-limpa: 8 guarda-corpos; 87 → 95 (8 varandas).
- prefeitura r15: 18 guarda-corpos; 166 → 184. Várias varandas se juntam a cômodos vizinhos (44–113 m²) porque
  as paredes geradas dessa planta têm vãos abertos (ela não tem porta desenhada) — defeito de paredes, não de
  guarda-corpo.

## Estado

- [x] Arranjo + testes (`__tests__/blueprintGuardaCorpoFechaAmbiente.test.ts`)
- [x] Junção dos paralelos + testes (`__tests__/dxfGuardaCorpoParalelos.test.ts`, inclui a planta real)
- [x] Goldens/marcos (passaram com 0.110.0; depois do bump só hashes), bump 0.111.0, bundle da planta-api
- [ ] CI, merge, produção
