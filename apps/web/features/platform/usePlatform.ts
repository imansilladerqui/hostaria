import {
  JOB_TITLES,
  type JobTitle,
  type PlatformSettings,
  platformInviteSchema,
  platformSettingsSchema,
  suspendHotelSchema,
} from "@hostaria/shared";
import { type FormEvent, useState } from "react";
import { useSession } from "@/features/session/useSession";
import { useEnterSupport } from "@/features/support/useSupportQuery";
import type { SentInvitation } from "@/features/team/useTeamQuery";
import { type FieldErrors, parseForm } from "@/lib/form";
import { useDirtyForm } from "@/lib/useDirtyForm";
import { useTranslation } from "@/lib/useTranslation";
import type { PlatformTab } from "./sections";
import {
  useConnectChannel,
  useDismissRequest,
  useInviteFromRequest,
  useInviteHotel,
  usePlatformEventsQuery,
  usePlatformHotelsQuery,
  usePlatformInvitationsQuery,
  usePlatformRequestsQuery,
  usePlatformSettingsQuery,
  useReactivateHotel,
  useResendHotelInvitation,
  useRevokeHotelInvitation,
  useSavePlatformSettings,
  useSuspendHotel,
} from "./usePlatformQuery";

const STATUS_TONE = { pending: "pending", used: "ok", expired: "danger" } as const;
const REQUEST_TONE = { pending: "pending", invited: "ok", dismissed: "neutral" } as const;

/**
 * Capa 2 · la consola de hostar.ia. El apartado llega por la URL (/plataforma/hoteles…) y solo
 * pide sus propios datos. La API decide quién entra (404 a quien no es admin); aquí solo se
 * decide qué pintar.
 */
