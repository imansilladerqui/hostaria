-- Estado inicial de la base: tablas, reglas, permisos y aislamiento entre hoteles.
-- El rol con el que la app entra en los datos de un hotel: sin privilegios propios y sin saltarse RLS.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'hostaria_app') THEN
    CREATE ROLE hostaria_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END
$$;
DO $$
BEGIN
  EXECUTE format('GRANT hostaria_app TO %I', current_user);
END
$$;

-- Sin solapes de reservas y búsqueda sin tildes.
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS unaccent;

SET LOCAL check_function_bodies = false;

CREATE TYPE public.access_request_status AS ENUM (
    'pending',
    'invited',
    'dismissed'
);

CREATE TYPE public.ai_action_status AS ENUM (
    'proposed',
    'executed',
    'rejected',
    'failed',
    'expired'
);

CREATE TYPE public.cancellation_penalty AS ENUM (
    'first_night',
    'full_stay'
);

CREATE TYPE public.channel_ota AS ENUM (
    'booking',
    'expedia',
    'airbnb'
);

CREATE TYPE public.channel_outcome AS ENUM (
    'created',
    'updated',
    'cancelled',
    'stale',
    'failed'
);

CREATE TYPE public.channel_update_status AS ENUM (
    'pending',
    'sent',
    'failed'
);

CREATE TYPE public.channel_via AS ENUM (
    'webhook',
    'reconcile'
);

CREATE TYPE public.document_type AS ENUM (
    'dni',
    'nie',
    'passport',
    'other'
);

CREATE TYPE public.invitation_kind AS ENUM (
    'hotel',
    'team'
);

CREATE TYPE public.invoice_kind AS ENUM (
    'simplified',
    'complete',
    'rectifying'
);

CREATE TYPE public.job_title AS ENUM (
    'owner',
    'manager'
);

CREATE TYPE public.meal_plan AS ENUM (
    'room_only',
    'breakfast',
    'half_board',
    'full_board'
);

CREATE TYPE public.payment_preference AS ENUM (
    'cash',
    'card',
    'transfer'
);

CREATE TYPE public.platform_action AS ENUM (
    'hotel_invited',
    'invitation_resent',
    'invitation_revoked',
    'request_invited',
    'request_dismissed',
    'settings_updated',
    'hotel_suspended',
    'hotel_reactivated',
    'support_started',
    'support_ended',
    'support_change',
    'translation_updated',
    'guests_anonymized'
);

CREATE TYPE public.reservation_source AS ENUM (
    'direct',
    'booking',
    'expedia',
    'airbnb',
    'other'
);

CREATE TYPE public.reservation_status AS ENUM (
    'confirmed',
    'checked_in',
    'checked_out',
    'cancelled'
);

CREATE TYPE public.role AS ENUM (
    'owner',
    'reception',
    'housekeeping'
);

CREATE TYPE public.room_bucket AS ENUM (
    '1-10',
    '11-30',
    '31-80',
    '80+'
);

CREATE TYPE public.secret_kind AS ENUM (
    'ses_hospedajes',
    'channex'
);

CREATE TYPE public.ses_report_status AS ENUM (
    'pending',
    'sent',
    'failed'
);

CREATE TYPE public.sex AS ENUM (
    'female',
    'male',
    'other'
);

CREATE FUNCTION public.app_hotel_id() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$ SELECT nullif(current_setting('app.hotel_id', true), '')::uuid $$;

CREATE FUNCTION public.hotels_guard_suspension() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF current_user = 'hostaria_app' AND (
    NEW.suspended_at IS DISTINCT FROM OLD.suspended_at
    OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason
  ) THEN
    RAISE EXCEPTION 'Solo la plataforma da de baja o reactiva un hotel' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE public.access_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    hotel_name text NOT NULL,
    email text NOT NULL,
    rooms public.room_bucket NOT NULL,
    town text NOT NULL,
    website text,
    locale text NOT NULL,
    status public.access_request_status DEFAULT 'pending'::public.access_request_status NOT NULL,
    consent_at timestamp with time zone NOT NULL,
    invitation_id uuid,
    decided_by uuid,
    decided_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    dismiss_reason text,
    notified_at timestamp with time zone
);

CREATE TABLE public.ai_actions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    created_by uuid NOT NULL,
    prompt text NOT NULL,
    reply text NOT NULL,
    status public.ai_action_status DEFAULT 'proposed'::public.ai_action_status NOT NULL,
    calls jsonb NOT NULL,
    error text,
    decided_by uuid,
    decided_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    review_id uuid,
    CONSTRAINT ai_actions_decided_check CHECK (((status = ANY (ARRAY['proposed'::public.ai_action_status, 'expired'::public.ai_action_status])) = (decided_at IS NULL)))
);

