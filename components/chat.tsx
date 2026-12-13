"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Prompt } from "@/components/typed";

type Message = {
  id: number;
  role: "user" | "assistant";
  content: string;
  failed?: boolean;
};

const MAX_HISTORY = 12;

export function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);

  useEffect(() => {
    // preventScroll keeps the page at the top on load; skip touch devices so
    // the keyboard doesn't open by itself.
    if (window.matchMedia("(pointer: fine)").matches) {
      inputRef.current?.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    if (messages.length) inputRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const question = input.trim();
    if (!question || isLoading) return;

    const history = messages
      .filter((m) => m.content && !m.failed)
      .slice(-MAX_HISTORY)
      .map(({ role, content }) => ({ role, content }));
    const replyId = nextId.current + 1;
    nextId.current += 2;
    setMessages((prev) => [
      ...prev,
      { id: replyId - 1, role: "user", content: question },
      { id: replyId, role: "assistant", content: "" },
    ]);
    setInput("");
    setIsLoading(true);

    const updateReply = (change: (m: Message) => Message) =>
      setMessages((prev) => prev.map((m) => (m.id === replyId ? change(m) : m)));

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: question, history }),
      });
      if (!res.ok || !res.body) throw new Error(`Chat request failed: ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let received = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        if (!text) continue;
        received = true;
        updateReply((m) => ({ ...m, content: m.content + text }));
      }
      if (!received) throw new Error("Chat reply was empty");
    } catch {
      // Keep whatever arrived; otherwise show the fallback below.
      updateReply((m) => (m.content ? m : { ...m, failed: true }));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div>
      {messages.length > 0 && (
        <div className="mb-6 space-y-4 border-t border-term-border pt-4" aria-live="polite">
          {messages.map((message) =>
            message.role === "user" ? (
              <div key={message.id} className="leading-relaxed">
                <Prompt user="user" />{" "}
                <span className="whitespace-pre-wrap break-words text-term-muted">
                  {message.content}
                </span>
              </div>
            ) : (
              <div key={message.id}>
                <Prompt />
                <div className="mt-1 whitespace-pre-wrap break-words pl-2 leading-relaxed">
                  {message.failed ? (
                    <>
                      I can&apos;t answer questions right now. Email me at{" "}
                      <a
                        href="mailto:tmickleydoyle@gmail.com"
                        className="text-term-link underline-offset-4 hover:underline"
                      >
                        tmickleydoyle@gmail.com
                      </a>{" "}
                      and I&apos;ll answer myself.
                    </>
                  ) : (
                    message.content || <span className="animate-pulse">Thinking...</span>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      )}

      <form onSubmit={send} className="flex w-full min-w-0 items-center gap-2">
        <Prompt user="user" />
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={1000}
          enterKeyHint="send"
          autoComplete="off"
          aria-label="Ask a question about Thomas"
          placeholder="Ask about my work, e.g. how do you test a model before it ships?"
          className="min-w-0 flex-1 bg-transparent text-term-strong caret-term-prompt outline-none placeholder:text-term-faint"
        />
      </form>
    </div>
  );
}
