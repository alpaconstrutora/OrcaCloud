// supabase/functions/opura-market-import/index.ts
//
// Importação de anúncios do ÒPURA Market Intelligence, no SERVIDOR.
// Plano: docs/planos/2026-10-07-opura-market-intelligence.md, Fase 3 revisada (D7).
//
// ─── Por que existe ──────────────────────────────────────────────────────────
// Até 07/10/2026 a captura e a importação rodavam no navegador: o robô baixava o
// portal de uma imobiliária por proxies de CORS de terceiros (corsproxy.io,
// allorigins) e geocodificava no Nominatim direto do browser. O portal mudou e o
// robô parou de achar anúncios; e mesmo antes ele só tinha o NOME DO BAIRRO, que
// era geocodificado e gravado como se fosse o ponto do imóvel, e todo bairro
// desconhecido virava "Centro". A decisão D7 trocou o robô por feed XML.
//
// ─── Contrato ────────────────────────────────────────────────────────────────
// POST { modo, organizationId, cityId, ... }
//   modo 'planilha'  + linhas: [{ endereco, bairro?, preco, area, tipo?, quartos?,
//                      suites?, banheiros?, vagas?, padrao?, descricao? }]
//   modo 'feed'      + feedUrl (https, host público) OU feedXml (conteúdo do .xml)
//   modo 'localizar' — geocodifica os anúncios da organização na cidade que ainda
//                      não têm coordenada nem tentativa registrada.
//   modo 'relocalizar' — tenta de novo os anúncios 'bairro' e 'nao_encontrado' da
//                      organização na cidade; só grava se a posição MELHORAR
//                      (item 2 do plano 2026-10-10-opura-market-pendencias).
//   modo 'importar-fonte' + fonteId — roda agora uma fonte salva da organização
//                      ("Importar agora" na tela; plano 2026-10-10-opura-market-fontes).
//   modo 'ler-anuncio' + url — baixa a página de UM anúncio (link colado) e
//                      devolve os campos achados, sem gravar (Fase B do plano de fontes).
//                      Com `pacote` (Fase C, favorito "Enviar ao ÒPURA"), lê os pedaços
//                      que o NAVEGADOR tirou da página, sem baixar nada.
//   modo 'ler-lote' + url + pacote — página de BUSCA enviada pelo favorito: lê
//                      os anúncios da lista e marca os já gravados (Fase C2).
//   modo 'gravar-lote' + anuncios[] + site — grava os marcados na revisão do lote.
//   modo 'gravar-anuncio' + anuncio (conferido na tela) + site — grava esse
//                      anúncio; colar o mesmo link de novo atualiza, não duplica.
//   modo 'agendado'  — SÓ o cron diário (opura-market-feeds-diario), autenticado
//                      pelo CRON_SECRET. Reimporta cada feed salvo em
//                      opura_market_feeds. Sem organizationId no corpo: a
//                      organização vem da linha do feed.
// Resposta: contagens (novos, duplicados, atualizados, semLocalizacao, pendentes…).
//
// ─── Autorização (REGRA OBRIGATÓRIA #7, pergunta 3) ─────────────────────────
// `exigirMembro` valida o JWT de usuário e o vínculo com `organizationId`. A
// escrita usa service_role, mas SEMPRE com o `organization_id` validado — nunca
// um que venha só do corpo sem passar pela checagem. O modo 'agendado' é a única
// exceção: `chamadaDeCron` (CRON_SECRET em tempo constante) e a organização de
// cada feed lida do banco. A function é publicada com --no-verify-jwt (o cron não
// manda JWT); a prova é POST sem header nenhum → 401, em todos os modos.
//
// ─── Feed salvo e saídas (plano 2026-10-10-opura-market-pendencias, item 1) ──
// Importar um feed SALVO grava `feed_id` nos anúncios e marca como saída
// (listing_status 'inactive' + removed_at) o anúncio daquele feed que não veio no
// XML. É a medida de demanda dos indicadores do bairro. Anúncio que volta é
// reativado. Ver `anunciosQueSairam` em logica.ts.
//
// ─── Geocodificação ─────────────────────────────────────────────────────────
// Photon (OpenStreetMap): 1 requisição por segundo, User-Agent identificado,
// cache por consulta. Orçamento de ~100 s por chamada: o que não couber fica
// pendente (geo_precision NULL) e o modo 'localizar' completa depois. Erro do
// geocodificador também é "pendente", não "não encontrado"; o motivo volta em
// `falhaGeocodificacao`. O Nominatim público foi descartado: responde HTTP 403
// a chamadas vindas da Supabase.

// @ts-ignore
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
// @ts-ignore
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { exigirMembro, respostaDeErro, chamadaDeCron } from '../_shared/auth.ts';
import {
  normalizarNome,
  casarBairro,
  bairroDoEndereco,
  enderecoEhSoBairro,
  lerFeedVrsync,
  consultasDeEndereco,
  primeiraLocalizacao,
  urlDeFeedPermitida,
  anunciosQueSairam,
  charsetDaResposta,
  mesmaUrl,
  inicioDoDiaUtc,
  TIPOS_DE_FONTE,
  partesDoEndereco,
  precisaoMelhor,
  cepValido,
  ruaDoCep,
  consultasComCep,
  urlDeLeitura,
  lerAnuncioDaPagina,
  lerAnuncioDosPedacos,
  pedacosDoPacote,
  ehPaginaDeBusca,
  lerAnunciosDaLista,
  situacaoNoLote,
  tipoEAreasDaFonte,
  chaveDeRepeticao,
  normalizarPadrao,
  nomeDoSite,
  MAX_ITENS_DO_LOTE,
  lerAnuncioConexao381,
  anuncioEmBranco,
  anuncioConferido,
  bairroNoTexto,
  camposFaltando,
  lerListaConexao381,
  juntarDetalheConexao381,
  maxDetalhesDaFonte,
  urlDaListaConexao381,
  urlDoDetalheConexao381,
  fonteEhConexao381,
  fonteTemColetaDiaria,
  textoInformado,
  pontoDoBairro,
  lotesDeLinks,
  rotasDeAnunciosArbo,
  anunciosDoMapaArbo,
  robotsPermite,
  escolherDetalhesArbo,
  novoLidoAte,
  relidosQueContinuam,
  lidoAteDaLeitura,
  VERSAO_DA_LEITURA,
  dadosPublicadosDaFonte,
  fonteEhSulMinas,
  mapasDoSiteSulMinas,
  cidadesDoMapaSulMinas,
  anunciosDoMapaSulMinas,
  lerAnuncioSulMinas,
  bairroDoTitulo,
  type ItemDoMapaArbo,
  type AnuncioDaPagina,
  type BairroConhecido,
  type ConsultaGeo,
  type Localizacao,
  type AnuncioLido,
  type FeedLido,
} from './logica.ts';

declare const Deno: { env: { get(key: string): string | undefined } };

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

// Photon (OpenStreetMap): o Nominatim público responde HTTP 403 a chamadas
// vindas da Supabase (medido em 07/10/2026). Ver o cabeçalho de logica.ts.
const PHOTON = 'https://photon.komoot.io/api/';
const AGENTE = 'OpuraMarketIntel/1.0 (OrcaCloud; contato@opura.com.br)';
const INTERVALO_MS = 1100;
const ORCAMENTO_MS = 100_000;
const MAX_LINHAS = 2000;
const MAX_FEED_BYTES = 20 * 1024 * 1024;
/** Página de anúncio: as do ZAP e da OLX têm ~1 MB; 5 MB cobre com folga. */
const MAX_PAGINA_BYTES = 5 * 1024 * 1024;
const LOTE = 200;

type Resultado = Localizacao | 'fonte' | null | 'adiado';

/** Bairro cadastrado na praça, com o ponto marcado no cadastro (pode faltar). */
interface BairroComPonto extends BairroConhecido { centroid_lat?: number | null; centroid_lng?: number | null }

/** O que se sabe do endereço de um anúncio na hora de localizar. */
interface EnderecoDoAnuncio { rua?: string | null; numero?: string | null; bairro?: string | null; cep?: string | null; soBairro?: boolean }