ALTER TABLE ONLY public.ai_actions FORCE ROW LEVEL SECURITY;

CREATE TABLE public.ai_answers (
    hotel_id uuid NOT NULL,
    key text NOT NULL,
    reply text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.ai_answers FORCE ROW LEVEL SECURITY;

CREATE TABLE public.ai_messages (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text NOT NULL,
    text text NOT NULL,
    action_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_messages_role_check CHECK ((role = ANY (ARRAY['user'::text, 'assistant'::text])))
);

ALTER TABLE ONLY public.ai_messages FORCE ROW LEVEL SECURITY;

CREATE TABLE public.ai_reviews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    fingerprint text NOT NULL,
    summary text NOT NULL,
    suggestions jsonb NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.ai_reviews FORCE ROW LEVEL SECURITY;

CREATE TABLE public.ai_usage (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    user_id uuid,
    kind text NOT NULL,
    cost_micros integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_usage_cost_check CHECK ((cost_micros >= 0)),
    CONSTRAINT ai_usage_kind_check CHECK ((kind = ANY (ARRAY['chat'::text, 'draft'::text, 'review'::text, 'import'::text])))
);

ALTER TABLE ONLY public.ai_usage FORCE ROW LEVEL SECURITY;

CREATE TABLE public.cancellation_policies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    name text NOT NULL,
    free_cancellation_days smallint,
    penalty public.cancellation_penalty NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT cancellation_policies_days_check CHECK (((free_cancellation_days IS NULL) OR (free_cancellation_days >= 0)))
);

ALTER TABLE ONLY public.cancellation_policies FORCE ROW LEVEL SECURITY;

CREATE TABLE public.channel_events (
    id text NOT NULL,
    hotel_id uuid NOT NULL,
    ota public.channel_ota NOT NULL,
    ota_reservation_id text NOT NULL,
    revision integer NOT NULL,
    outcome public.channel_outcome NOT NULL,
    overbooked boolean DEFAULT false NOT NULL,
    via public.channel_via NOT NULL,
    detail text,
    reservation_id uuid,
    guest_name text NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.channel_events FORCE ROW LEVEL SECURITY;

CREATE TABLE public.channel_reconciliations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    fetched integer NOT NULL,
    applied integer NOT NULL,
    pushed_days integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.channel_reconciliations FORCE ROW LEVEL SECURITY;

CREATE TABLE public.channel_updates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    room_type_id uuid NOT NULL,
    date_from date NOT NULL,
    date_to date NOT NULL,
    status public.channel_update_status DEFAULT 'pending'::public.channel_update_status NOT NULL,
    attempts smallint DEFAULT 0 NOT NULL,
    last_error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    CONSTRAINT channel_updates_range_check CHECK ((date_to > date_from))
);

ALTER TABLE ONLY public.channel_updates FORCE ROW LEVEL SECURITY;

CREATE TABLE public.daily_rates (
    hotel_id uuid NOT NULL,
    rate_plan_id uuid NOT NULL,
    room_type_id uuid NOT NULL,
    date date NOT NULL,
    amount_cents integer NOT NULL,
    min_stay smallint DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT daily_rates_amount_check CHECK ((amount_cents > 0)),
    CONSTRAINT daily_rates_min_stay_check CHECK ((min_stay >= 1))
);

ALTER TABLE ONLY public.daily_rates FORCE ROW LEVEL SECURITY;

CREATE TABLE public.guests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    first_name text NOT NULL,
    last_name1 text NOT NULL,
    last_name2 text,
    birth_date date,
    sex public.sex,
    nationality character(3),
    document_type public.document_type,
    document_number text,
    document_support text,
    email text,
    phone text,
    address text,
    city text,
    postal_code text,
    country character(3),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    anonymized_at timestamp with time zone,
    preferred_payment public.payment_preference,
    CONSTRAINT guests_document_check CHECK (((document_type IS NULL) = (document_number IS NULL)))
);

ALTER TABLE ONLY public.guests FORCE ROW LEVEL SECURITY;

CREATE TABLE public.hotel_invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    token_hash text NOT NULL,
    email text NOT NULL,
    job_title public.job_title,
    hotel_name text,
    note text,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    hotel_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    kind public.invitation_kind DEFAULT 'hotel'::public.invitation_kind NOT NULL,
    role public.role DEFAULT 'owner'::public.role NOT NULL,
    invited_by uuid,
    CONSTRAINT hotel_invitations_kind_check CHECK ((((kind = 'team'::public.invitation_kind) AND (hotel_id IS NOT NULL)) OR ((kind = 'hotel'::public.invitation_kind) AND (job_title IS NOT NULL) AND (role = 'owner'::public.role) AND ((used_at IS NOT NULL) OR (hotel_id IS NULL)))))
);

