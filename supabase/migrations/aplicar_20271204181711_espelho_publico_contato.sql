-- ============================================================
-- ESPELHO PÚBLICO DO COMPRADOR — "CHAMAR CORRETOR" (E3)
-- Plano: docs/planos/2026-12-02-espelho-publico-do-comprador.md. Decisões do usuário: o comprador vira LEAD DO
-- CORRETOR dono do link, com proteção (02/12/2026); A1 = 30 dias de proteção; A2 = o formulário PEDE O CELULAR antes de
-- abrir o WhatsApp (04/12/2026).
--
-- É a PRIMEIRA escrita anônima do espelho. Por isso:
--   - uma função só (`fn_espelho_publico_contato`, SECURITY DEFINER), validada inteira no SQL: link vivo (a MESMA
--     régua da leitura pública: `fn_espelho_publico_get`), consentimento marcado, celular brasileiro válido, nome curto;
--   - limite de frequência por link (30/h) e por celular no link (3/h), contado num registro próprio, que também guarda a
--     PROVA do consentimento (texto aceito + data);
--   - devolve só o `wa.me` do corretor — o telefone dele nunca sai antes do formulário.
-- O lead nasce na organização do TOKEN DO PORTAL do corretor e no e-mail dele: é assim que `fn_broker_portal_leads` lê
-- (sem isso o lead existiria e o corretor não o veria). Mesmo celular de novo = o mesmo lead, com a proteção renovada
-- e uma interação a mais.
-- ⚠️ ORDEM: aplicar ANTES do merge do código (a página passa a chamar a função).
-- ============================================================

SET lock_timeout = '5s';

-- A origem nova do lead (valor novo de enum: o front só a mostra no select quando o lead já é dela).
ALTER TABLE public.broker_portal_leads DROP CONSTRAINT IF EXISTS broker_portal_leads_origin_check;
ALTER TABLE public.broker_portal_leads ADD CONSTRAINT broker_portal_leads_origin_check
    CHECK (origin = ANY (ARRAY['SITE', 'INDICACAO', 'PLANTAO', 'REDES_SOCIAIS', 'DIRETO', 'OUTRO', 'ESPELHO_PUBLICO']));

