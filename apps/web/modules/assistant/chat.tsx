"use client";

import { AiNote, ConfirmModal, Spark, Wordmark } from "@hostaria/design-system";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { api, apiStream } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { success } from "@/lib/notice";
import { Typed } from "@/lib/typed";
import { useData } from "@/lib/useData";
import { type Proposal, Proposals } from "@/modules/activity/proposals";
import type { Screen } from "@/modules/hotels/hotelScreen";
import { BookingCard, type BookingDraft } from "./bookingCard";
import { CheckInCard, type CheckInDraft } from "./checkInCard";
import { type Memory, MemoryCard } from "./memoryCard";
import { MemoryList } from "./memoryList";
import { type Form, filled, opened } from "./openForm";

export type Talk = {
  name: string;
  /** False until a model is connected. */
  ready: boolean;
  /** Turned off for this hotel by the platform. */
  off?: boolean;
  conversations: { id: string; title: string }[];
  memories?: Memory[];
};

/** `fresh`: it has just arrived, and is written out. `live`: it is still arriving. */
type Message = { role: "user" | "assistant"; content: string; fresh?: boolean; live?: boolean };

const EXAMPLES = [
  "assistant.whoArrivesToday",
  "assistant.whichRoomsAreFreeThis",
  "assistant.whoHasNotDoneThe",
] as const;