function criarGeocodificador(praca: { name: string; state: string }, inicio = Date.now(), bairros: BairroComPonto[] = []) {
  const cidade = praca.name;
  let ultima = 0;
  let ultimaFalha: string | null = null;
  // Disjuntor: a primeira falha de rede ou HTTP desliga o geocodificador pelo
  // resto da chamada. Em 12/12/2026 o Photon recusou/deixou sem resposta as
  // chamadas da Supabase, e cada anúncio esperava até 15 s: a rodada da fonte
  // Arbo passava de 2 minutos sem localizar nada. O que fica 'adiado' é
  // completado depois por "Localizar anúncios sem coordenada".
  let fora = false;
  const cache = new Map<string, Localizacao | null>();

  const tentar = async (consulta: ConsultaGeo): Promise<Localizacao | null | 'adiado'> => {
    if (cache.has(consulta.q)) return cache.get(consulta.q) ?? null;
    if (fora || Date.now() - inicio > ORCAMENTO_MS) return 'adiado';
    const espera = ultima + INTERVALO_MS - Date.now();
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    ultima = Date.now();
    try {
      // limit=3: o 1º resultado às vezes é de outra cidade e o 2º é o certo.
      const url = `${PHOTON}?limit=3&q=${encodeURIComponent(consulta.q)}`;
      const r = await fetch(url, {
        headers: { 'User-Agent': AGENTE, Accept: 'application/json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) {
        ultimaFalha = `Geocodificador respondeu HTTP ${r.status}`;
        fora = true;
        return 'adiado';
      }
      const dados = await r.json();
      const loc = primeiraLocalizacao(Array.isArray(dados?.features) ? dados.features : null, consulta, cidade);
      cache.set(consulta.q, loc);
      return loc;
    } catch (e) {
      ultimaFalha = `Geocodificador inacessível: ${e instanceof Error ? e.message : String(e)}`;
      fora = true;
      return 'adiado';
    }
  };

  /** Percorre as tentativas até a primeira que localiza. Falha de rede = adiado, não "não encontrado". */
  const localizar = async (consultas: ConsultaGeo[]): Promise<Localizacao | null | 'adiado'> => {
    for (const c of consultas) {
      const r = await tentar(c);
      if (r === 'adiado') return 'adiado';
      if (r) return r;
    }
    return null;
  };

  // CEP (item 2): ViaCEP e, se ele não responder, BrasilAPI. O CEP só dá o NOME
  // da rua para a busca; nunca vira coordenada sozinho.
  const cacheCep = new Map<string, Record<string, unknown> | null>();
  const usoCep = { consultados: 0, viacep: 0, brasilapi: 0, semResposta: 0 };
  const buscarCep = async (cep: string): Promise<Record<string, unknown> | null> => {
    if (cacheCep.has(cep)) return cacheCep.get(cep) ?? null;
    usoCep.consultados++;
    const fontes: [keyof typeof usoCep, string][] = [
      ['viacep', `https://viacep.com.br/ws/${cep}/json/`],
      ['brasilapi', `https://brasilapi.com.br/api/cep/v1/${cep}`],
    ];
    for (const [nome, url] of fontes) {
      try {
        const r = await fetch(url, { headers: { 'User-Agent': AGENTE, Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) });
        if (r.status === 404 || r.status === 400) { usoCep[nome]++; cacheCep.set(cep, null); return null; }
        if (!r.ok) continue;
        const dados = await r.json();
        usoCep[nome]++;
        cacheCep.set(cep, dados);
        return dados;
      } catch {
        // tenta a próxima fonte
      }
    }
    usoCep.semResposta++;
    cacheCep.set(cep, null);
    return null;
  };

  /**
   * Localiza um anúncio: rua do anúncio, rua do CEP, bairro. O ponto do bairro
   * CADASTRADO (precisão 'bairro'; só pelo nome: vínculo de bairro sem nome de
   * origem pode ser resto do antigo "Centro" coringa) entra:
   * - direto, sem geocodificador, quando o anúncio só tem o bairro (sem rua nem
   *   CEP): o geocodificador também só daria um ponto de bairro, e o do cadastro
   *   foi marcado por gente;
   * - se o geocodificador não achar nada, ou estiver fora do ar (antes de
   *   12/12/2026, fora do ar deixava o anúncio pendente mesmo com o ponto à mão).
   */
  const anuncio = async (a: EnderecoDoAnuncio): Promise<Localizacao | null | 'adiado'> => {
    const doCadastro = pontoDoBairro(a.bairro, bairros);
    const temRuaOuCep = !a.soBairro && (!!textoInformado(a.rua) || !!cepValido(a.cep));
    if (doCadastro && !temRuaOuCep) return doCadastro;
    const cep = a.soBairro ? null : cepValido(a.cep);
    const infoCep = cep ? ruaDoCep(await buscarCep(cep), cidade) : null;
    const consultas = a.soBairro
      ? consultasDeEndereco({ bairro: a.bairro, cidade, uf: praca.state })
      : consultasComCep({ rua: a.rua, numero: a.numero, bairro: a.bairro, cidade, uf: praca.state, cep: infoCep });
    const loc = await localizar(consultas);
    if (loc !== null && loc !== 'adiado') return loc;
    return doCadastro ?? loc;
  };

  return { localizar, anuncio, falha: () => ultimaFalha, usoCep: () => ({ ...usoCep }) };
}

/** Colunas de localização a partir do resultado. 'adiado' = pendente (precisão NULL). */
function colunasDeLocalizacao(r: Resultado, latFonte?: number | null, lngFonte?: number | null) {
  if (r === 'fonte' && latFonte != null && lngFonte != null) {
    return { latitude: latFonte, longitude: lngFonte, geom: `SRID=4326;POINT(${lngFonte} ${latFonte})`, geo_precision: 'fonte' };
  }
  if (r && typeof r === 'object') {
    return { latitude: r.lat, longitude: r.lng, geom: `SRID=4326;POINT(${r.lng} ${r.lat})`, geo_precision: r.precisao };
  }
  return { latitude: null, longitude: null, geom: null, geo_precision: r === 'adiado' ? null : 'nao_encontrado' };
}

const inteiro = (v: unknown, padrao = 0) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : padrao;
};
const textoOuNulo = (v: unknown) => {
  const t = v == null ? '' : String(v).trim();
  return t === '' ? null : t;
};

/**
 * Todas as linhas de uma consulta, de 1000 em 1000: o PostgREST corta em 1000
 * sem erro. A consulta precisa de ordem estável (`.order('id')`).
 */
// deno-lint-ignore no-explicit-any
async function lerTudo<T>(consulta: () => any, oQue: string): Promise<T[]> {
  const todas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await consulta().range(de, de + 999);
    if (error) throw new Error(`Falha ao ler ${oQue}: ${error.message}`);
    todas.push(...(data ?? []));
    if (!data || data.length < 1000) return todas;
  }
}

const COLUNAS_DE_REPETICAO =
  'organization_id, source, source_url, source_code, property_type, price, area_private, area_total, address, description, bedrooms, suites, bathrooms, parking_spaces';

/** Chave de repetição (`chaveDeRepeticao`) de uma linha do banco ou de um registro a gravar. */
const chaveDaLinha = (r: Record<string, unknown>) => chaveDeRepeticao({
  organizationId: r.organization_id as string | null, source: r.source as string | null,
  sourceUrl: r.source_url as string | null, sourceCode: (r.source_code as string | null) ?? null,
  propertyType: r.property_type as string | null, price: r.price as number | null,
  areaPrivate: r.area_private as number | null, areaTotal: r.area_total as number | null,
  address: r.address as string | null, description: r.description as string | null,
  bedrooms: r.bedrooms as number | null, suites: r.suites as number | null,
  bathrooms: r.bathrooms as number | null, parkingSpaces: r.parking_spaces as number | null,
});

// deno-lint-ignore no-explicit-any
async function gravar(admin: any, registros: Record<string, unknown>[]) {
  let gravados = 0;
  let duplicados = 0;
  for (let i = 0; i < registros.length; i += LOTE) {
    const { data, error } = await admin
      .from('opura_market_listings')
      .insert(registros.slice(i, i + LOTE))
      .select('id, parent_listing_id');
    if (error) throw new Error(`Falha ao gravar anúncios: ${error.message}`);
    gravados += data?.length ?? 0;
    duplicados += (data ?? []).filter((d: { parent_listing_id: string | null }) => d.parent_listing_id).length;
  }
  return { novos: gravados - duplicados, duplicados };
}

function contarLocalizacao(registros: Record<string, unknown>[]) {
  return {
    semLocalizacao: registros.filter((r) => r.geo_precision === 'nao_encontrado').length,
    pendentes: registros.filter((r) => r.geom == null && r.geo_precision == null).length,
  };
}

