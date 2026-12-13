// supabase/functions/opura-market-import/logica.ts
//
// Regras PURAS da importação de anúncios do ÒPURA Market: ler o feed VRSync,
// casar o nome do bairro, montar a consulta de geocodificação e traduzir o
// resultado em precisão. Sem `import` nenhum, de propósito: a Edge Function
// (Deno) importa este arquivo e o Vitest testa o MESMO arquivo — o desenho de
// `_shared/origemDoLancamento.ts`.
//
// Plano: docs/planos/2026-10-07-opura-market-intelligence.md, Fase 3 revisada (D7).
//
// As duas correções que a Fase 2 encontrou moram aqui:
//   1. geocodificar pelo ENDEREÇO (rua + número + bairro + cidade/UF), e dizer a
//      precisão do resultado — antes o robô geocodificava pelo nome do bairro e
//      gravava o ponto como se fosse do imóvel;
//   2. bairro que não casa com um cadastrado fica SEM bairro, com o nome original
//      guardado — antes o robô jogava todo bairro desconhecido no "Centro".

/** De onde veio a coordenada gravada. */
export type Precisao = 'fonte' | 'endereco' | 'rua' | 'bairro' | 'nao_encontrado';

export interface BairroConhecido {
  id: string;
  name: string;
}

/** Caixa, acento, pontuação e espaço repetido não distinguem bairro. */
export function normalizarNome(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Casa o nome bruto com um bairro cadastrado da cidade. Só igualdade após
 * normalizar — sem "contém", sem coringa. Não casou = null, e quem chama guarda
 * o nome bruto para o cadastro de bairros (Fase 4) aproveitar.
 */
export function casarBairro(nomeBruto: string | null | undefined, bairros: BairroConhecido[]): string | null {
  const alvo = normalizarNome(nomeBruto);
  if (!alvo) return null;
  return bairros.find((b) => normalizarNome(b.name) === alvo)?.id ?? null;
}

/** "Vale do Sol, Cambuí-MG" → "Vale do Sol" (o formato do robô antigo). */
export function bairroDoEndereco(endereco: string | null | undefined): string | null {
  const primeiro = (endereco ?? '').split(',')[0]?.trim() ?? '';
  return primeiro || null;
}

/**
 * O endereço gravado é só "Bairro, Cidade-UF"? Era o caso de todo anúncio do
 * robô: o portal nunca informou a rua. Aí a geocodificação só pode ser do bairro.
 */
export function enderecoEhSoBairro(endereco: string | null | undefined, cidade: string, uf: string): boolean {
  const partes = (endereco ?? '').split(',').map((p) => normalizarNome(p)).filter(Boolean);
  if (partes.length !== 2) return false;
  const resto = partes[1];
  const c = normalizarNome(cidade);
  const u = normalizarNome(uf);
  return resto === c || resto === `${c} ${u}`;
}

// ── Feed VRSync (padrão ZAP / VivaReal / OLX) ────────────────────────────────

export interface AnuncioLido {
  url: string | null;
  titulo: string | null;
  tipo: string;
  preco: number;
  area: number | null;
  areaTotal: number | null;
  quartos: number;
  banheiros: number;
  suites: number;
  vagas: number;
  condominio: number | null;
  iptu: number | null;
  descricao: string | null;
  rua: string | null;
  numero: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  cep: string | null;
  lat: number | null;
  lng: number | null;
  /** O site esconde o preço, mas os dados da página ou da API trazem (decisão F1 do plano de fontes). */
  precoOcultoNaFonte?: boolean;
  /** Data de publicação NA FONTE (ISO), quando o site publica (Sul Minas: `datePosted`). */
  publicadoEm?: string | null;
  /** Código do anúncio na imobiliária (Sul Minas "1740", Arbo "CA0044_YASM"). */
  codigo?: string | null;
  /** Comodidades publicadas pela fonte (Arbo). */
  comodidades?: string[] | null;
}

export interface FeedLido {
  anuncios: AnuncioLido[];
  /** motivo → quantidade (só aluguel, sem preço de venda). */
  ignorados: Record<string, number>;
}

function decodificar(texto: string): string {
  return texto
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
}

function tag(bloco: string, nome: string): string | null {
  const m = new RegExp(`<${nome}\\b[^>]*>([\\s\\S]*?)</${nome}>`, 'i').exec(bloco);
  if (!m) return null;
  const v = decodificar(m[1]);
  return v === '' ? null : v;
}

function atributo(bloco: string, nome: string, attr: string): string | null {
  const m = new RegExp(`<${nome}\\b[^>]*\\b${attr}\\s*=\\s*"([^"]*)"`, 'i').exec(bloco);
  return m ? decodificar(m[1]) || null : null;
}

function numero(texto: string | null): number | null {
  if (texto == null) return null;
  const n = Number(String(texto).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function inteiro(texto: string | null): number {
  const n = numero(texto);
  return n != null && n >= 0 ? Math.round(n) : 0;
}

/** "Residential / Apartment" → "Apartamento". */
export function tipoDoImovel(propertyType: string | null): string {
  const t = (propertyType ?? '').toLowerCase();
  if (/apartment|flat|penthouse|studio|kitnet/.test(t)) return 'Apartamento';
  if (/land|lot|farm|ranch|terreno/.test(t)) return 'Terreno';
  if (/commercial|office|business|building|warehouse|store|loja|sala/.test(t)) return 'Comercial';
  if (/home|house|condo|sobrado|village|casa/.test(t)) return 'Casa';
  return 'Outro';
}

/** Coordenada plausível: dentro dos limites e não o (0, 0) de campo vazio. */
export function coordenadaValida(lat: number | null, lng: number | null): boolean {
  return lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

export function lerFeedVrsync(xml: string): FeedLido {
  const blocos = [...xml.matchAll(/<Listing\b[^>]*>([\s\S]*?)<\/Listing>/gi)].map((m) => m[1]);
  if (blocos.length === 0) {
    throw new Error('O arquivo não parece um feed VRSync: nenhum <Listing> encontrado.');
  }

  const anuncios: AnuncioLido[] = [];
  const ignorados: Record<string, number> = {};
  const ignorar = (motivo: string) => { ignorados[motivo] = (ignorados[motivo] ?? 0) + 1; };

  for (const b of blocos) {
    const transacao = (tag(b, 'TransactionType') ?? '').toLowerCase();
    if (transacao && !/sale/.test(transacao)) { ignorar('só aluguel'); continue; }

    const preco = numero(tag(b, 'ListPrice'));
    if (preco == null || preco <= 0) { ignorar('sem preço de venda'); continue; }

    const local = tag(b, 'Location') ?? '';
    const lat = numero(tag(local, 'Latitude'));
    const lng = numero(tag(local, 'Longitude'));
    const valida = coordenadaValida(lat, lng);

    anuncios.push({
      url: tag(b, 'DetailViewUrl'),
      titulo: tag(b, 'Title'),
      tipo: tipoDoImovel(tag(b, 'PropertyType')),
      preco,
      area: numero(tag(b, 'LivingArea')),
      areaTotal: numero(tag(b, 'LotArea')),
      quartos: inteiro(tag(b, 'Bedrooms')),
      banheiros: inteiro(tag(b, 'Bathrooms')),
      suites: inteiro(tag(b, 'Suites')),
      vagas: inteiro(tag(b, 'Garage')),
      condominio: numero(tag(b, 'PropertyAdministrationFee')),
      iptu: numero(tag(b, 'YearlyTax')),
      descricao: tag(b, 'Description'),
      rua: tag(local, 'Address'),
      numero: tag(local, 'StreetNumber'),
      bairro: tag(local, 'Neighborhood'),
      cidade: tag(local, 'City'),
      uf: atributo(local, 'State', 'abbreviation') ?? tag(local, 'State'),
      cep: tag(local, 'PostalCode'),
      lat: valida ? lat : null,
      lng: valida ? lng : null,
    });
  }
  return { anuncios, ignorados };
}

// ── Geocodificação ───────────────────────────────────────────────────────────
//
// Provedor: Photon (photon.komoot.io), geocodificador público sobre os dados do
// OpenStreetMap. Medido em 07/10/2026: o Nominatim público responde HTTP 403 a
// chamadas vindas da Supabase (bloqueio de IP de nuvem); o Photon responde e
// acha as ruas e bairros de Cambuí. Mas ele APROXIMA: "Rua Tiradentes 80"
// caiu numa rua da cidade de Tiradentes, a 200 km. Por isso duas travas:
// a cidade do resultado tem de ser a pedida, e o nome procurado tem de estar
// no nome do resultado.

export interface ConsultaGeo {
  /** Texto da busca. */
  q: string;
  /** O que precisa aparecer no nome do resultado (normalizado), ex.: "tiradentes". */
  alvo: string;
  /** A consulta tem rua? Sem rua, o melhor resultado possível é o bairro. */
  temRua: boolean;
}

const ESTADOS: Record<string, string> = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amapá', AM: 'Amazonas', BA: 'Bahia', CE: 'Ceará', DF: 'Distrito Federal',
  ES: 'Espírito Santo', GO: 'Goiás', MA: 'Maranhão', MT: 'Mato Grosso', MS: 'Mato Grosso do Sul',
  MG: 'Minas Gerais', PA: 'Pará', PB: 'Paraíba', PR: 'Paraná', PE: 'Pernambuco', PI: 'Piauí',
  RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul', RO: 'Rondônia', RR: 'Roraima',
  SC: 'Santa Catarina', SP: 'São Paulo', SE: 'Sergipe', TO: 'Tocantins',
};

/** "MG" → "Minas Gerais". */
export function estadoPorExtenso(uf: string | null | undefined): string {
  const t = (uf ?? '').trim();
  return ESTADOS[t.toUpperCase()] ?? t;
}

const TIPO_DE_VIA = /^(rua|r\.|avenida|av\.?|travessa|tv\.?|alameda|al\.|estrada|est\.|rodovia|rod\.|pra[cç]a|p[cç]a\.?|largo|beco|viela)\s+/i;

/** "Avenida Tiradentes" → "Tiradentes". */
export function semTipoDeVia(nome: string): string {
  return nome.replace(TIPO_DE_VIA, '').trim();
}

/** "Rua Tiradentes, 80" → nome "Rua Tiradentes", número "80". O número explícito vence. */
export function separarNumero(rua: string | null | undefined, numero?: string | null): { nome: string; numero: string | null } {
  const t = (rua ?? '').trim();
  const m = /^(.*?)[,\s]+(?:n[ºo°]?\.?\s*)?(\d+[a-z]?)\s*$/i.exec(t);
  const nome = (m ? m[1] : t).replace(/[,\s]+$/, '').trim();
  const n = (numero ?? '').toString().trim() || (m ? m[2] : '');
  return { nome, numero: n || null };
}

/**
 * Tentativas em ordem, da mais precisa para a menos: rua com número, rua sem
 * número, rua sem o tipo ("Rua Tiradentes" não existe no mapa de Cambuí,
 * "Avenida Tiradentes" sim, e "Tiradentes" acha a avenida — medido em
 * 07/10/2026) e, por fim, o bairro. Sem rua e sem bairro não há tentativa: o
 * centro da cidade não diz nada sobre a vizinhança do imóvel e entraria na
 * análise de raio errado.
 */
export function consultasDeEndereco(e: {
  rua?: string | null; numero?: string | null; bairro?: string | null; cidade: string; uf: string;
}): ConsultaGeo[] {
  const local = `${e.cidade}, ${estadoPorExtenso(e.uf)}`;
  const lista: ConsultaGeo[] = [];
  const { nome, numero } = separarNumero(e.rua, e.numero);
  if (nome) {
    const semTipo = semTipoDeVia(nome);
    const alvo = normalizarNome(semTipo || nome);
    if (numero) lista.push({ q: `${nome} ${numero}, ${local}`, alvo, temRua: true });
    lista.push({ q: `${nome}, ${local}`, alvo, temRua: true });
    if (semTipo && semTipo !== nome) lista.push({ q: `${semTipo}, ${local}`, alvo, temRua: true });
  }
  const bairro = (e.bairro ?? '').trim();
  if (bairro) lista.push({ q: `${bairro}, ${local}`, alvo: normalizarNome(bairro), temRua: false });
  return lista;
}

/** Um "feature" da resposta GeoJSON do Photon. */
export interface ResultadoPhoton {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    type?: string;
    name?: string;
    street?: string;
    city?: string;
    county?: string;
    locality?: string;
    district?: string;
    state?: string;
  };
}

export interface Localizacao {
  lat: number;
  lng: number;
  precisao: 'endereco' | 'rua' | 'bairro';
}

/**
 * "Não informado", "-" ou "s/n" no lugar do dado não é dado: vira null. Até
 * 12/12/2026 o "Não informado" de um anúncio da Arbo ia ao geocodificador como
 * nome de rua ("Não informado, Cambuí, Minas Gerais").
 */
export function textoInformado(v: string | null | undefined): string | null {
  const t = (v ?? '').trim();
  if (!t || /^(n[aã]o\s+informad[oa]|sem\s+informa[cç][aã]o|-+|s\/?n[º°o]?)$/i.test(t)) return null;
  return t;
}

/**
 * O ponto marcado no cadastro do bairro citado pelo anúncio (só pelo NOME, como
 * `casarBairro`), ou null se o bairro não é cadastrado ou não tem ponto.
 */
export function pontoDoBairro(
  bairro: string | null | undefined,
  bairros: (BairroConhecido & { centroid_lat?: number | null; centroid_lng?: number | null })[],
): Localizacao | null {
  const id = casarBairro(bairro, bairros);
  const b = id ? bairros.find((x) => x.id === id) : undefined;
  if (!b || b.centroid_lat == null || b.centroid_lng == null) return null;
  return { lat: Number(b.centroid_lat), lng: Number(b.centroid_lng), precisao: 'bairro' };
}

const PALAVRAS_DE_LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

/**
 * Cada palavra procurada (sem "de/da/do…" e sem letra solta) tem de ser o COMEÇO
 * de uma palavra do nome do resultado. "Davi Bueno" casa com "Rua Prefeito David
 * Bueno" (medido em 07/10/2026: a trava por texto literal perdia esse caso);
 * "Cap Zeferino" casa com "Capitão Zeferino"; "Padre Caramuru" não casa com
 * "Avenida Tiradentes".
 */
export function nomeContem(nomeDoResultado: string, alvo: string): boolean {
  const resultado = normalizarNome(nomeDoResultado).split(' ').filter(Boolean);
  const procuradas = normalizarNome(alvo).split(' ').filter((p) => p.length >= 2 && !PALAVRAS_DE_LIGACAO.has(p));
  if (procuradas.length === 0) return false;
  return procuradas.every((p) => resultado.some((r) => r.startsWith(p)));
}

/** O primeiro resultado do Photon que passa pelas travas (a busca pede 3). */
export function primeiraLocalizacao(resultados: ResultadoPhoton[] | null | undefined, consulta: ConsultaGeo, cidade: string): Localizacao | null {
  for (const r of resultados ?? []) {
    const loc = localizacaoDoResultado(r, consulta, cidade);
    if (loc) return loc;
  }
  return null;
}

/**
 * Traduz um resultado do Photon. Tipo house/street = rua; locality,
 * district = bairro/localidade; city ou maior = descartado. Travas: cidade
 * exata e nome procurado contido no nome do resultado.
 */
export function localizacaoDoResultado(r: ResultadoPhoton | null | undefined, consulta: ConsultaGeo, cidade: string): Localizacao | null {
  const c = r?.geometry?.coordinates;
  const p = r?.properties;
  if (!c || !p) return null;
  const [lng, lat] = c;
  if (!coordenadaValida(lat, lng)) return null;

  const alvoCidade = normalizarNome(cidade);
  if (normalizarNome(p.city) !== alvoCidade && normalizarNome(p.county) !== alvoCidade) return null;

  if (!nomeContem(`${p.name ?? ''} ${p.street ?? ''}`, consulta.alvo)) return null;

  const tipo = (p.type ?? '').toLowerCase();
  // Número achado (house) = endereco; só a rua (street) = rua. Ponto de rua é dividido
  // por imóveis diferentes e por isso não serve para detectar duplicado (Fase 4).
  if (tipo === 'house') return { lat, lng, precisao: consulta.temRua ? 'endereco' : 'bairro' };
  if (tipo === 'street') return { lat, lng, precisao: consulta.temRua ? 'rua' : 'bairro' };
  if (tipo === 'locality' || tipo === 'district') return { lat, lng, precisao: 'bairro' };
  return null;
}

// ── URL do feed ──────────────────────────────────────────────────────────────

/**
 * Só https e só host público. A function busca a URL com a rede do servidor:
 * aceitar "http://localhost" ou um IP interno deixaria qualquer membro usar a
 * function para sondar a rede do provedor.
 */
export function urlDeFeedPermitida(texto: string, doQue = 'do feed'): { ok: true; url: URL } | { ok: false; motivo: string } {
  let url: URL;
  try { url = new URL(texto.trim()); } catch { return { ok: false, motivo: `Link ${doQue} inválido.` }; }
  if (url.protocol !== 'https:') return { ok: false, motivo: `O link ${doQue} precisa começar com https://.` };
  const host = url.hostname.toLowerCase();
  const interno =
    host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local') ||
    /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(':') || !host.includes('.');
  if (interno) return { ok: false, motivo: `Use o endereço público ${doQue} (nome de domínio, não IP ou endereço interno).` };
  return { ok: true, url };
}

/**
 * Anúncios de um feed SALVO que deixaram de vir no XML (item 1 do plano
 * docs/planos/2026-10-10-opura-market-pendencias.md). A saída de anúncio é a
 * medida de demanda dos indicadores do bairro (item 3): anúncio que some do feed
 * foi vendido ou retirado — não temos dado de venda, só isso.
 *
 * ⚠️ Feed que chega sem NENHUM anúncio da cidade não derruba ninguém: é muito
 * mais provável o feed ter quebrado ou mudado do que a praça inteira ter sido
 * vendida num dia. Marcar tudo como saída inventaria demanda.
 *
 * Anúncio sem URL não tem como ser reconhecido no feed seguinte: fica como está.
 */
export function anunciosQueSairam(
  ativos: { id: string; url: string | null }[],
  urlsNoFeed: (string | null | undefined)[],
): { ids: string[]; ignorado: string | null } {
  const presentes = new Set(urlsNoFeed.filter((u): u is string => !!u));
  if (presentes.size === 0) return { ids: [], ignorado: 'o feed não trouxe nenhum anúncio desta cidade; saídas não registradas' };
  return { ids: ativos.filter((a) => a.url && !presentes.has(a.url)).map((a) => a.id), ignorado: null };
}

// ── Item 2 do plano 2026-10-10-opura-market-pendencias: localização ─────────

/**
 * O `address` gravado do feed é "rua, número, bairro" (ver `gravarFeed`). Até
 * 10/10/2026 o modo 'localizar' mandava esse texto inteiro como RUA: o número
 * não era separado (não está no fim) e as palavras do bairro iam para a trava de
 * nome, que então não casava com resultado nenhum. Aqui o bairro conhecido sai
 * do fim e o número é separado.
 */
export function partesDoEndereco(endereco: string | null | undefined, bairro: string | null | undefined): { rua: string | null; numero: string | null } {
  const partes = (endereco ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  const bairroNorm = normalizarNome(bairro);
  // O bairro sai do fim — e, se for a ÚNICA parte, não sobra rua: buscar o nome do
  // bairro como rua casaria com uma "Rua do Centro" qualquer, com precisão errada.
  if (bairroNorm && partes.length > 0 && normalizarNome(partes[partes.length - 1]) === bairroNorm) partes.pop();
  let numero: string | null = null;
  if (partes.length > 1 && /^(?:n[ºo°]?\.?\s*)?\d+[a-z]?$/i.test(partes[partes.length - 1])) {
    numero = (partes.pop() as string).replace(/^n[ºo°]?\.?\s*/i, '');
  }
  const rua = partes.join(', ').trim();
  return { rua: rua || null, numero };
}

/** Da mais exata para a menos. 'manual' é a posição que um usuário marcou no mapa. */
export const ORDEM_DE_PRECISAO = ['fonte', 'manual', 'endereco', 'rua', 'bairro', 'nao_encontrado'] as const;
export type PrecisaoGravada = (typeof ORDEM_DE_PRECISAO)[number];

/** A nova posição é melhor que a atual? Nunca troca por igual nem por pior. */
export function precisaoMelhor(nova: string | null | undefined, atual: string | null | undefined): boolean {
  const i = ORDEM_DE_PRECISAO.indexOf(nova as PrecisaoGravada);
  if (i < 0) return false;
  const j = ORDEM_DE_PRECISAO.indexOf(atual as PrecisaoGravada);
  return j < 0 || i < j;
}

/** "37600-000" → "37600000"; qualquer coisa que não tenha 8 dígitos → null. */
export function cepValido(cep: string | null | undefined): string | null {
  const d = (cep ?? '').replace(/\D/g, '');
  return d.length === 8 && !/^0+$/.test(d) ? d : null;
}

/**
 * Rua e bairro a partir da resposta de CEP — ViaCEP (`logradouro`, `bairro`,
 * `localidade`) ou BrasilAPI (`street`, `neighborhood`, `city`). O CEP nunca
 * vira coordenada: só dá o NOME da rua para a busca. CEP de outra cidade é
 * descartado (feed com CEP errado não pode puxar o anúncio para longe).
 */
export function ruaDoCep(resposta: Record<string, unknown> | null | undefined, cidade: string): { rua: string | null; bairro: string | null } | null {
  if (!resposta || resposta.erro) return null;
  const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const cidadeDoCep = texto(resposta.localidade) ?? texto(resposta.city);
  if (!cidadeDoCep || normalizarNome(cidadeDoCep) !== normalizarNome(cidade)) return null;
  const rua = texto(resposta.logradouro) ?? texto(resposta.street);
  const bairro = texto(resposta.bairro) ?? texto(resposta.neighborhood);
  if (!rua && !bairro) return null;
  return { rua, bairro };
}

/**
 * Tentativas em ordem: a rua do próprio anúncio, a rua do CEP (se for outra) e,
 * por último, o bairro. Sem repetir a mesma busca.
 */
export function consultasComCep(e: {
  rua?: string | null; numero?: string | null; bairro?: string | null; cidade: string; uf: string;
  cep?: { rua: string | null; bairro: string | null } | null;
}): ConsultaGeo[] {
  const pelaRua = consultasDeEndereco({ rua: e.rua, numero: e.numero, cidade: e.cidade, uf: e.uf });
  const ruaCep = e.cep?.rua ?? null;
  const pelaRuaDoCep = ruaCep && normalizarNome(semTipoDeVia(ruaCep)) !== normalizarNome(semTipoDeVia(separarNumero(e.rua).nome))
    ? consultasDeEndereco({ rua: ruaCep, numero: e.numero, cidade: e.cidade, uf: e.uf })
    : [];
  const pelaBairro = consultasDeEndereco({ bairro: e.bairro || e.cep?.bairro || null, cidade: e.cidade, uf: e.uf });
  const vistas = new Set<string>();
  return [...pelaRua, ...pelaRuaDoCep, ...pelaBairro].filter((c) => (vistas.has(c.q) ? false : (vistas.add(c.q), true)));
}

// ── Fontes (plano 2026-10-10-opura-market-fontes, Fase A) ───────────────────

/** Conectores conhecidos. O texto é o que a tela mostra. */
export const TIPOS_DE_FONTE = {
  vrsync: 'Feed XML (VRSync)',
  api_conexao381: 'API do site da Conexão 381',
  portal_zap: 'ZAP Imóveis e VivaReal',
  portal_olx: 'OLX',
  site_arbo: 'Site de imobiliária (Arbo)',
  site_sulminas: 'Site da Imobiliária Sul Minas',
} as const;
export type TipoDeFonte = keyof typeof TIPOS_DE_FONTE;

/**
 * Codificação do texto a partir do Content-Type (e, sem ele, de um
 * `<meta charset>` no começo do HTML). Sites de imobiliária na plataforma
 * ImobiBrasil servem ISO-8859-1: lido como UTF-8, "Cambuí" vira "Cambu�"
 * e a cidade deixa de casar com a praça.
 */
export function charsetDaResposta(contentType: string | null | undefined, inicioDoCorpo = ''): string {
  const doCabecalho = /charset\s*=\s*["']?([\w-]+)/i.exec(contentType ?? '')?.[1];
  const doMeta = /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(inicioDoCorpo)?.[1];
  const bruto = (doCabecalho ?? doMeta ?? 'utf-8').toLowerCase();
  if (/^(iso-?8859-?1|latin-?1|windows-?1252|cp1252)$/.test(bruto)) return 'windows-1252';
  if (/^utf-?8$/.test(bruto)) return 'utf-8';
  return bruto;
}

/** Dois links apontam para a mesma fonte? (host sem www e caixa, sem barra final, sem #) */
export function mesmaUrl(a: string | null | undefined, b: string | null | undefined): boolean {
  const norm = (t: string | null | undefined) => {
    try {
      const u = new URL((t ?? '').trim());
      u.hash = '';
      const host = u.hostname.toLowerCase().replace(/^www\./, '');
      const caminho = u.pathname.replace(/\/+$/, '') || '/';
      return `${u.protocol}//${host}${caminho}${u.search}`;
    } catch {
      return null;
    }
  };
  const na = norm(a);
  return na != null && na === norm(b);
}

/** Meia-noite UTC do dia de `agora`: o cron pega só fontes que não rodaram hoje. */
export function inicioDoDiaUtc(agora: Date): string {
  return new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate())).toISOString();
}

// ── Anúncio pelo link (plano 2026-10-10-opura-market-fontes, Fase B) ────────
//
// O usuário cola o link de um anúncio; a function baixa a página e estas regras
// tiram dela o que der. A ordem: o leitor específico do site (ZAP/VivaReal, OLX,
// sites Arbo, API da Conexão 381), depois os dados estruturados (JSON-LD), por
// último o título da página. O resultado SEMPRE passa pela conferência na tela
// antes de gravar: o site pode chamar o terreno de "área" (visto no WordPress da
// Imobiliária Sul Minas) e só quem lê o anúncio sabe.
//
// Amostras reais de 10/10/2026: ZAP e VivaReal (o mesmo anúncio, mesmo id), OLX,
// imobiliariasulminas.com.br (WordPress), imoveiscambui.com.br (ImobiBrasil),
// wandreimoveis.com.br (Arbo) e a API da Conexão 381.

/** O anúncio lido de uma página, com o que faltou e o que merece aviso. */
export interface AnuncioDaPagina {
  anuncio: AnuncioLido;
  /** Nome do site para a coluna `source` ("ZAP Imóveis", "OLX", o og:site_name…). */
  site: string;
  /** Quem achou os dados: 'zap', 'olx', 'arbo', 'conexao381', 'json-ld', 'titulo' ou 'nenhum'. */
  leitor: string;
  /** Campos que a gravação exige ou que as médias usam e não vieram. */
  faltando: string[];
  avisos: string[];
}

/**
 * Pontos que sites usam como "centro da cidade" quando o anúncio não tem
 * posição. Gravá-los como posição da FONTE poria o anúncio no lugar errado com a
 * maior precisão. Medido em 10/10/2026: OLX, Arbo e a Conexão 381 usam o mesmo
 * ponto para Cambuí.
 */
export const PONTOS_PADRAO_DE_CIDADE: { lat: number; lng: number; onde: string }[] = [
  { lat: -22.6100267, lng: -46.0576301, onde: 'Cambuí-MG' },
];

/** A coordenada é o ponto padrão de uma cidade (a ~30 m)? */
export function pontoPadraoDeCidade(lat: number | null | undefined, lng: number | null | undefined): boolean {
  if (lat == null || lng == null) return false;
  return PONTOS_PADRAO_DE_CIDADE.some((p) => Math.abs(p.lat - lat) < 0.0003 && Math.abs(p.lng - lng) < 0.0003);
}

const ENTIDADES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", sup2: '²', sup3: '³', ordm: 'º', ordf: 'ª', deg: '°',
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ', acirc: 'â', ecirc: 'ê', ocirc: 'ô', Acirc: 'Â', Ecirc: 'Ê', Ocirc: 'Ô',
  agrave: 'à', Agrave: 'À', ccedil: 'ç', Ccedil: 'Ç', uuml: 'ü', ndash: '–', mdash: '—', hellip: '…',
};

/** Entidades HTML (nomeadas comuns e numéricas) → texto. */
export function textoDeHtml(texto: string | null | undefined): string {
  return (texto ?? '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&([a-z]+\d?);/gi, (m, nome) => ENTIDADES[nome] ?? m);
}

/** Texto limpo ou null ('' e o "$undefined" do Next.js viram null). */
function textoLimpo(v: unknown, max = 500): string | null {
  if (v == null || typeof v === 'object') return null;
  const t = textoDeHtml(String(v)).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').trim();
  if (!t || t === '$undefined' || t === 'null') return null;
  return t.slice(0, max);
}

/**
 * Número em formato brasileiro ou de máquina: "R$ 320.000" → 320000,
 * "R$ 1.234,56" → 1234.56, "550000.00" → 550000, "174m²" → 174.
 */
export function numeroBr(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const m = /-?\d[\d.,]*/.exec(v.replace(/\s/g, ''));
  if (!m) return null;
  let t = m[0].replace(/[.,]$/, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Só número maior que zero: área 0 ou condomínio 0 no site é "não informado". */
function positivo(v: unknown): number | null {
  const n = numeroBr(v);
  return n != null && n > 0 ? n : null;
}

const TIPOS_NO_TEXTO: [RegExp, string][] = [
  [/\b(apartamento|apto|cobertura|kitnet|kitinete|flat|studio|apartment|penthouse)/i, 'Apartamento'],
  [/\b(casas?|sobrados?|chal[eé]s?|house|home)\b/i, 'Casa'],
  [/\b(terreno|lote|ch[aá]cara|s[ií]tio|fazenda|land|allotment)/i, 'Terreno'],
  [/\b(salas? comerc|lojas?\b|galp[aã]o|barrac[aã]o|pr[eé]dio comercial|ponto comercial|im[oó]vel comercial|office|commercial)/i, 'Comercial'],
];

/**
 * Tipo pelo texto: vale o tipo que aparece PRIMEIRO. "Casa com terreno de
 * 600 m²" é casa; "Terreno com casa" é terreno.
 */
export function tipoDoTexto(texto: string | null | undefined): string | null {
  let melhor: { i: number; tipo: string } | null = null;
  for (const [re, tipo] of TIPOS_NO_TEXTO) {
    const m = re.exec(texto ?? '');
    if (m && (!melhor || m.index < melhor.i)) melhor = { i: m.index, tipo };
  }
  return melhor?.tipo ?? null;
}

type Parcial = Partial<AnuncioLido>;

/**
 * O que o TÍTULO do anúncio diz ("Casa para Venda, 3 dormitórios, sendo 1
 * suíte, 4 vagas, área total 250 m², área construída 260 m²"). Só o título:
 * a descrição fala de vizinhos, de outro imóvel, de "a 200 m da praça".
 */
export function dadosDoTitulo(titulo: string | null | undefined): Parcial {
  const t = textoDeHtml(titulo ?? '');
  if (!t.trim()) return {};
  const num = (re: RegExp) => { const m = re.exec(t); return m ? numeroBr(m[1]) : null; };
  const area = num(/[áa]rea\s*(?:[úu]til|constru[íi]da|privativa)\s*(?:de\s*)?(\d[\d.,]*)\s*m/i);
  const areaTotal = num(/[áa]rea\s*(?:total|do terreno)\s*(?:de\s*)?(\d[\d.,]*)\s*m/i);
  const qualquerArea = area == null && areaTotal == null ? num(/(\d[\d.,]*)\s*m(?:²|2\b)/i) : null;
  const bairro =
    /\bno bairro\s+([^,.;]+?)(?:\s*,|\s+em\s|\s*-|$)/i.exec(t)?.[1] ??
    /\s-\s([^-]+?)\s-\s[^-/]+\/[A-Z]{2}\s*$/.exec(t)?.[1] ?? null;
  const preco = num(/R\$\s*(\d[\d.]*(?:,\d{2})?)/);
  return {
    tipo: tipoDoTexto(t) ?? undefined,
    area: area ?? qualquerArea,
    areaTotal,
    quartos: num(/(\d+)\s*(?:quartos?|dormit[óo]rios?|dorms?\b)/i) ?? undefined,
    suites: num(/(\d+)\s*su[íi]tes?/i) ?? undefined,
    banheiros: num(/(\d+)\s*banheiros?/i) ?? undefined,
    vagas: num(/(\d+)\s*vagas?/i) ?? undefined,
    bairro: bairro ? bairro.trim() : null,
    preco: preco ?? undefined,
  };
}

/** "Cambuí - MG", "Cambuí/MG", "Cambuí-MG" → cidade e UF. */
function cidadeEUf(texto: string | null): { cidade: string | null; uf: string | null } {
  if (!texto) return { cidade: null, uf: null };
  const m = /^(.+?)\s*[-/,]\s*([A-Za-z]{2})$/.exec(texto.trim());
  return m ? { cidade: m[1].trim(), uf: m[2].toUpperCase() } : { cidade: texto.trim(), uf: null };
}

/** "Minas Gerais" → "MG"; "MG" → "MG". */
function siglaDoEstado(texto: string | null): string | null {
  if (!texto) return null;
  if (/^[A-Za-z]{2}$/.test(texto.trim())) return texto.trim().toUpperCase();
  const alvo = normalizarNome(texto);
  return Object.keys(ESTADOS).find((uf) => normalizarNome(ESTADOS[uf]) === alvo) ?? null;
}

/** Coordenada aproveitável da fonte: válida e não o centro padrão da cidade. */
function posicao(lat: unknown, lng: unknown): { lat: number | null; lng: number | null } {
  const a = numeroBr(lat);
  const b = numeroBr(lng);
  return coordenadaValida(a, b) && !pontoPadraoDeCidade(a, b) ? { lat: a, lng: b } : { lat: null, lng: null };
}

/** Objeto JSON começando em `inicio` (a chave de abertura), respeitando strings. */
export function objetoJsonEm(texto: string, inicio: number): string | null {
  if (texto[inicio] !== '{') return null;
  let prof = 0;
  let emTexto = false;
  let escape = false;
  for (let j = inicio; j < texto.length; j++) {
    const c = texto[j];
    if (emTexto) {
      if (escape) escape = false;
      else if (c === '\\') escape = true;
      else if (c === '"') emTexto = false;
      continue;
    }
    if (c === '"') emTexto = true;
    else if (c === '{') prof++;
    else if (c === '}' && --prof === 0) return texto.slice(inicio, j + 1);
  }
  return null;
}

function hostSemWww(url: string): string {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
}

/** Id do anúncio no grupo ZAP (ZAP Imóveis e VivaReal usam o mesmo): "...-id-2833700148/". */
export function idDoGrupoZap(url: string): string | null {
  const host = hostSemWww(url);
  if (!/(^|\.)(zapimoveis\.com\.br|vivareal\.com\.br)$/.test(host)) return null;
  return /-id-(\d{5,})/.exec(url)?.[1] ?? /\/id-(\d{5,})/.exec(url)?.[1] ?? null;
}

/** Link estável do grupo ZAP: o mesmo para ZAP e VivaReal; o site redireciona à página. */
export function urlDoGrupoZap(id: string): string {
  return `https://www.zapimoveis.com.br/imovel/id-${id}/`;
}

/** Código do anúncio na Conexão 381: "https://conexao381.com.br/imoveis/01006". */
export function codigoConexao381(url: string): string | null {
  if (hostSemWww(url) !== 'conexao381.com.br') return null;
  try {
    return /^\/imoveis\/([A-Za-z0-9-]+)\/?$/.exec(new URL(url).pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * O que buscar para ler o anúncio colado. VivaReal responde 403 a leitura
 * automática (10/10/2026) e o ZAP não: o mesmo anúncio é lido pela página do
 * ZAP. A Conexão 381 é um site de JavaScript: o anúncio vem da API pública.
 */
export function urlDeLeitura(url: string): { url: string; formato: 'html' | 'json-conexao381' } {
  const id = idDoGrupoZap(url);
  if (id) return { url: urlDoGrupoZap(id), formato: 'html' };
  const codigo = codigoConexao381(url);
  if (codigo) return { url: `https://conexao381.com.br/api/public-property-by-code/${encodeURIComponent(codigo)}`, formato: 'json-conexao381' };
  return { url, formato: 'html' };
}

/**
 * Link que identifica o anúncio para não duplicar: o canônico da página, se for
 * do mesmo site; senão o colado. Sem "#", sem utm_*, fbclid e gclid.
 */
export function urlEstavel(colada: string, canonica?: string | null): string {
  const limpar = (u: URL) => {
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(k)) u.searchParams.delete(k);
    return u.toString();
  };
  let base: URL;
  try { base = new URL(colada.trim()); } catch { return colada.trim(); }
  if (canonica) {
    try {
      const c = new URL(/^www\./i.test(canonica.trim()) ? `https://${canonica.trim()}` : canonica.trim());
      if (/^https?:$/.test(c.protocol) && hostSemWww(c.toString()) === hostSemWww(base.toString())) return limpar(c);
    } catch {
      // canônico inválido: fica o colado
    }
  }
  return limpar(base);
}

const SITES_CONHECIDOS: [RegExp, string][] = [
  [/(^|\.)zapimoveis\.com\.br$/, 'ZAP Imóveis'],
  [/(^|\.)vivareal\.com\.br$/, 'VivaReal'],
  [/(^|\.)olx\.com\.br$/, 'OLX'],
  [/(^|\.)conexao381\.com\.br$/, 'Conexão 381'],
];

/** Nome do site: o conhecido pelo host, senão o og:site_name, senão o host. */
export function nomeDoSite(url: string, ogSiteName?: string | null): string {
  const host = hostSemWww(url);
  const conhecido = SITES_CONHECIDOS.find(([re]) => re.test(host))?.[1];
  if (conhecido) return conhecido;
  // "Wandré Imóveis em Extrema, Minas Gerais | Encontre Seu Lar Ideal": slogan não é nome.
  const og = (textoLimpo(ogSiteName, 200) ?? '').split(/\s[|–—-]\s/)[0].trim();
  return (og && og.length <= 40 ? og : host) || 'Link de anúncio';
}

/**
 * Bairro cadastrado citado no texto ("CASA no Vale do Sol Em Cambuí-MG"), para
 * o anúncio que não traz o campo bairro. Palavra inteira, o nome mais longo
 * ganha ("Vila Nova" antes de "Nova"). A tela mostra como sugestão a conferir.
 */
export function bairroNoTexto(texto: string | null | undefined, bairros: BairroConhecido[]): BairroConhecido | null {
  const alvo = ` ${normalizarNome(texto)} `;
  if (!alvo.trim()) return null;
  let melhor: BairroConhecido | null = null;
  for (const b of bairros) {
    const nome = normalizarNome(b.name);
    if (nome && alvo.includes(` ${nome} `) && (!melhor || nome.length > normalizarNome(melhor.name).length)) melhor = b;
  }
  return melhor;
}

/**
 * Os pedaços da página de que a leitura precisa. O SERVIDOR tira os pedaços do
 * HTML baixado (`pedacosDoHtml`); a CAPTURA NO NAVEGADOR (Fase C, favorito
 * "Enviar ao ÒPURA") tira os mesmos pedaços da página aberta e manda ao app.
 * A leitura (`lerAnuncioDosPedacos`) é uma só para os dois caminhos.
 */
export interface PedacosDaPagina {
  canonica: string | null;
  ogUrl: string | null;
  ogSiteName: string | null;
  /** og:title, ou o <title> da página. */
  ogTitulo: string | null;
  /** og:description, ou a meta description. */
  ogDescricao: string | null;
  /** product:price:amount / og:price:amount. */
  precoMeta: string | null;
  /** Blocos JSON-LD já lidos. */
  ld: unknown[];
  /** ZAP Imóveis e VivaReal: o objeto `listing` do payload do Next.js. */
  zap: unknown;
  /** OLX: o objeto `ad` do `initial-data`. */
  olx: unknown;
  /** Sites Arbo: `props.pageProps.imovel` do `__NEXT_DATA__`. */
  arbo: unknown;
  /** Página de BUSCA do ZAP/VivaReal: `"listings":[…]`, cada item no formato do `listing` (Fase C2). */
  zapLista?: unknown[];
  /** Página de BUSCA da OLX: `"ads":[…]` do payload do Next.js (Fase C2). */
  olxLista?: unknown[];
}

/** Máximo de anúncios lidos de uma página de busca (ZAP: 30; OLX: ~50). */
export const MAX_ITENS_DO_LOTE = 100;

/** Array JSON começando em `inicio` (o colchete de abertura), respeitando strings. */
export function listaJsonEm(texto: string, inicio: number): string | null {
  if (texto[inicio] !== '[') return null;
  let prof = 0;
  let emTexto = false;
  let escape = false;
  for (let j = inicio; j < texto.length; j++) {
    const c = texto[j];
    if (emTexto) {
      if (escape) escape = false;
      else if (c === '\\') escape = true;
      else if (c === '"') emTexto = false;
      continue;
    }
    if (c === '"') emTexto = true;
    else if (c === '[' || c === '{') prof++;
    else if ((c === ']' || c === '}') && --prof === 0) return texto.slice(inicio, j + 1);
  }
  return null;
}

/** O array JSON depois de `chave` (ex.: '"listings":') no texto; [] se não houver ou não abrir. */
function listaDepoisDe(texto: string, chave: string): unknown[] {
  const i = texto.indexOf(`${chave}[`);
  if (i < 0) return [];
  try {
    const v = JSON.parse(listaJsonEm(texto, i + chave.length) ?? '');
    return Array.isArray(v) ? v.slice(0, MAX_ITENS_DO_LOTE) : [];
  } catch {
    return [];
  }
}

function metaDe(html: string, nome: string): string | null {
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tagMeta = m[0];
    const chave = /\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(tagMeta)?.[1];
    if (chave && chave.toLowerCase() === nome.toLowerCase()) {
      return textoLimpo(/\bcontent\s*=\s*"([^"]*)"/i.exec(tagMeta)?.[1] ?? /\bcontent\s*=\s*'([^']*)'/i.exec(tagMeta)?.[1], 5000);
    }
  }
  return null;
}

function canonicaDe(html: string): string | null {
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    if (/\brel\s*=\s*["']canonical["']/i.test(m[0])) return /\bhref\s*=\s*["']([^"']+)["']/i.exec(m[0])?.[1] ?? null;
  }
  return null;
}

/** Os pedaços de uma página HTML baixada pelo servidor. */
export function pedacosDoHtml(html: string): PedacosDaPagina {
  // ZAP e VivaReal: o anúncio está no payload do Next.js (self.__next_f.push),
  // como texto JSON escapado dentro de strings.
  let zap: unknown = null;
  let payload = '';
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try { payload += JSON.parse(m[1]); } catch { /* pedaço que não é texto */ }
  }
  const i = payload.indexOf('"listing":{');
  if (i >= 0) {
    try { zap = JSON.parse(objetoJsonEm(payload, i + '"listing":'.length) ?? ''); } catch { zap = null; }
  }
  // OLX: `<script id="initial-data" data-json="…">` (JSON num atributo HTML).
  let olx: unknown = null;
  const mOlx = /<script\b[^>]*\bid="initial-data"[^>]*\bdata-json="([^"]*)"/i.exec(html);
  if (mOlx) {
    try { olx = JSON.parse(textoDeHtml(mOlx[1]))?.ad ?? null; } catch { olx = null; }
  }
  // Arbo: `__NEXT_DATA__` com o imóvel em campos imv_*.
  let arbo: unknown = null;
  const mArbo = /<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i.exec(html);
  if (mArbo) {
    try { arbo = JSON.parse(mArbo[1])?.props?.pageProps?.imovel ?? null; } catch { arbo = null; }
  }
  const ld: unknown[] = [];
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { ld.push(JSON.parse(m[1].trim())); } catch { /* bloco inválido: segue */ }
  }
  return {
    canonica: canonicaDe(html),
    ogUrl: metaDe(html, 'og:url'),
    ogSiteName: metaDe(html, 'og:site_name'),
    ogTitulo: metaDe(html, 'og:title') ?? textoLimpo(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1], 300),
    ogDescricao: metaDe(html, 'og:description') ?? metaDe(html, 'description'),
    precoMeta: metaDe(html, 'product:price:amount') ?? metaDe(html, 'og:price:amount'),
    ld,
    zap,
    olx,
    arbo,
    // Página de busca (Fase C2): só quando a página não é de um anúncio único.
    zapLista: zap ? [] : listaDepoisDe(payload, '"listings":'),
    olxLista: olx ? [] : listaDepoisDe(payload, '"ads":'),
  };
}

const ehObjeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Pacote que chega do NAVEGADOR (Fase C): qualquer um pode montar um link
 * `#/opura-market?anuncio=…`, então nada aqui é confiável. Fica só o que tem a
 * forma esperada; o resto vira null. Os textos ainda passam por `textoLimpo` na
 * leitura, e a gravação passa por `anuncioConferido`.
 */
export function pedacosDoPacote(x: unknown): PedacosDaPagina | null {
  if (!ehObjeto(x)) return null;
  const t = (v: unknown, max = 2000) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  return {
    canonica: t(x.canonica),
    ogUrl: t(x.ogUrl),
    ogSiteName: t(x.ogSiteName, 200),
    ogTitulo: t(x.ogTitulo, 500),
    ogDescricao: t(x.ogDescricao, 5000),
    precoMeta: t(x.precoMeta, 50),
    ld: Array.isArray(x.ld) ? x.ld.filter((n) => n && typeof n === 'object').slice(0, 30) : [],
    zap: ehObjeto(x.zap) ? x.zap : null,
    olx: ehObjeto(x.olx) ? x.olx : null,
    arbo: ehObjeto(x.arbo) ? x.arbo : null,
    zapLista: Array.isArray(x.zapLista) ? x.zapLista.filter(ehObjeto).slice(0, MAX_ITENS_DO_LOTE) : [],
    olxLista: Array.isArray(x.olxLista) ? x.olxLista.filter(ehObjeto).slice(0, MAX_ITENS_DO_LOTE) : [],
  };
}

// ZAP Imóveis e VivaReal: o objeto `listing`.
// deno-lint-ignore no-explicit-any
function lerGrupoZap(l: any, avisos: string[]): Parcial | null {
  if (!ehObjeto(l)) return null;
  const venda = ehObjeto(l.prices) ? (l.prices as Record<string, unknown>).sale : null;
  // deno-lint-ignore no-explicit-any
  const v: any = ehObjeto(venda) ? venda : null;
  if (!v) avisos.push('O anúncio não tem preço de venda no site (pode ser só aluguel).');
  // deno-lint-ignore no-explicit-any
  const am: any = ehObjeto(l.amenities) ? l.amenities : {};
  // deno-lint-ignore no-explicit-any
  const ad: any = ehObjeto(l.address) ? l.address : {};
  const primeiro = (x: unknown) => (Array.isArray(x) ? x[0] : x);
  const coordenadas = ehObjeto(ad.coordinates) ? ad.coordinates : null;
  // Posição "aproximada" é o centro do bairro que o portal mostra: não é do imóvel.
  // Anúncio: `{lat, lon}`; página de busca: `{latitude, longitude}` (visto em 10/10/2026).
  const pos = ad.isApproximateLocation === false && coordenadas
    ? posicao(coordenadas.lat ?? coordenadas.latitude, coordenadas.lon ?? coordenadas.lng ?? coordenadas.longitude)
    : { lat: null, lng: null };
  if (ad.isApproximateLocation !== false) avisos.push('O portal mostra só a localização aproximada: a posição será buscada pelo endereço ou pelo bairro.');
  const id = typeof l.id === 'string' || typeof l.id === 'number' ? String(l.id) : '';
  return {
    url: /^\d{5,}$/.test(id) ? urlDoGrupoZap(id) : null,
    titulo: textoLimpo(l.title, 300),
    descricao: textoLimpo(l.description, 5000),
    tipo: typeof l.unitType === 'string' ? tipoDoImovel(l.unitType) : undefined,
    preco: positivo(v?.value) ?? undefined,
    condominio: positivo(v?.condominium),
    iptu: positivo(v?.iptu),
    area: positivo(primeiro(am.usableAreas)),
    areaTotal: positivo(primeiro(am.totalAreas)),
    quartos: positivo(primeiro(am.bedrooms)) ?? undefined,
    banheiros: positivo(primeiro(am.bathrooms)) ?? undefined,
    suites: positivo(primeiro(am.suites)) ?? undefined,
    vagas: positivo(primeiro(am.parkingSpaces)) ?? undefined,
    rua: textoLimpo(ad.street),
    numero: textoLimpo(ad.streetNumber, 20),
    bairro: textoLimpo(ad.neighborhood),
    cidade: textoLimpo(ad.city),
    uf: textoLimpo(ad.stateAcronym, 2) ?? siglaDoEstado(textoLimpo(ad.state)),
    cep: textoLimpo(ad.zipCode, 9),
    ...pos,
  };
}

// OLX: o objeto `ad`.
// deno-lint-ignore no-explicit-any
function lerOlx(ad: any, avisos: string[]): Parcial | null {
  if (!ehObjeto(ad)) return null;
  const props: Record<string, string> = {};
  for (const p of Array.isArray(ad.properties) ? ad.properties : []) if (ehObjeto(p) && typeof p.name === 'string') props[p.name] = String(p.value ?? '');
  const negocio = props.real_estate_type ?? '';
  if (/alug|temporada/i.test(negocio) && !/venda/i.test(negocio)) avisos.push(`O anúncio é de "${negocio}", não de venda.`);
  // deno-lint-ignore no-explicit-any
  const loc: any = ehObjeto(ad.location) ? ad.location : {};
  // Sem rua, o ponto da OLX é o do CEP (ou o centro da cidade): não é do imóvel.
  const rua = textoLimpo(loc.address);
  const pos = rua ? posicao(loc.mapLati, loc.mapLong) : { lat: null, lng: null };
  return {
    url: textoLimpo(ad.canonicalUrl, 1000) ?? textoLimpo(ad.friendlyUrl, 1000),
    titulo: textoLimpo(ad.subject, 300),
    descricao: textoLimpo(ad.body, 5000),
    tipo: tipoDoTexto(`${textoLimpo(ad.categoryName) ?? ''} ${props.re_types ?? ''} ${negocio}`) ?? undefined,
    preco: positivo(ad.priceValue) ?? undefined,
    condominio: positivo(props.condominio),
    iptu: positivo(props.iptu),
    area: positivo(props.size),
    quartos: positivo(props.rooms) ?? undefined,
    banheiros: positivo(props.bathrooms) ?? undefined,
    vagas: positivo(props.garage_spaces) ?? undefined,
    rua,
    bairro: textoLimpo(loc.neighbourhood),
    cidade: textoLimpo(loc.municipality),
    uf: textoLimpo(loc.uf, 2),
    cep: textoLimpo(loc.zipcode, 9),
    ...pos,
  };
}

// Sites de imobiliária na plataforma Arbo: o objeto `imovel` (campos imv_*).
// deno-lint-ignore no-explicit-any
function lerArbo(imv: any, avisos: string[], precoOculto: { valor: boolean }): Parcial | null {
  if (!imv || typeof imv !== 'object' || Array.isArray(imv) || !('imv_preco_venda' in imv)) return null;
  const negocio = textoLimpo(imv.tipo_negocio?.tpng_nome) ?? '';
  if (negocio && !/venda/i.test(negocio)) avisos.push(`O anúncio é de "${negocio}", não de venda.`);
  if (imv.imv_ocultar_preco === true) precoOculto.valor = true;
  // O anunciante escondeu o endereço: não usamos rua, número nem ponto.
  const escondido = imv.imv_hide_address_wl === true;
  return {
    url: textoLimpo(imv.url_amiga, 1000),
    titulo: textoLimpo(imv.imv_titulo, 300),
    codigo: textoLimpo(imv.imv_cod_gaia, 40),
    comodidades: comodidadesArbo(imv.comodidades),
    descricao: textoLimpo(imv.imv_obs, 5000),
    tipo: tipoDoTexto(textoLimpo(imv.tipo_imovel?.timv_nome) ?? textoLimpo(imv.imv_titulo)) ?? undefined,
    preco: positivo(imv.imv_preco_venda) ?? undefined,
    condominio: positivo(imv.imv_preco_cond),
    iptu: positivo(imv.imv_preco_iptu),
    area: positivo(imv.imv_area_util) ?? positivo(imv.imv_area_construida),
    areaTotal: positivo(imv.imv_area_total) ?? positivo(imv.imv_area_terreno),
    quartos: positivo(imv.imv_qtd_dorm) ?? undefined,
    suites: positivo(imv.imv_qtd_suite) ?? undefined,
    banheiros: positivo(imv.imv_qtd_banheiros) ?? undefined,
    vagas: positivo(imv.imv_qtd_vagas) ?? undefined,
    rua: escondido ? null : textoInformado(textoLimpo(imv.imv_endereco)),
    numero: escondido ? null : textoInformado(textoLimpo(imv.imv_end_numero, 20)),
    bairro: textoInformado(textoLimpo(imv.imv_bairro)),
    cidade: textoLimpo(imv.imv_cidade),
    uf: textoLimpo(imv.imv_estado, 2),
    ...(escondido ? { lat: null, lng: null } : posicao(imv.imv_latitude ?? imv.imv_location?.lat, imv.imv_longitude ?? imv.imv_location?.lng)),
  };
}

const LD_DO_ANUNCIANTE = /^(Organization|RealEstateAgent|LocalBusiness|Corporation|WebSite|WebPage|CollectionPage|BreadcrumbList|ImageObject|ItemList|ListItem|Person|SearchAction|ReadAction|SiteNavigationElement)$/;
const LD_DE_IMOVEL: Record<string, string> = { Apartment: 'Apartamento', House: 'Casa', SingleFamilyResidence: 'Casa' };

// deno-lint-ignore no-explicit-any
function nosDoLd(raizes: unknown[]): any[] {
  // deno-lint-ignore no-explicit-any
  const nos: any[] = [];
  // deno-lint-ignore no-explicit-any
  const visitar = (n: any, prof: number) => {
    if (!n || typeof n !== 'object' || prof > 6) return;
    if (Array.isArray(n)) { n.forEach((x) => visitar(x, prof + 1)); return; }
    if (Array.isArray(n['@graph'])) n['@graph'].forEach((x: unknown) => visitar(x, prof + 1));
    const tipos = ([] as unknown[]).concat(n['@type'] ?? []).map(String);
    // O endereço e o telefone da IMOBILIÁRIA não são do imóvel; e a lista de
    // anúncios de uma página de busca não é "o" anúncio.
    if (tipos.some((t) => LD_DO_ANUNCIANTE.test(t))) return;
    nos.push(n);
    for (const k of ['object', 'Object', 'itemOffered', 'mainEntity']) visitar(n[k], prof + 1);
  };
  for (const r of raizes) visitar(r, 0);
  return nos;
}

// Dados estruturados (schema.org): RealEstateListing, Product, BuyAction, Apartment…
function lerJsonLd(raizes: unknown[]): Parcial | null {
  const nos = nosDoLd(raizes);
  if (nos.length === 0) return null;
  const partes: Parcial[] = nos.map((n) => {
    const tipos = ([] as unknown[]).concat(n['@type'] ?? []).map(String);
    const ofertas = ([] as unknown[]).concat(n.offers ?? []) as Record<string, unknown>[];
    const oferta = ofertas.find((o) => o && (o.priceCurrency == null || o.priceCurrency === 'BRL'));
    const moedaBuy = n.priceSpecification?.priceCurrency ?? n.priceCurrency;
    const preco = positivo(oferta?.price) ?? (moedaBuy == null || moedaBuy === 'BRL' ? positivo(n.price) : null);
    const area = typeof n.floorSize === 'object' && n.floorSize ? positivo(n.floorSize.value) : positivo(n.floorSize);
    const end = n.address;
    const endObj = end && typeof end === 'object' ? end : null;
    // "Não informado" no lugar do dado (sites Arbo, endereço escondido) não é dado.
    const local = cidadeEUf(textoInformado(textoLimpo(endObj?.addressLocality)));
    const geo = n.geo && typeof n.geo === 'object' ? posicao(n.geo.latitude, n.geo.longitude) : { lat: null, lng: null };
    const tipo = tipos.map((t) => LD_DE_IMOVEL[t]).find(Boolean);
    return {
      titulo: textoLimpo(n.name, 300),
      descricao: textoLimpo(n.description, 5000),
      tipo,
      preco: preco ?? undefined,
      area,
      quartos: positivo(n.numberOfBedrooms ?? n.numberOfRooms) ?? undefined,
      banheiros: positivo(n.numberOfBathroomsTotal) ?? undefined,
      rua: textoInformado(typeof end === 'string' ? textoLimpo(end) : textoLimpo(endObj?.streetAddress)),
      cidade: local.cidade,
      uf: siglaDoEstado(textoInformado(textoLimpo(endObj?.addressRegion))) ?? local.uf,
      cep: textoInformado(textoLimpo(endObj?.postalCode))?.slice(0, 9) ?? null,
      ...geo,
    };
  });
  return juntar(...partes);
}

const CHAVES_NUMERICAS_ZERO_E_VAZIO = new Set(['preco', 'area', 'areaTotal', 'quartos', 'banheiros', 'suites', 'vagas']);

/** Primeiro valor útil de cada campo, na ordem das partes (a mais confiável primeiro). */
function juntar(...partes: (Parcial | null | undefined)[]): Parcial {
  const r: Record<string, unknown> = {};
  for (const p of partes) {
    if (!p) continue;
    for (const [k, v] of Object.entries(p)) {
      if (r[k] != null && r[k] !== '') continue;
      if (v == null || v === '' || (typeof v === 'number' && !Number.isFinite(v))) continue;
      if (CHAVES_NUMERICAS_ZERO_E_VAZIO.has(k) && v === 0) continue;
      r[k] = v;
    }
  }
  // Coordenada só vale em par.
  if (r.lat == null || r.lng == null) { delete r.lat; delete r.lng; }
  return r as Parcial;
}

/** O que falta para gravar (preço, área, cidade) e para as médias do bairro (bairro, tipo). */
export function camposFaltando(a: AnuncioLido): string[] {
  const f: string[] = [];
  if (!(a.preco > 0)) f.push('preço');
  if (!(a.area != null && a.area > 0)) f.push('área');
  if (!a.cidade) f.push('cidade');
  if (!a.bairro) f.push('bairro');
  if (!a.tipo || a.tipo === 'Outro') f.push('tipo');
  return f;
}

function completar(p: Parcial, url: string, precoOculto: boolean): AnuncioLido {
  return {
    url: p.url ?? url,
    titulo: p.titulo ?? null,
    tipo: p.tipo ?? 'Outro',
    preco: p.preco ?? 0,
    area: p.area ?? null,
    areaTotal: p.areaTotal ?? null,
    quartos: Math.round(p.quartos ?? 0),
    banheiros: Math.round(p.banheiros ?? 0),
    suites: Math.round(p.suites ?? 0),
    vagas: Math.round(p.vagas ?? 0),
    condominio: p.condominio ?? null,
    iptu: p.iptu ?? null,
    descricao: p.descricao ?? null,
    rua: p.rua ?? null,
    // Número sem dígito não é número: o ZAP põe "Estrada" no campo (visto em 10/10/2026).
    numero: p.numero && /\d/.test(p.numero) ? p.numero : null,
    bairro: p.bairro ?? null,
    cidade: p.cidade ?? null,
    uf: p.uf ?? null,
    cep: cepValido(p.cep),
    lat: p.lat ?? null,
    lng: p.lng ?? null,
    precoOcultoNaFonte: precoOculto,
    publicadoEm: p.publicadoEm ?? null,
    codigo: p.codigo ?? null,
    comodidades: p.comodidades?.length ? p.comodidades : null,
  };
}

/** Data ISO válida (2023-07-24T13:42:25+00:00) ou null. */
export function dataIso(v: unknown): string | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v.trim())) return null;
  const d = new Date(v.trim());
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Comodidades vindas da tela: só texto, sem repetir, até 40. */
function comodidadesConferidas(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const nomes = [...new Set(v.map((x) => textoLimpo(x, 80)).filter((n): n is string => !!n))].slice(0, 40);
  return nomes.length ? nomes : null;
}

