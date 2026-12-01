"use client";

import { useEffect, useState } from "react";
import { STATUS_DOT, STATUS_SHORT, STATUS_TEXT } from "@/lib/present";
import { countdownLabel, liveStatus, type StatusInput } from "@/lib/status";

/** Status mark recomputed in the browser so statically built pages never show a stale state. */
export function StatusNow({
  input,
  initialNow,
  withCountdown = false,
}: {
  input: StatusInput;
  initialNow: string;
  withCountdown?: boolean;
}) {
  const [now, setNow] = useState(() => new Date(initialNow));
  useEffect(() => {
    setNow(new Date());
  }, []);
  const status = liveStatus(input, now);
  const countdown = withCountdown ? countdownLabel(input, now) : null;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={`dot ${STATUS_DOT[status]}`} aria-hidden="true" />
      <span className={STATUS_TEXT[status]}>{STATUS_SHORT[status]}</span>
      {countdown ? <span className="tnum text-berry">・{countdown}</span> : null}
    </span>
  );
}