/**
 * Busca um endereço público (feed, API, página de anúncio): https e host público
 * em cada salto de redirecionamento, tempo máximo e CORTE DE BYTES NO FLUXO — até
 * 10/10/2026 o corpo inteiro era lido antes de conferir o tamanho. O texto é
 * decodificado pela codificação da resposta (ImobiBrasil serve ISO-8859-1).
 */
async function buscarUrlPublica(url: URL, o: { accept: string; maxBytes: number; timeoutMs: number; rotulo: string }): Promise<string> {
  let atual = url;
  for (let salto = 0; salto < 4; salto++) {
    const r = await fetch(atual.toString(), {
      redirect: 'manual',
      headers: { 'User-Agent': AGENTE, Accept: o.accept },
      signal: AbortSignal.timeout(o.timeoutMs),
    });
    if (r.status >= 300 && r.status < 400) {
      const destino = r.headers.get('location');
      if (!destino) throw new Error(`${o.rotulo} respondeu HTTP ${r.status} sem destino.`);
      // O redirecionamento passa pela mesma checagem: senão um endereço público
      // poderia mandar a function buscar um endereço interno.
      const v = urlDeFeedPermitida(new URL(destino, atual).toString());
      if (!v.ok) throw new Error(`${o.rotulo} redireciona para um endereço não permitido: ${v.motivo}`);
      atual = v.url;
      continue;
    }
    if (!r.ok) throw new Error(`${o.rotulo} respondeu HTTP ${r.status}.`);
    const limiteMb = Math.round(o.maxBytes / 1048576);
    if (Number(r.headers.get('content-length') ?? 0) > o.maxBytes) throw new Error(`${o.rotulo} passa de ${limiteMb} MB.`);
    const leitor = r.body?.getReader();
    if (!leitor) return await r.text();
    const partes: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > o.maxBytes) {
        await leitor.cancel();
        throw new Error(`${o.rotulo} passa de ${limiteMb} MB.`);
      }
      partes.push(value);
    }
    const bytes = new Uint8Array(total);
    let pos = 0;
    for (const p of partes) { bytes.set(p, pos); pos += p.byteLength; }
    const inicio = new TextDecoder('latin1').decode(bytes.subarray(0, 2048));
    const charset = charsetDaResposta(r.headers.get('content-type'), inicio);
    try {
      return new TextDecoder(charset).decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
  throw new Error(`${o.rotulo} redirecionou vezes demais.`);
}

const baixarFeed = (url: URL) =>
  buscarUrlPublica(url, { accept: 'application/xml, text/xml, */*', maxBytes: MAX_FEED_BYTES, timeoutMs: 30_000, rotulo: 'O feed' });

// deno-lint-ignore no-explicit-any
type Admin = any;
interface Cidade { id: string; name: string; state: string }

/**
 * Grava os anúncios de um feed já lido para a organização na cidade. Com
 * `feedId` (feed SALVO), grava o vínculo, reativa quem voltou e marca como
 * saída quem sumiu do XML — a medida de demanda do item 3.
 */
async function gravarFeed(admin: Admin, p: {
  organizationId: string;
  cidade: Cidade;
  bairros: BairroComPonto[];
  geo: ReturnType<typeof criarGeocodificador>;
  lido: FeedLido;
  origem: string;
  feedId: string | null;
  agora: string;
  /**
   * Anúncio colado e CONFERIDO na tela (Fase B do plano de fontes): ao colar de
   * novo, o que o usuário corrigiu (área, quartos, bairro, tipo) também é
   * gravado — não só preço. Endereço e posição ficam como estão.
   */
  atualizarCadastro?: boolean;
  /**
   * A fonte é a referência de tipo e áreas (Conexão 381, API): o anúncio já
   * gravado tem tipo e áreas corrigidos a cada leitura. Bairro, descrição e
   * posição, que o usuário completa à mão, não mudam.
   */
  atualizarTipoEAreas?: boolean;
  /**
   * Links que estão na fonte mas não foram relidos nesta rodada (site Arbo: o
   * mapa do site diz que o anúncio continua lá, e só o que mudou é relido).
   * Ganham `last_seen_at` e voltam a ativo, sem mexer no preço, e contam como
   * presentes para as saídas.
   */
  presentes?: string[];
}) {
  const { organizationId, cidade, bairros, geo, lido, origem, feedId, agora } = p;
  const vinculo = feedId ? { feed_id: feedId } : {};
  const base = { city_id: cidade.id, organization_id: organizationId, listing_status: 'active', captured_at: agora, last_seen_at: agora, ...vinculo };

  const ignorados: Record<string, number> = { ...lido.ignorados };
  const daCidade: AnuncioLido[] = [];
  for (const a of lido.anuncios) {
    if (!a.cidade) { ignorados['cidade não informada'] = (ignorados['cidade não informada'] ?? 0) + 1; continue; }
    if (normalizarNome(a.cidade) !== normalizarNome(cidade.name)) { ignorados['outra cidade'] = (ignorados['outra cidade'] ?? 0) + 1; continue; }
    daCidade.push(a);
  }

  // Reimportar o mesmo feed não duplica: o anúncio é reconhecido pela URL
  // dentro da organização e só tem preço e data de "visto" atualizados.
  const urls = daCidade.map((a) => a.url).filter((u): u is string => !!u);
  const existentes = new Map<string, { id: string; status: string | null }>();
  for (const lote of lotesDeLinks(urls)) {
    const { data, error } = await admin
      .from('opura_market_listings').select('id, source_url, listing_status')
      .eq('organization_id', organizationId).eq('city_id', cidade.id)
      .in('source_url', lote);
    if (error) throw new Error(`Falha ao buscar anúncios já importados: ${error.message}`);
    for (const r of data ?? []) existentes.set(r.source_url, { id: r.id, status: r.listing_status });
  }

  let atualizados = 0;
  let reativados = 0;
  const registros: Record<string, unknown>[] = [];
  for (const a of daCidade) {
    const existente = a.url ? existentes.get(a.url) : undefined;
    if (existente) {
      const cadastro = p.atualizarCadastro
        ? {
          property_type: a.tipo, area_private: a.area, area_total: a.areaTotal ?? a.area,
          bedrooms: a.quartos, suites: a.suites, bathrooms: a.banheiros, parking_spaces: a.vagas,
          neighborhood_id: casarBairro(a.bairro, bairros), neighborhood_name_raw: a.bairro,
          description: [a.titulo, a.descricao].filter(Boolean).join('\n\n') || null,
        }
        : p.atualizarTipoEAreas ? tipoEAreasDaFonte(a) : {};
      const { error } = await admin.from('opura_market_listings')
        .update({
          price: a.preco, condo_fee: a.condominio, iptu: a.iptu, preco_oculto_na_fonte: a.precoOcultoNaFonte === true,
          last_seen_at: agora, listing_status: 'active', removed_at: null, ...vinculo, ...cadastro, ...dadosPublicadosDaFonte(a),
        })
        .eq('id', existente.id).eq('organization_id', organizationId);
      if (error) throw new Error(`Falha ao atualizar anúncio já importado: ${error.message}`);
      if (existente.status !== 'active') reativados++; else atualizados++;
      continue;
    }
    let loc: Resultado;
    if (a.lat != null && a.lng != null) {
      loc = 'fonte';
    } else {
      loc = await geo.anuncio({ rua: a.rua, numero: a.numero, bairro: a.bairro, cep: a.cep });
    }
    const ruaComNumero = a.rua ? [a.rua, a.numero].filter(Boolean).join(', ') : null;
    registros.push({
      ...base,
      neighborhood_id: casarBairro(a.bairro, bairros),
      neighborhood_name_raw: a.bairro,
      ...dadosPublicadosDaFonte(a),
      source: origem,
      source_url: a.url,
      property_type: a.tipo,
      address: [ruaComNumero, a.bairro].filter(Boolean).join(', ') || null,
      zip_code: a.cep,
      area_private: a.area,
      area_total: a.areaTotal ?? a.area,
      bedrooms: a.quartos,
      suites: a.suites,
      bathrooms: a.banheiros,
      parking_spaces: a.vagas,
      price: a.preco,
      preco_oculto_na_fonte: a.precoOcultoNaFonte === true,
      condo_fee: a.condominio,
      iptu: a.iptu,
      description: [a.titulo, a.descricao].filter(Boolean).join('\n\n') || null,
      construction_standard: null,
      ...colunasDeLocalizacao(loc, a.lat, a.lng),
    });
  }
  const gravacao = await gravar(admin, registros);

  const presentes = [...new Set(p.presentes ?? [])];
  let mantidos = 0;
  for (const lote of lotesDeLinks(presentes)) {
    const { data, error } = await admin.from('opura_market_listings')
      .update({ last_seen_at: agora, listing_status: 'active', removed_at: null, ...vinculo })
      .eq('organization_id', organizationId).eq('city_id', cidade.id)
      .in('source_url', lote)
      .select('id');
    if (error) throw new Error(`Falha ao atualizar anúncios que continuam na fonte: ${error.message}`);
    mantidos += data?.length ?? 0;
  }

  // Saídas: só para feed salvo, e nunca com um feed que veio sem a cidade.
  let saidas = 0;
  let saidasIgnoradas: string | null = null;
  if (feedId) {
    // Paginado: um feed com mais de 1000 ativos perdia o resto em silêncio, e o
    // que ficava de fora nunca era marcado como saído do ar.
    const ativos = await lerTudo<{ id: string; source_url: string | null }>(() => admin
      .from('opura_market_listings').select('id, source_url')
      .eq('organization_id', organizationId).eq('city_id', cidade.id)
      .eq('feed_id', feedId).eq('listing_status', 'active')
      .order('id'), 'os anúncios do feed');
    const r = anunciosQueSairam(
      ativos.map((x: { id: string; source_url: string | null }) => ({ id: x.id, url: x.source_url })),
      [...daCidade.map((a) => a.url), ...presentes],
    );
    saidasIgnoradas = r.ignorado;
    for (let i = 0; i < r.ids.length; i += LOTE) {
      const { error: e2 } = await admin.from('opura_market_listings')
        .update({ listing_status: 'inactive', removed_at: agora })
        .in('id', r.ids.slice(i, i + LOTE)).eq('organization_id', organizationId);
      if (e2) throw new Error(`Falha ao marcar saídas: ${e2.message}`);
    }
    saidas = r.ids.length;
  }

  return {
    ...gravacao, atualizados, reativados, mantidos, saidas, saidasIgnoradas,
    ...contarLocalizacao(registros), ignorados, lidos: lido.anuncios.length, falhaGeocodificacao: geo.falha(), cep: geo.usoCep(),
  };
}