CREATE TABLE public.hotel_secrets (
    hotel_id uuid NOT NULL,
    kind public.secret_kind NOT NULL,
    ciphertext text NOT NULL,
    hint text,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    label text
);

ALTER TABLE ONLY public.hotel_secrets FORCE ROW LEVEL SECURITY;

CREATE TABLE public.hotels (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    legal_name text NOT NULL,
    tax_id text NOT NULL,
    timezone text DEFAULT 'Europe/Madrid'::text NOT NULL,
    currency character(3) DEFAULT 'EUR'::bpchar NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    reservation_seq integer DEFAULT 0 NOT NULL,
    address text DEFAULT ''::text NOT NULL,
    onboarded_at timestamp with time zone,
    suspended_at timestamp with time zone,
    suspension_reason text
);

CREATE TABLE public.invoice_counters (
    hotel_id uuid NOT NULL,
    series character(1) NOT NULL,
    year smallint NOT NULL,
    last_number integer NOT NULL
);

ALTER TABLE ONLY public.invoice_counters FORCE ROW LEVEL SECURITY;

CREATE TABLE public.invoice_lines (
    hotel_id uuid NOT NULL,
    invoice_id uuid NOT NULL,
    "position" smallint NOT NULL,
    description text NOT NULL,
    quantity integer NOT NULL,
    unit_cents integer NOT NULL,
    total_cents integer NOT NULL,
    tax_rate_bp integer NOT NULL,
    CONSTRAINT invoice_lines_rate_check CHECK (((tax_rate_bp >= 0) AND (tax_rate_bp <= 10000)))
);

ALTER TABLE ONLY public.invoice_lines FORCE ROW LEVEL SECURITY;

CREATE TABLE public.invoices (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    kind public.invoice_kind NOT NULL,
    series character(1) NOT NULL,
    year smallint NOT NULL,
    number integer NOT NULL,
    issue_date date NOT NULL,
    issuer_name text NOT NULL,
    issuer_tax_id text NOT NULL,
    issuer_address text NOT NULL,
    recipient_name text,
    recipient_tax_id text,
    recipient_address text,
    recipient_country character(2),
    base_cents integer NOT NULL,
    tax_cents integer NOT NULL,
    total_cents integer NOT NULL,
    currency character(3) NOT NULL,
    rectifies uuid,
    reason text,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT invoices_complete_check CHECK (((kind <> 'complete'::public.invoice_kind) OR ((recipient_name IS NOT NULL) AND (recipient_tax_id IS NOT NULL) AND (recipient_address IS NOT NULL)))),
    CONSTRAINT invoices_number_check CHECK ((number > 0)),
    CONSTRAINT invoices_rectifies_check CHECK (((kind = 'rectifying'::public.invoice_kind) = ((rectifies IS NOT NULL) AND (reason IS NOT NULL)))),
    CONSTRAINT invoices_sign_check CHECK (((kind = 'rectifying'::public.invoice_kind) = (total_cents < 0))),
    CONSTRAINT invoices_total_check CHECK (((base_cents + tax_cents) = total_cents))
);

ALTER TABLE ONLY public.invoices FORCE ROW LEVEL SECURITY;

CREATE TABLE public.memberships (
    user_id uuid NOT NULL,
    hotel_id uuid NOT NULL,
    role public.role NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    job_title public.job_title
);

