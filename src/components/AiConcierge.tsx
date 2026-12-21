"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MessageCircle, Send, Sparkles, X } from "lucide-react";

import { property, type Faq } from "@/data/property";
import { useLanguage } from "@/hooks/use-language";
import { findFaq } from "@/lib/concierge";
import { cn } from "@/lib/utils";

/** Messages keep a reference to the FAQ, so the chat follows the active language. */
type Message =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "user"; faq: Faq }
  | { id: number; role: "bot"; faq: Faq | null };

const TYPING_MS = 800;

export function AiConcierge() {
  const { t, tr } = useLanguage();
  const { concierge } = property;
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const nextId = useRef(1);
  const timer = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, typing, open]);

  const ask = (question: { faq: Faq } | { text: string }) => {
    if (typing) return;
    const faq = "faq" in question ? question.faq : findFaq(question.text, concierge.faqs);
    const id = nextId.current;
    nextId.current += 2;
    setMessages((current) => [...current, { id, role: "user", ...question }]);
    setTyping(true);
    timer.current = window.setTimeout(() => {
      setMessages((current) => [...current, { id: id + 1, role: "bot", faq }]);
      setTyping(false);
    }, TYPING_MS);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || typing) return;
    setDraft("");
    ask({ text });
  };

  const bubble = "max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed";
  const botBubble = cn(bubble, "rounded-bl-md bg-muted");
  const userBubble = cn(bubble, "ml-auto rounded-br-md bg-primary text-primary-foreground");

  return (
    <div className="fixed right-4 bottom-24 z-40 flex flex-col items-end gap-3 lg:right-6 lg:bottom-6">
      {open && (
        <section
          role="dialog"
          aria-label={t.concierge.title}
          className="flex h-[min(34rem,calc(100dvh-12rem))] w-[min(23rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl border bg-card shadow-soft"
        >
          <header className="flex items-center gap-3 bg-primary px-4 py-3 text-primary-foreground">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15">
              <Sparkles className="size-4" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{t.concierge.title}</p>
              <p className="truncate text-xs text-primary-foreground/75">{t.concierge.subtitle}</p>
            </div>
            <button
              type="button"
              aria-label={t.concierge.close}
              onClick={() => setOpen(false)}
              className="flex size-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-primary-foreground/15"
            >
              <X className="size-4" />
            </button>
          </header>

          <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            <p className={botBubble}>{tr(concierge.greeting)}</p>
            {messages.map((message) =>
              message.role === "user" ? (
                <p key={message.id} className={userBubble}>
                  {"faq" in message ? tr(message.faq.question) : message.text}
                </p>
              ) : (
                <p key={message.id} className={botBubble} data-testid="concierge-answer">
                  {tr(message.faq ? message.faq.answer : concierge.fallback)}
                </p>
              ),
            )}
            {typing && (
              <p className={cn(botBubble, "flex w-fit items-center gap-1")} role="status">
                <span className="sr-only">{t.concierge.typing}</span>
                {[0, 150, 300].map((delay) => (
                  <span
                    key={delay}
                    aria-hidden
                    className="size-1.5 animate-bounce rounded-full bg-muted-foreground motion-reduce:animate-none"
                    style={{ animationDelay: `${delay}ms` }}
                  />
                ))}
              </p>
            )}
          </div>

          <div className="border-t px-4 pt-3 pb-4">
            <p className="text-xs font-medium text-muted-foreground">{t.concierge.suggested}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {concierge.faqs
                .filter((faq) => faq.suggested)
                .map((faq) => (
                  <button
                    key={faq.id}
                    type="button"
                    disabled={typing}
                    onClick={() => ask({ faq })}
                    className="rounded-full border px-3 py-1.5 text-left text-xs transition-colors hover:border-primary hover:bg-accent disabled:opacity-50"
                  >
                    {tr(faq.question)}
                  </button>
                ))}
            </div>
            <form onSubmit={submit} className="mt-3 flex items-center gap-2">
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                aria-label={t.concierge.inputLabel}
                placeholder={t.concierge.placeholder}
                className="min-h-11 min-w-0 flex-1 rounded-full border bg-background px-4 text-base outline-hidden focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
              />
              <button
                type="submit"
                aria-label={t.concierge.send}
                disabled={!draft.trim() || typing}
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-40"
              >
                <Send className="size-4" />
              </button>
            </form>
          </div>
        </section>
      )}

      <div className="flex items-center gap-2">
        {!open && (
          <span
            aria-hidden
            className="rounded-full border bg-card px-3 py-1.5 text-xs font-medium shadow-soft"
          >
            {t.concierge.tooltip}
          </span>
        )}
        <button
          type="button"
          aria-label={open ? t.concierge.close : t.concierge.open}
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-soft transition-transform hover:scale-105"
        >
          {open ? <X className="size-5" /> : <MessageCircle className="size-6" />}
        </button>
      </div>
    </div>
  );
}