/** Grava o resultado (ou o erro) da última execução de um feed salvo. */
async function registrarExecucao(admin: Admin, feedId: string, resultado: unknown, erro: string | null) {
  const agora = new Date().toISOString();
  await admin.from('opura_market_feeds')
    // Erro não apaga o resultado anterior: o conector do site Arbo guarda nele até
    // onde já leu, e perder isso faria as alterações do intervalo nunca serem
    // relidas (plano 2026-12-11-opura-market-site-arbo, D5). A tela mostra o erro.
    .update(erro
      ? { ultima_execucao: agora, ultimo_erro: erro, updated_at: agora }
      : { ultima_execucao: agora, ultimo_resultado: resultado ?? null, ultimo_erro: null, updated_at: agora })
    .eq('id', feedId);
}

/** Tempo da rodada que pode ir para detalhes da Conexão 381; o resto fica para localizar e gravar. */
const TEMPO_PARA_DETALHES_MS = 55_000;

/**
 * Conector da API da Conexão 381 (Fase D do plano de fontes). Lista TODAS as
 * páginas da cidade (sem a lista inteira não dá para marcar saídas) e busca o
 * detalhe só dos anúncios novos, até `max_detalhes` da fonte e dentro do tempo.
 * Novo que fica sem detalhe NÃO entra nesta rodada: entra na próxima, já com
 * endereço. Pausa de ~1 s entre requisições, User-Agent identificado.
 */
async function lerConexao381(admin: Admin, fonte: Fonte, cidade: Cidade, inicio: number) {
  if (!fonteEhConexao381(fonte.url)) throw new Error('A fonte da Conexão 381 precisa apontar para https://conexao381.com.br.');
  let ultima = 0;
  const buscarJson = async (url: string) => {
    const espera = ultima + INTERVALO_MS - Date.now();
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    ultima = Date.now();
    const texto = await buscarUrlPublica(new URL(url), { accept: 'application/json', maxBytes: MAX_PAGINA_BYTES, timeoutMs: 20_000, rotulo: 'A API da Conexão 381' });
    return JSON.parse(texto);
  };

  // Lista completa: uma página que falhe derruba a rodada (senão viraria "saída" em massa).
  const primeira = lerListaConexao381(await buscarJson(urlDaListaConexao381(cidade.name, 1)));
  const anuncios = [...primeira.anuncios];
  const ignorados: Record<string, number> = { ...primeira.ignorados };
  for (let p = 2; p <= Math.min(primeira.paginas, 50); p++) {
    const pagina = lerListaConexao381(await buscarJson(urlDaListaConexao381(cidade.name, p)));
    anuncios.push(...pagina.anuncios);
    for (const [k, n] of Object.entries(pagina.ignorados)) ignorados[k] = (ignorados[k] ?? 0) + n;
  }

  // Quem já está gravado nesta organização e praça não precisa de detalhe.
  const urls = anuncios.map((a) => a.url as string);
  const jaGravados = new Set<string>();
  for (const lote of lotesDeLinks(urls)) {
    const { data, error } = await admin.from('opura_market_listings').select('source_url')
      .eq('organization_id', fonte.organization_id).eq('city_id', cidade.id).in('source_url', lote);
    if (error) throw new Error(`Falha ao buscar anúncios já importados: ${error.message}`);
    for (const r of data ?? []) jaGravados.add(r.source_url);
  }

  const max = maxDetalhesDaFonte(fonte.config);
  const detalhes = { buscados: 0, semDetalhe: 0, adiados: 0, limite: max };
  const final: AnuncioLido[] = [];
  for (const a of anuncios) {
    // Já gravado não precisa de detalhe, salvo se a lista não disse o tipo ("Outro"):
    // o título do detalhe diz ("Residential / Farm Ranch" com "Chácara à venda…", 13/12/2026).
    if (jaGravados.has(a.url as string) && a.tipo !== 'Outro') { final.push(a); continue; }
    if (detalhes.buscados + detalhes.semDetalhe >= max || Date.now() - inicio > TEMPO_PARA_DETALHES_MS) { detalhes.adiados++; continue; }
    const codigo = (a.url as string).split('/').pop() as string;
    try {
      const d = lerAnuncioConexao381(await buscarJson(urlDoDetalheConexao381(codigo)), a.url as string);
      final.push(juntarDetalheConexao381(a, d.leitor === 'nenhum' ? null : d.anuncio));
      detalhes.buscados++;
    } catch {
      // Detalhe fora do ar: entra com o que a lista deu (bairro), como no feed.
      final.push(a);
      detalhes.semDetalhe++;
    }
  }
  return { lido: { anuncios: final, ignorados } as FeedLido, total: primeira.total, detalhes };
}

/**
 * O que um site lido pelo mapa do site guarda em `ultimo_resultado.<chave>` entre
 * rodadas: até que data já leu tudo, e os links PULADOS (sem preço de venda,
 * aluguel, outra cidade) com o `lastmod` de quando foram pulados — não são
 * relidos enquanto não mudarem. O site Arbo gravou os pulados como `semPreco`
 * até 12/12/2026; a leitura aceita os dois nomes.
 */
interface EstadoDoSite { lidoAte: string | null; pulados: Record<string, string | null>; leitura?: number; relidos?: Record<string, string | null> }

function estadoDoSite(resultado: Record<string, unknown> | null | undefined, chave: string): EstadoDoSite {
  const e = resultado?.[chave] as { lidoAte?: unknown; pulados?: unknown; semPreco?: unknown; leitura?: unknown; relidos?: unknown } | undefined;
  const lidoAte = lidoAteDaLeitura(
    typeof e?.lidoAte === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.lidoAte) ? e.lidoAte : null,
    typeof e?.leitura === 'number' ? e.leitura : null,
  );
  const p = e?.pulados ?? e?.semPreco;
  const pulados = p && typeof p === 'object' && !Array.isArray(p) ? p as Record<string, string | null> : {};
  // Releitura completa por versão nova ('0000-01-01'): os relidos da versão antiga não valem.
  const r = e?.relidos;
  const relidos = lidoAte !== '0000-01-01' && r && typeof r === 'object' && !Array.isArray(r) ? r as Record<string, string | null> : {};
  return { lidoAte, pulados, relidos };
}

type Buscar = (url: string, accept: string, rotulo: string) => Promise<string>;
const ACEITA_XML = 'application/xml,text/xml';
const ACEITA_HTML = 'text/html,application/xhtml+xml,*/*;q=0.8';

