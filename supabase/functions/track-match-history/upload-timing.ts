export type UploadPhase = 'verification' | 'upload_slot' | 'writes' | 'cleanup';

export interface UploadTiming {
  begin(phase: UploadPhase): void;
  end(phase: UploadPhase): void;
  complete(status: number, partial: boolean): void;
}

export interface UploadTimingRuntime {
  env(name: string): string | undefined;
  now(): number;
  wallNow(): number;
  random(): number;
  emit(line: string): void;
}

const disabled: UploadTiming = { begin: () => {}, end: () => {}, complete: () => {} };
const MAX_GATE_MS = 60 * 60_000;
const MAX_DURATION_MS = 600_000;
const MAX_EVENTS_PER_MINUTE = 60;
const MAX_EVENT_BYTES = 512;

/** A local-isolate cap, not a fleet-wide limit; no shared counter or player identity is needed. */
export function createUploadTiming(runtime: UploadTimingRuntime): () => UploadTiming {
  let bucketStart: number | undefined;
  let emitted = 0;

  return (): UploadTiming => {
    let rate: number;
    let until: number;
    let started: number;
    try {
      const setting = runtime.env('UPLOAD_TIMING_SAMPLE_RATE');
      if (!setting || !/^(?:0(?:\.\d{1,4})?|1(?:\.0{1,4})?)$/.test(setting)) return disabled;
      rate = Number(setting);
      if (rate <= 0) return disabled;
      until = Date.parse(runtime.env('UPLOAD_TIMING_UNTIL') ?? '');
      const wall = runtime.wallNow();
      if (!Number.isFinite(wall) || !Number.isFinite(until) || until <= wall || until - wall > MAX_GATE_MS) return disabled;
      const choice = runtime.random();
      if (!Number.isFinite(choice) || choice < 0 || choice >= 1 || choice >= rate) return disabled;
      started = runtime.now();
      if (!Number.isFinite(started) || started < 0) return disabled;
    } catch {
      return disabled;
    }

    const durations: Record<UploadPhase, number | null> = {
      verification: null, upload_slot: null, writes: null, cleanup: null,
    };
    let active: { phase: UploadPhase; at: number } | undefined;
    let healthy = true;
    let completed = false;
    let lastClock = started;

    const now = (): number | undefined => {
      try {
        const value = runtime.now();
        if (!Number.isFinite(value) || value < lastClock || value - started > MAX_DURATION_MS) {
          healthy = false;
          return undefined;
        }
        lastClock = value;
        return value;
      } catch {
        healthy = false;
        return undefined;
      }
    };

    const stop = (at: number): void => {
      if (!active) return;
      durations[active.phase] = Math.round((at - active.at) * 10) / 10;
      active = undefined;
    };

    return {
      begin(phase): void {
        if (!healthy || completed) return;
        const at = now();
        if (at === undefined) return;
        if (active || durations[phase] !== null) { healthy = false; return; }
        active = { phase, at };
      },
      end(phase): void {
        if (!healthy || completed) return;
        const at = now();
        if (at === undefined) return;
        if (active?.phase !== phase) { healthy = false; return; }
        stop(at);
      },
      complete(status, partial): void {
        if (completed) return;
        completed = true;
        if (!healthy || ![200, 400, 401, 429, 500, 503].includes(status)) return;
        const finished = now();
        if (finished === undefined) return;
        stop(finished);
        try {
          const wall = runtime.wallNow();
          if (!Number.isFinite(wall) || wall >= until) return;
          if (bucketStart === undefined || finished - bucketStart >= 60_000) { bucketStart = finished; emitted = 0; }
          if (finished < bucketStart || emitted >= MAX_EVENTS_PER_MINUTE) return;
          const outcome = status === 200 ? (partial ? 'partial' : 'success')
            : status === 401 ? 'auth_rejected' : status === 429 ? 'rate_rejected'
              : status === 400 ? 'invalid_payload' : 'failure';
          const line = JSON.stringify({
            event: 'upload_timing', version: 1, route: 'track-match-history', outcome, status,
            total_ms: Math.round((finished - started) * 10) / 10,
            verification_ms: durations.verification, upload_slot_ms: durations.upload_slot,
            writes_ms: durations.writes, cleanup_ms: durations.cleanup,
          });
          if (new TextEncoder().encode(line).length > MAX_EVENT_BYTES) return;
          emitted++;
          runtime.emit(line);
        } catch {
          healthy = false;
        }
      },
    };
  };
}