CREATE TABLE public.platform_admins (
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.platform_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    action public.platform_action NOT NULL,
    actor_id uuid,
    actor_name text NOT NULL,
    actor_email text NOT NULL,
    target text NOT NULL,
    detail text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.platform_settings (
    id smallint DEFAULT 1 NOT NULL,
    invitation_ttl_days smallint DEFAULT 7 NOT NULL,
    mail_from_name text DEFAULT 'hostar.ia'::text NOT NULL,
    invite_message text DEFAULT ''::text NOT NULL,
    announcement text DEFAULT ''::text NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    ai_monthly_cents integer DEFAULT 300 NOT NULL,
    ai_daily_questions smallint DEFAULT 40 NOT NULL,
    ai_daily_reviews smallint DEFAULT 2 NOT NULL,
    CONSTRAINT platform_settings_ai_check CHECK (((ai_monthly_cents > 0) AND (ai_daily_questions > 0) AND (ai_daily_reviews > 0))),
    CONSTRAINT platform_settings_single_row CHECK ((id = 1)),
    CONSTRAINT platform_settings_ttl_check CHECK (((invitation_ttl_days >= 1) AND (invitation_ttl_days <= 30)))
);

CREATE TABLE public.rate_plans (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    meal_plan public.meal_plan NOT NULL,
    cancellation_policy_id uuid NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.rate_plans FORCE ROW LEVEL SECURITY;

CREATE TABLE public.reservation_guests (
    hotel_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    guest_id uuid NOT NULL,
    "position" smallint NOT NULL
);

ALTER TABLE ONLY public.reservation_guests FORCE ROW LEVEL SECURITY;

CREATE TABLE public.reservation_nights (
    reservation_id uuid NOT NULL,
    date date NOT NULL,
    amount_cents integer NOT NULL,
    CONSTRAINT reservation_nights_amount_check CHECK ((amount_cents >= 0))
);

ALTER TABLE ONLY public.reservation_nights FORCE ROW LEVEL SECURITY;

CREATE TABLE public.reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    code integer NOT NULL,
    status public.reservation_status DEFAULT 'confirmed'::public.reservation_status NOT NULL,
    source public.reservation_source DEFAULT 'direct'::public.reservation_source NOT NULL,
    external_ref text,
    room_type_id uuid NOT NULL,
    room_id uuid,
    rate_plan_id uuid NOT NULL,
    check_in date NOT NULL,
    check_out date NOT NULL,
    adults smallint NOT NULL,
    children smallint DEFAULT 0 NOT NULL,
    guest_name text NOT NULL,
    guest_email text,
    guest_phone text,
    notes text DEFAULT ''::text NOT NULL,
    total_cents integer NOT NULL,
    cancellation_free_days smallint,
    cancellation_penalty public.cancellation_penalty NOT NULL,
    cancelled_at timestamp with time zone,
    cancellation_fee_cents integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    external_revision integer,
    anonymized_at timestamp with time zone,
    CONSTRAINT reservations_cancelled_check CHECK (((status = 'cancelled'::public.reservation_status) = (cancelled_at IS NOT NULL))),
    CONSTRAINT reservations_guests_check CHECK (((adults >= 1) AND (children >= 0))),
    CONSTRAINT reservations_stay_check CHECK ((check_out > check_in)),
    CONSTRAINT reservations_total_check CHECK ((total_cents >= 0))
);

ALTER TABLE ONLY public.reservations FORCE ROW LEVEL SECURITY;

CREATE TABLE public.room_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    base_occupancy smallint NOT NULL,
    max_occupancy smallint NOT NULL,
    sort_order integer DEFAULT 0 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT room_types_occupancy_check CHECK (((base_occupancy >= 1) AND (max_occupancy >= base_occupancy)))
);

ALTER TABLE ONLY public.room_types FORCE ROW LEVEL SECURITY;

CREATE TABLE public.rooms (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    room_type_id uuid NOT NULL,
    number text NOT NULL,
    floor smallint,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.rooms FORCE ROW LEVEL SECURITY;

CREATE TABLE public.ses_reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    reservation_id uuid NOT NULL,
    status public.ses_report_status DEFAULT 'pending'::public.ses_report_status NOT NULL,
    payload jsonb,
    attempts smallint DEFAULT 0 NOT NULL,
    last_error text,
    receipt text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    sent_at timestamp with time zone,
    travellers smallint DEFAULT 0 NOT NULL,
    CONSTRAINT ses_reports_payload_check CHECK (((status = 'sent'::public.ses_report_status) = (payload IS NULL))),
    CONSTRAINT ses_reports_sent_check CHECK (((status = 'sent'::public.ses_report_status) = (sent_at IS NOT NULL)))
);

ALTER TABLE ONLY public.ses_reports FORCE ROW LEVEL SECURITY;

CREATE TABLE public.sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    token_hash text NOT NULL,
    user_id uuid NOT NULL,
    hotel_id uuid,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    support_hotel_id uuid
);

CREATE TABLE public.support_accesses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    hotel_id uuid NOT NULL,
    user_id uuid,
    actor_name text NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone,
    changes integer DEFAULT 0 NOT NULL
);

ALTER TABLE ONLY public.support_accesses FORCE ROW LEVEL SECURITY;