/**
 * Um site de imobiliária lido pelo mapa do site: como listar os anúncios (com o
 * `lastmod`) e como ler a página de um deles. `ler` devolve o anúncio, ou o
 * motivo de PULAR (não é anúncio de venda desta cidade), ou lança se a página
 * não trouxe os dados (conta como "sem detalhe" e é tentada de novo depois).
 */
interface SitePorMapa {
  /** Onde o estado fica em `ultimo_resultado`. */
  chave: string;
  /** Pausa entre requisições ao site. */
  intervaloMs: number;
  listar(buscar: Buscar, origem: string, cidade: Cidade): Promise<{ itens: ItemDoMapaArbo[]; ignorados: Record<string, number> }>;
  ler(html: string, url: string, cidade: Cidade, bairros: BairroConhecido[]): AnuncioLido | { pular: string };
}

/** Junta as listas de vários mapas: o mesmo link conta uma vez. */
function juntarListas(listas: { itens: ItemDoMapaArbo[]; ignorados: Record<string, number> }[]) {
  const porUrl = new Map<string, ItemDoMapaArbo>();
  const ignorados: Record<string, number> = {};
  for (const lista of listas) {
    for (const it of lista.itens) porUrl.set(it.url, it);
    for (const [k, n] of Object.entries(lista.ignorados)) ignorados[k] = (ignorados[k] ?? 0) + n;
  }
  return { itens: [...porUrl.values()], ignorados };
}

/** Site na plataforma Arbo (plano 2026-12-11-opura-market-site-arbo). */
const SITE_ARBO: SitePorMapa = {
  chave: 'siteArbo',
  intervaloMs: INTERVALO_MS,
  async listar(buscar, origem, cidade) {
    const rotas = rotasDeAnunciosArbo(await buscar(`${origem}/sitemap.xml`, ACEITA_XML, 'O mapa do site'), origem);
    if (rotas.length === 0) {
      throw new Error('O mapa do site (sitemap.xml) não tem a lista de anúncios da plataforma Arbo. Por enquanto este conector só lê sites Arbo.');
    }
    // Lista completa: uma lista que falhe derruba a rodada (senão viraria "saída" em massa).
    const listas = [];
    for (const rota of rotas.slice(0, 20)) {
      listas.push(anunciosDoMapaArbo(await buscar(rota, ACEITA_XML, 'A lista de anúncios do mapa do site'), origem, cidade.name, cidade.state));
    }
    return juntarListas(listas);
  },
  ler(html, url) {
    const pagina = lerAnuncioDaPagina(html, url);
    if (pagina.leitor !== 'arbo') throw new Error('a página não trouxe os dados do anúncio');
    if (!(pagina.anuncio.preco > 0)) return { pular: 'sem preço de venda' };
    return { ...pagina.anuncio, url };
  },
};

/**
 * Site da Imobiliária Sul Minas (12/12/2026). Só sob comando, por decisão do
 * usuário (FONTES_SO_SOB_COMANDO e CHECK no banco), uma página a cada 2 s,
 * User-Agent identificado.
 */
const SITE_SULMINAS: SitePorMapa = {
  chave: 'siteSulMinas',
  intervaloMs: 2000,
  async listar(buscar, origem, cidade) {
    const mapas = mapasDoSiteSulMinas(await buscar(`${origem}/sitemap_index.xml`, ACEITA_XML, 'O mapa do site'), origem);
    if (mapas.anuncios.length === 0) {
      throw new Error('O mapa do site (sitemap_index.xml) não tem a lista de anúncios (property-sitemap.xml). O site pode ter mudado.');
    }
    const cidades: string[] = [];
    for (const u of mapas.cidades.slice(0, 5)) {
      cidades.push(...cidadesDoMapaSulMinas(await buscar(u, ACEITA_XML, 'O mapa de cidades do site'), origem));
    }
    const listas = [];
    for (const u of mapas.anuncios.slice(0, 10)) {
      listas.push(anunciosDoMapaSulMinas(await buscar(u, ACEITA_XML, 'A lista de anúncios do mapa do site'), origem, cidade.name, cidades));
    }
    return juntarListas(listas);
  },
  ler(html, url, cidade, bairros) {
    const { lido, finalidade } = lerAnuncioSulMinas(html, url);
    if (lido.leitor === 'nenhum') throw new Error('a página não trouxe os dados do anúncio');
    if (finalidade === 'locacao') return { pular: 'só aluguel' };
    const a = lido.anuncio;
    if (!a.cidade) return { pular: 'cidade não informada' };
    if (normalizarNome(a.cidade) !== normalizarNome(cidade.name)) return { pular: 'outra cidade' };
    if (!(a.preco > 0)) return { pular: 'sem preço de venda' };
    // O site não publica bairro: só o que o título dá como lugar ("no Centro").
    const bairro = a.bairro ?? bairroDoTitulo(a.titulo, bairros, cidade.name)?.name ?? null;
    return { ...a, bairro, url };
  },
};

/**
 * Conector de site de imobiliária lido pelo mapa do site (Arbo, Sul Minas). Lê o
 * robots.txt (recusa se barrar `/imovel/`), a lista COMPLETA de anúncios pelo
 * mapa (sem ela não há saídas) e a página só do que precisa: novo, ou alterado
 * desde a última leitura (`escolherDetalhesArbo`). Até `max_detalhes` páginas e
 * ~55 s; pausa `site.intervaloMs` entre requisições, User-Agent identificado.
 * Novo que fica sem página entra na próxima.
 */
async function lerSitePorMapa(admin: Admin, fonte: Fonte, cidade: Cidade, bairros: BairroConhecido[], inicio: number, site: SitePorMapa) {
  const origem = new URL(fonte.url).origin;
  let ultima = 0;
  const buscar: Buscar = async (url, accept, rotulo) => {
    const espera = ultima + site.intervaloMs - Date.now();
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    ultima = Date.now();
    return await buscarUrlPublica(new URL(url), { accept, maxBytes: MAX_PAGINA_BYTES, timeoutMs: 20_000, rotulo });
  };

  // robots.txt ausente (404/410) = sem restrição; qualquer outra falha derruba a rodada.
  let robots = '';
  try {
    robots = await buscar(`${origem}/robots.txt`, 'text/plain', 'O robots.txt do site');
  } catch (e) {
    if (!/HTTP (404|410)\b/.test(e instanceof Error ? e.message : String(e))) throw e;
  }
  if (!robotsPermite(robots, AGENTE, '/imovel/')) {
    throw new Error('O robots.txt do site não permite que robôs leiam os anúncios (/imovel/). A fonte não é lida.');
  }

  const { itens, ignorados } = await site.listar(buscar, origem, cidade);

  // Quem já está gravado nesta organização e praça.
  const jaGravados = new Set<string>();
  for (const lote of lotesDeLinks(itens.map((x) => x.url))) {
    const { data, error } = await admin.from('opura_market_listings').select('source_url')
      .eq('organization_id', fonte.organization_id).eq('city_id', cidade.id).in('source_url', lote);
    if (error) throw new Error(`Falha ao buscar anúncios já importados: ${error.message}`);
    for (const r of data ?? []) jaGravados.add(r.source_url);
  }

  const anterior = estadoDoSite(fonte.ultimo_resultado, site.chave);
  const escolha = escolherDetalhesArbo(itens, { jaGravados, lidoAte: anterior.lidoAte, pulados: anterior.pulados, relidos: anterior.relidos });
  const relidos: Record<string, string | null> = { ...(anterior.relidos ?? {}) };
  const presentes = [...escolha.presentes];
  const pulados: Record<string, string | null> = { ...escolha.puladosMantidos };
  const nMantidos = Object.keys(pulados).length;
  if (nMantidos) ignorados['pulado antes, sem mudança'] = (ignorados['pulado antes, sem mudança'] ?? 0) + nMantidos;
  const naoLidos: ItemDoMapaArbo[] = [];
  const max = maxDetalhesDaFonte(fonte.config);
  const detalhes = { buscados: 0, semDetalhe: 0, adiados: 0, limite: max };
  const final: AnuncioLido[] = [];
  for (const it of escolha.fila) {
    if (detalhes.buscados + detalhes.semDetalhe >= max || Date.now() - inicio > TEMPO_PARA_DETALHES_MS) {
      detalhes.adiados++;
      if (!it.novo) { presentes.push(it.url); naoLidos.push(it); }
      continue;
    }
    try {
      const r = site.ler(await buscar(it.url, ACEITA_HTML, 'A página do anúncio'), it.url, cidade, bairros);
      detalhes.buscados++;
      if (!it.novo) relidos[it.url] = it.lastmod;
      if ('pular' in r) {
        pulados[it.url] = it.lastmod;
        ignorados[r.pular] = (ignorados[r.pular] ?? 0) + 1;
        if (!it.novo) presentes.push(it.url);
        continue;
      }
      final.push(r);
    } catch {
      detalhes.semDetalhe++;
      if (!it.novo) { presentes.push(it.url); naoLidos.push(it); }
    }
  }

  const hoje = new Date().toISOString().slice(0, 10);
  const lidoAte = novoLidoAte(anterior.lidoAte, naoLidos, hoje);
  const estado: EstadoDoSite = { lidoAte, pulados, leitura: VERSAO_DA_LEITURA, relidos: relidosQueContinuam(relidos, lidoAte) };
  return { lido: { anuncios: final, ignorados } as FeedLido, presentes, total: itens.length, detalhes, estado };
}

