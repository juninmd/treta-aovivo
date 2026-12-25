import { speakerPhoto } from "../core/score";
import type { Speaker } from "../core/types";

/** As many as the voices a debate can have (`maxSpeakers`), so no two people share a colour. */
export const SPEAKER_COLORS = 8;

export const speakerColor = (id: number) => `var(--s${(id % SPEAKER_COLORS) + 1})`;

export const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "?";

export function Avatar({ speaker, size = "" }: { speaker: Speaker | undefined; size?: "" | "lg" | "xl" }) {
  if (!speaker) return <span className={`av ${size}`} aria-hidden="true">?</span>;
  const photo = speakerPhoto(speaker);
  return (
    <span className={`av ${size}`} style={{ ["--c" as string]: speakerColor(speaker.id) }} aria-hidden="true">
      {photo ? <img src={photo} alt="" /> : initials(speaker.name)}
    </span>
  );
}

/** Marks an input as wrong and ties it to its `FieldError`; nothing when there is no message. */
export const invalid = (id: string, message: string | undefined) => (message ? { "aria-invalid": true, "aria-describedby": `${id}-error` } : {});

export function FieldError({ id, message }: { id: string; message: string | undefined }) {
  return message ? <span className="err" id={`${id}-error`}>{message}</span> : null;
}

export function playClips(clips: string[]) {
  const queue = [...clips];
  const next = () => {
    const c = queue.shift();
    if (!c) return;
    const a = new Audio(`data:audio/wav;base64,${c}`);
    a.onended = next;
    // A refused clip (autoplay policy, bad data) must not stop the rest of the moment.
    a.play().catch(next);
  };
  next();
}