CREATE TABLE public.translations (
    key text NOT NULL,
    locale text NOT NULL,
    text text NOT NULL,
    updated_by uuid,
    updated_at timestamp with time zone,
    CONSTRAINT translations_locale_check CHECK ((locale = ANY (ARRAY['es'::text, 'en'::text])))
);

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    email text NOT NULL,
    name text NOT NULL,
    password_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    locale text,
    first_name text DEFAULT ''::text NOT NULL,
    last_name text DEFAULT ''::text NOT NULL,
    CONSTRAINT users_locale_check CHECK ((locale = ANY (ARRAY['es'::text, 'en'::text])))
);

ALTER TABLE ONLY public.access_requests
    ADD CONSTRAINT access_requests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ai_actions
    ADD CONSTRAINT ai_actions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ai_answers
    ADD CONSTRAINT ai_answers_hotel_id_key_pk PRIMARY KEY (hotel_id, key);

ALTER TABLE ONLY public.ai_messages
    ADD CONSTRAINT ai_messages_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ai_reviews
    ADD CONSTRAINT ai_reviews_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ai_usage
    ADD CONSTRAINT ai_usage_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.cancellation_policies
    ADD CONSTRAINT "cancellation_policies_hotelId_id_unique" UNIQUE (hotel_id, id);

ALTER TABLE ONLY public.cancellation_policies
    ADD CONSTRAINT "cancellation_policies_hotelId_name_unique" UNIQUE (hotel_id, name);

ALTER TABLE ONLY public.cancellation_policies
    ADD CONSTRAINT cancellation_policies_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.channel_events
    ADD CONSTRAINT channel_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.channel_reconciliations
    ADD CONSTRAINT channel_reconciliations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.channel_updates
    ADD CONSTRAINT channel_updates_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.daily_rates
    ADD CONSTRAINT daily_rates_rate_plan_id_room_type_id_date_pk PRIMARY KEY (rate_plan_id, room_type_id, date);

ALTER TABLE ONLY public.guests
    ADD CONSTRAINT guests_document_unique UNIQUE (hotel_id, document_type, document_number);

ALTER TABLE ONLY public.guests
    ADD CONSTRAINT "guests_hotelId_id_unique" UNIQUE (hotel_id, id);

ALTER TABLE ONLY public.guests
    ADD CONSTRAINT guests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hotel_invitations
    ADD CONSTRAINT hotel_invitations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.hotel_invitations
    ADD CONSTRAINT "hotel_invitations_tokenHash_unique" UNIQUE (token_hash);

ALTER TABLE ONLY public.hotel_secrets
    ADD CONSTRAINT hotel_secrets_hotel_id_kind_pk PRIMARY KEY (hotel_id, kind);

ALTER TABLE ONLY public.hotels
    ADD CONSTRAINT hotels_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.invoice_counters
    ADD CONSTRAINT invoice_counters_hotel_id_series_year_pk PRIMARY KEY (hotel_id, series, year);

ALTER TABLE ONLY public.invoice_lines
    ADD CONSTRAINT invoice_lines_invoice_id_position_pk PRIMARY KEY (invoice_id, "position");

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT "invoices_hotelId_id_unique" UNIQUE (hotel_id, id);

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_number_unique UNIQUE (hotel_id, series, year, number);

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_rectifies_unique UNIQUE (hotel_id, rectifies);

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_user_id_hotel_id_pk PRIMARY KEY (user_id, hotel_id);

ALTER TABLE ONLY public.platform_admins
    ADD CONSTRAINT platform_admins_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.platform_events
    ADD CONSTRAINT platform_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.platform_settings
    ADD CONSTRAINT platform_settings_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rate_plans
    ADD CONSTRAINT "rate_plans_hotelId_code_unique" UNIQUE (hotel_id, code);

ALTER TABLE ONLY public.rate_plans
    ADD CONSTRAINT "rate_plans_hotelId_id_unique" UNIQUE (hotel_id, id);

ALTER TABLE ONLY public.rate_plans
    ADD CONSTRAINT rate_plans_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.reservation_guests
    ADD CONSTRAINT reservation_guests_position_unique UNIQUE (reservation_id, "position");

ALTER TABLE ONLY public.reservation_guests
    ADD CONSTRAINT reservation_guests_reservation_id_guest_id_pk PRIMARY KEY (reservation_id, guest_id);

ALTER TABLE ONLY public.reservation_nights
    ADD CONSTRAINT reservation_nights_reservation_id_date_pk PRIMARY KEY (reservation_id, date);

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_external_ref_unique UNIQUE (hotel_id, source, external_ref);

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT "reservations_hotelId_id_unique" UNIQUE (hotel_id, id);

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_hotel_code_unique UNIQUE (hotel_id, code);

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_room_no_overlap EXCLUDE USING gist (room_id WITH =, daterange(check_in, check_out) WITH &&) WHERE ((status <> 'cancelled'::public.reservation_status));