/** Uma fonte salva, como vem de opura_market_feeds. */
interface Fonte {
  id: string; organization_id: string; city_id: string; url: string; tipo: string; config: Record<string, unknown> | null;
  /** O resultado da última rodada boa: o conector do site Arbo guarda nele até onde já leu (`siteArbo`). */
  ultimo_resultado?: Record<string, unknown> | null;
}

/**
 * Lê uma fonte salva pelo conector do tipo dela e grava como varredura completa
 * (com `feedId`: gera saídas e reativações). Plano 2026-10-10-opura-market-fontes.
 */
async function executarFonte(admin: Admin, fonte: Fonte, inicio: number) {
  try {
    const { data: cidade } = await admin.from('opura_market_cities').select('id, name, state').eq('id', fonte.city_id).maybeSingle();
    if (!cidade) throw new Error('A cidade da fonte não existe mais.');
    const v = urlDeFeedPermitida(fonte.url);
    if (!v.ok) throw new Error(v.motivo);
    const { data: bairrosDb } = await admin.from('opura_market_neighborhoods').select('id, name, centroid_lat, centroid_lng').eq('city_id', cidade.id);
    let lido: FeedLido;
    let origem: string;
    let extra: Record<string, unknown> = {};
    let presentes: string[] | undefined;
    if (fonte.tipo === 'vrsync') {
      lido = lerFeedVrsync(await baixarFeed(v.url));
      origem = `Feed ${v.url.hostname}`;
    } else if (fonte.tipo === 'api_conexao381') {
      const r = await lerConexao381(admin, fonte, cidade, inicio);
      lido = r.lido;
      // O mesmo nome do "Colar link": o anúncio colado antes é reconhecido pelo link e passa a ser da fonte.
      origem = 'Conexão 381';
      extra = { detalhes: r.detalhes, totalNaFonte: r.total };
    } else if (fonte.tipo === 'site_arbo' || fonte.tipo === 'site_sulminas') {
      if (fonte.tipo === 'site_sulminas' && !fonteEhSulMinas(fonte.url)) {
        throw new Error('A fonte da Imobiliária Sul Minas precisa apontar para https://imobiliariasulminas.com.br.');
      }
      const site = fonte.tipo === 'site_arbo' ? SITE_ARBO : SITE_SULMINAS;
      const r = await lerSitePorMapa(admin, fonte, cidade, bairrosDb ?? [], inicio, site);
      lido = r.lido;
      presentes = r.presentes;
      origem = `Site ${v.url.hostname.replace(/^www\./, '')}`.slice(0, 60);
      extra = { detalhes: r.detalhes, totalNaFonte: r.total, [site.chave]: r.estado };
    } else {
      const rotulo = (TIPOS_DE_FONTE as Record<string, string>)[fonte.tipo] ?? fonte.tipo;
      throw new Error(`O conector "${rotulo}" ainda não está disponível.`);
    }
    const resultado = {
      ...(await gravarFeed(admin, {
        organizationId: fonte.organization_id, cidade, bairros: bairrosDb ?? [],
        geo: criarGeocodificador(cidade, inicio, bairrosDb ?? []), lido, origem,
        feedId: fonte.id, agora: new Date().toISOString(), presentes,
        atualizarTipoEAreas: fonte.tipo === 'api_conexao381',
      })),
      ...extra,
    };
    await registrarExecucao(admin, fonte.id, resultado, null);
    return { ok: true as const, resultado };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await registrarExecucao(admin, fonte.id, null, msg);
    return { ok: false as const, erro: msg };
  }
}

/**
 * Modo 'agendado': o cron roda 4 vezes de manhã; cada chamada pega as fontes
 * ativas que ainda não rodaram HOJE (as mais antigas primeiro), dentro de um
 * orçamento de tempo só. O que não couber fica para a próxima janela.
 */
