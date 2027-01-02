"use client";

import { AiNote, Button, Panel } from "@hostaria/design-system";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { problem, success } from "@/lib/notice";
import { Typed } from "@/lib/typed";
import { day } from "@/modules/hotels/desk";
import { type Draft, guestApi, type Said } from "./guestApi";

/** As many as the server takes: older ones are left behind, in pairs so a guest's goes first. */
const SENT = 39;

const DOCUMENTS: Record<string, string> = { dni: "DNI", passport: "Passport", tie: "TIE" };

const Person = ({ person }: { person: Draft["travellers"][number] }) => {
  const rows = [
    ["Born", `${day(person.birthDate)}, ${person.sex}, ${person.nationality}`],
    [
      "Document",
      person.documentNumber
        ? [DOCUMENTS[person.documentType ?? ""], person.documentNumber, person.documentSupport]
            .filter(Boolean)
            .join(" ")
        : null,
    ],
    ["Address", `${person.address}, ${person.postcode} ${person.city}, ${person.country}`],
    ["Contact", [person.phone, person.email].filter(Boolean).join(", ")],
    ["Relation", person.kinship],
  ].filter(([, value]) => value);
  return (
    <div className="flex flex-col gap-tight border-t border-line pt-item first:border-t-0 first:pt-0">
      <h3 className="font-semibold">
        {[person.firstName, person.lastName, person.secondLastName].filter(Boolean).join(" ")}
      </h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-group gap-y-hair wrap-anywhere">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
};

/** Online check-in as a conversation. The AI prepares the details; the guest sends them. */
export const GuestChat = ({
  token,
  firstName,
  onSaved,
}: {
  token: string;
  firstName: string;
  onSaved: () => Promise<void>;
}) => {
  const [said, setSaid] = useState<Said[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"asking" | "saving">();
  const end = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: follows what is added
  useEffect(() => {
    if (said.length) end.current?.scrollIntoView?.({ block: "nearest" });
  }, [said.length, busy]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const question = text.trim();
    if (!question || busy) return;
    const all: Said[] = [...said, { role: "user", text: question }];
    setSaid(all);
    setText("");
    setBusy("asking");
    // Whatever was shown may be about to change.
    setDraft(null);
    try {
      const reply = await guestApi<{ answer: string; draft: Draft | null }>(token, "chat", "POST", {
        messages: all.slice(-SENT).map((each) => ({ ...each, text: each.text.slice(0, 2000) })),
      });
      setSaid([...all, { role: "assistant", text: reply.answer }]);
      setDraft(reply.draft);
    } catch (cause) {
      problem(cause);
      setSaid(said);
      setText(question);
    }
    setBusy(undefined);
  };

  const confirm = async () => {
    setBusy("saving");
    try {
      await guestApi(token, "stay", "PUT", draft);
      success("Your details are saved");
      await onSaved();
    } catch (cause) {
      problem(cause);
    }
    setBusy(undefined);
  };

  const bubble =
    "max-w-[85%] animate-msg-in whitespace-pre-wrap rounded-field px-group py-item wrap-anywhere";
  return (
    <div className="flex flex-col gap-group">
      <Panel title="Check in by chatting">
        <AiNote>
          An AI (Claude, by Anthropic) reads what you write here. Document numbers, phones and
          emails are hidden from it when it recognises them.
        </AiNote>
        <div role="log" aria-live="polite" className="flex flex-col gap-item">
          <p className={`${bubble} self-start bg-ground`}>
            Hi {firstName}. Tell me about yourself and whoever is coming with you, in your own words
            and in your language. You can also ask me about the hotel. To start: your full name,
            date of birth and nationality.
          </p>
          {said.map((each, index) => (
            <p
              // biome-ignore lint/suspicious/noArrayIndexKey: the talk only grows
              key={index}
              className={`${bubble} ${each.role === "user" ? "self-end bg-action text-white" : "self-start bg-ground"}`}
            >
              {each.role === "assistant" ? <Typed text={each.text} /> : each.text}
            </p>
          ))}
          {busy === "asking" ? (
            <p className={`${bubble} self-start bg-ground text-muted`}>Writing…</p>
          ) : null}
          <div ref={end} />
        </div>
        <form onSubmit={send} className="flex items-end gap-near">
          <textarea
            aria-label="Your message"
            name="message"
            autoComplete="off"
            rows={2}
            maxLength={2000}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) void send(event);
            }}
            className="min-w-0 flex-1 rounded-field border border-line-strong bg-surface px-group py-near"
          />
          <Button type="submit" variant="primary" busy={Boolean(busy)} disabled={!text.trim()}>
            Send
          </Button>
        </form>
      </Panel>
      {draft ? (
        <Panel title="Check your details">
          {draft.travellers.map((person, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list, replaced whole
            <Person key={index} person={person} />
          ))}
          {draft.arrivalTime ? <p>Arriving around {draft.arrivalTime}.</p> : null}
          <p className="text-small text-muted">
            Spanish law (Royal Decree 933/2021) requires the hotel to collect these details and keep
            them for three years. If something is wrong, say so in the chat.
          </p>
          <Button variant="primary" className="self-end" busy={Boolean(busy)} onClick={confirm}>
            {busy === "saving" ? "Saving…" : "Complete check-in"}
          </Button>
        </Panel>
      ) : null}
    </div>
  );
};