CREATE TABLE IF NOT EXISTS public.espelho_publico_contatos (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    link_id             uuid NOT NULL REFERENCES public.espelho_links_publicos(id) ON DELETE CASCADE,
    lead_id             uuid REFERENCES public.broker_portal_leads(id) ON DELETE SET NULL,
    -- Só dígitos (DDD + 9 dígitos): é a chave do limite por celular.
    celular             text NOT NULL,
    property_id         uuid,
    consentimento_texto text NOT NULL,
    criado_em           timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS espelho_publico_contatos_link_em ON public.espelho_publico_contatos (link_id, criado_em DESC);
ALTER TABLE public.espelho_publico_contatos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.espelho_publico_contatos FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_espelho_publico_contato(
    p_token          text,
    p_celular        text,
    p_nome           text,
    p_property_id    uuid,
    p_consentimento  text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $F$
DECLARE
    v_link     public.espelho_links_publicos;
    v_bp       public.broker_profiles;
    v_portal   public.broker_portal_tokens;
    v_get      jsonb;
    v_cel      text := regexp_replace(COALESCE(p_celular, ''), '\D', '', 'g');
    v_cel_fmt  text;
    v_nome     text := left(btrim(regexp_replace(COALESCE(p_nome, ''), '\s+', ' ', 'g')), 80);
    v_tel_cor  text;
    v_unidade  text;
    v_interesse text;
    v_lead     public.broker_portal_leads;
    v_email    text;
BEGIN
    -- O link vale pela MESMA régua da leitura pública (corretor ativo, portal em dia, prédio ainda visível).
    v_get := public.fn_espelho_publico_get(p_token);
    IF NOT COALESCE((v_get ->> 'valid')::boolean, FALSE) THEN
        RETURN '{"ok":false,"motivo":"Este link não está mais ativo. Peça um novo ao seu corretor."}'::jsonb;
    END IF;
    SELECT * INTO v_link FROM public.espelho_links_publicos WHERE token = p_token AND ativo;
    SELECT * INTO v_bp FROM public.broker_profiles WHERE id = v_link.broker_id;
    SELECT * INTO v_portal FROM public.broker_portal_tokens
     WHERE broker_id = v_link.broker_id AND is_active AND expires_at > now();

    IF length(btrim(COALESCE(p_consentimento, ''))) < 20 THEN
        RETURN '{"ok":false,"motivo":"Marque a autorização de contato para continuar."}'::jsonb;
    END IF;
    -- Celular brasileiro: DDD (11–99) + 9 + 8 dígitos; o 55 do país é opcional.
    IF v_cel ~ '^55\d{11}$' THEN v_cel := substr(v_cel, 3); END IF;
    IF v_cel !~ '^[1-9][1-9]9\d{8}$' THEN
        RETURN '{"ok":false,"motivo":"Informe um celular com DDD, como (11) 98765-4321."}'::jsonb;
    END IF;
    v_cel_fmt := format('(%s) %s-%s', substr(v_cel, 1, 2), substr(v_cel, 3, 5), substr(v_cel, 8, 4));

    v_tel_cor := regexp_replace(COALESCE(v_bp.phone, ''), '\D', '', 'g');
    IF length(v_tel_cor) IN (10, 11) THEN v_tel_cor := '55' || v_tel_cor; END IF;
    IF v_tel_cor !~ '^55\d{10,11}$' THEN
        RETURN '{"ok":false,"motivo":"O corretor ainda não tem WhatsApp cadastrado."}'::jsonb;
    END IF;

    -- Limite de frequência (antes de gravar qualquer coisa).
    IF (SELECT count(*) FROM public.espelho_publico_contatos
         WHERE link_id = v_link.id AND criado_em > now() - interval '1 hour') >= 30
       OR (SELECT count(*) FROM public.espelho_publico_contatos
         WHERE link_id = v_link.id AND celular = v_cel AND criado_em > now() - interval '1 hour') >= 3 THEN
        RETURN '{"ok":false,"motivo":"Muitos pedidos de contato em pouco tempo. Tente de novo mais tarde."}'::jsonb;
    END IF;

    -- A unidade só conta se for deste link (o que a leitura pública mostrou).
    SELECT i ->> 'name' INTO v_unidade
      FROM jsonb_array_elements(v_get -> 'imoveis') i
     WHERE i ->> 'id' = p_property_id::text;
    v_interesse := left(concat_ws(' · ', v_get -> 'empreendimento' ->> 'nome', 'Unidade ' || v_unidade), 200);

    v_email := lower(v_bp.email);
    -- O mesmo celular deste corretor (nesta organização) = o mesmo lead.
    SELECT * INTO v_lead FROM public.broker_portal_leads
     WHERE organization_id = v_portal.org_id AND lower(broker_email) = v_email
       AND regexp_replace(COALESCE(phone, ''), '\D', '', 'g') IN (v_cel, '55' || v_cel)
     ORDER BY created_at
     LIMIT 1
     FOR UPDATE;
    IF FOUND THEN
        UPDATE public.broker_portal_leads
           SET protection_until = GREATEST(COALESCE(protection_until, now()), now() + interval '30 days'),
               interest = COALESCE(interest, v_interesse),
               updated_at = now()
         WHERE id = v_lead.id
        RETURNING * INTO v_lead;
    ELSE
        INSERT INTO public.broker_portal_leads (organization_id, broker_email, name, phone, origin, stage, interest, protection_until)
        VALUES (v_portal.org_id, v_email, COALESCE(NULLIF(v_nome, ''), 'Comprador ' || v_cel_fmt), v_cel_fmt,
                'ESPELHO_PUBLICO', 'LEAD', v_interesse, now() + interval '30 days')
        RETURNING * INTO v_lead;
    END IF;
    INSERT INTO public.broker_portal_lead_interactions (lead_id, type, description, created_by)
    VALUES (v_lead.id, 'WHATSAPP',
            left(concat('Pediu contato pelo espelho 3D', ' — ' || v_interesse, CASE WHEN v_nome <> '' THEN ' (' || v_nome || ')' END), 500),
            'espelho-publico');

    INSERT INTO public.espelho_publico_contatos (link_id, lead_id, celular, property_id, consentimento_texto)
    VALUES (v_link.id, v_lead.id, v_cel, CASE WHEN v_unidade IS NOT NULL THEN p_property_id END, left(btrim(p_consentimento), 1000));

    RETURN jsonb_build_object('ok', TRUE, 'whatsapp', 'https://wa.me/' || v_tel_cor);
END;
$F$;
REVOKE ALL ON FUNCTION public.fn_espelho_publico_contato(text, text, text, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fn_espelho_publico_contato(text, text, text, uuid, text) TO anon, authenticated, service_role;

-- ── Conferência ──────────────────────────────────────────────────────────────
DO $V$
BEGIN
    IF COALESCE((public.fn_espelho_publico_contato('nao-existe', '11987654321', 'X', NULL, repeat('a', 30)) ->> 'ok')::boolean, FALSE) THEN
        RAISE EXCEPTION 'contato por link inexistente aceito';
    END IF;
    IF has_table_privilege('anon', 'public.espelho_publico_contatos', 'SELECT')
       OR has_table_privilege('anon', 'public.espelho_publico_contatos', 'INSERT') THEN
        RAISE EXCEPTION 'espelho_publico_contatos acessível direto';
    END IF;
    IF NOT has_function_privilege('anon', 'public.fn_espelho_publico_contato(text, text, text, uuid, text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'fn_espelho_publico_contato sem EXECUTE para anon';
    END IF;
END;
$V$;