async function rodarAgendado(admin: Admin) {
  const inicio = Date.now();
  const hoje = inicioDoDiaUtc(new Date());
  const { data: fontes, error } = await admin
    .from('opura_market_feeds').select('id, organization_id, city_id, url, tipo, config, ultimo_resultado')
    .eq('ativo', true)
    .or(`ultima_execucao.is.null,ultima_execucao.lt.${hoje}`)
    .order('ultima_execucao', { ascending: true, nullsFirst: true }).limit(50);
  if (error) throw new Error(`Falha ao listar fontes: ${error.message}`);

  const relatorio: { fonte: string; tipo: string; ok: boolean; detalhe: string }[] = [];
  for (const fonte of (fontes ?? []) as Fonte[]) {
    // Conexão 381: só sob comando, nunca pelo cron (o banco também trava `ativo`).
    if (!fonteTemColetaDiaria(fonte.tipo)) {
      relatorio.push({ fonte: fonte.id, tipo: fonte.tipo, ok: false, detalhe: 'fonte só sob comando: o cron não lê' });
      continue;
    }
    if (Date.now() - inicio > ORCAMENTO_MS) {
      relatorio.push({ fonte: fonte.id, tipo: fonte.tipo, ok: false, detalhe: 'fica para a próxima janela (tempo esgotado)' });
      continue;
    }
    const r = await executarFonte(admin, fonte, inicio);
    relatorio.push(r.ok
      ? { fonte: fonte.id, tipo: fonte.tipo, ok: true, detalhe: `novos ${r.resultado.novos}, saídas ${r.resultado.saidas}` }
      : { fonte: fonte.id, tipo: fonte.tipo, ok: false, detalhe: r.erro });
  }
  return { fontes: (fontes ?? []).length, relatorio };
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  // Publicada com --no-verify-jwt (o cron não manda JWT): sem Authorization é
  // 401 já aqui, em qualquer modo e com qualquer corpo.
  if (!req.headers.get('Authorization')) return json({ error: 'Não autorizado.' }, 401);

  // deno-lint-ignore no-explicit-any
  let corpo: any;
  try {
    corpo = await req.json();
  } catch {
    return json({ error: 'Corpo inválido: esperava JSON.' }, 400);
  }

  // Cron: único modo sem JWT de usuário. Sem o CRON_SECRET, 401 — antes de
  // qualquer leitura.
  if (corpo?.modo === 'agendado') {
    if (!chamadaDeCron(req)) return json({ error: 'Não autorizado.' }, 401);
    const adminCron = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    try {
      return json(await rodarAgendado(adminCron));
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : String(e) }, 500);
    }
  }

  const organizationId: string | undefined = corpo?.organizationId;
  const vinculo = await exigirMembro(req, organizationId);
  if (!vinculo.ok) return respostaDeErro(vinculo, corsHeaders);

  const modo = corpo?.modo;
  const MODOS = ['planilha', 'feed', 'localizar', 'relocalizar', 'importar-fonte', 'ler-anuncio', 'gravar-anuncio', 'ler-lote', 'gravar-lote'];
  if (!MODOS.includes(modo)) return json({ error: `modo deve ser um de: ${MODOS.join(', ')}.` }, 400);

  const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // "Importar agora": a fonte tem de ser da organização validada acima.
  if (modo === 'importar-fonte') {
    const { data: fonte } = await admin.from('opura_market_feeds')
      .select('id, organization_id, city_id, url, tipo, config, ultimo_resultado')
      .eq('id', corpo?.fonteId ?? '').eq('organization_id', organizationId).maybeSingle();
    if (!fonte) return json({ error: 'Fonte não encontrada nesta organização.' }, 404);
    const r = await executarFonte(admin, fonte as Fonte, Date.now());
    return r.ok ? json(r.resultado) : json({ error: r.erro }, 502);
  }

  const { data: cidade } = await admin
    .from('opura_market_cities').select('id, name, state').eq('id', corpo?.cityId ?? '').maybeSingle();
  if (!cidade) return json({ error: 'Cidade não encontrada.' }, 400);

  const { data: bairrosDb } = await admin.from('opura_market_neighborhoods').select('id, name, centroid_lat, centroid_lng').eq('city_id', cidade.id);
  const bairros: BairroComPonto[] = bairrosDb ?? [];
  const geo = criarGeocodificador(cidade, Date.now(), bairros);
  const agora = new Date().toISOString();
  const base = { city_id: cidade.id, organization_id: organizationId, listing_status: 'active', captured_at: agora, last_seen_at: agora };

  try {
    // ── ler-anuncio: baixa a página do link colado e devolve o que achou ───
    // (plano 2026-10-10-opura-market-fontes, Fase B). Não grava nada. Site que
    // bloqueia a leitura (OLX e VivaReal respondem 403 desde 10/10/2026) não é
    // erro: volta o anúncio em branco com o motivo, e a tela abre a conferência
    // para preencher à mão.
    if (modo === 'ler-anuncio') {
      const v = urlDeFeedPermitida(String(corpo.url ?? ''), 'do anúncio');
      if (!v.ok) return json({ error: v.motivo }, 400);
      const colada = v.url.toString();
      const alvo = urlDeLeitura(colada);
      // Fase C: o favorito "Enviar ao ÒPURA" já leu a página NO NAVEGADOR (onde os
      // portais abrem) e manda os pedaços. Sem pacote, ou pacote sem anúncio
      // (ex.: a página da Conexão 381 é montada por JavaScript), o servidor busca.
      if (corpo.pacote != null && JSON.stringify(corpo.pacote).length > MAX_PAGINA_BYTES) {
        return json({ error: 'O pacote do navegador passa de 5 MB.' }, 413);
      }
      const pedacos = corpo.pacote != null ? pedacosDoPacote(corpo.pacote) : null;
      let lido: AnuncioDaPagina | null = pedacos ? lerAnuncioDosPedacos(pedacos, colada) : null;
      let falhaLeitura: string | null = null;
      if (!lido || lido.leitor === 'nenhum') {
        try {
          const texto = await buscarUrlPublica(new URL(alvo.url), {
            accept: alvo.formato === 'html' ? 'text/html,application/xhtml+xml,*/*;q=0.8' : 'application/json',
            maxBytes: MAX_PAGINA_BYTES, timeoutMs: 20_000, rotulo: 'A página do anúncio',
          });
          if (alvo.formato === 'json-conexao381') {
            lido = lerAnuncioConexao381(JSON.parse(texto), colada);
          } else if (fonteEhSulMinas(colada)) {
            // Sul Minas: área construída no `about` e locação no `businessFunction` (lerAnuncioSulMinas).
            const sm = lerAnuncioSulMinas(texto, colada);
            lido = sm.lido;
            if (sm.finalidade === 'locacao') lido.avisos.push('O anúncio é de locação, não de venda: o valor é aluguel.');
          } else {
            lido = lerAnuncioDaPagina(texto, colada);
          }
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          falhaLeitura = pedacos ? `A página aberta no navegador não trouxe os dados do anúncio, e o servidor também não conseguiu lê-la (${msg})` : msg;
          lido = lido ?? anuncioEmBranco(colada);
        }
      }
      // Sem campo bairro: um bairro CADASTRADO citado no título vira sugestão.
      if (!lido.anuncio.bairro) {
        const b = bairroNoTexto(lido.anuncio.titulo, bairros);
        if (b) {
          lido.anuncio.bairro = b.name;
          lido.avisos.push(`O bairro "${b.name}" foi deduzido do título do anúncio: confira.`);
          lido.faltando = camposFaltando(lido.anuncio);
        }
      }
      const { data: ja } = await admin.from('opura_market_listings').select('id, listing_status, price')
        .eq('organization_id', organizationId).eq('city_id', cidade.id).eq('source_url', lido.anuncio.url).limit(1);
      return json({
        ...lido,
        falhaLeitura,
        bairroCadastrado: !!casarBairro(lido.anuncio.bairro, bairros),
        jaGravado: ja?.[0] ? { status: ja[0].listing_status, preco: ja[0].price } : null,
      });
    }

    // ── gravar-anuncio: o anúncio conferido na tela ────────────────────────
    // Sem feedId: um anúncio avulso nunca gera saídas de uma fonte.
    if (modo === 'gravar-anuncio') {
      const c = anuncioConferido(corpo.anuncio);
      if (!c.ok) return json({ error: c.motivo }, 400);
      if (normalizarNome(c.anuncio.cidade) !== normalizarNome(cidade.name)) {
        return json({ error: `O anúncio é de ${c.anuncio.cidade}; a praça selecionada é ${cidade.name}.` }, 400);
      }
      const origem = (textoOuNulo(corpo.site) ?? new URL(c.anuncio.url).hostname).slice(0, 60);
      const resultado = await gravarFeed(admin, {
        organizationId: organizationId as string, cidade, bairros, geo, lido: { anuncios: [c.anuncio], ignorados: {} },
        origem, feedId: null, agora, atualizarCadastro: true,
      });
      return json(resultado);
    }

    // ── ler-lote: página de BUSCA enviada pelo favorito (Fase C2) ───────────
    // Lê os anúncios que a própria página já trouxe e marca, numa consulta só,
    // os que já estão na base. Não grava nada.
    if (modo === 'ler-lote') {
      const v = urlDeFeedPermitida(String(corpo.url ?? ''), 'da página');
      if (!v.ok) return json({ error: v.motivo }, 400);
      if (JSON.stringify(corpo.pacote ?? null).length > MAX_PAGINA_BYTES) return json({ error: 'O pacote do navegador passa de 5 MB.' }, 413);
      const pedacos = pedacosDoPacote(corpo.pacote);
      if (!pedacos || !ehPaginaDeBusca(pedacos)) return json({ error: 'A página enviada não tem uma lista de anúncios.' }, 400);
      const itens = lerAnunciosDaLista(pedacos, v.url.toString());
      const urls = itens.map((i) => i.anuncio.url as string);
      const jaNaBase = new Set<string>();
      for (const lote of lotesDeLinks(urls)) {
        const { data, error } = await admin.from('opura_market_listings').select('source_url')
          .eq('organization_id', organizationId).eq('city_id', cidade.id).in('source_url', lote);
        if (error) throw new Error(`Falha ao buscar anúncios já importados: ${error.message}`);
        for (const r of data ?? []) jaNaBase.add(r.source_url);
      }
      return json({
        site: itens[0]?.site ?? nomeDoSite(v.url.toString(), pedacos.ogSiteName),
        itens: itens.map((i) => {
          const ja = jaNaBase.has(i.anuncio.url as string);
          return { ...i, jaGravado: ja, bairroCadastrado: !!casarBairro(i.anuncio.bairro, bairros), situacao: situacaoNoLote(i.anuncio, ja, cidade.name) };
        }),
      });
    }

    // ── gravar-lote: os anúncios marcados na revisão do lote ───────────────
    // Cada um passa de novo por `anuncioConferido` (o corpo não é confiável) e
    // tem de ser da praça. Sem feedId: anúncio de página de busca nunca gera saídas.
    if (modo === 'gravar-lote') {
      const lista = Array.isArray(corpo.anuncios) ? corpo.anuncios : null;
      if (!lista || lista.length === 0) return json({ error: 'Nenhum anúncio selecionado.' }, 400);
      if (lista.length > MAX_ITENS_DO_LOTE) return json({ error: `No máximo ${MAX_ITENS_DO_LOTE} anúncios por vez.` }, 400);
      const validos: AnuncioLido[] = [];
      let recusados = 0;
      for (const e of lista) {
        const c = anuncioConferido(e);
        if (!c.ok || normalizarNome(c.anuncio.cidade) !== normalizarNome(cidade.name)) { recusados++; continue; }
        validos.push(c.anuncio);
      }
      if (validos.length === 0) return json({ error: 'Nenhum anúncio do lote tem preço, área e a cidade da praça.' }, 400);
      const origem = (textoOuNulo(corpo.site) ?? 'Página de busca').slice(0, 60);
      const resultado = await gravarFeed(admin, {
        organizationId: organizationId as string, cidade, bairros, geo,
        lido: { anuncios: validos, ignorados: recusados ? { 'recusados na validação': recusados } : {} },
        origem, feedId: null, agora,
      });
      return json(resultado);
    }

    // ── planilha ───────────────────────────────────────────────────────────
    if (modo === 'planilha') {
      const linhas = Array.isArray(corpo.linhas) ? corpo.linhas : null;
      if (!linhas || linhas.length === 0) return json({ error: 'Nenhuma linha enviada.' }, 400);
      if (linhas.length > MAX_LINHAS) return json({ error: `No máximo ${MAX_LINHAS} linhas por importação.` }, 400);

      // Linha igual a um anúncio já importado (ou a outra linha da mesma planilha)
      // é pulada ANTES de localizar: em 13/06/2026 a mesma planilha foi importada
      // 4 vezes e cada imóvel virou 4 anúncios.
      const jaNaBase = new Set((await lerTudo<Record<string, unknown>>(() => admin
        .from('opura_market_listings').select(COLUNAS_DE_REPETICAO)
        .eq('organization_id', organizationId).eq('city_id', cidade.id)
        .eq('source', 'Planilha Importada')
        .order('id'), 'os anúncios já importados')).map(chaveDaLinha));

      const registros: Record<string, unknown>[] = [];
      let invalidas = 0;
      let repetidas = 0;
      for (const l of linhas) {
        const endereco = textoOuNulo(l?.endereco);
        const preco = Number(l?.preco);
        const area = Number(l?.area);
        if (!endereco || !(preco > 0) || !(area > 0)) { invalidas++; continue; }
        const bairro = textoOuNulo(l?.bairro);
        const registro: Record<string, unknown> = {
          ...base,
          neighborhood_id: casarBairro(bairro, bairros),
          neighborhood_name_raw: bairro,
          source: 'Planilha Importada',
          source_url: null,
          property_type: textoOuNulo(l?.tipo) ?? 'Apartamento',
          address: endereco,
          area_private: area,
          area_total: area,
          bedrooms: inteiro(l?.quartos),
          suites: inteiro(l?.suites),
          bathrooms: inteiro(l?.banheiros),
          parking_spaces: inteiro(l?.vagas),
          price: preco,
          description: textoOuNulo(l?.descricao),
          construction_standard: normalizarPadrao(textoOuNulo(l?.padrao)),
        };
        const chave = chaveDaLinha(registro);
        if (jaNaBase.has(chave)) { repetidas++; continue; }
        jaNaBase.add(chave);
        const partes = partesDoEndereco(endereco, bairro);
        const loc = await geo.anuncio({ rua: partes.rua, numero: partes.numero, bairro });
        registros.push({ ...registro, ...colunasDeLocalizacao(loc) });
      }
      const gravacao = await gravar(admin, registros);
      return json({ ...gravacao, ...contarLocalizacao(registros), invalidas, repetidas, falhaGeocodificacao: geo.falha() });
    }

    // ── feed ───────────────────────────────────────────────────────────────
    if (modo === 'feed') {
      let xml: string;
      let origem: string;
      let feedUrlUsada: string | null = null;
      if (typeof corpo.feedXml === 'string' && corpo.feedXml.trim()) {
        if (corpo.feedXml.length > MAX_FEED_BYTES) return json({ error: 'O feed passa de 20 MB.' }, 413);
        xml = corpo.feedXml;
        origem = 'Feed XML (arquivo)';
      } else if (typeof corpo.feedUrl === 'string' && corpo.feedUrl.trim()) {
        const v = urlDeFeedPermitida(corpo.feedUrl);
        if (!v.ok) return json({ error: v.motivo }, 400);
        try {
          xml = await baixarFeed(v.url);
        } catch (e) {
          return json({ error: e instanceof Error ? e.message : String(e) }, 502);
        }
        origem = `Feed ${v.url.hostname}`;
        feedUrlUsada = v.url.toString();
      } else {
        return json({ error: 'Informe o link do feed (feedUrl) ou o conteúdo do arquivo (feedXml).' }, 400);
      }

      let lido: FeedLido;
      try {
        lido = lerFeedVrsync(xml);
      } catch (e) {
        return json({ error: e instanceof Error ? e.message : String(e) }, 400);
      }

      // Link igual ao do feed SALVO desta organização+cidade: conta como execução
      // dele (vínculo, saídas e "última importação" na tela).
      let feedId: string | null = null;
      if (feedUrlUsada) {
        const { data: salvas } = await admin.from('opura_market_feeds').select('id, url')
          .eq('organization_id', organizationId).eq('city_id', cidade.id).eq('tipo', 'vrsync');
        const salvo = (salvas ?? []).find((x: { id: string; url: string }) => mesmaUrl(x.url, feedUrlUsada));
        if (salvo) feedId = salvo.id;
      }

      const resultado = await gravarFeed(admin, { organizationId: organizationId as string, cidade, bairros, geo, lido, origem, feedId, agora });
      if (feedId) await registrarExecucao(admin, feedId, resultado, null);
      return json(resultado);
    }

    // ── relocalizar ───────────────────────────────────────────────────────
    if (modo === 'relocalizar') {
      const { data: aproximados, error: eAprox } = await admin
        .from('opura_market_listings')
        .select('id, address, neighborhood_name_raw, zip_code, geo_precision')
        .eq('organization_id', organizationId).eq('city_id', cidade.id)
        .in('geo_precision', ['nao_encontrado', 'bairro'])
        .order('geo_precision', { ascending: false })   // 'nao_encontrado' primeiro
        .limit(1000);
      if (eAprox) throw new Error(`Falha ao buscar anúncios aproximados: ${eAprox.message}`);

      let melhorados = 0;
      let semMudanca = 0;
      let restantes = 0;
      for (const p of aproximados ?? []) {
        const soBairro = enderecoEhSoBairro(p.address, cidade.name, cidade.state);
        const bairro = p.neighborhood_name_raw ?? (soBairro ? bairroDoEndereco(p.address) : null);
        // Só o bairro é conhecido e o anúncio já está no bairro: não há o que melhorar.
        if (soBairro && p.geo_precision === 'bairro') { semMudanca++; continue; }
        const partes = partesDoEndereco(p.address, p.neighborhood_name_raw);
        const loc = await geo.anuncio(soBairro
          ? { bairro, soBairro: true }
          : { rua: partes.rua, numero: partes.numero, bairro, cep: p.zip_code });
        if (loc === 'adiado') { restantes++; continue; }
        if (!loc || !precisaoMelhor(loc.precisao, p.geo_precision)) { semMudanca++; continue; }
        const { error: eUp } = await admin.from('opura_market_listings')
          .update(colunasDeLocalizacao(loc)).eq('id', p.id).eq('organization_id', organizationId);
        if (eUp) throw new Error(`Falha ao gravar localização: ${eUp.message}`);
        melhorados++;
      }
      return json({ melhorados, semMudanca, restantes, cep: geo.usoCep(), falhaGeocodificacao: geo.falha() });
    }

    // ── localizar ─────────────────────────────────────────────────────────
    const { data: pendentes, error } = await admin
      .from('opura_market_listings')
      .select('id, address, neighborhood_name_raw, zip_code')
      .eq('organization_id', organizationId).eq('city_id', cidade.id)
      .is('geom', null).is('geo_precision', null)
      .limit(1000);
    if (error) throw new Error(`Falha ao buscar anúncios sem localização: ${error.message}`);

    let localizados = 0;
    let naoEncontrados = 0;
    let restantes = 0;
    for (const p of pendentes ?? []) {
      const soBairro = enderecoEhSoBairro(p.address, cidade.name, cidade.state);
      const bairro = p.neighborhood_name_raw ?? (soBairro ? bairroDoEndereco(p.address) : null);
      // O address do feed é "rua, número, bairro": separar antes de buscar (item 2).
      const partes = partesDoEndereco(p.address, p.neighborhood_name_raw);
      const loc = await geo.anuncio(soBairro
        ? { bairro, soBairro: true }
        : { rua: partes.rua, numero: partes.numero, bairro, cep: p.zip_code });
      if (loc === 'adiado') { restantes++; continue; }
      const { error: e2 } = await admin.from('opura_market_listings')
        .update(colunasDeLocalizacao(loc)).eq('id', p.id).eq('organization_id', organizationId);
      if (e2) throw new Error(`Falha ao gravar localização: ${e2.message}`);
      if (loc) localizados++; else naoEncontrados++;
    }
    return json({ localizados, naoEncontrados, restantes, cep: geo.usoCep(), falhaGeocodificacao: geo.falha() });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
