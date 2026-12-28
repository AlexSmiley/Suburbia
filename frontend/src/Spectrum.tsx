import { PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import type { PostcodeRecord } from "./api";

export type Directory = Record<string, PostcodeRecord[]>;

interface Props {
  directory: Directory;
  /** State to light up. */
  selected?: string;
  /** Interval to light up; with onRange it can be dragged. */
  range?: [number, number];
  onRange?: (from: number, to: number) => void;
  onPick?: (state: string) => void;
}

interface Entry {
  code: number;
  state: string;
  names: string[];
}

const STEP = 4; // CSS pixels per bar
const AXIS = 44; // height kept for the scale under the bars
const pad = (code: number) => String(code).padStart(4, "0");

/** Every postcode from 0000 to 9999 on one line; a bar's height is the number of suburbs there. */
export default function Spectrum({ directory, selected, range, onRange, onPick }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hover, setHover] = useState<number | null>(null);
  const anchor = useRef<number | null>(null);

  const entries = useMemo<Entry[]>(
    () =>
      Object.entries(directory)
        .flatMap(([state, records]) =>
          records.map((record) => ({ code: Number(record.postcode), state, names: record.name })),
        )
        .sort((a, b) => a.code - b.code),
    [directory],
  );

  useEffect(() => {
    const node = canvas.current!;
    const observer = new ResizeObserver(() =>
      setSize({ width: node.clientWidth, height: node.clientHeight }),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const [from, to] = range ?? [-1, -1];
  useEffect(() => {
    const node = canvas.current!;
    const { width, height } = size;
    const context = node.getContext("2d");
    if (!context || !width) return;
    const ratio = window.devicePixelRatio || 1;
    node.width = width * ratio;
    node.height = height * ratio;
    context.scale(ratio, ratio);

    const count = Math.ceil(width / STEP);
    const base = height - AXIS;
    const lit = new Array<number>(count).fill(0);
    const all = new Array<number>(count).fill(0);
    for (const entry of entries) {
      const bin = Math.min(count - 1, Math.floor((entry.code / 10000) * count));
      all[bin] += entry.names.length;
      const on = range ? entry.code >= from && entry.code <= to : entry.state === selected;
      if (on) lit[bin] += entry.names.length;
    }
    const peak = Math.max(1, ...all);

    if (range && to >= from) {
      const left = (from / 10000) * width;
      const span = Math.max(2, ((to - from + 1) / 10000) * width);
      context.fillStyle = "rgba(147, 211, 255, 0.1)";
      context.fillRect(left, 0, span, base);
      context.fillStyle = "#e3f4ff";
      context.fillRect(left, 0, 1, base);
      context.fillRect(left + span - 1, 0, 1, base);
    }

    const bright = context.createLinearGradient(0, 0, 0, base);
    bright.addColorStop(0, "#ffffff");
    bright.addColorStop(0.45, "#93d3ff");
    bright.addColorStop(1, "#24577f");
    for (let bin = 0; bin < count; bin++) {
      const tall = (value: number) => (value ? Math.max(3, (value / peak) * (base - 8)) : 0);
      const back = tall(all[bin]);
      context.fillStyle = "rgba(147, 200, 240, 0.24)";
      context.fillRect(bin * STEP, base - (back || 1), 2, back || 1);
      const front = tall(lit[bin]);
      context.fillStyle = bright;
      context.fillRect(bin * STEP, base - front, 2, front);
    }

    context.font = '12px "IBM Plex Sans", sans-serif';
    context.textAlign = "center";
    context.fillStyle = "rgba(147, 200, 240, 0.35)";
    context.fillRect(0, base + 6, width, 1);
    for (let code = 0; code < 10000; code += 250) {
      context.fillRect((code / 10000) * width, base + 6, 1, code % 1000 ? 4 : 9);
    }
    context.fillStyle = "#92a9bc";
    const stride = width < 620 ? 2000 : 1000;
    for (let code = stride; code < 10000; code += stride) {
      context.fillText(pad(code), (code / 10000) * width, base + 32);
    }
  }, [entries, size, selected, range !== undefined, from, to]);

  const codeAt = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    return Math.min(9999, Math.max(0, Math.round(share * 10000)));
  };
  const nearest = (code: number): Entry | undefined =>
    entries.reduce<Entry | undefined>(
      (best, entry) =>
        !best || Math.abs(entry.code - code) < Math.abs(best.code - code) ? entry : best,
      undefined,
    );
  const near = hover === null ? undefined : nearest(hover);

  function move(event: PointerEvent<HTMLCanvasElement>) {
    const code = codeAt(event);
    setHover(code);
    if (onRange && anchor.current !== null) {
      onRange(Math.min(anchor.current, code), Math.max(anchor.current, code));
    }
  }

  let caption = onRange
    ? "Drag across the bars to choose a range."
    : onPick
      ? "Each bar counts the suburbs around one postcode. Select a bar to open its state."
      : "Each bar counts the suburbs around one postcode.";
  if (near) {
    const more = near.names.length > 3 ? ` and ${near.names.length - 3} more` : "";
    caption = `${pad(near.code)} ${near.state}: ${near.names.slice(0, 3).join(", ")}${more}`;
  }

  return (
    <figure className="spectrum">
      <canvas
        ref={canvas}
        role="img"
        aria-label="Number of suburbs at each Australian postcode, from 0000 to 9999"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          anchor.current = codeAt(event);
          setHover(anchor.current);
        }}
        onPointerMove={move}
        onPointerUp={(event) => {
          anchor.current = null;
          const hit = onPick && nearest(codeAt(event));
          if (hit) onPick(hit.state);
        }}
        onPointerCancel={() => (anchor.current = null)}
        onPointerLeave={() => setHover(null)}
      />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