ALTER TABLE ONLY public.room_types
    ADD CONSTRAINT "room_types_hotelId_code_unique" UNIQUE (hotel_id, code);

ALTER TABLE ONLY public.room_types
    ADD CONSTRAINT "room_types_hotelId_id_unique" UNIQUE (hotel_id, id);

ALTER TABLE ONLY public.room_types
    ADD CONSTRAINT room_types_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT "rooms_hotelId_id_unique" UNIQUE (hotel_id, id);

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT "rooms_hotelId_number_unique" UNIQUE (hotel_id, number);

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT rooms_hotel_type_id_unique UNIQUE (hotel_id, room_type_id, id);

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT rooms_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ses_reports
    ADD CONSTRAINT ses_reports_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT "sessions_tokenHash_unique" UNIQUE (token_hash);

ALTER TABLE ONLY public.support_accesses
    ADD CONSTRAINT support_accesses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.translations
    ADD CONSTRAINT translations_key_locale_pk PRIMARY KEY (key, locale);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_unique UNIQUE (email);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

CREATE UNIQUE INDEX access_requests_pending_email_unique ON public.access_requests USING btree (email) WHERE (status = 'pending'::public.access_request_status);

CREATE INDEX access_requests_status_index ON public.access_requests USING btree (status, created_at);

CREATE INDEX ai_actions_hotel_created_index ON public.ai_actions USING btree (hotel_id, created_at);

CREATE INDEX ai_messages_thread_index ON public.ai_messages USING btree (hotel_id, user_id, created_at);

CREATE INDEX ai_reviews_hotel_index ON public.ai_reviews USING btree (hotel_id, created_at);

CREATE INDEX ai_usage_hotel_index ON public.ai_usage USING btree (hotel_id, created_at);

CREATE INDEX channel_events_booking_index ON public.channel_events USING btree (hotel_id, ota, ota_reservation_id, revision);

CREATE INDEX channel_events_hotel_received_index ON public.channel_events USING btree (hotel_id, received_at);

CREATE INDEX channel_reconciliations_hotel_index ON public.channel_reconciliations USING btree (hotel_id, created_at);

CREATE INDEX channel_updates_hotel_status_index ON public.channel_updates USING btree (hotel_id, status);

CREATE INDEX daily_rates_hotel_id_date_index ON public.daily_rates USING btree (hotel_id, date);

CREATE INDEX guests_hotel_name_index ON public.guests USING btree (hotel_id, last_name1, first_name);

CREATE INDEX hotel_invitations_email_index ON public.hotel_invitations USING btree (email);

CREATE INDEX hotel_invitations_hotel_index ON public.hotel_invitations USING btree (hotel_id);

CREATE UNIQUE INDEX hotel_secrets_channex_property_unique ON public.hotel_secrets USING btree (label) WHERE (kind = 'channex'::public.secret_kind);

CREATE INDEX invoices_issue_date_index ON public.invoices USING btree (hotel_id, issue_date);

CREATE INDEX invoices_reservation_index ON public.invoices USING btree (reservation_id);

CREATE INDEX memberships_hotel_index ON public.memberships USING btree (hotel_id);

CREATE INDEX platform_events_created_index ON public.platform_events USING btree (created_at);

CREATE INDEX reservation_guests_guest_index ON public.reservation_guests USING btree (guest_id);

CREATE INDEX reservations_hotel_stay_index ON public.reservations USING btree (hotel_id, check_in, check_out);

CREATE INDEX reservations_type_stay_index ON public.reservations USING btree (room_type_id, check_in, check_out);

CREATE INDEX rooms_room_type_id_index ON public.rooms USING btree (room_type_id);

CREATE INDEX ses_reports_hotel_status_index ON public.ses_reports USING btree (hotel_id, status);

CREATE INDEX sessions_user_id_index ON public.sessions USING btree (user_id);

CREATE INDEX support_accesses_hotel_index ON public.support_accesses USING btree (hotel_id, started_at);

CREATE TRIGGER hotels_guard_suspension BEFORE UPDATE ON public.hotels FOR EACH ROW EXECUTE FUNCTION public.hotels_guard_suspension();

