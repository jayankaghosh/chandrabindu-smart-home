"use client";

// Shared live-data layer for the home UI: rooms, real-time device status (via
// the SSE stream with polling fallback), commands, and favourites. Used by the
// Sleek theme; the Classic Dashboard has its own equivalent copy. Both talk to
// the same APIs + SSE, so they stay in sync at runtime regardless.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Room } from "@/lib/types";
import { setTimeFormat } from "./clock";
import { favKey } from "./favKey";
import { goSignIn, leaveIfSignedOut } from "./signedOut";
import { useKeepFresh } from "./useKeepFresh";
import type { QualityState } from "./PowerQualityBanner";

export interface DeviceStatusState {
  reachable: boolean | null;
  scanning: boolean;
  values: Record<string, unknown>;
}

export interface ProtectedControl {
  deviceId: string;
  code: string;
  deviceName: string;
  controlName: string;
  state: string; // on | off | unreachable | na | unknown
}

export function useHomeData() {
  const [allRooms, setRooms] = useState<Room[] | null>(null);
  const [houseName, setHouseName] = useState("Home");
  const [aiAvailable, setAiAvailable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusByDevice, setStatusByDevice] = useState<Record<string, DeviceStatusState>>({});
  const [live, setLive] = useState(false);
  const [favourites, setFavourites] = useState<Set<string>>(new Set());
  const [locked, setLocked] = useState(false);
  const [quality, setQuality] = useState<QualityState>(null);
  const [lockInfo, setLockInfo] = useState<{ at: number; reason?: string; deviceId?: string; code?: string } | null>(null);
  // Lifeline-switch setup state. undefined = not loaded yet (don't gate).
  const [superProtectedConfigured, setSuperProtectedConfigured] = useState<boolean | undefined>(undefined);
  // The mains power plug's switch, or null when none is chosen.
  const [mains, setMains] = useState<{ deviceId: string; code: string } | null>(null);
  const [me, setMe] = useState<{ username: string; role: string } | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;

  const loaded = useRef(false);
  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/rooms");
      if (res.status === 401) {
        goSignIn();
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load");
      setTimeFormat(data.timeFormat);
      setRooms(data.rooms);
      setAiAvailable(Boolean(data.aiAvailable));
      if (data.houseName) setHouseName(data.houseName);
      setLocked(Boolean(data.locked));
      setLockInfo(data.lockInfo ?? null);
      setSuperProtectedConfigured(Boolean(data.superProtected?.configured));
      setMains(data.mains ?? null);
      setMe(data.me ?? null);
      loaded.current = true;
    } catch (e) {
      // With rooms on screen, keep them: this was only a refresh.
      if (!loaded.current) setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  useKeepFresh(load);

  // `fresh` asks the device itself rather than the gateway's cache. Resolves to
  // whether the device answered.
  const fetchDeviceStatus = useCallback(async (id: string, fresh = false): Promise<boolean> => {
    try {
      const res = await fetch(`/api/devices/${id}/status${fresh ? "?fresh=1" : ""}`);
      const data = await res.json().catch(() => ({}));
      setStatusByDevice((prev) => {
        const cur = prev[id] ?? { reachable: null, scanning: false, values: {} };
        if (!res.ok) return { ...prev, [id]: { ...cur, reachable: false, scanning: Boolean(data.scanning) } };
        const values: Record<string, unknown> = {};
        for (const s of data.status ?? []) values[s.code] = s.value;
        return { ...prev, [id]: { reachable: true, scanning: false, values } };
      });
      return res.ok;
    } catch {
      return false;
    }
  }, []);

  // Live SSE — snapshot + change/state events keep statusByDevice current.
  useEffect(() => {
    let es: EventSource | null = null;
    let closed = false;
    let dropped = false;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const applySnapshot = (devices: { id: string; connected: boolean; status: Record<string, unknown> }[]) => {
      setStatusByDevice((prev) => {
        const next = { ...prev };
        for (const d of devices) next[d.id] = { reachable: !!d.connected, scanning: false, values: d.status ?? {} };
        return next;
      });
    };
    const applyChange = (e: { deviceId: string; code: string; value: unknown }) => {
      setStatusByDevice((prev) => {
        const cur = prev[e.deviceId] ?? { reachable: true, scanning: false, values: {} };
        return { ...prev, [e.deviceId]: { ...cur, reachable: true, values: { ...cur.values, [e.code]: e.value } } };
      });
    };
    const applyState = (e: { deviceId: string; connected: boolean }) => {
      setStatusByDevice((prev) => {
        const cur = prev[e.deviceId] ?? { reachable: null, scanning: false, values: {} };
        return { ...prev, [e.deviceId]: { ...cur, reachable: !!e.connected } };
      });
    };
    const parse = (e: Event) => {
      try {
        return JSON.parse((e as MessageEvent).data);
      } catch {
        return null;
      }
    };
    function connect() {
      es = new EventSource("/api/events");
      es.addEventListener("snapshot", (e) => {
        setLive(true);
        if (dropped) load(); // rooms may have changed while there was no stream
        dropped = false;
        const d = parse(e);
        if (d?.devices) applySnapshot(d.devices);
        setQuality(d?.quality ?? null);
      });
      es.addEventListener("quality", (e) => {
        const d = parse(e);
        setQuality(d?.active ? d : null);
      });
      es.addEventListener("change", (e) => {
        const d = parse(e);
        if (d) applyChange(d);
      });
      es.addEventListener("state", (e) => {
        const d = parse(e);
        if (d) applyState(d);
      });
      // Loop-protection lock/unlock — pushed by the gateway, so no polling needed.
      es.addEventListener("lock", (e) => {
        setLocked(true);
        setLockInfo(parse(e) ?? { at: Date.now() });
      });
      es.addEventListener("unlock", () => {
        setLocked(false);
        setLockInfo(null);
      });
      es.onerror = () => {
        setLive(false);
        dropped = true;
        setQuality(null); // unknown until the stream is back
        es?.close();
        leaveIfSignedOut();
        if (!closed) retry = setTimeout(connect, 8000);
      };
    }
    connect();
    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      es?.close();
    };
  }, []);

  // Polling fallback: when the live SSE stream isn't connected (no gateway),
  // poll every device's status so the UI still reflects real state.
  useEffect(() => {
    if (!allRooms || live) return;
    const ids = allRooms.flatMap((r) => r.devices.map((d) => d.id));
    if (ids.length === 0) return;
    const tick = () => {
      if (document.visibilityState === "visible") ids.forEach((id) => fetchDeviceStatus(id));
    };
    tick();
    const t = setInterval(tick, 20_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [allRooms, live, fetchDeviceStatus]);

  // The mains plug lives in the top bar only, so the rooms leave it out.
  const mainsDevice = useMemo(
    () => (mains && allRooms?.flatMap((r) => r.devices).find((d) => d.id === mains.deviceId)) || null,
    [allRooms, mains],
  );
  const rooms = useMemo(
    () =>
      allRooms && mainsDevice
        ? allRooms
            .map((r) => ({ ...r, devices: r.devices.filter((d) => d.id !== mainsDevice.id) }))
            .filter((r, i) => r.devices.length > 0 || allRooms[i].devices.length === 0)
        : allRooms,
    [allRooms, mainsDevice],
  );

  // Protected controls (admin only — non-admins get 403 → empty). Used to warn
  // when a control that should stay on is off.
  const [protectedControls, setProtectedControls] = useState<ProtectedControl[]>([]);
  useEffect(() => {
    fetch("/api/protected")
      .then((r) => (r.ok ? r.json() : { controls: [] }))
      .then((d) => setProtectedControls(d.controls ?? []))
      .catch(() => {});
  }, []);
  const protectedOff = useMemo(
    () =>
      protectedControls.filter((c) => {
        // The mains plug shows its own state in the top bar; only the superadmin can switch it off.
        if (c.state === "na" || c.deviceId === mains?.deviceId) return false;
        const live = statusByDevice[c.deviceId]?.values;
        if (live && c.code in live) return live[c.code] !== true;
        return c.state === "off";
      }),
    [protectedControls, statusByDevice, mains],
  );

  // Favourites
  const loadFavourites = useCallback(async () => {
    try {
      const res = await fetch("/api/favourites");
      if (!res.ok) return;
      const data = await res.json();
      const keys = (data.favourites ?? []).map((f: { deviceId: string; code: string }) => favKey(f.deviceId, f.code));
      setFavourites(new Set(keys));
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    loadFavourites();
  }, [loadFavourites]);

  const favouritesRef = useRef(favourites);
  favouritesRef.current = favourites;
  const toggleFavourite = useCallback(async (deviceId: string, code: string) => {
    const key = favKey(deviceId, code);
    const next = !favouritesRef.current.has(key);
    setFavourites((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(key);
      else copy.delete(key);
      return copy;
    });
    try {
      const res = await fetch("/api/favourites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId, code, favourite: next }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setFavourites((prev) => {
        const copy = new Set(prev);
        if (next) copy.delete(key);
        else copy.add(key);
        return copy;
      });
    }
  }, []);

  const sendCommand = useCallback(
    async (deviceId: string, code: string, value: unknown) => {
      let previous: unknown;
      setStatusByDevice((prev) => {
        const cur = prev[deviceId] ?? { reachable: true, scanning: false, values: {} };
        previous = cur.values[code];
        return { ...prev, [deviceId]: { ...cur, reachable: true, values: { ...cur.values, [code]: value } } };
      });
      try {
        const res = await fetch(`/api/devices/${deviceId}/commands`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ commands: [{ code, value }] }),
        });
        if (!res.ok) throw new Error();
        if (!liveRef.current) setTimeout(() => fetchDeviceStatus(deviceId), 600);
      } catch {
        setStatusByDevice((prev) => {
          const cur = prev[deviceId];
          if (!cur) return prev;
          return { ...prev, [deviceId]: { ...cur, values: { ...cur.values, [code]: previous } } };
        });
      }
    },
    [fetchDeviceStatus],
  );

  return {
    rooms,
    houseName,
    aiAvailable,
    loading,
    error,
    statusByDevice,
    live,
    favourites,
    toggleFavourite,
    sendCommand,
    fetchDeviceStatus,
    protectedOff,
    locked,
    lockInfo,
    quality,
    superProtectedConfigured,
    mains,
    mainsDevice,
    me,
    reload: load,
  };
}
