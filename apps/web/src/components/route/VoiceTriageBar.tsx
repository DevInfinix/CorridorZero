import { Mic, MicOff, Plus, Send } from "lucide-react";
import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0?: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") {
    return null;
  }
  const win: Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  } = window;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const QUICK_COMMANDS = [
  "activate floods",
  "clear floods",
  "switch to KEM",
  "hold bed",
  "send pre-alert",
] as const;

interface VoiceTriageBarProps {
  lastMessage: string | null;
  onExecute: (transcript: string, mode: "text" | "voice") => void;
}

export function VoiceTriageBar({
  lastMessage,
  onExecute,
}: VoiceTriageBarProps) {
  const [text, setText] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceSupported] = useState(() => getSpeechRecognitionCtor() !== null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) {
      return;
    }
    onExecute(trimmed, "text");
    setText("");
  }

  function handleVoiceToggle() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMenuOpen(true);
      return;
    }
    const recognition = new Ctor();
    recognition.lang = "en-IN";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript.trim()) {
        onExecute(transcript, "voice");
      }
    };
    recognition.onerror = () => {
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognitionRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  return (
    <div className="pointer-events-auto relative flex w-full max-w-[29rem] flex-col items-center gap-1.5">
      {lastMessage ? (
        <p
          role="status"
          aria-live="polite"
          className="smoked-pill max-w-full truncate rounded-full px-3 py-1 font-mono text-[10px] text-on-surface"
        >
          {lastMessage}
        </p>
      ) : null}

      {menuOpen ? (
        <div className="liquid-glass absolute bottom-[calc(100%+8px)] left-0 z-40 flex w-60 flex-col gap-1 rounded-[18px] p-2">
          <span className="px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-muted-mineral">
            Quick Commands
          </span>
          {QUICK_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              onClick={() => {
                onExecute(cmd, "text");
                setMenuOpen(false);
              }}
              className="min-h-9 rounded-[10px] px-2.5 text-left text-[12px] text-on-surface transition-colors hover:bg-white/[0.1]"
            >
              {cmd}
            </button>
          ))}
        </div>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="liquid-pill flex min-h-12 w-full items-center gap-1.5 rounded-full px-2"
      >
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label="Toggle quick voice commands"
          aria-expanded={menuOpen}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-on-surface transition-colors hover:bg-white/[0.16]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>

        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Command: switch to KEM, activate floods..."
          aria-label="Voice triage command input"
          className="min-w-0 flex-1 bg-transparent px-1 text-[12.5px] text-on-surface placeholder:text-muted-mineral focus:outline-none"
        />

        <button
          type="submit"
          aria-label="Run command"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-on-surface transition-colors hover:bg-white/[0.16]"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={handleVoiceToggle}
          aria-label={
            listening
              ? "Stop voice recognition"
              : voiceSupported
                ? "Start voice triage"
                : "Voice unavailable — open quick commands"
          }
          title={
            voiceSupported
              ? "Start voice triage (Web Speech API)"
              : "Browser voice unavailable — click for quick commands"
          }
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${
            listening
              ? "border-signal-vermilion/60 bg-signal-vermilion/25 text-signal-vermilion"
              : "border-white/10 bg-white/[0.08] text-on-surface hover:bg-white/[0.16]"
          }`}
        >
          {listening ? (
            <MicOff className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </form>
    </div>
  );
}