/** Comodidades da Arbo (`comodidades[].comodidade.cmd_nome`), sem repetir, até 40. */
// deno-lint-ignore no-explicit-any
export function comodidadesArbo(lista: any): string[] {
  const nomes = ([] as unknown[]).concat(lista ?? [])
    // deno-lint-ignore no-explicit-any
    .map((c: any) => textoLimpo(c?.comodidade?.cmd_nome, 80))
    .filter((n): n is string => !!n);
  return [...new Set(nomes)].slice(0, 40);
}

/** Anúncio vazio só com o link: a tela abre a conferência para preencher à mão. */
export function anuncioEmBranco(url: string): AnuncioDaPagina {
  // O mesmo link estável da leitura: senão colar de novo um anúncio de portal
  // bloqueado não reconheceria o já gravado (o ZAP é gravado pelo id).
  const id = idDoGrupoZap(url);
  const codigo = codigoConexao381(url);
  const estavel = id ? urlDoGrupoZap(id) : codigo ? `https://conexao381.com.br/imoveis/${codigo}` : urlEstavel(url);
  const anuncio = completar({}, estavel, false);
  return { anuncio, site: nomeDoSite(url), leitor: 'nenhum', faltando: camposFaltando(anuncio), avisos: [] };
}

/** Lê o anúncio dos pedaços da página. `url` é o link do anúncio (colado ou o da aba do navegador). */
export function lerAnuncioDosPedacos(pd: PedacosDaPagina, url: string): AnuncioDaPagina {
  const avisos: string[] = [];
  const precoOculto = { valor: false };
  const especificos: [string, Parcial | null][] = [
    ['zap', lerGrupoZap(pd.zap, avisos)],
    ['olx', lerOlx(pd.olx, avisos)],
    ['arbo', lerArbo(pd.arbo, avisos, precoOculto)],
  ];
  const especifico = especificos.find(([, p]) => p);
  const ld = lerJsonLd(pd.ld);
  const ogTitulo = textoLimpo(pd.ogTitulo, 300);
  const og: Parcial = {
    titulo: ogTitulo,
    descricao: textoLimpo(pd.ogDescricao, 5000),
    preco: positivo(pd.precoMeta) ?? undefined,
  };
  const p = juntar(especifico?.[1], ld, og, dadosDoTitulo(especifico?.[1]?.titulo ?? ld?.titulo ?? ogTitulo));
  // O link: o do leitor específico (estável por id) ou o canônico da página.
  // Só http(s): o pacote do navegador pode ter sido montado à mão ("javascript:…").
  const urlDoSite = especifico?.[1]?.url;
  p.url = urlDoSite && /^https?:\/\//i.test(urlDoSite) ? urlDoSite : urlEstavel(url, pd.canonica ?? pd.ogUrl);
  if (p.url && especifico?.[0] === 'olx') p.url = urlEstavel(p.url);
  const leitor = especifico?.[0] ?? (ld && (ld.preco || ld.area) ? 'json-ld' : (p.preco || p.area ? 'titulo' : 'nenhum'));
  const anuncio = completar(p, url, precoOculto.valor);
  if (anuncio.precoOcultoNaFonte) avisos.push('O site esconde o preço deste anúncio; o valor veio dos dados da página.');
  return { anuncio, site: nomeDoSite(url, pd.ogSiteName), leitor, faltando: camposFaltando(anuncio), avisos };
}