/** Talking with the assistant about one hotel. What it changes, a person confirms here. */
export const Chat = ({ data, run, busy, hotelId }: Screen<Talk> & { hotelId: string }) => {
  const t = useT();
  const path = `hotels/${encodeURIComponent(hotelId)}/assistant`;
  const [open, setOpen] = useState<string>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string>();
  const [past, setPast] = useState(data.conversations);
  const [removing, setRemoving] = useState<{ id: string; title: string }>();
  const [memories, setMemories] = useState(data.memories ?? []);
  const [forgetting, setForgetting] = useState<Memory>();
  const end = useRef<HTMLDivElement>(null);
  /** Counted, so a new form starts afresh. */
  const [form, setForm] = useState<{ asked: Form; number: number }>();
  const proposals = useData<Proposal[]>("proposals");
  const waitingHere = (proposals.data ?? []).filter((each) => each.payload.hotelId === hotelId);

  useEffect(() => setPast(data.conversations), [data.conversations]);
  useEffect(() => setMemories(data.memories ?? []), [data.memories]);
  useEffect(() => {
    if (messages.length) end.current?.scrollIntoView?.({ block: "nearest" });
  }, [messages]);

  const failed = (cause: unknown) =>
    setError(cause instanceof Error ? cause.message : t("assistant.somethingWentWrongTryAgain"));

  const start = () => {
    setOpen(undefined);
    setMessages([]);
    setError(undefined);
    setForm(undefined);
  };

  const show = async (id: string) => {
    setError(undefined);
    try {
      setMessages(await api<Message[]>(`${path}/conversations/${id}`));
      setOpen(id);
      setForm(undefined);
    } catch (cause) {
      failed(cause);
    }
  };

  const decide = async (id: string, decision: "confirm" | "reject") => {
    setError(undefined);
    try {
      await api(`proposals/${id}/${decision}`, "POST");
      success(
        decision === "confirm" ? t("assistant.changeConfirmed") : t("assistant.changeDiscarded"),
      );
    } catch (cause) {
      failed(cause);
    }
    await proposals.reload();
  };

  const close = () => setForm(undefined);
  /** Where the open form is, to keep what is typed in it. */
  const onScreen = useRef<HTMLDivElement>(null);

  const ask = async (question: string) => {
    const asked = question.trim();
    if (!asked || waiting) return;
    const before = messages;
    setError(undefined);
    setText("");
    const mine: Message[] = [...before, { role: "user", content: asked }];
    setMessages(mine);
    setWaiting(true);
    const answered = (content: string, live: boolean) =>
      setMessages(content ? [...mine, { role: "assistant", content, fresh: true, live }] : mine);
    try {
      const reply = await apiStream<{ conversationId: string; answer: string; form?: Form }>(
        `${path}/messages`,
        { text: asked, conversationId: open, form: form && opened(form.asked) },
        (soFar) => answered(soFar, true),
      );
      answered(reply.answer, false);
      const brought = reply.form;
      if (brought) {
        // Read now: it may have been typed in while the answer was on its way.
        setForm((now) => ({
          asked: filled(now?.asked, brought, onScreen.current),
          number: (now?.number ?? 0) + 1,
        }));
      }
      await proposals.reload();
      if (!open) {
        setOpen(reply.conversationId);
        setPast((now) => [{ id: reply.conversationId, title: asked.slice(0, 60) }, ...now]);
      }
    } catch (cause) {
      // Nothing was kept: the question goes back where it was written.
      setMessages(before);
      setText(asked);
      failed(cause);
    }
    setWaiting(false);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    ask(text);
  };

  const forget = (memory: Memory) =>
    run({
      path: `assistant/memories/${memory.id}`,
      method: "DELETE",
      done: t("assistant.forgotten"),
    });

  const remove = async (id: string) => {
    await run({
      path: `assistant/conversations/${id}`,
      method: "DELETE",
      done: t("assistant.conversationDeleted"),
    });
    if (id === open) start();
  };

  return (
    // Its heading is hidden by `globals.css`: the logo stands for it.
    <div className="ai-screen flex flex-col gap-section">
      <div className="flex flex-col items-center gap-near text-center">
        {/* The company's logo. The page's own heading says the name to screen readers. */}
        <div aria-hidden="true">
          <Wordmark size={56} />
        </div>
        <p className="max-w-xl text-body text-muted">{t("assistant.askAboutYourHotelArrivals")}</p>
      </div>

      {data.ready ? (
        <div className="grid items-start gap-section xl:grid-cols-[minmax(0,1fr)_320px]">
          <section
            aria-label={t("assistant.conversation")}
            className="flex min-h-[520px] flex-col rounded-panel border border-ai-line bg-surface px-group pt-section pb-item sm:px-section"
          >
            <div
              role="log"
              aria-live="polite"
              // A form is read whole: the talk grows with it instead of scrolling inside.
              className={`flex flex-1 flex-col gap-item overflow-y-auto px-tight pb-group ${form ? "" : "max-h-[62vh]"}`}
            >
              {messages.length === 0 ? (
                <div className="m-auto flex flex-col items-center gap-group py-page text-center">
                  <p className="font-display text-heading font-semibold">
                    {t("assistant.whatDoYouNeedTo")}
                  </p>
                  <div className="flex flex-wrap justify-center gap-near">
                    {EXAMPLES.map((example) => (
                      <button
                        key={t(example)}
                        type="button"
                        onClick={() => ask(t(example))}
                        className="cursor-pointer rounded-full border border-line bg-ground px-group py-near text-small text-subtle transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:border-ai hover:text-ink active:scale-97"
                      >
                        {t(example)}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((message, index) =>
                  message.role === "user" ? (
                    <p
                      // Messages are only ever added at the end.
                      // biome-ignore lint/suspicious/noArrayIndexKey: a stable, append-only list
                      key={index}
                      className="max-w-[80%] animate-msg-in self-end whitespace-pre-wrap break-words rounded-[18px_18px_4px_18px] bg-action px-group py-item text-lead text-white motion-reduce:animate-none"
                    >
                      <span className="sr-only">{t("assistant.you")} </span>
                      {message.content}
                    </p>
                  ) : (
                    <div
                      // biome-ignore lint/suspicious/noArrayIndexKey: a stable, append-only list
                      key={index}
                      className="flex max-w-[92%] animate-msg-in items-start gap-item motion-reduce:animate-none"
                    >
                      <Face />
                      <p className="min-w-0 whitespace-pre-wrap break-words rounded-[4px_18px_18px_18px] border border-line bg-ground px-group py-item text-lead leading-relaxed">
                        <span className="sr-only">{t("assistant.hostarIa")} </span>
                        {message.fresh ? (
                          <Typed text={message.content} live={message.live} />
                        ) : (
                          message.content
                        )}
                      </p>
                    </div>
                  ),
                )
              )}
              {waiting && messages.at(-1)?.role !== "assistant" ? (
                <div className="flex items-start gap-item">
                  <Face />
                  <div
                    role="status"
                    aria-label={t("assistant.thinking")}
                    className="flex gap-tight rounded-[4px_18px_18px_18px] border border-line bg-ground px-group py-group"
                  >
                    {[0, 150, 300].map((delay) => (
                      <span
                        key={delay}
                        style={{ animationDelay: `${delay}ms` }}
                        className="size-1.5 animate-typing rounded-full bg-ai motion-reduce:animate-none"
                      />
                    ))}
                  </div>
                </div>
              ) : null}
              {form ? (
                <div ref={onScreen}>
                  {form.asked.kind === "memory" ? (
                    <MemoryCard
                      key={form.number}
                      hotelId={hotelId}
                      note={form.asked.note}
                      onKept={(memory) => setMemories((now) => [...now, memory])}
                      onDone={close}
                    />
                  ) : (
                    <Opened key={form.number} hotelId={hotelId} form={form.asked} onDone={close} />
                  )}
                </div>
              ) : null}
              <div ref={end} />
            </div>
            {waitingHere.length ? (
              <div className="flex max-h-[40vh] flex-col gap-item overflow-y-auto px-tight pb-item">
                <Proposals proposals={waitingHere} currentName="" onDecide={decide} />
              </div>
            ) : null}
            {error ? (
              <p role="alert" className="pb-near text-small text-danger">
                {error}
              </p>
            ) : null}
            <form
              onSubmit={submit}
              className="flex items-center gap-near rounded-full border border-line-strong bg-ground py-near pr-near pl-group focus-within:border-ai focus-within:ring-2 focus-within:ring-ai"
            >
              <input
                aria-label={t("assistant.yourQuestion")}
                name="question"
                autoComplete="off"
                maxLength={2000}
                placeholder={t("assistant.writeYourQuestion")}
                value={text}
                onChange={(event) => setText(event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-lead placeholder:text-muted focus-visible:outline-none"
              />
              <button
                type="submit"
                aria-label={t("assistant.send")}
                disabled={waiting || !text.trim()}
                className="flex size-control-sm shrink-0 cursor-pointer items-center justify-center rounded-full bg-aurora text-on-aurora transition duration-150 ease-out-soft enabled:hover:scale-110 enabled:active:scale-95 disabled:cursor-default disabled:opacity-40"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5">
                  <path
                    d="M12 19V5m-6 6 6-6 6 6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </form>
          </section>

          <aside className="flex flex-col gap-item rounded-field border border-line bg-surface p-section">
            <div className="flex items-center gap-near">
              <h2 className="mr-auto font-display font-semibold">{t("assistant.conversations")}</h2>
              <button
                type="button"
                onClick={start}
                disabled={waiting}
                className="cursor-pointer rounded-full border border-line-strong px-item py-near text-caption font-semibold text-subtle hover:text-ink disabled:opacity-50"
              >
                {t("assistant.newConversation")}
              </button>
            </div>
            {past.length === 0 ? (
              <p className="text-small text-muted">{t("assistant.nothingYet")}</p>
            ) : null}
            <ul className="flex flex-col gap-tight">
              {past.map((each) => (
                <li
                  key={each.id}
                  className="flex items-center gap-near border-l-2 border-line pl-item"
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 cursor-pointer truncate py-near text-left text-small text-subtle hover:text-ink aria-[current=true]:font-semibold aria-[current=true]:text-ink"
                    aria-current={each.id === open ? "true" : undefined}
                    disabled={waiting}
                    onClick={() => show(each.id)}
                  >
                    {each.title}
                  </button>
                  <button
                    type="button"
                    aria-label={t("assistant.delete", { title: each.title })}
                    disabled={busy || waiting}
                    onClick={() => setRemoving(each)}
                    className="flex size-compact shrink-0 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-ground hover:text-ink disabled:opacity-50"
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                </li>
              ))}
            </ul>
            <MemoryList memories={memories} disabled={busy || waiting} onRemove={setForgetting} />
          </aside>
        </div>
      ) : (
        <div className="mx-auto max-w-xl">
          <AiNote>
            {data.off ? t("assistant.hostarIaIsTurnedOff") : t("assistant.hostarIaIsNotConnected")}{" "}
            {t("assistant.everythingIsStillDoneFrom")}
          </AiNote>
        </div>
      )}
      {forgetting ? (
        <ConfirmModal
          title={t("assistant.forgetThis")}
          description={t("assistant.willNoLongerBeUsed", { note: forgetting.note })}
          confirm={t("assistant.forgetNote")}
          onClose={() => setForgetting(undefined)}
          onConfirm={() => {
            setForgetting(undefined);
            forget(forgetting);
          }}
        />
      ) : null}
      {removing ? (
        <ConfirmModal
          title={t("assistant.deleteThisConversation")}
          description={t("assistant.cannotBeRecovered", { title: removing.title })}
          confirm={t("assistant.deleteConversation")}
          onClose={() => setRemoving(undefined)}
          onConfirm={() => {
            setRemoving(undefined);
            remove(removing.id);
          }}
        />
      ) : null}
    </div>
  );
};

/** The form the chat asked for, without what only told it apart. */
const Opened = ({
  hotelId,
  form: { kind, ...draft },
  onDone,
}: {
  hotelId: string;
  form: Exclude<Form, { kind: "memory" }>;
  onDone: () => void;
}) =>
  kind === "booking" ? (
    <BookingCard hotelId={hotelId} draft={draft as BookingDraft} onDone={onDone} />
  ) : (
    <CheckInCard hotelId={hotelId} draft={draft as CheckInDraft} onDone={onDone} />
  );

const Face = () => (
  <span className="mt-hair flex size-compact shrink-0 items-center justify-center rounded-full border border-ai-line bg-surface text-ai">
    <Spark size={15} />
  </span>
);
