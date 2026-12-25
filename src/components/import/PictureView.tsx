"use client";

import { Minus, Plus, Scan, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import type { Box } from "@/lib/client/import/locate";
import { cx } from "../ui/cx";
import { IconButton } from "../ui/IconButton";
import { Modal } from "../ui/Modal";

export type Shown = { url: string; width: number; height: number };

/** Part of the picture, blown up to fill a space: one class, with a little of what's around it. */
export const Crop = ({ picture, box, shape, className }: { picture: Shown; box: Box; /** Width over height. */ shape: number; className?: string }) => {
  const pad = 0.1;
  const natural = picture.width / picture.height;
  // As shares of the picture, grown to the shape of the space so nothing's stretched.
  let w = box.w * (1 + pad);
  let h = Math.min(1, box.h + (box.w * natural * pad));
  if ((w / h) * natural < shape) w = (h * shape) / natural;
  else h = (w * natural) / shape;
  const x = Math.min(Math.max(0, box.x - (box.w * pad) / 2 - (w - box.w * (1 + pad)) * 0.12), Math.max(0, 1 - w));
  const y = Math.min(Math.max(0, box.y + box.h / 2 - h / 2), Math.max(0, 1 - h));
  return (
    <span className={cx("crop", className)} style={{ aspectRatio: String(shape) }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- it's the student's own file, straight from this device */}
      <img src={picture.url} alt="" draggable={false} style={{ width: `${100 / w}%`, left: `${(-x / w) * 100}%`, top: `${(-y / h) * 100}%` }} />
    </span>
  );
};

/** All of it, small. */
export const Whole = ({ picture }: { picture: Shown }) => (
  // eslint-disable-next-line @next/next/no-img-element -- it's the student's own file, straight from this device
  <img src={picture.url} alt="" width={picture.width} height={picture.height} draggable={false} className="max-h-56 w-full object-contain" />
);

type View = { x: number; y: number; scale: number };
const MOST = 8;

/** The picture to move around in: drag, pinch, scroll, double-click, or the arrow and plus and minus keys. */
const Explorer = ({ picture, box }: { picture: Shown; box: Box | null }) => {
  const frame = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ x: 0, y: 0, scale: 1 });
  const fingers = useRef(new Map<number, { x: number; y: number }>());

  /** The size it is when all of it fits. */
  const fitted = useCallback(() => {
    const { clientWidth: w, clientHeight: h } = frame.current!;
    const scale = Math.min(w / picture.width, h / picture.height);
    return { w, h, width: picture.width * scale, height: picture.height * scale };
  }, [picture]);

  const show = useCallback((next: View, glide = false) => {
    const { w, h, width, height } = fitted();
    const scale = Math.min(MOST, Math.max(1, next.scale));
    // It can't be lost off the edge, and sits in the middle when it's smaller than the space.
    const keep = (at: number, size: number, space: number) => (size <= space ? (space - size) / 2 : Math.min(0, Math.max(space - size, at)));
    view.current = { scale, x: keep(next.x, width * scale, w), y: keep(next.y, height * scale, h) };
    const el = sheet.current!;
    el.style.transition = glide ? "transform 260ms var(--ease-out)" : "none";
    el.style.transform = `translate(${view.current.x}px, ${view.current.y}px) scale(${scale})`;
    el.style.setProperty("--scale", String(scale)); // the outline stays the same width
  }, [fitted]);

  const zoom = useCallback((by: number, at?: { x: number; y: number }, glide = false) => {
    const { w, h } = fitted();
    const [px, py] = [at?.x ?? w / 2, at?.y ?? h / 2];
    const { x, y, scale } = view.current;
    const next = Math.min(MOST, Math.max(1, scale * by));
    show({ scale: next, x: px - ((px - x) * next) / scale, y: py - ((py - y) * next) / scale }, glide);
  }, [fitted, show]);

  const home = useCallback((glide: boolean) => {
    if (!box) return show({ x: 0, y: 0, scale: 1 }, glide);
    const { w, h, width, height } = fitted();
    // Close enough to read, but not so close that it's only blur.
    const sharp = (picture.width / width) * 1.4;
    const scale = Math.min(MOST, Math.max(1, Math.min((w * 0.62) / (box.w * width), (h * 0.5) / (box.h * height), sharp)));
    show({ scale, x: w / 2 - (box.x + box.w / 2) * width * scale, y: h / 2 - (box.y + box.h / 2) * height * scale }, glide);
  }, [box, fitted, picture, show]);

  useLayoutEffect(() => {
    const { width, height } = fitted();
    Object.assign(sheet.current!.style, { width: `${width}px`, height: `${height}px` });
    home(false);
    const resized = new ResizeObserver(() => {
      const size = fitted();
      Object.assign(sheet.current!.style, { width: `${size.width}px`, height: `${size.height}px` });
      show(view.current);
    });
    resized.observe(frame.current!);
    return () => resized.disconnect();
  }, [fitted, home, show]);

  useEffect(() => {
    const el = frame.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      zoom(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0018)), { x: event.clientX - rect.left, y: event.clientY - rect.top });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoom]);

  const spot = (event: PointerEvent) => {
    const rect = frame.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const onDown = (event: PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, spot(event));
  };
  const onMove = (event: PointerEvent) => {
    const before = fingers.current.get(event.pointerId);
    if (!before) return;
    const now = spot(event);
    const other = [...fingers.current].find(([id]) => id !== event.pointerId)?.[1];
    fingers.current.set(event.pointerId, now);
    const { x, y, scale } = view.current;
    if (!other) return show({ scale, x: x + now.x - before.x, y: y + now.y - before.y });
    const apart = (a: { x: number; y: number }) => Math.max(1, Math.hypot(a.x - other.x, a.y - other.y));
    zoom(apart(now) / apart(before), { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 });
  };
  const onUp = (event: PointerEvent) => { fingers.current.delete(event.pointerId); };
  const onKeyDown = (event: KeyboardEvent) => {
    const { x, y, scale } = view.current;
    const by: Record<string, () => void> = {
      ArrowLeft: () => show({ scale, x: x + 60, y }, true), ArrowRight: () => show({ scale, x: x - 60, y }, true),
      ArrowUp: () => show({ scale, x, y: y + 60 }, true), ArrowDown: () => show({ scale, x, y: y - 60 }, true),
      "+": () => zoom(1.5, undefined, true), "=": () => zoom(1.5, undefined, true), "-": () => zoom(1 / 1.5, undefined, true), "0": () => show({ x: 0, y: 0, scale: 1 }, true),
    };
    if (!by[event.key] || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    by[event.key]();
  };

  return (
    <div className="explorer">
      <div
        ref={frame} tabIndex={0} role="group" aria-label="Your picture. Drag to move around it, and scroll or pinch to zoom." className="explorer__frame"
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKeyDown}
        onDoubleClick={(event) => (view.current.scale > 1.2 ? show({ x: 0, y: 0, scale: 1 }, true) : zoom(3, { x: event.clientX - frame.current!.getBoundingClientRect().left, y: event.clientY - frame.current!.getBoundingClientRect().top }, true))}
      >
        <div ref={sheet} className="explorer__sheet">
          {/* eslint-disable-next-line @next/next/no-img-element -- it's the student's own file, straight from this device */}
          <img src={picture.url} alt="Your picture of the timetable" draggable={false} />
          {box && <span aria-hidden className="explorer__box" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` } as CSSProperties} />}
        </div>
      </div>
      <div className="explorer__tools">
        <IconButton label="Zoom out" size="sm" onClick={() => zoom(1 / 1.6, undefined, true)}><Minus size={16} /></IconButton>
        <IconButton label="Show all of it" size="sm" onClick={() => show({ x: 0, y: 0, scale: 1 }, true)}><Scan size={16} /></IconButton>
        <IconButton label="Zoom in" size="sm" onClick={() => zoom(1.6, undefined, true)}><Plus size={16} /></IconButton>
      </div>
    </div>
  );
};

/** The whole picture, as big as the window lets it be. */
export const PictureDialog = ({ picture, box, open, onClose }: { picture: Shown; box: Box | null; open: boolean; onClose: () => void }) => (
  <Modal open={open} onClose={onClose} kind="dialog" label="Your picture" width="min(100% - 3rem, 84rem)" className="modal--picture">
    <Explorer picture={picture} box={box} />
    <IconButton label="Close" onClick={onClose} className="explorer__close" data-autofocus><X size={18} /></IconButton>
  </Modal>
);