/** Lê o anúncio de uma página HTML baixada pelo servidor. `url` é o link que o usuário colou. */
export function lerAnuncioDaPagina(html: string, url: string): AnuncioDaPagina {
  return lerAnuncioDosPedacos(pedacosDoHtml(html), url);
}

/** Rua da Conexão 381 que é link do Google Maps ou Plus Code não é rua. */
function ruaAproveitavel(rua: string | null): string | null {
  if (!rua) return null;
  if (/https?:|maps\.|goo\.gl|^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,}/i.test(rua)) return null;
  return rua;
}

/**
 * Anúncio da API pública da Conexão 381 (`/api/public-property-by-code/<código>`).
 * `hide_sale_price`: o site esconde o preço mas a API devolve — decisão F1 do
 * plano: usar, marcando `precoOcultoNaFonte`.
 */
// deno-lint-ignore no-explicit-any
export function lerAnuncioConexao381(d: any, url: string): AnuncioDaPagina {
  const avisos: string[] = [];
  if (!d || typeof d !== 'object' || d.error) {
    return { ...anuncioEmBranco(url), avisos: ['A Conexão 381 não encontrou este anúncio.'] };
  }
  const finalidade = textoLimpo(d.finalidade) ?? '';
  if (finalidade && !/venda/i.test(finalidade)) avisos.push(`O anúncio é de "${finalidade}", não de venda.`);
  const codigo = textoLimpo(d.codigo ?? d.code, 40);
  const p = juntar({
    url: codigo ? `https://conexao381.com.br/imoveis/${codigo}` : null,
    titulo: textoLimpo(d.titulo ?? d.title, 300),
    descricao: textoLimpo(d.descricao, 5000),
    tipo: tipoDoTexto(textoLimpo(d.tipo)) ?? tipoDoTexto(textoLimpo(d.titulo ?? d.title)) ?? undefined,
    preco: positivo(d.valor_venda) ?? undefined,
    condominio: positivo(d.valor_condominio),
    iptu: positivo(d.valor_iptu),
    area: positivo(d.area_util) ?? positivo(d.builtArea ?? d.built_area),
    areaTotal: positivo(d.area_terreno),
    quartos: positivo(d.dormitorios) ?? undefined,
    suites: positivo(d.suites) ?? undefined,
    banheiros: positivo(d.banheiros) ?? undefined,
    vagas: positivo(d.vagas) ?? undefined,
    rua: ruaAproveitavel(textoLimpo(d.endereco)),
    numero: textoLimpo(d.numero, 20),
    bairro: textoLimpo(d.bairro),
    cidade: textoLimpo(d.cidade),
    uf: textoLimpo(d.uf, 2) ?? siglaDoEstado(textoLimpo(d.estado)),
    cep: textoLimpo(d.cep, 9),
    ...posicao(d.latitude, d.longitude),
  }, dadosDoTitulo(textoLimpo(d.titulo ?? d.title, 300)));
  const anuncio = completar(p, urlEstavel(url), d.hide_sale_price === true);
  if (anuncio.precoOcultoNaFonte) avisos.push('O site esconde o preço deste anúncio; o valor veio da API da Conexão 381.');
  return { anuncio, site: 'Conexão 381', leitor: 'conexao381', faltando: camposFaltando(anuncio), avisos };
}