export const usePlatform = (tab: PlatformTab) => {
  const session = useSession();
  const { t, intl } = useTranslation();
  const admin = session.platformAdmin;
  const requests = usePlatformRequestsQuery({ enabled: admin && tab === "requests" });
  const inviteRequest = useInviteFromRequest();
  const dismissRequest = useDismissRequest();
  // El cargo con que se invita cada solicitud: por defecto, propietario.
  const [requestTitles, setRequestTitles] = useState<Record<string, JobTitle>>({});
  // La solicitud que se está descartando (el diálogo abierto): avisar por correo, por defecto sí.
  const [dismissing, setDismissing] = useState<{
    id: string;
    name: string;
    email: string;
    hotelName: string;
    english: boolean;
  } | null>(null);
  const [dismissReason, setDismissReason] = useState("");
  const [dismissNotify, setDismissNotify] = useState(true);
  const invitations = usePlatformInvitationsQuery({ enabled: admin && tab === "invitations" });
  const hotels = usePlatformHotelsQuery({ enabled: admin && tab === "hotels" });
  const settings = usePlatformSettingsQuery({ enabled: admin && tab === "settings" });
  const events = usePlatformEventsQuery({ enabled: admin && tab === "events" });
  const suspend = useSuspendHotel();
  const reactivate = useReactivateHotel();
  const connect = useConnectChannel();
  // El hotel que se está dando de baja (el diálogo abierto) y el que se va a reactivar.
  const [suspending, setSuspending] = useState<{ id: string; name: string } | null>(null);
  const [reactivating, setReactivating] = useState<{ id: string; name: string } | null>(null);
  const [suspendErrors, setSuspendErrors] = useState<FieldErrors<"reason" | "confirmName">>({});
  const invite = useInviteHotel();
  const resend = useResendHotelInvitation();
  const revoke = useRevokeHotelInvitation();
  const save = useSavePlatformSettings();
  const [inviteErrors, setInviteErrors] = useState<FieldErrors<"email" | "hotelName" | "note">>({});
  const [settingsErrors, setSettingsErrors] = useState<FieldErrors<keyof PlatformSettings>>({});
  const [sent, setSent] = useState<SentInvitation | null>(null);
  const inviteForm = useDirtyForm();
  const enterSupport = useEnterSupport();
  const settingsForm = useDirtyForm();
  const suspendForm = useDirtyForm();

  const date = new Intl.DateTimeFormat(intl, { day: "numeric", month: "short", year: "numeric" });
  const format = (iso: string) => date.format(new Date(iso));
  const dollars = new Intl.NumberFormat(intl, { style: "currency", currency: "USD" });
  const moment = new Intl.DateTimeFormat(intl, { dateStyle: "medium", timeStyle: "short" });

  const submitSuspend = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!suspending) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const parsed = parseForm(suspendHotelSchema, values, {}, t);
    if (!parsed.ok) {
      setSuspendErrors(parsed.errors);
      return;
    }
    // Lo comprueba también la API; aquí solo para avisar antes de enviar.
    const same = (text: string) => text.trim().toLocaleLowerCase(intl);
    if (same(parsed.data.confirmName) !== same(suspending.name)) {
      setSuspendErrors({ confirmName: t("platform.hotels.confirmMismatch") });
      return;
    }
    setSuspendErrors({});
    suspend.mutate({ ...parsed.data, ...suspending }, { onSuccess: () => setSuspending(null) });
  };

  const submitInvite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const parsed = parseForm(platformInviteSchema, values, {}, t);
    if (!parsed.ok) {
      setInviteErrors(parsed.errors);
      return;
    }
    setInviteErrors({});
    invite.mutate(parsed.data, {
      onSuccess: (data) => {
        setSent(data);
        form.reset();
        inviteForm.sync(form);
      },
    });
  };

  const submitSettings = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const parsed = parseForm(
      platformSettingsSchema,
      {
        ...values,
        invitationTtlDays: Number(values.invitationTtlDays),
        aiMonthlyCents: Math.round(Number(values.aiMonthlyDollars) * 100),
        aiDailyQuestions: Number(values.aiDailyQuestions),
        aiDailyReviews: Number(values.aiDailyReviews),
      },
      {},
      t,
    );
    if (!parsed.ok) {
      setSettingsErrors(parsed.errors);
      return;
    }
    setSettingsErrors({});
    save.mutate(parsed.data, { onSuccess: () => settingsForm.sync(form) });
  };

  return {
    allowed: admin,
    tab,
    title: t(`platform.tab.${tab}`),
    // En un desplegable va sola, no en una frase: con mayúscula.
    jobTitles: JOB_TITLES.map((value) => {
      const label = t(`jobTitle.${value}`);
      return { value, label: label.charAt(0).toLocaleUpperCase(intl) + label.slice(1) };
    }),
    requests: {
      loading: requests.isPending,
      pending: (requests.data ?? []).filter((request) => request.status === "pending").length,
      rows: (requests.data ?? []).map((request) => ({
        ...request,
        created: format(request.createdAt),
        roomsLabel: t("platform.requests.roomsValue", { rooms: request.rooms }),
        statusLabel: t(`platform.requests.status.${request.status}`),
        tone: REQUEST_TONE[request.status],
        canAct: request.status === "pending",
        jobTitle: requestTitles[request.id] ?? "owner",
        setJobTitle: (value: string) =>
          setRequestTitles((current) => ({ ...current, [request.id]: value as JobTitle })),
        invite: () =>
          inviteRequest.mutate(
            {
              id: request.id,
              email: request.email,
              jobTitle: requestTitles[request.id] ?? "owner",
            },
            { onSuccess: setSent },
          ),
        dismiss: () => {
          setDismissReason("");
          setDismissNotify(true);
          setDismissing({
            id: request.id,
            name: request.name,
            email: request.email,
            hotelName: request.hotelName,
            english: request.locale === "en",
          });
        },
        dismissNote: [
          request.notified ? t("platform.requests.notified") : null,
          request.dismissReason,
        ]
          .filter(Boolean)
          .join(" · "),
      })),
      busy: inviteRequest.isPending || dismissRequest.isPending,
      dismissal: {
        request: dismissing,
        reason: dismissReason,
        setReason: setDismissReason,
        notify: dismissNotify,
        setNotify: setDismissNotify,
        pending: dismissRequest.isPending,
        close: () => setDismissing(null),
        confirm: () =>
          dismissing &&
          dismissRequest.mutate(
            { id: dismissing.id, reason: dismissReason, notify: dismissNotify },
            { onSuccess: () => setDismissing(null) },
          ),
      },
    },
    invitations: {
      loading: invitations.isPending,
      rows: (invitations.data ?? []).map((invitation) => ({
        ...invitation,
        jobTitleLabel: t(`jobTitle.${invitation.jobTitle}`),
        statusLabel: t(`platform.status.${invitation.status}`),
        tone: STATUS_TONE[invitation.status],
        created: format(invitation.createdAt),
        // Usado: el hotel que nació. Si no, el nombre que nos dijo.
        hotelLabel: invitation.hotel?.name ?? invitation.hotelName ?? "—",
        canAct: invitation.status !== "used",
        resend: () =>
          resend.mutate({ id: invitation.id, email: invitation.email }, { onSuccess: setSent }),
        revoke: () => revoke.mutate(invitation.id),
      })),
      busy: resend.isPending || revoke.isPending,
      errors: inviteErrors,
      submit: submitInvite,
      form: inviteForm.form,
      changed: inviteForm.dirty,
      sending: invite.isPending,
      sent,
      closeSent: () => setSent(null),
    },
    hotels: {
      entering: enterSupport.isPending,
      connecting: connect.isPending,
      loading: hotels.isPending,
      rows: (hotels.data ?? []).map((hotel) => ({
        ...hotel,
        since: format(hotel.createdAt),
        aiSpent: dollars.format(hotel.aiSpentMicros / 1_000_000),
        suspended: hotel.suspendedAt !== null,
        stateLabel: hotel.suspendedAt
          ? t("platform.hotels.off")
          : hotel.onboarded
            ? t("platform.hotels.ready")
            : t("platform.hotels.setup"),
        tone: (hotel.suspendedAt ? "danger" : hotel.onboarded ? "ok" : "pending") as
          | "danger"
          | "ok"
          | "pending",
        suspendedSince: hotel.suspendedAt ? format(hotel.suspendedAt) : null,
        askSuspend: () => {
          setSuspendErrors({});
          setSuspending({ id: hotel.id, name: hotel.name });
        },
        askReactivate: () => setReactivating({ id: hotel.id, name: hotel.name }),
        enterSupport: () => enterSupport.mutate({ id: hotel.id, name: hotel.name }),
        connect: () => connect.mutate({ id: hotel.id, name: hotel.name }),
      })),
      suspend: {
        hotel: suspending,
        errors: suspendErrors,
        submit: submitSuspend,
        form: suspendForm.form,
        changed: suspendForm.dirty,
        pending: suspend.isPending,
        close: () => setSuspending(null),
      },
      reactivate: {
        hotel: reactivating,
        pending: reactivate.isPending,
        confirm: () =>
          reactivating &&
          reactivate.mutate(reactivating, { onSuccess: () => setReactivating(null) }),
        close: () => setReactivating(null),
      },
    },
    events: {
      loading: events.isPending,
      rows: (events.data ?? []).map((entry) => ({
        ...entry,
        when: moment.format(new Date(entry.createdAt)),
        actionLabel: t(`platform.events.action.${entry.action}`),
      })),
    },
    settings: {
      loading: settings.isPending,
      values: settings.data,
      errors: settingsErrors,
      submit: submitSettings,
      form: settingsForm.form,
      changed: settingsForm.dirty,
      saving: save.isPending,
    },
  };
};

export type PlatformState = ReturnType<typeof usePlatform>;
