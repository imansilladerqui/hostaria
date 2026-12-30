"use client";

import { ArrowUp, Paperclip, RotateCcw } from "lucide-react";
import { Spark } from "@/components/brand";
import { Loading } from "@/components/ui/loading";
import { useTranslation } from "@/lib/useTranslation";
import { cn } from "@/lib/utils";
import { useAiHistory } from "../useAiHistory";
import { type ChatState, useChat } from "../useChat";
import { useReview } from "../useReview";
import { ImportAssistant } from "./importDialog";

/**
 * Capa 3 · la sección hostar.ia: el chat para preguntar lo que sea del hotel, con el aspecto de
 * la conversación de la landing. Al lado, lo que hay propuesto en cada sección y el registro.
 */
export const HostariaView = ({ question }: { question: string | null }) => {
  const state = useChat(question);
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-6 pb-6 text-white">
      {/*
       * La noche de la landing ocupa toda la pantalla, también detrás de las franjas de arriba
       * (soporte, avisos): un fondo fijo, detrás de todo, que empieza donde acaba el menú.
       */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[#0a0e18] bg-[radial-gradient(60%_40%_at_50%_0%,rgb(140_152_242/0.18),transparent)] lg:left-[220px]"
      />
      <header className="flex flex-col items-center gap-2 text-center">
        {/* La chispa del logo, en su color, sobre la noche: no un círculo claro con la chispa oscura. */}
        <span className="flex size-12 animate-breathe items-center justify-center text-ai drop-shadow-[0_0_18px_rgb(140_152_242/0.6)]">
          <Spark size={40} />
        </span>
        <h1 className="font-display text-3xl font-bold tracking-tight">
          <span className="animate-aurora text-aurora">hostar.ia</span>
        </h1>
        <p className="max-w-xl text-sm text-ai-ink">{t("ai.chat.intro")}</p>
      </header>

      <div className="grid w-full items-start gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Chat state={state} />
        <div className="flex flex-col gap-5">
          <ReviewPanel />
          <AskedLog />
        </div>
      </div>
    </div>
  );
};

const Chat = ({ state }: { state: ChatState }) => {
  const { t } = useTranslation();
  const empty = state.messages.length === 0 && !state.asking;
  return (
    <section
      aria-label={t("ai.chat.title")}
      className="ai-glass flex min-h-[520px] flex-col rounded-[26px] px-4 pt-5 pb-3 sm:px-5"
    >
      <div className="flex items-center gap-2 pb-3">
        <h2 className="font-display text-sm font-semibold text-ai-ink">{t("ai.chat.title")}</h2>
        {state.canClear && (
          <button
            type="button"
            onClick={state.clear}
            disabled={state.clearing}
            className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-ai-ink transition-colors hover:bg-white/5 hover:text-white disabled:opacity-50"
          >
            <RotateCcw aria-hidden="true" size={13} />
            {t("ai.chat.clear")}
          </button>
        )}
      </div>

      <div
        role="log"
        aria-live="polite"
        className="flex max-h-[62vh] flex-1 flex-col gap-3 overflow-y-auto px-1 pb-4"
      >
        {state.loading ? (
          <Loading label={t("ai.chat.title")} tone="dark" />
        ) : empty ? (
          <div className="m-auto flex flex-col items-center gap-4 py-10 text-center">
            <p className="font-display text-xl font-semibold">{t("ai.chat.emptyTitle")}</p>
            <p className="max-w-sm text-sm text-ai-ink">{t("ai.chat.emptyBody")}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {state.suggestions.map((suggestion) => (
                <button
                  key={suggestion.label}
                  type="button"
                  onClick={suggestion.ask}
                  className="cursor-pointer rounded-full border border-ai-line bg-ai-raised px-3.5 py-2 text-[13px] text-ai-ink transition-colors hover:border-ai hover:text-white"
                >
                  {suggestion.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {state.messages.map((message) =>
              message.mine ? (
                <UserBubble key={message.id} text={message.text} />
              ) : (
                <AiBubble key={message.id} message={message} />
              ),
            )}
            {state.asking && (
              <>
                <UserBubble text={state.asking} />
                <div className="flex animate-msg-in items-start gap-2.5">
                  <Avatar />
                  <div
                    role="status"
                    aria-label={t("ai.chat.thinking")}
                    className="flex gap-1 rounded-[4px_18px_18px_18px] border border-ai-line bg-[#1f2840] px-4 py-4"
                  >
                    {[0, 150, 300].map((delay) => (
                      <span
                        key={delay}
                        style={{ animationDelay: `${delay}ms` }}
                        className="size-1.5 animate-typing rounded-full bg-ai"
                      />
                    ))}
                  </div>
                </div>
              </>
            )}
          </>
        )}
        <div ref={state.end} />
      </div>

      {state.attachProblem && (
        <p role="alert" className="text-[13px] text-ai-ink">
          {state.attachProblem}
        </p>
      )}
      <form
        onSubmit={state.submit}
        onDragOver={(event) => event.preventDefault()}
        onDrop={state.drop}
        className="flex items-center gap-2 rounded-full border border-white/10 bg-[#0a0e18]/60 py-1.5 pr-1.5 pl-2 focus-within:border-ai"
      >
        <label
          title={t("ai.chat.attach")}
          className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-ai-ink hover:bg-white/10 hover:text-white"
        >
          <span className="sr-only">{t("ai.chat.attach")}</span>
          <Paperclip aria-hidden="true" size={18} />
          <input
            type="file"
            className="sr-only"
            accept=".xlsx,.xls,.csv,.tsv,.txt"
            multiple
            onChange={(event) => {
              state.attach(event.target.files);
              event.target.value = "";
            }}
          />
        </label>
        <label htmlFor="ask-hostaria" className="sr-only">
          {t("ai.chat.placeholder")}
        </label>
        <input
          id="ask-hostaria"
          value={state.draft}
          onChange={(event) => state.setDraft(event.target.value)}
          placeholder={t("ai.chat.placeholder")}
          maxLength={1000}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[15px] text-white placeholder:text-ai-ink/60"
        />
        <button
          type="submit"
          aria-label={t("ai.chat.send")}
          disabled={!state.canSend}
          className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-aurora text-ai-surface transition-opacity disabled:cursor-default disabled:opacity-40"
        >
          <ArrowUp aria-hidden="true" size={18} strokeWidth={2.4} />
        </button>
      </form>
      <ImportAssistant state={state.importer} />
    </section>
  );
};

const Avatar = () => (
  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full border border-ai-line bg-ai-raised text-ai">
    <Spark size={15} />
  </span>
);

const UserBubble = ({ text }: { text: string }) => (
  <p className="max-w-[80%] animate-msg-in self-end rounded-[18px_18px_4px_18px] bg-action px-4 py-2.5 text-[15px] whitespace-pre-wrap text-white">
    {text}
  </p>
);

const AiBubble = ({ message }: { message: ChatState["messages"][number] }) => {
  const { action } = message;
  return (
    <div className="flex max-w-[92%] animate-msg-in items-start gap-2.5">
      <Avatar />
      <div className="flex flex-col gap-2.5 rounded-[4px_18px_18px_18px] border border-ai-line bg-[#1f2840] px-4 py-3 text-[15px] leading-relaxed text-ai-ink">
        <p className="whitespace-pre-wrap">{message.text}</p>
        {action && <ActionCard action={action} />}
        <span className="text-[11px] text-ai-ink/60">{message.time}</span>
      </div>
    </div>
  );
};

type ChatAction = NonNullable<ChatState["messages"][number]["action"]>;

/** Lo que cambiaría una propuesta, con «Confirmar» y «Descartar» (o su estado, si ya se decidió). */
const ActionCard = ({ action }: { action: ChatAction }) => {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-ai-line bg-[#0a0e18]/50 p-3">
      <ul className="flex flex-col gap-1 text-[13px] text-white">
        {action.changes.map((change) => (
          <li key={change} className="flex gap-2">
            <span aria-hidden="true" className="text-ai">
              →
            </span>
            {change}
          </li>
        ))}
      </ul>
      {action.open && action.armed ? (
        // Segundo paso: «¿seguro?». Si hace falta una clave, se escribe aquí, no en el chat.
        <div className="flex flex-col gap-2 border-t border-ai-line pt-2">
          <p className="text-[13px] font-semibold text-white">{t("ai.confirm.sure")}</p>
          {action.fields.map((field) => (
            <label key={field.name} className="flex flex-col gap-1 text-xs text-ai-ink">
              {t("ai.confirm.secret", { field: field.name })}
              <input
                type="password"
                autoComplete="off"
                value={field.value}
                onChange={(event) => field.set(event.target.value)}
                className="h-9 rounded-lg border border-ai-line bg-[#0a0e18]/60 px-3 text-[13px] text-white focus:border-ai focus:outline-none"
              />
            </label>
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={action.busy || !action.ready}
              onClick={action.apply}
              className="h-9 animate-aurora cursor-pointer rounded-full bg-aurora px-4 text-[13px] font-semibold text-ai-surface disabled:opacity-50"
            >
              {t("ai.confirm.apply")}
            </button>
            <button
              type="button"
              disabled={action.busy}
              onClick={action.back}
              className="h-9 cursor-pointer rounded-full border border-ai-line px-4 text-[13px] font-semibold text-ai-ink hover:text-white disabled:opacity-50"
            >
              {t("assistant.back")}
            </button>
          </div>
        </div>
      ) : action.open ? (
        <div className="flex gap-2">
          <button
            type="button"
            disabled={action.busy}
            onClick={action.arm}
            className="h-9 animate-aurora cursor-pointer rounded-full bg-aurora px-4 text-[13px] font-semibold text-ai-surface disabled:opacity-50"
          >
            {t("assistant.confirm")}
          </button>
          <button
            type="button"
            disabled={action.busy}
            onClick={action.reject}
            className="h-9 cursor-pointer rounded-full border border-ai-line px-4 text-[13px] font-semibold text-ai-ink hover:text-white disabled:opacity-50"
          >
            {t("ai.discard")}
          </button>
        </div>
      ) : (
        <span
          className={cn(
            "self-start rounded-full px-2 py-0.5 text-[11px] font-semibold",
            action.tone === "ok" && "bg-ok text-ok-ink",
            action.tone === "danger" && "bg-danger-tint text-danger",
            action.tone !== "ok" && action.tone !== "danger" && "bg-ai-raised text-ai-ink",
          )}
        >
          {action.status}
        </span>
      )}
    </div>
  );
};

/**
 * Lo que mejoraría hostar.ia: la IA mira el hotel cuando cambia algo y propone mejoras, cada
 * una con su propuesta para confirmar o descartar con un clic, como en el chat.
 */
const ReviewPanel = () => {
  const state = useReview();
  const { t } = useTranslation();
  return (
    <aside className="flex flex-col gap-3 rounded-[20px] border border-ai p-5">
      <div className="flex items-start gap-2">
        <h2 className="mr-auto font-display font-semibold">{t("ai.review.title")}</h2>
        <button
          type="button"
          disabled={state.running}
          onClick={state.run}
          className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-ai-line px-3 text-xs font-semibold text-ai-ink hover:text-white disabled:opacity-50"
        >
          <RotateCcw
            aria-hidden="true"
            className={cn("size-3.5", state.running && "animate-spin")}
          />
          {t("ai.review.run")}
        </button>
      </div>
      <p className="text-xs text-ai-ink/80">{t("ai.review.help")}</p>
      {state.running ? (
        <p role="status" className="text-[13px] text-ai-ink">
          {t("ai.review.running")}
        </p>
      ) : state.failed ? (
        <p role="alert" className="text-[13px] text-danger">
          {state.failed}
        </p>
      ) : state.never ? (
        <p className="text-[13px] text-ai-ink">{t("ai.review.never")}</p>
      ) : null}
      {state.summary && !state.running && <p className="text-[13px] text-white">{state.summary}</p>}
      {state.empty && !state.running && (
        <p className="text-[13px] text-ai-ink">{t("ai.review.empty")}</p>
      )}
      {state.suggestions.length > 0 && (
        <ol className="flex flex-col gap-3">
          {state.suggestions.map((suggestion) => (
            <li key={suggestion.id} className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-white">{suggestion.title}</span>
              {suggestion.why && <span className="text-xs text-ai-ink">{suggestion.why}</span>}
              <ActionCard action={suggestion.action} />
            </li>
          ))}
        </ol>
      )}
      {state.reviewedAt && <span className="text-[11px] text-ai-ink/60">{state.reviewedAt}</span>}
    </aside>
  );
};

/** Lo que se pidió a la IA (chat y revisiones) y quién lo decidió: el registro de `ai_actions`. */
const AskedLog = () => {
  const state = useAiHistory();
  const { t } = useTranslation();
  return (
    <aside className="flex flex-col gap-3 rounded-[20px] border border-ai-line p-5">
      <h2 className="font-display font-semibold">{t("assistant.history.title")}</h2>
      {state.entries.length === 0 ? (
        <p className="text-[13px] text-ai-ink">{t("assistant.history.empty")}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {state.entries.map((entry) => (
            <li key={entry.id} className="flex flex-col gap-0.5 border-l-2 border-ai-line pl-3">
              <span className="flex items-start gap-2 text-[13px] font-semibold">
                <span className="mr-auto">«{entry.prompt}»</span>
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px]",
                    entry.tone === "ok" && "bg-ok text-ok-ink",
                    entry.tone === "danger" && "bg-danger-tint text-danger",
                    entry.tone !== "ok" && entry.tone !== "danger" && "bg-ai-raised text-ai-ink",
                  )}
                >
                  {entry.status}
                </span>
              </span>
              {entry.detail && (
                <span title={entry.detail} className="line-clamp-2 text-xs text-ai-ink">
                  {entry.detail}
                </span>
              )}
              <span className="text-xs text-ai-ink/70">{entry.meta}</span>
            </li>
          ))}
        </ol>
      )}
      {state.hasMore && (
        <button
          type="button"
          onClick={state.showMore}
          className="w-fit cursor-pointer text-[13px] font-semibold text-ai hover:underline"
        >
          {t("assistant.history.more")}
        </button>
      )}
    </aside>
  );
};