const TIPOS_GRAVAVEIS = ['Apartamento', 'Casa', 'Terreno', 'Comercial', 'Outro'];

/**
 * O anúncio que volta da conferência na tela, validado de novo no servidor: o
 * corpo da requisição não é confiável. Preço, área, cidade e um link http(s)
 * são obrigatórios (o link é o que impede duplicar ao colar de novo).
 */
// deno-lint-ignore no-explicit-any
export function anuncioConferido(e: any): { ok: true; anuncio: AnuncioLido & { url: string; cidade: string } } | { ok: false; motivo: string } {
  if (!e || typeof e !== 'object') return { ok: false, motivo: 'Anúncio não enviado.' };
  let url: string;
  try {
    const u = new URL(String(e.url ?? '').trim());
    if (!/^https?:$/.test(u.protocol)) throw new Error();
    url = u.toString();
  } catch {
    return { ok: false, motivo: 'O link do anúncio é obrigatório (http ou https).' };
  }
  const preco = numeroBr(e.preco);
  if (!(preco != null && preco > 0)) return { ok: false, motivo: 'Informe o preço de venda.' };
  const area = numeroBr(e.area);
  if (!(area != null && area > 0)) return { ok: false, motivo: 'Informe a área (m²).' };
  const cidade = textoLimpo(e.cidade, 120);
  if (!cidade) return { ok: false, motivo: 'Informe a cidade.' };
  const inteiroOuZero = (v: unknown) => { const n = numeroBr(v); return n != null && n >= 0 ? Math.round(n) : 0; };
  const pos = posicao(e.lat, e.lng);
  return {
    ok: true,
    anuncio: {
      url,
      titulo: textoLimpo(e.titulo, 300),
      tipo: TIPOS_GRAVAVEIS.includes(e.tipo) ? e.tipo : 'Outro',
      preco,
      area,
      areaTotal: positivo(e.areaTotal),
      quartos: inteiroOuZero(e.quartos),
      banheiros: inteiroOuZero(e.banheiros),
      suites: inteiroOuZero(e.suites),
      vagas: inteiroOuZero(e.vagas),
      condominio: positivo(e.condominio),
      iptu: positivo(e.iptu),
      descricao: textoLimpo(e.descricao, 5000),
      rua: textoLimpo(e.rua, 200),
      numero: textoLimpo(e.numero, 20),
      bairro: textoLimpo(e.bairro, 120),
      cidade,
      uf: siglaDoEstado(textoLimpo(e.uf, 40)),
      cep: textoLimpo(e.cep, 9),
      lat: pos.lat,
      lng: pos.lng,
      precoOcultoNaFonte: e.precoOcultoNaFonte === true,
      publicadoEm: dataIso(e.publicadoEm),
      codigo: textoLimpo(e.codigo, 40),
      comodidades: comodidadesConferidas(e.comodidades),
    },
  };
}