ALTER TABLE ONLY public.access_requests
    ADD CONSTRAINT access_requests_decided_by_users_id_fk FOREIGN KEY (decided_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.access_requests
    ADD CONSTRAINT access_requests_invitation_id_hotel_invitations_id_fk FOREIGN KEY (invitation_id) REFERENCES public.hotel_invitations(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.ai_actions
    ADD CONSTRAINT ai_actions_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES public.users(id);

ALTER TABLE ONLY public.ai_actions
    ADD CONSTRAINT ai_actions_decided_by_users_id_fk FOREIGN KEY (decided_by) REFERENCES public.users(id);

ALTER TABLE ONLY public.ai_actions
    ADD CONSTRAINT ai_actions_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ai_answers
    ADD CONSTRAINT ai_answers_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ai_messages
    ADD CONSTRAINT ai_messages_action_id_ai_actions_id_fk FOREIGN KEY (action_id) REFERENCES public.ai_actions(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.ai_messages
    ADD CONSTRAINT ai_messages_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ai_messages
    ADD CONSTRAINT ai_messages_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ai_reviews
    ADD CONSTRAINT ai_reviews_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.ai_reviews
    ADD CONSTRAINT ai_reviews_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ai_usage
    ADD CONSTRAINT ai_usage_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.ai_usage
    ADD CONSTRAINT ai_usage_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.cancellation_policies
    ADD CONSTRAINT cancellation_policies_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.channel_events
    ADD CONSTRAINT channel_events_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.channel_reconciliations
    ADD CONSTRAINT channel_reconciliations_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.channel_updates
    ADD CONSTRAINT channel_updates_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.channel_updates
    ADD CONSTRAINT channel_updates_room_type_fk FOREIGN KEY (hotel_id, room_type_id) REFERENCES public.room_types(hotel_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.daily_rates
    ADD CONSTRAINT daily_rates_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.daily_rates
    ADD CONSTRAINT daily_rates_rate_plan_fk FOREIGN KEY (hotel_id, rate_plan_id) REFERENCES public.rate_plans(hotel_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.daily_rates
    ADD CONSTRAINT daily_rates_room_type_fk FOREIGN KEY (hotel_id, room_type_id) REFERENCES public.room_types(hotel_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.guests
    ADD CONSTRAINT guests_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id);

ALTER TABLE ONLY public.hotel_invitations
    ADD CONSTRAINT hotel_invitations_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.hotel_invitations
    ADD CONSTRAINT hotel_invitations_invited_by_users_id_fk FOREIGN KEY (invited_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.hotel_secrets
    ADD CONSTRAINT hotel_secrets_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id);

ALTER TABLE ONLY public.hotel_secrets
    ADD CONSTRAINT hotel_secrets_updated_by_users_id_fk FOREIGN KEY (updated_by) REFERENCES public.users(id);

ALTER TABLE ONLY public.invoice_counters
    ADD CONSTRAINT invoice_counters_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id);

ALTER TABLE ONLY public.invoice_lines
    ADD CONSTRAINT invoice_lines_invoice_fk FOREIGN KEY (hotel_id, invoice_id) REFERENCES public.invoices(hotel_id, id);

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES public.users(id);

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_rectifies_fk FOREIGN KEY (hotel_id, rectifies) REFERENCES public.invoices(hotel_id, id);

ALTER TABLE ONLY public.invoices
    ADD CONSTRAINT invoices_reservation_fk FOREIGN KEY (hotel_id, reservation_id) REFERENCES public.reservations(hotel_id, id);

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.platform_admins
    ADD CONSTRAINT platform_admins_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.platform_events
    ADD CONSTRAINT platform_events_actor_id_users_id_fk FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.platform_settings
    ADD CONSTRAINT platform_settings_updated_by_users_id_fk FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.rate_plans
    ADD CONSTRAINT rate_plans_cancellation_policy_fk FOREIGN KEY (hotel_id, cancellation_policy_id) REFERENCES public.cancellation_policies(hotel_id, id);

ALTER TABLE ONLY public.rate_plans
    ADD CONSTRAINT rate_plans_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.reservation_guests
    ADD CONSTRAINT reservation_guests_guest_fk FOREIGN KEY (hotel_id, guest_id) REFERENCES public.guests(hotel_id, id);

ALTER TABLE ONLY public.reservation_guests
    ADD CONSTRAINT reservation_guests_reservation_fk FOREIGN KEY (hotel_id, reservation_id) REFERENCES public.reservations(hotel_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.reservation_nights
    ADD CONSTRAINT reservation_nights_reservation_id_reservations_id_fk FOREIGN KEY (reservation_id) REFERENCES public.reservations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_rate_plan_fk FOREIGN KEY (hotel_id, rate_plan_id) REFERENCES public.rate_plans(hotel_id, id);

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_room_fk FOREIGN KEY (hotel_id, room_type_id, room_id) REFERENCES public.rooms(hotel_id, room_type_id, id);

ALTER TABLE ONLY public.reservations
    ADD CONSTRAINT reservations_room_type_fk FOREIGN KEY (hotel_id, room_type_id) REFERENCES public.room_types(hotel_id, id);

ALTER TABLE ONLY public.room_types
    ADD CONSTRAINT room_types_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT rooms_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rooms
    ADD CONSTRAINT rooms_room_type_fk FOREIGN KEY (hotel_id, room_type_id) REFERENCES public.room_types(hotel_id, id);

ALTER TABLE ONLY public.ses_reports
    ADD CONSTRAINT ses_reports_reservation_fk FOREIGN KEY (hotel_id, reservation_id) REFERENCES public.reservations(hotel_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_support_hotel_id_hotels_id_fk FOREIGN KEY (support_hotel_id) REFERENCES public.hotels(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.support_accesses
    ADD CONSTRAINT support_accesses_hotel_id_hotels_id_fk FOREIGN KEY (hotel_id) REFERENCES public.hotels(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.support_accesses
    ADD CONSTRAINT support_accesses_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.translations
    ADD CONSTRAINT translations_updated_by_users_id_fk FOREIGN KEY (updated_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE public.access_requests ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_actions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_answers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_reviews ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cancellation_policies ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.channel_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.channel_reconciliations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.channel_updates ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.daily_rates ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.guests ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.hotel_invitations ENABLE ROW LEVEL SECURITY;

CREATE POLICY hotel_isolation ON public.ai_actions USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.ai_answers USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.ai_messages USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.ai_reviews USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.ai_usage USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.cancellation_policies USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.channel_events USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.channel_reconciliations USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.channel_updates USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.daily_rates USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.guests USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.hotel_secrets USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.hotels USING ((id = public.app_hotel_id())) WITH CHECK ((id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.invoice_counters USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.invoice_lines USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.invoices USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.memberships USING ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.rate_plans USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.reservation_guests USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.reservation_nights USING ((EXISTS ( SELECT 1
   FROM public.reservations r
  WHERE (r.id = reservation_nights.reservation_id)))) WITH CHECK ((EXISTS ( SELECT 1
   FROM public.reservations r
  WHERE (r.id = reservation_nights.reservation_id))));

CREATE POLICY hotel_isolation ON public.reservations USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.room_types USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.rooms USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.ses_reports USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.sessions USING ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.support_accesses USING ((hotel_id = public.app_hotel_id())) WITH CHECK ((hotel_id = public.app_hotel_id()));

CREATE POLICY hotel_isolation ON public.users USING ((EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.user_id = users.id) AND (m.hotel_id = public.app_hotel_id())))));

ALTER TABLE public.hotel_secrets ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.hotels ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.invoice_counters ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.invoice_lines ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.platform_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rate_plans ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reservation_guests ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reservation_nights ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.room_types ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.ses_reports ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.support_accesses ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO hostaria_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.ai_actions TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.ai_answers TO hostaria_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.ai_messages TO hostaria_app;

GRANT SELECT,INSERT ON TABLE public.ai_reviews TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.ai_usage TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.cancellation_policies TO hostaria_app;

GRANT SELECT,INSERT ON TABLE public.channel_events TO hostaria_app;

GRANT SELECT,INSERT ON TABLE public.channel_reconciliations TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.channel_updates TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.daily_rates TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.guests TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.hotel_secrets TO hostaria_app;

GRANT SELECT,UPDATE ON TABLE public.hotels TO hostaria_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.invoice_counters TO hostaria_app;

GRANT SELECT,INSERT ON TABLE public.invoice_lines TO hostaria_app;

GRANT SELECT,INSERT ON TABLE public.invoices TO hostaria_app;

GRANT SELECT ON TABLE public.memberships TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.rate_plans TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.reservation_guests TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.reservation_nights TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.reservations TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.room_types TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.rooms TO hostaria_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.ses_reports TO hostaria_app;

GRANT SELECT,DELETE ON TABLE public.sessions TO hostaria_app;

GRANT SELECT ON TABLE public.support_accesses TO hostaria_app;

GRANT SELECT(id) ON TABLE public.users TO hostaria_app;

GRANT SELECT(email) ON TABLE public.users TO hostaria_app;

GRANT SELECT(name) ON TABLE public.users TO hostaria_app;

GRANT SELECT(created_at) ON TABLE public.users TO hostaria_app;

GRANT SELECT(locale),UPDATE(locale) ON TABLE public.users TO hostaria_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,USAGE ON SEQUENCES TO hostaria_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT,INSERT,DELETE,UPDATE ON TABLES TO hostaria_app;
