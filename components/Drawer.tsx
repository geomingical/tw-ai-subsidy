"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Right-side slide-over. Content stays mounted while closing so the slide-out animates.
 * `contentKey` changes on every open so the panel resets to the top.
 */
export function Drawer({
  open,
  contentKey,
  labelledBy,
  onClose,
  children,
}: {
  open: boolean;
  contentKey: string | null;
  labelledBy: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  // Always start at the top of the panel when it opens or switches program.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) {
      return;
    }
    panel.scrollTop = 0;
    const frame = requestAnimationFrame(() => {
      panel.scrollTop = 0;
    });
    return () => cancelAnimationFrame(frame);
  }, [open, contentKey]);

  // Scroll lock, focus in, focus restore.
  useEffect(() => {
    if (!open) {
      return;
    }
    const root = document.documentElement;
    const gap = window.innerWidth - root.clientWidth;
    root.classList.add("drawer-open");
    if (gap > 0) {
      root.style.paddingRight = `${gap}px`;
    }
    if (!returnFocusRef.current && document.activeElement instanceof HTMLElement) {
      returnFocusRef.current = document.activeElement;
    }
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      root.classList.remove("drawer-open");
      root.style.paddingRight = "";
      const target = returnFocusRef.current;
      returnFocusRef.current = null;
      if (target && document.contains(target)) {
        target.focus({ preventScroll: true });
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) {
        return;
      }
      const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (!first || !last) {
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!panelRef.current.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  return (
    <>
      <div className={`veil${open ? " on" : ""}`} aria-hidden="true" onClick={onClose} />
      <div
        ref={panelRef}
        className={`panel${open ? " on" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="panel-in">
          <button ref={closeRef} type="button" className="close" onClick={onClose} aria-label="關閉詳情">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
          {children}
        </div>
      </div>
    </>
  );
}