// ── Conector da API da Conexão 381 (plano 2026-10-10-opura-market-fontes, Fase D) ──
//
// A lista pública (`/api/properties-fast`) dá preço, tipo, bairro, quartos e
// áreas de TODOS os anúncios da cidade (medido em 10/10/2026: 351 em Cambuí, 6
// páginas de 60). Rua, número, CEP e posição só vêm no detalhe
// (`/api/public-property-by-code/<código>`), um por anúncio: o detalhe é buscado
// só para anúncio NOVO, até um limite por rodada; o resto entra nas próximas.
//
// ⚠️ Termos de uso do site, item 8: proíbem extração automatizada sem
// autorização. Decisão F2 do plano: a fonte nasce DESLIGADA (sem coleta diária)
// até a imobiliária autorizar; "Importar agora" é sob comando do usuário.

/** Limite de detalhes por rodada quando a fonte não diz outro (hipótese editável na tela). */
export const MAX_DETALHES_PADRAO = 60;

/** `config.max_detalhes` da fonte, entre 0 e 300; inválido ou ausente → o padrão. */
export function maxDetalhesDaFonte(config: unknown): number {
  const v = config && typeof config === 'object' ? (config as Record<string, unknown>).max_detalhes : undefined;
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(300, Math.max(0, Math.round(n))) : MAX_DETALHES_PADRAO;
}

/** Endereço da página `pagina` da lista de venda da cidade. */
export function urlDaListaConexao381(cidade: string, pagina: number): string {
  const q = new URLSearchParams({ page: String(pagina), limit: '60', purpose: 'Venda', city: cidade, sort: 'recent' });
  return `https://conexao381.com.br/api/properties-fast?${q.toString()}`;
}

/** Endereço do detalhe de um anúncio pelo código. */
export function urlDoDetalheConexao381(codigo: string): string {
  return `https://conexao381.com.br/api/public-property-by-code/${encodeURIComponent(codigo)}`;
}

/** A fonte salva é mesmo do site da Conexão 381? (o conector só busca nesse host) */
export function fonteEhConexao381(url: string | null | undefined): boolean {
  try {
    return new URL(String(url ?? '')).hostname.toLowerCase().replace(/^www\./, '') === 'conexao381.com.br';
  } catch {
    return false;
  }
}

export interface ListaConexao381 extends FeedLido {
  /** Páginas que a API diz ter. */
  paginas: number;
  total: number;
}

/**
 * Uma página da lista. A finalidade vem misturada ("Venda", "For Sale",
 * "Sale/Rent", "Venda e Locação" e até "Locação", apesar do filtro
 * `purpose=Venda`): fica o que tem venda. `hideSalePrice` = o site esconde o
 * preço; a decisão F1 do plano é usar o valor da API, marcando.
 */
// deno-lint-ignore no-explicit-any
export function lerListaConexao381(json: any): ListaConexao381 {
  if (!json || typeof json !== 'object' || !Array.isArray(json.items)) {
    throw new Error('A API da Conexão 381 respondeu num formato inesperado (sem "items").');
  }
  const anuncios: AnuncioLido[] = [];
  const ignorados: Record<string, number> = {};
  const ignorar = (motivo: string) => { ignorados[motivo] = (ignorados[motivo] ?? 0) + 1; };
  for (const i of json.items) {
    if (!i || typeof i !== 'object') continue;
    const finalidade = textoLimpo(i.purpose) ?? '';
    if (!/venda|sale/i.test(finalidade)) { ignorar('só aluguel'); continue; }
    const preco = positivo(i.salePrice);
    if (preco == null) { ignorar('sem preço de venda'); continue; }
    const codigo = textoLimpo(i.code, 40);
    if (!codigo) { ignorar('sem código do anúncio'); continue; }
    anuncios.push({
      url: `https://conexao381.com.br/imoveis/${codigo}`,
      titulo: textoLimpo(i.title, 300),
      // Tipo que o conector não conhece (7 chácaras e casas em 13/12/2026): vale o título.
      tipo: tipoDoTexto(textoLimpo(i.type)) ?? tipoDoTexto(textoLimpo(i.title)) ?? 'Outro',
      preco,
      area: positivo(i.usableArea),
      areaTotal: positivo(i.landArea),
      quartos: Math.round(positivo(i.bedrooms) ?? 0),
      banheiros: Math.round(positivo(i.bathrooms) ?? 0),
      suites: Math.round(positivo(i.suites) ?? 0),
      vagas: Math.round(positivo(i.parkingSpaces) ?? 0),
      condominio: null,
      iptu: null,
      descricao: null,
      rua: null,
      numero: null,
      bairro: textoLimpo(i.neighborhood),
      cidade: textoLimpo(i.city),
      uf: textoLimpo(i.state, 2),
      cep: null,
      lat: null,
      lng: null,
      precoOcultoNaFonte: i.hideSalePrice === true,
    });
  }
  const paginas = Number(json.pages);
  const total = Number(json.total);
  return { anuncios, ignorados, paginas: Number.isFinite(paginas) && paginas > 0 ? Math.floor(paginas) : 1, total: Number.isFinite(total) ? total : anuncios.length };
}

/**
 * O anúncio da lista completado pelo detalhe: endereço, CEP, posição,
 * descrição, condomínio/IPTU e área construída quando a lista não tem. Preço,
 * tipo e bairro ficam os da LISTA (é o que a varredura compara a cada rodada).
 */
export function juntarDetalheConexao381(daLista: AnuncioLido, doDetalhe: AnuncioLido | null): AnuncioLido {
  if (!doDetalhe) return daLista;
  return {
    ...daLista,
    tipo: daLista.tipo === 'Outro' && doDetalhe.tipo ? doDetalhe.tipo : daLista.tipo,
    area: daLista.area ?? doDetalhe.area,
    areaTotal: daLista.areaTotal ?? doDetalhe.areaTotal,
    condominio: doDetalhe.condominio,
    iptu: doDetalhe.iptu,
    descricao: doDetalhe.descricao,
    rua: doDetalhe.rua,
    numero: doDetalhe.numero,
    uf: daLista.uf ?? doDetalhe.uf,
    cep: doDetalhe.cep,
    lat: doDetalhe.lat,
    lng: doDetalhe.lng,
    bairro: daLista.bairro ?? doDetalhe.bairro,
  };
}

/**
 * Tipos de fonte que NUNCA têm coleta diária, só "Importar agora". A Conexão 381
 * entra aqui por decisão do usuário (10/10/2026): os termos do site proíbem
 * extração automatizada sem autorização. O banco também trava
 * (CHECK opura_market_feeds_c381_so_sob_comando).
 *
 * Site da Imobiliária Sul Minas: também só sob comando, por decisão do usuário
 * (12/12/2026), em ritmo lento e com o robô identificado. O banco trava igual
 * (CHECK opura_market_feeds_sulminas_so_sob_comando).
 */
export const FONTES_SO_SOB_COMANDO: readonly string[] = ['api_conexao381', 'site_sulminas'];

/** A fonte deste tipo pode ser lida pelo cron diário? */
export function fonteTemColetaDiaria(tipo: string | null | undefined): boolean {
  return !FONTES_SO_SOB_COMANDO.includes(String(tipo ?? ''));
}

/**
 * Teto de SEGURANÇA de rodadas seguidas de um clique em "Importar agora" (sites
 * Arbo e Sul Minas). Não é o que encerra a importação — quem encerra é acabar a
 * fila ou ela parar de andar (`deveContinuarImportacao`). Até 12/12/2026 o teto
 * era 8 e a Sul Minas (≈22 páginas por rodada) pedia um 2º clique que o usuário
 * não tinha como adivinhar. 40 rodadas ≈ 40 min, ~900 páginas.
 */
export const MAX_RODADAS_SEGUIDAS = 40;

/**
 * Depois de uma rodada de "Importar agora", a tela repete? Só para os sites lidos
 * pelo mapa do site (Arbo e Sul Minas; na Sul Minas o clique é o comando, e cada
 * página espera o intervalo lento da fonte), enquanto ficaram anúncios para a
 * próxima rodada, esta leu algum E a fila diminuiu desde a rodada anterior (página
 * que sempre falha ocupa a rodada sem a fila andar: repetir não adianta). A
 * Conexão 381 fica em uma rodada por clique (decisão de 10/10/2026).
 */
export function deveContinuarImportacao(
  tipo: string,
  detalhes: { adiados: number; buscados: number; semDetalhe: number } | null | undefined,
  rodadasFeitas: number,
  adiadosDaRodadaAnterior: number | null = null,
): boolean {
  if (!['site_arbo', 'site_sulminas'].includes(tipo) || rodadasFeitas >= MAX_RODADAS_SEGUIDAS || !detalhes) return false;
  if (adiadosDaRodadaAnterior != null && detalhes.adiados >= adiadosDaRodadaAnterior) return false;
  return detalhes.adiados > 0 && detalhes.buscados + detalhes.semDetalhe > 0;
}

// ── Site de imobiliária na plataforma Arbo (plano 2026-12-11-opura-market-site-arbo) ──
//
// O site publica para robôs um mapa (`sitemap.xml` → `/api/listing-routes/<hash>.xml`)
// com o link e a data de alteração (`lastmod`) de cada anúncio. O caminho diz a
// finalidade, a cidade e a UF:
//   /imovel/<tipo>/<venda|locacao|venda-e-locacao>/<cidade>/<uf>/<bairro>/<código>
// A página do anúncio traz o `imovel` completo (lido por `lerArbo`). A página de
// BUSCA devolve lista vazia a robô (`checkBot`): não contornamos, a lista vem do mapa.

/**
 * Divide links em lotes para `.in('source_url', lote)`: o filtro vai NA URL da
 * requisição ao PostgREST, com cada link codificado. Lote por QUANTIDADE (200)
 * estourou com os links da Arbo (~130 caracteres, ~200 codificados): URL de
 * ~25 mil caracteres, recusada com "http2 error: stream error" (12/12/2026).
 * Aqui o lote fecha pelo tamanho codificado; link sozinho maior que o teto
 * forma um lote só dele.
 */
export function lotesDeLinks(links: string[], maxCaracteres = 6000): string[][] {
  const lotes: string[][] = [];
  let atual: string[] = [];
  let tamanho = 0;
  for (const link of links) {
    const n = encodeURIComponent(link).length + 3; // vírgula codificada (%2C) entre os links
    if (atual.length && tamanho + n > maxCaracteres) { lotes.push(atual); atual = []; tamanho = 0; }
    atual.push(link);
    tamanho += n;
  }
  if (atual.length) lotes.push(atual);
  return lotes;
}

/** Um anúncio no mapa do site. `lastmod` = AAAA-MM-DD, ou null se o site não disser. */
export interface ItemDoMapaArbo { url: string; lastmod: string | null }

/** "Cambuí" → "cambui"; "Córrego do Bom Jesus" → "corrego-do-bom-jesus" (o slug do caminho). */
function slugDoNome(nome: string | null | undefined): string {
  return normalizarNome(nome).replace(/ /g, '-');
}

/** Os `<loc>` de um XML de mapa do site, decodificados. */
function locsDoMapa(xml: string): string[] {
  return [...xml.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)].map((m) => decodificar(m[1]));
}

/**
 * Links das listas de anúncios no `sitemap.xml` de um site Arbo. Só do próprio
 * site (`origem`): um mapa não pode mandar o servidor buscar em outro host.
 * Lista vazia = o site não é da Arbo (ou mudou).
 */
export function rotasDeAnunciosArbo(sitemapXml: string, origem: string): string[] {
  const rotas = locsDoMapa(sitemapXml).filter((u) => {
    try {
      const x = new URL(u);
      return x.origin === origem && /^\/api\/listing-routes\/[^/]+\.xml$/i.test(x.pathname);
    } catch {
      return false;
    }
  });
  return [...new Set(rotas)];
}

const FINALIDADES_DE_VENDA = new Set(['venda', 'venda-e-locacao']);

/**
 * Os anúncios de VENDA da cidade numa lista do mapa. O filtro é pelo caminho,
 * antes de baixar qualquer página: aluguel e outra cidade não custam requisição.
 */
export function anunciosDoMapaArbo(
  xml: string, origem: string, cidade: string, uf: string,
): { itens: ItemDoMapaArbo[]; ignorados: Record<string, number> } {
  const itens: ItemDoMapaArbo[] = [];
  const ignorados: Record<string, number> = {};
  const contar = (motivo: string) => { ignorados[motivo] = (ignorados[motivo] ?? 0) + 1; };
  const slugCidade = slugDoNome(cidade);
  const slugUf = slugDoNome(uf);
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
    const loc = /<loc>([\s\S]*?)<\/loc>/i.exec(m[1]);
    if (!loc) continue;
    const link = decodificar(loc[1]);
    let caminho: string;
    try {
      const x = new URL(link);
      if (x.origin !== origem) { contar('link de outro site'); continue; }
      caminho = x.pathname;
    } catch {
      contar('link inválido');
      continue;
    }
    const partes = /^\/imovel\/[^/]+\/([^/]+)\/([^/]+)\/([^/]+)\/[^/]+\/[^/]+\/?$/.exec(caminho);
    if (!partes) { contar('link fora do padrão'); continue; }
    const [, finalidade, cidadeDoLink, ufDoLink] = partes;
    if (cidadeDoLink !== slugCidade || ufDoLink !== slugUf) { contar('outra cidade'); continue; }
    if (!FINALIDADES_DE_VENDA.has(finalidade)) { contar('só aluguel'); continue; }
    const data = /<lastmod>\s*(\d{4}-\d{2}-\d{2})/i.exec(m[1])?.[1] ?? null;
    itens.push({ url: link, lastmod: data });
  }
  return { itens, ignorados };
}

/**
 * O robots.txt deixa `agente` ler `caminho`? Regras do grupo do nosso agente, ou
 * do `*` se não houver grupo dele; vence a regra mais longa que casa (Allow ganha
 * empate). Sem robots.txt (texto vazio) = permitido.
 */
export function robotsPermite(robots: string, agente: string, caminho: string): boolean {
  const nosso = agente.split('/')[0].trim().toLowerCase();
  type Regra = { permite: boolean; padrao: string };
  const grupos: { agentes: string[]; regras: Regra[] }[] = [];
  let atual: { agentes: string[]; regras: Regra[] } | null = null;
  for (const linhaBruta of robots.split(/\r?\n/)) {
    const linha = linhaBruta.replace(/#.*$/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(linha);
    if (!m) continue;
    const campo = m[1].toLowerCase();
    const valor = m[2].trim();
    if (campo === 'user-agent') {
      // Linhas de User-agent seguidas formam um grupo só.
      if (!atual || atual.regras.length > 0) { atual = { agentes: [], regras: [] }; grupos.push(atual); }
      atual.agentes.push(valor.toLowerCase());
    } else if ((campo === 'allow' || campo === 'disallow') && atual) {
      // "Disallow:" vazio não proíbe nada.
      if (valor) atual.regras.push({ permite: campo === 'allow', padrao: valor });
    }
  }
  const doNosso = grupos.filter((g) => g.agentes.some((a) => a !== '*' && nosso.includes(a)));
  const aplicaveis = (doNosso.length ? doNosso : grupos.filter((g) => g.agentes.includes('*'))).flatMap((g) => g.regras);
  let melhor: Regra | null = null;
  for (const r of aplicaveis) {
    const re = new RegExp('^' + r.padrao.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*').replace(/\\\$$/, '$'));
    if (!re.test(caminho)) continue;
    if (!melhor || r.padrao.length > melhor.padrao.length || (r.padrao.length === melhor.padrao.length && r.permite)) melhor = r;
  }
  return melhor ? melhor.permite : true;
}

/**
 * Quais anúncios do mapa precisam ter a página lida nesta rodada:
 * - NOVO (ainda não gravado na organização), o mais recente primeiro;
 * - ALTERADO: já gravado, com `lastmod` igual ou depois de `lidoAte` (a data até
 *   onde a fonte já leu tudo), o mais antigo primeiro.
 * O resto já gravado é "presente": continua no site, sem releitura (não mexe no preço).
 * `lidoAte` null = primeira rodada: o já gravado (ex.: colado à mão) não é relido.
 * Novo que da última vez foi PULADO (sem preço de venda; no site Sul Minas também
 * aluguel e outra cidade) e não mudou não é relido.
 * `relidos` (link → `lastmod` com que foi relido): alterado já relido nesta passada,
 * com o mesmo `lastmod`, não volta à fila. Sem isso a releitura não saía do lugar
 * quando muitos anúncios têm a MESMA data (Sul Minas, 12/12/2026: 250 com
 * 2026-10-23 e 233 com 2026-11-24): o `lidoAte` ficava na data do bloco e cada
 * rodada recomeçava por ele.
 */
export function escolherDetalhesArbo(
  itens: ItemDoMapaArbo[],
  p: { jaGravados: Set<string>; lidoAte: string | null; pulados: Record<string, string | null>; relidos?: Record<string, string | null> },
): { fila: (ItemDoMapaArbo & { novo: boolean })[]; presentes: string[]; puladosMantidos: Record<string, string | null> } {
  const novos: ItemDoMapaArbo[] = [];
  const alterados: ItemDoMapaArbo[] = [];
  const presentes: string[] = [];
  const puladosMantidos: Record<string, string | null> = {};
  for (const it of itens) {
    if (p.jaGravados.has(it.url)) {
      const jaRelido = !!p.relidos && Object.prototype.hasOwnProperty.call(p.relidos, it.url) && p.relidos[it.url] === it.lastmod;
      if (p.lidoAte && (!it.lastmod || it.lastmod >= p.lidoAte) && !jaRelido) alterados.push(it);
      else presentes.push(it.url);
    } else if (Object.prototype.hasOwnProperty.call(p.pulados, it.url) && p.pulados[it.url] === it.lastmod) {
      puladosMantidos[it.url] = it.lastmod;
    } else {
      novos.push(it);
    }
  }
  const data = (x: ItemDoMapaArbo) => x.lastmod ?? '';
  novos.sort((a, b) => data(b).localeCompare(data(a)));
  alterados.sort((a, b) => data(a).localeCompare(data(b)));
  return {
    fila: [...novos.map((x) => ({ ...x, novo: true })), ...alterados.map((x) => ({ ...x, novo: false }))],
    presentes,
    puladosMantidos,
  };
}

/**
 * Relidos que ainda importam depois da rodada: só os de `lastmod` ≥ o novo
 * `lidoAte` (ou sem data) — os de antes já ficam fora da fila pela data. Custo:
 * anúncio relido hoje que mudar de novo ainda hoje só é relido amanhã.
 */
export function relidosQueContinuam(relidos: Record<string, string | null>, lidoAte: string | null): Record<string, string | null> {
  if (!lidoAte) return {};
  return Object.fromEntries(Object.entries(relidos).filter(([, d]) => d == null || d >= lidoAte));
}

/**
 * Até que data a fonte leu tudo, depois da rodada. Alterado que ficou sem
 * releitura (limite, tempo ou erro) segura a data no `lastmod` dele, para a
 * próxima rodada pegá-lo de novo; sem pendência, vale `hoje` (o `lastmod` é só
 * a data, então quem mudar ainda hoje entra na próxima: a comparação é ≥).
 */
export function novoLidoAte(anterior: string | null, alteradosNaoLidos: ItemDoMapaArbo[], hoje: string): string {
  if (!anterior) return hoje;
  const datas = alteradosNaoLidos.map((x) => x.lastmod).filter((d): d is string => !!d).sort();
  if (alteradosNaoLidos.length && !datas.length) return anterior;
  return datas[0] ?? hoje;
}

/**
 * Versão da leitura dos sites por mapa (Arbo, Sul Minas), guardada no estado da
 * fonte. 2 (12/12/2026): passou a gravar data de publicação, código e
 * comodidades — o que já estava gravado precisa de UMA releitura completa.
 */
export const VERSAO_DA_LEITURA = 2;

/**
 * `lidoAte` a usar na rodada: estado gravado por uma leitura mais antiga que a
 * atual relê tudo o que já está gravado ('0000-01-01': todo `lastmod` é ≥), uma
 * vez — a rodada grava a versão nova, e daí em diante só o alterado é relido.
 * Sem `lidoAte` (1ª rodada) nada muda.
 */
export function lidoAteDaLeitura(lidoAte: string | null, leitura: number | null): string | null {
  if (!lidoAte) return null;
  return (leitura ?? 1) < VERSAO_DA_LEITURA ? '0000-01-01' : lidoAte;
}

/**
 * Colunas do que a FONTE publica sobre o anúncio (data, código, comodidades),
 * para gravar no novo e no já gravado. Só o que veio: a fonte que não publica
 * não apaga o que já estava gravado.
 */
export function dadosPublicadosDaFonte(a: Pick<AnuncioLido, 'publicadoEm' | 'codigo' | 'comodidades'>): Record<string, unknown> {
  const r: Record<string, unknown> = {};
  if (a.publicadoEm) r.published_at = a.publicadoEm;
  if (a.codigo) r.source_code = a.codigo;
  if (a.comodidades?.length) r.amenities = a.comodidades;
  return r;
}

// ── Site da Imobiliária Sul Minas (plano 2026-12-11-opura-market-site-arbo, 12/12/2026) ──
//
// WordPress + Houzez, com o mapa do site do Yoast: `sitemap_index.xml` aponta
// `property-sitemap.xml` (todos os anúncios, de todas as cidades, com `lastmod`) e
// `property_city-sitemap.xml` (`/cidade/<cidade>-<uf>/`). O link do anúncio é
// `/imovel/<slug do título>/` e o título costuma dizer a cidade ("…-em-cambui-mg").
// A página traz um JSON-LD `RealEstateListing` com preço, área, cidade, venda ou
// locação (`businessFunction`) e vagas/área do terreno (`additionalProperty`).
// NÃO traz rua, bairro nem coordenada; o bairro só às vezes vem no título ("no Centro").
// Fonte só sob comando (ver FONTES_SO_SOB_COMANDO), decisão do usuário de 12/12/2026.

export function fonteEhSulMinas(url: string | null | undefined): boolean {
  try {
    const u = new URL(String(url ?? ''));
    return u.protocol === 'https:' && u.hostname.toLowerCase().replace(/^www\./, '') === 'imobiliariasulminas.com.br';
  } catch {
    return false;
  }
}

/** Do `sitemap_index.xml`: os mapas de anúncios e de cidades (só do próprio site). */
export function mapasDoSiteSulMinas(indiceXml: string, origem: string): { anuncios: string[]; cidades: string[] } {
  const anuncios: string[] = [];
  const cidades: string[] = [];
  for (const u of locsDoMapa(indiceXml)) {
    let caminho: string;
    try {
      const x = new URL(u);
      if (x.origin !== origem) continue;
      caminho = x.pathname;
    } catch {
      continue;
    }
    if (/^\/property-sitemap\d*\.xml$/i.test(caminho)) anuncios.push(u);
    else if (/^\/property_city-sitemap\d*\.xml$/i.test(caminho)) cidades.push(u);
  }
  return { anuncios: [...new Set(anuncios)], cidades: [...new Set(cidades)] };
}

/** Os slugs das cidades do site: `/cidade/corrego-do-bom-jesus-mg/` → "corrego-do-bom-jesus". */
export function cidadesDoMapaSulMinas(xml: string, origem: string): string[] {
  const slugs: string[] = [];
  for (const u of locsDoMapa(xml)) {
    try {
      const x = new URL(u);
      const m = /^\/cidade\/([a-z0-9-]+?)-[a-z]{2}\/?$/.exec(x.pathname);
      if (x.origin === origem && m) slugs.push(m[1]);
    } catch {
      // link inválido: ignora
    }
  }
  return [...new Set(slugs)];
}

/**
 * Os anúncios do mapa que PODEM ser da cidade, antes de baixar qualquer página.
 * O link cita a cidade → entra; cita só outra cidade do site → fica de fora sem
 * requisição; não cita cidade nenhuma → entra, e a página decide (o que for de
 * outra cidade é pulado e não é relido enquanto não mudar).
 */
export function anunciosDoMapaSulMinas(
  xml: string, origem: string, cidade: string, cidadesDoSite: string[],
): { itens: ItemDoMapaArbo[]; ignorados: Record<string, number> } {
  const itens: ItemDoMapaArbo[] = [];
  const ignorados: Record<string, number> = {};
  const contar = (motivo: string) => { ignorados[motivo] = (ignorados[motivo] ?? 0) + 1; };
  const nossa = slugDoNome(cidade);
  const outras = cidadesDoSite.filter((c) => c !== nossa);
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
    const loc = /<loc>([\s\S]*?)<\/loc>/i.exec(m[1]);
    if (!loc) continue;
    const link = decodificar(loc[1]).trim();
    let slug: string;
    try {
      const x = new URL(link);
      if (x.origin !== origem) { contar('link de outro site'); continue; }
      const p = /^\/imovel\/([^/]+)\/?$/.exec(x.pathname);
      if (!p) { contar('link fora do padrão'); continue; }
      slug = `-${slugDoNome(decodeURIComponent(p[1]))}-`;
    } catch {
      contar('link inválido');
      continue;
    }
    if (!slug.includes(`-${nossa}-`) && outras.some((c) => slug.includes(`-${c}-`))) { contar('outra cidade'); continue; }
    const data = /<lastmod>\s*(\d{4}-\d{2}-\d{2})/i.exec(m[1])?.[1] ?? null;
    itens.push({ url: link, lastmod: data });
  }
  return { itens, ignorados };
}

/** Nome do `additionalProperty` → campo do anúncio. */
const PROPRIEDADES_SULMINAS: [RegExp, 'vagas' | 'quartos' | 'suites' | 'banheiros' | 'areaTotal' | 'area'][] = [
  [/^vagas?/, 'vagas'],
  [/^(quartos?|dormitorios?)/, 'quartos'],
  [/^suites?/, 'suites'],
  [/^banheiros?/, 'banheiros'],
  [/^area (do )?terreno/, 'areaTotal'],
  [/^area (construida|util|privativa)/, 'area'],
];

/**
 * Página de anúncio da Sul Minas: o leitor genérico (JSON-LD, título) mais o que
 * só o `RealEstateListing` deles diz — venda ou locação e as `additionalProperty`.
 * `finalidade` null = a página não disse (o título também não fala em locação).
 */
export function lerAnuncioSulMinas(html: string, url: string): { lido: AnuncioDaPagina; finalidade: 'venda' | 'locacao' | null } {
  const pd = pedacosDoHtml(html);
  const lido = lerAnuncioDosPedacos(pd, url);
  const no = nosDoLd(pd.ld).find((n) => ([] as unknown[]).concat(n['@type'] ?? []).map(String).includes('RealEstateListing'));
  const funcao = ([] as unknown[]).concat(no?.offers ?? [])
    // deno-lint-ignore no-explicit-any
    .map((o: any) => String(o?.businessFunction ?? '')).join(' ');
  let finalidade: 'venda' | 'locacao' | null = /LeaseOut/i.test(funcao) ? 'locacao' : /Sell/i.test(funcao) ? 'venda' : null;
  if (!finalidade && /\b(loca[cç][aã]o|alugar|aluguel)\b/i.test(lido.anuncio.titulo ?? '')) finalidade = 'locacao';

  // O `floorSize` de cima é o do TERRENO (casa 1740: 200 m², igual à "Área do
  // terreno"); a área construída, quartos e banheiros vêm no `about` (70 m²).
  // Lido como veio, a casa entrava com a área do lote e o R$/m² saía errado.
  const a = lido.anuncio;
  const sobre = no?.about && typeof no.about === 'object' ? no.about : null;
  const areaDeCima = typeof no?.floorSize === 'object' && no.floorSize ? positivo(no.floorSize.value) : positivo(no?.floorSize);
  const construida = typeof sobre?.floorSize === 'object' && sobre.floorSize ? positivo(sobre.floorSize.value) : positivo(sobre?.floorSize);
  if (construida) {
    a.area = construida;
    if (areaDeCima && areaDeCima !== construida) a.areaTotal = areaDeCima;
  }
  const quartos = positivo(sobre?.numberOfBedrooms);
  if (quartos) a.quartos = Math.round(quartos);
  const banheiros = positivo(sobre?.numberOfBathroomsTotal);
  if (banheiros) a.banheiros = Math.round(banheiros);
  const campos = a as unknown as Record<string, unknown>;
  const props = ([] as unknown[]).concat(sobre?.additionalProperty ?? [], no?.additionalProperty ?? []);
  // deno-lint-ignore no-explicit-any
  for (const p of props as any[]) {
    const campo = PROPRIEDADES_SULMINAS.find(([re]) => re.test(normalizarNome(p?.name)))?.[1];
    const valor = positivo(p?.value);
    if (!campo || valor == null) continue;
    if (campo === 'area' || campo === 'areaTotal') campos[campo] = valor;
    else if (!campos[campo]) campos[campo] = Math.round(valor);
  }
  // Data de publicação e código do anúncio no site (12/12/2026).
  a.publicadoEm = dataIso(no?.datePosted) ?? dataIso(no?.datePublished);
  a.codigo = textoLimpo(no?.identifier == null ? null : String(no.identifier), 40);
  // Área vendida POR M² (código 2037, 12/12/2026): o `price` do JSON-LD é o valor
  // do m² ("R$ 60,00/m²") e o total só vem escrito ao lado ("Total R$ 4.010.280").
  // O `floorSize` desses ainda vem com ponto de milhar (66.838 = 66.838 m², lido
  // como 66,84): a área sai da conta total ÷ valor do m², que o próprio site fez.
  const porM2 = /preco-suf[^>]*>\s*\/m(?:²|&sup2;|&#178;|2)\s*<\/small>\s*<\/strong>\s*<span[^>]*>\s*Total\s*R\$\s*(\d[\d.]*(?:,\d{1,2})?)/i.exec(html);
  const total = porM2 ? numeroBr(porM2[1]) : null;
  if (total && a.preco > 0 && total > a.preco) {
    const areaDaConta = Math.round(total / a.preco);
    const longe = (v: number | null | undefined) => !v || Math.abs(v - areaDaConta) / areaDaConta > 0.05;
    if (longe(a.area)) a.area = areaDaConta;
    if (a.areaTotal != null && longe(a.areaTotal)) a.areaTotal = areaDaConta;
    a.preco = total;
  }
  lido.faltando = camposFaltando(a);
  return { lido, finalidade };
}

/**
 * Bairro cadastrado que o TÍTULO dá como lugar do imóvel: só depois de "no", "na"
 * ou "bairro" ("Apartamento no Centro", "Casa na Vila Mariana"). "A 2 km do
 * Centro" e "próximo ao Centro" (metade dos títulos da Sul Minas que citam o
 * Centro, medido em 12/12/2026) não são o bairro. Bairro com o nome da própria
 * cidade não conta. O nome mais longo ganha.
 */
export function bairroDoTitulo(titulo: string | null | undefined, bairros: BairroConhecido[], cidade: string): BairroConhecido | null {
  const alvo = ` ${normalizarNome(titulo)} `;
  const daCidade = normalizarNome(cidade);
  let melhor: BairroConhecido | null = null;
  for (const b of bairros) {
    const nome = normalizarNome(b.name);
    // normalizarNome deixa só [a-z0-9 ]: o nome entra na expressão sem escape.
    if (!nome || nome === daCidade || !new RegExp(` (no|na|bairro) ${nome} `).test(alvo)) continue;
    if (!melhor || nome.length > normalizarNome(melhor.name).length) melhor = b;
  }
  return melhor;
}

// ── Página de busca: vários anúncios de uma vez (plano 2026-10-10-opura-market-fontes, Fase C2) ──
//
// O favorito "Enviar ao ÒPURA" clicado numa página de RESULTADOS manda a lista
// que a própria página já trouxe: ZAP/VivaReal `"listings":[…]` (30 por página,
// no mesmo formato do anúncio individual), OLX `"ads":[…]` (~50) ou, em site de
// imobiliária, o JSON-LD `ItemList`. Cada item passa pelos MESMOS leitores do
// anúncio individual.

/** OLX: o anúncio da LISTA traz os campos com outros nomes; vira o formato do anúncio individual. */
function olxDaLista(ad: Record<string, unknown>): Record<string, unknown> {
  return {
    listId: ad.listId,
    subject: ad.subject,
    priceValue: ad.priceValue ?? ad.price,
    categoryName: ad.categoryName ?? ad.category,
    canonicalUrl: ad.url,
    location: ad.locationDetails,
    properties: ad.properties,
  };
}

/** Os itens de um JSON-LD `ItemList` (o `item` de cada `ListItem`, ou o próprio elemento). */
function itensDoItemList(raizes: unknown[]): Record<string, unknown>[] {
  const itens: Record<string, unknown>[] = [];
  const visitar = (n: unknown, prof: number) => {
    if (!n || typeof n !== 'object' || prof > 4) return;
    if (Array.isArray(n)) { n.forEach((x) => visitar(x, prof + 1)); return; }
    const o = n as Record<string, unknown>;
    if (Array.isArray(o['@graph'])) (o['@graph'] as unknown[]).forEach((x) => visitar(x, prof + 1));
    const tipos = ([] as unknown[]).concat(o['@type'] ?? []).map(String);
    if (tipos.includes('ItemList') && Array.isArray(o.itemListElement)) {
      for (const el of o.itemListElement as unknown[]) {
        const it = ehObjeto(el) && ehObjeto(el.item) ? el.item : el;
        if (ehObjeto(it)) itens.push(it);
      }
    }
  };
  raizes.forEach((r) => visitar(r, 0));
  return itens.slice(0, MAX_ITENS_DO_LOTE);
}

/** A página é de BUSCA (vários anúncios) e não de um anúncio só? O anúncio único sempre ganha. */
export function ehPaginaDeBusca(pd: PedacosDaPagina | null | undefined): boolean {
  if (!pd || pd.zap || pd.olx || pd.arbo) return false;
  return (pd.zapLista?.length ?? 0) > 0 || (pd.olxLista?.length ?? 0) > 0 || itensDoItemList(pd.ld).length >= 2;
}

/** Os anúncios de uma página de busca, sem repetir link. `url` é o endereço da página. */
export function lerAnunciosDaLista(pd: PedacosDaPagina, url: string): AnuncioDaPagina[] {
  const site = nomeDoSite(url, pd.ogSiteName);
  const itens: AnuncioDaPagina[] = [];
  const vistos = new Set<string>();
  const adicionar = (p: Parcial | null, leitor: string, avisos: string[]) => {
    if (!p) return;
    const pp = juntar(p, dadosDoTitulo(p.titulo));
    let link = pp.url ?? '';
    if (/^www\./i.test(link)) link = `https://${link}`;
    if (!/^https?:\/\//i.test(link)) return;   // sem link estável não dá para reconhecer depois
    link = urlEstavel(link);
    if (vistos.has(link)) return;
    vistos.add(link);
    const anuncio = completar({ ...pp, url: link }, link, false);
    itens.push({ anuncio, site, leitor, faltando: camposFaltando(anuncio), avisos });
  };
  for (const l of pd.zapLista ?? []) {
    const avisos: string[] = [];
    // O aviso de "localização aproximada" repetido em 30 linhas não ajuda ninguém.
    adicionar(lerGrupoZap(l, avisos), 'zap', avisos.filter((a) => !/aproximada/.test(a)));
  }
  for (const ad of pd.olxLista ?? []) {
    if (!ehObjeto(ad)) continue;
    const avisos: string[] = [];
    adicionar(lerOlx(olxDaLista(ad), avisos), 'olx', avisos);
  }
  if (itens.length === 0) {
    for (const it of itensDoItemList(pd.ld)) {
      const p = lerJsonLd([it]);
      if (p) adicionar({ ...p, url: textoLimpo(it.url, 1000) }, 'json-ld', []);
    }
  }
  return itens;
}

/**
 * O que fazer com cada anúncio do lote: só vai marcado o que a gravação aceita
 * (`anuncioConferido`): preço, área e a cidade da praça. Já gravado = atualiza o preço.
 */
export function situacaoNoLote(a: AnuncioLido, jaGravado: boolean, cidadeDaPraca: string): { gravavel: boolean; texto: string } {
  if (a.cidade && normalizarNome(a.cidade) !== normalizarNome(cidadeDaPraca)) {
    return { gravavel: false, texto: `Outra cidade (${a.cidade})` };
  }
  const falta = [
    !(a.preco > 0) ? 'preço' : null,
    !(a.area != null && a.area > 0) ? 'área' : null,
    !a.cidade ? 'cidade' : null,
  ].filter(Boolean);
  if (falta.length) return { gravavel: false, texto: `Falta ${falta.join(', ')}` };
  if (jaGravado) return { gravavel: true, texto: 'Já na base: atualiza o preço' };
  return { gravavel: true, texto: a.bairro ? 'Novo' : 'Novo, sem bairro' };
}

/** Campos que vêm da fonte e, todos iguais, fazem de dois anúncios a mesma cópia. */
export interface CamposDeRepeticao {
  organizationId?: string | null;
  source?: string | null;
  sourceUrl?: string | null;
  sourceCode?: string | null;
  propertyType?: string | null;
  price?: number | string | null;
  areaPrivate?: number | string | null;
  areaTotal?: number | string | null;
  address?: string | null;
  description?: string | null;
  bedrooms?: number | null;
  suites?: number | null;
  bathrooms?: number | null;
  parkingSpaces?: number | null;
}

/**
 * Chave de "cópia repetida do mesmo anúncio" — UMA só para a tela (Painel ›
 * Qualidade dos dados, que oferece apagar as cópias) e para a importação de
 * planilha (que pula a linha que já existe). Nasceu da planilha importada 4
 * vezes em 13/06/2026 (76 linhas = 18 imóveis). Bairro e posição ficam fora: são
 * preenchidos depois, à mão, e não tornam a cópia outro imóvel.
 */
export function chaveDeRepeticao(c: CamposDeRepeticao): string {
  const n = (v: number | string | null | undefined) => (v == null || v === '' ? null : Number(v));
  return JSON.stringify([
    c.organizationId ?? null, c.source ?? null, c.sourceUrl ?? null, c.sourceCode ?? null, c.propertyType ?? null,
    n(c.price), n(c.areaPrivate), n(c.areaTotal), (c.address ?? '').trim(), (c.description ?? '').trim(),
    n(c.bedrooms), n(c.suites), n(c.bathrooms), n(c.parkingSpaces),
  ]);
}

/**
 * Tipo e áreas que a FONTE informa, para corrigir um anúncio já gravado a cada
 * leitura (Conexão 381). Área privativa = construída/útil; total = terreno. O
 * R$/m² do terreno sai da total e o dos demais da privativa (coluna gerada
 * `price_per_m2`). Sem nenhuma área na fonte, não mexe (não apaga o que há).
 * Nasceu dos 277 anúncios de 07/2026 com o terreno na privativa: sítio de
 * 84.700 m² gravado como casa de 84.700 m² (13/12/2026).
 */
export function tipoEAreasDaFonte(a: Pick<AnuncioLido, 'tipo' | 'area' | 'areaTotal'>): Record<string, unknown> {
  if (a.area == null && a.areaTotal == null) return {};
  return { property_type: a.tipo, area_private: a.area, area_total: a.areaTotal ?? a.area };
}

/** Os padrões construtivos do Market, na ordem: os mesmos das Regras da Praça. */
export const PADROES_DO_MARKET = ['Econômico', 'Médio', 'Médio-Alto', 'Alto Padrão', 'Luxo'] as const;

const SINONIMOS_DE_PADRAO: Record<string, (typeof PADROES_DO_MARKET)[number]> = {
  economico: 'Econômico', baixo: 'Econômico', popular: 'Econômico',
  medio: 'Médio', normal: 'Médio',
  'medio-alto': 'Médio-Alto', 'medio alto': 'Médio-Alto',
  alto: 'Alto Padrão', 'alto padrao': 'Alto Padrão',
  luxo: 'Luxo',
};

/**
 * Nome do padrão construtivo no vocabulário do Market. A planilha trazia "Baixo"
 * e "Alto" (13/12/2026), nomes que as Regras da Praça não têm. Um lugar só: a
 * importação grava com este nome, e o Painel e os filtros leem por ele. Um nome
 * desconhecido fica como veio: não se perde o que a fonte disse.
 */
export function normalizarPadrao(texto: string | null | undefined): string | null {
  const t = (texto ?? '').trim();
  if (!t) return null;
  const chave = t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ');
  return SINONIMOS_DE_PADRAO[chave] ?? t;
}
