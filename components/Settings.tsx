"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CloudDownload,
  Loader2,
  KeyRound,
  Plus,
  CheckCircle2,
  Radar,
  Sparkles,
  House,
  MapPin,
  DatabaseBackup,
  Upload,
  Download,
  Users,
  Lock,
  MonitorSmartphone,
  Cpu,
  Palette,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Mic,
  Smartphone,
  Command,
  Moon,
  Coins,
  Zap,
  Activity,
  UserRound,
  Plug,
  HardDrive,
  Search,
  ChevronRight,
  X,
  Play,
  Square,
} from "lucide-react";
import { REGIONS } from "@/lib/regions";
import { REALTIME_MODELS, REALTIME_VOICES } from "@/lib/realtimeModels";
import {
  SETTINGS_SECTIONS,
  groupFromHash,
  sectionInfo,
  sectionMatches,
  visibleGroups,
  type SettingsGroupId,
} from "@/lib/settingsGroups";
import { homeUrl } from "./pages";
import TimeFormatSettings from "./TimeFormatSettings";
import ManualDeviceForm from "./ManualDeviceForm";
import AiUsageSettings from "./AiUsageSettings";
import UsersManager from "./UsersManager";
import TwoFactorSettings from "./TwoFactorSettings";
import ChangePassword from "./ChangePassword";
import DevicePairing from "./DevicePairing";
import GatewayControl from "./GatewayControl";
import ThemeSelect from "./ThemeSelect";
import SuperProtectedSettings from "./SuperProtectedSettings";
import MainsSettings from "./MainsSettings";
import TariffSettings from "./TariffSettings";
import PowerQualitySettings from "./PowerQualitySettings";
import HomeKitSettings from "./HomeKitSettings";
import ShortcutTokenSettings from "./ShortcutTokenSettings";
import GoodnightSettings from "./GoodnightSettings";
import AiProviderSettings, { type AiStatus } from "./AiProviderSettings";

/** Merge a stored value into an option list so a custom/unlisted value still shows. */
function withCurrent(options: string[], current: string): string[] {
  return current && !options.includes(current) ? [current, ...options] : options;
}

export default function Settings({ isAdmin }: { isAdmin: boolean }) {
  const [resyncing, setResyncing] = useState(false);
  const [resyncMsg, setResyncMsg] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState<string | null>(null);

  // Home name
  const [houseName, setHouseName] = useState("");
  const [houseMsg, setHouseMsg] = useState<string | null>(null);
  const [savingHouse, setSavingHouse] = useState(false);

  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [savingLoc, setSavingLoc] = useState(false);
  const [locMsg, setLocMsg] = useState<string | null>(null);
  const [locMissing, setLocMissing] = useState(false);
  const [gatewayDown, setGatewayDown] = useState(false);

  const [maxToggles, setMaxToggles] = useState("20");
  const [windowSec, setWindowSec] = useState("20");
  const [savingLoop, setSavingLoop] = useState(false);
  const [loopMsg, setLoopMsg] = useState<string | null>(null);

  const [restoring, setRestoring] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  // AI features (OpenRouter or the local model)
  const [ai, setAi] = useState<AiStatus | null>(null);
  const [orKey, setOrKey] = useState("");
  const [orModel, setOrModel] = useState("");
  const [savingOr, setSavingOr] = useState(false);
  const [orMsg, setOrMsg] = useState<string | null>(null);
  const [togglingAi, setTogglingAi] = useState(false);

  // Auto-restore protected controls (gateway turns them back on if switched off)
  const [autoRestore, setAutoRestore] = useState<boolean | null>(null);
  const [togglingAutoRestore, setTogglingAutoRestore] = useState(false);

  // Realtime voice (OpenAI)
  const [voice, setVoice] = useState<{
    hasKey: boolean;
    enabled: boolean;
    available: boolean;
    model: string;
    voice: string;
    idleTimeoutSec: number;
  } | null>(null);
  const [voKey, setVoKey] = useState("");
  const [voModel, setVoModel] = useState("");
  const [voVoice, setVoVoice] = useState("");
  const [voIdle, setVoIdle] = useState("10");
  const [savingVo, setSavingVo] = useState(false);
  const [voMsg, setVoMsg] = useState<string | null>(null);
  const [togglingVoice, setTogglingVoice] = useState(false);

  const [creds, setCreds] = useState<{
    hasCreds: boolean;
    accessId?: string;
    baseUrl?: string;
  } | null>(null);
  const [accessId, setAccessId] = useState("");
  const [accessSecret, setAccessSecret] = useState("");
  const [baseUrl, setBaseUrl] = useState(REGIONS[0].url);
  const [savingCreds, setSavingCreds] = useState(false);
  const [credsMsg, setCredsMsg] = useState<string | null>(null);

  const loadCreds = useCallback(async () => {
    const res = await fetch("/api/credentials");
    if (!res.ok) return;
    const data = await res.json();
    setCreds(data);
    if (data.accessId) setAccessId(data.accessId);
    if (data.baseUrl) setBaseUrl(data.baseUrl);
  }, []);

  const loadAi = useCallback(async () => {
    const res = await fetch("/api/insights/config");
    if (!res.ok) return;
    const data = await res.json();
    setAi(data);
    if (data.openrouterModel) setOrModel(data.openrouterModel);
  }, []);

  const loadVoice = useCallback(async () => {
    const res = await fetch("/api/voice/config");
    if (!res.ok) return;
    const data = await res.json();
    setVoice(data);
    if (data.model) setVoModel(data.model);
    if (data.voice) setVoVoice(data.voice);
    if (typeof data.idleTimeoutSec === "number") setVoIdle(String(data.idleTimeoutSec));
  }, []);

  async function saveVoice(payload: { apiKey?: string; model?: string; voice?: string; enabled?: boolean; idleTimeoutSec?: number }) {
    const res = await fetch("/api/voice/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed");
    setVoice(data);
    return data;
  }

  async function saveVoiceForm(e: React.FormEvent) {
    e.preventDefault();
    setSavingVo(true);
    setVoMsg(null);
    try {
      await saveVoice({
        apiKey: voKey || undefined,
        model: voModel || undefined,
        voice: voVoice || undefined,
        idleTimeoutSec: voIdle.trim() === "" ? undefined : Number(voIdle),
      });
      setVoKey("");
      setVoMsg("Saved.");
    } catch (e2) {
      setVoMsg((e2 as Error).message);
    } finally {
      setSavingVo(false);
    }
  }

  async function toggleVoice(next: boolean) {
    setTogglingVoice(true);
    setVoMsg(null);
    try {
      await saveVoice({ enabled: next });
    } catch (e2) {
      setVoMsg((e2 as Error).message);
    } finally {
      setTogglingVoice(false);
    }
  }

  async function toggleAi(next: boolean) {
    setTogglingAi(true);
    setOrMsg(null);
    try {
      const res = await fetch("/api/insights/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setAi(data);
    } catch (e2) {
      setOrMsg((e2 as Error).message);
    } finally {
      setTogglingAi(false);
    }
  }

  const loadAutoRestore = useCallback(async () => {
    const res = await fetch("/api/protected/auto-restore");
    if (res.ok) setAutoRestore(Boolean((await res.json()).enabled));
  }, []);

  async function toggleAutoRestore(next: boolean) {
    setTogglingAutoRestore(true);
    try {
      const res = await fetch("/api/protected/auto-restore", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      setAutoRestore(Boolean(data.enabled));
    } catch {
      /* leave the previous state; the switch simply won't move */
    } finally {
      setTogglingAutoRestore(false);
    }
  }

  const loadHouse = useCallback(async () => {
    const res = await fetch("/api/house");
    if (res.ok) setHouseName((await res.json()).name || "");
  }, []);

  const loadLocation = useCallback(async () => {
    const res = await fetch("/api/location");
    if (res.ok) {
      const loc = (await res.json()).location;
      setLat(loc ? String(loc.lat) : "");
      setLng(loc ? String(loc.lng) : "");
      setLocMissing(!loc);
    }
  }, []);

  const loadLoopGuard = useCallback(async () => {
    const res = await fetch("/api/loop-guard");
    if (res.ok) {
      const d = await res.json();
      setMaxToggles(String(d.maxToggles ?? 20));
      setWindowSec(String(d.windowSec ?? 20));
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) return; // standard users only see the password section
    loadCreds();
    loadAi();
    loadHouse();
    loadLocation();
    loadLoopGuard();
    loadAutoRestore();
    loadVoice();
    fetch("/api/gateway")
      .then((r) => (r.ok ? r.json() : null))
      .then((g) => setGatewayDown(Boolean(g?.configured && !g.reachable)))
      .catch(() => {});
  }, [isAdmin, loadCreds, loadAi, loadHouse, loadLocation, loadLoopGuard, loadAutoRestore, loadVoice]);

  async function restoreBackupFile(file: File) {
    if (!window.confirm("Restore this backup? It overwrites current settings, devices, automations and secrets, and may sign everyone out.")) return;
    setRestoring(true);
    setBackupMsg(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/restore", { method: "POST", body: form });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Restore failed");
      setBackupMsg(`Restored ${d.restored} file(s). Reloading…`);
      setTimeout(() => window.location.reload(), 1500);
    } catch (e) {
      setBackupMsg((e as Error).message);
    } finally {
      setRestoring(false);
    }
  }

  async function saveLoopGuard(e: React.FormEvent) {
    e.preventDefault();
    setSavingLoop(true);
    setLoopMsg(null);
    try {
      const res = await fetch("/api/loop-guard", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxToggles: Number(maxToggles), windowSec: Number(windowSec) }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed");
      setMaxToggles(String(d.maxToggles));
      setWindowSec(String(d.windowSec));
      setLoopMsg("Saved.");
    } catch (e2) {
      setLoopMsg((e2 as Error).message);
    } finally {
      setSavingLoop(false);
    }
  }

  async function saveLocation(e: React.FormEvent) {
    e.preventDefault();
    setSavingLoc(true);
    setLocMsg(null);
    try {
      const body = lat.trim() === "" && lng.trim() === "" ? { clear: true } : { lat: Number(lat), lng: Number(lng) };
      const res = await fetch("/api/location", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed");
      setLocMsg(d.location ? "Saved." : "Cleared.");
      setLocMissing(!d.location);
    } catch (e2) {
      setLocMsg((e2 as Error).message);
    } finally {
      setSavingLoc(false);
    }
  }

  async function saveHouse(e: React.FormEvent) {
    e.preventDefault();
    setSavingHouse(true);
    setHouseMsg(null);
    try {
      const res = await fetch("/api/house", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: houseName }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed");
      setHouseMsg("Saved.");
    } catch (e2) {
      setHouseMsg((e2 as Error).message);
    } finally {
      setSavingHouse(false);
    }
  }

  async function saveInsights(e: React.FormEvent) {
    e.preventDefault();
    setSavingOr(true);
    setOrMsg(null);
    try {
      const res = await fetch("/api/insights/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: orKey, model: orModel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setOrMsg("Saved.");
      setOrKey("");
      loadAi();
    } catch (e2) {
      setOrMsg((e2 as Error).message);
    } finally {
      setSavingOr(false);
    }
  }

  async function resync() {
    setResyncing(true);
    setResyncMsg(null);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Re-sync failed");
      setResyncMsg(`Synced ${data.devices} devices across ${data.rooms} rooms.`);
    } catch (e) {
      setResyncMsg((e as Error).message);
    } finally {
      setResyncing(false);
    }
  }

  async function scan() {
    setScanning(true);
    setScanMsg(null);
    try {
      const res = await fetch("/api/scan", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Scan failed");
      setScanMsg(
        `Found ${data.found} Tuya device${data.found === 1 ? "" : "s"} on the network, matched ${data.matched} to your catalog. They're now reachable directly.`,
      );
    } catch (e) {
      setScanMsg((e as Error).message);
    } finally {
      setScanning(false);
    }
  }

  async function saveCreds(e: React.FormEvent) {
    e.preventDefault();
    setSavingCreds(true);
    setCredsMsg(null);
    try {
      const res = await fetch("/api/credentials", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessId, accessSecret, baseUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setCredsMsg("Credentials verified and saved.");
      setAccessSecret("");
      loadCreds();
    } catch (e) {
      setCredsMsg((e as Error).message);
    } finally {
      setSavingCreds(false);
    }
  }

  const field =
    "field";

  return (
    <SettingsShell isAdmin={isAdmin} attention={{ home: locMissing, connections: gatewayDown }}>
        {/* Change password — available to every signed-in user */}
        <Section icon={<Lock size={16} />} title="Change password">
          <ChangePassword minLength={isAdmin ? 4 : 6} />
        </Section>

        {/* Authenticator app — everyone sets up their own; admins can require it */}
        <Section icon={<ShieldCheck size={16} />} title="Sign-in security">
          <TwoFactorSettings isAdmin={isAdmin} />
        </Section>

        {/* Appearance / theme — available to every signed-in user, per device */}
        <Section icon={<Palette size={16} />} title="Appearance">
          <ThemeSelect />
        </Section>

        <Section icon={<Clock size={16} />} title="Time format">
          <TimeFormatSettings />
        </Section>

        {/* Link an external device — available to every signed-in user */}
        <Section icon={<MonitorSmartphone size={16} />} title="Link a device">
          <DevicePairing />
        </Section>

        {isAdmin && (
          <>
            {/* Users */}
            <Section icon={<Users size={16} />} title="Users">
              <UsersManager />
            </Section>

            {/* Device gateway */}
            <Section icon={<Cpu size={16} />} title="Device gateway">
              <GatewayControl />
            </Section>

            {/* Protected controls */}
            <Section icon={<ShieldAlert size={16} />} title="Protected controls">
              <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
                Controls you've marked as protected (e.g. a modem) should stay
                on. When this is enabled, the gateway turns a protected control
                back on the moment it's switched off — from anywhere — and logs
                it. Requires the device gateway to be running.
              </p>
              <div className="flex items-center justify-between rounded-xl border border-white/60 bg-white/40 px-3.5 py-3 dark:border-white/10 dark:bg-white/[0.05]">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    Auto turn back on
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {autoRestore == null
                      ? "…"
                      : autoRestore
                        ? "On · protected controls are kept on automatically"
                        : "Off · you'll only be warned when one is off"}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(autoRestore)}
                  disabled={autoRestore == null || togglingAutoRestore}
                  onClick={() => toggleAutoRestore(!autoRestore)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                    autoRestore ? "bg-brand-500" : "bg-slate-300 dark:bg-slate-600"
                  }`}
                  title="Toggle auto turn-on of protected controls"
                >
                  <span
                    className={`absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                      autoRestore ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            </Section>

            {/* Home name */}
            <Section icon={<House size={16} />} title="Home name">
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            Shown in the header beside the logo.
          </p>
          <form onSubmit={saveHouse} className="flex items-center gap-2">
            <input
              value={houseName}
              onChange={(e) => setHouseName(e.target.value)}
              className="field"
              placeholder="e.g. Sharma Residence"
            />
            <button
              type="submit"
              disabled={savingHouse || !houseName.trim()}
              className="btn-primary"
            >
              {savingHouse ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <CheckCircle2 size={15} />
              )}
              Save
            </button>
          </form>
          {houseMsg && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{houseMsg}</p>}
        </Section>

        {/* Location (sunrise/sunset automations) */}
        <Section icon={<MapPin size={16} />} title="Location">
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            Latitude &amp; longitude of your home, used for sunrise/sunset automation triggers. Leave both
            blank to clear.
          </p>
          <form onSubmit={saveLocation} className="flex flex-wrap items-center gap-2">
            <input
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              className="field w-36"
              placeholder="Latitude"
              inputMode="decimal"
            />
            <input
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              className="field w-36"
              placeholder="Longitude"
              inputMode="decimal"
            />
            <button type="submit" disabled={savingLoc} className="btn-primary">
              {savingLoc ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
              Save
            </button>
          </form>
          {locMsg && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{locMsg}</p>}
        </Section>

        {/* Goodnight round: room order (drag to reorder) and which rooms take part */}
        <Section icon={<Moon size={16} />} title="Goodnight round">
          <GoodnightSettings />
        </Section>

        {/* Main network switch: the lifeline that powers internet / router / hub */}
        <Section icon={<ShieldCheck size={16} />} title="Main network switch">
          <SuperProtectedSettings />
        </Section>

        {/* Mains power plug: grid status and readings on every screen */}
        <Section icon={<Zap size={16} />} title="Main power (mains)">
          <MainsSettings />
        </Section>

        {/* Electricity tariff for the cost shown in Usage */}
        <Section icon={<Coins size={16} />} title="Electricity tariff">
          <TariffSettings />
        </Section>

        {/* Mains voltage alerts: banner and the Usage list */}
        <Section icon={<Activity size={16} />} title="Power quality">
          <PowerQualitySettings />
        </Section>

        {/* Apple Home (HomeKit bridge in the device gateway) */}
        <Section icon={<Smartphone size={16} />} title="Apple Home">
          <HomeKitSettings />
        </Section>

        {/* Shortcut API token (run API-enabled shortcuts by URL) */}
        <Section icon={<Command size={16} />} title="Shortcut API">
          <ShortcutTokenSettings />
        </Section>

        {/* Loop protection */}
        <Section icon={<ShieldAlert size={16} />} title="Loop protection">
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            If any switch turns on/off more than this many times within this many seconds, the app locks
            itself to protect your devices. An admin can then unlock it.
          </p>
          <form onSubmit={saveLoopGuard} className="flex flex-wrap items-end gap-3">
            <label className="text-sm text-slate-600 dark:text-slate-300">
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Max toggles</span>
              <input value={maxToggles} onChange={(e) => setMaxToggles(e.target.value)} inputMode="numeric" className="field w-28" />
            </label>
            <label className="text-sm text-slate-600 dark:text-slate-300">
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Within (seconds)</span>
              <input value={windowSec} onChange={(e) => setWindowSec(e.target.value)} inputMode="numeric" className="field w-28" />
            </label>
            <button type="submit" disabled={savingLoop} className="btn-primary">
              {savingLoop ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
              Save
            </button>
          </form>
          {loopMsg && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{loopMsg}</p>}
        </Section>

        {/* Backup & Restore */}
        <Section icon={<DatabaseBackup size={16} />} title="Backup &amp; restore">
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            Download a full backup (<code>.cnbdu</code>) of your settings, devices, automations, routines and groups.
            ⚠️ It contains password hashes and keys — keep the file safe. Restoring overwrites everything and may sign
            everyone out.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <a href="/api/backup" className="btn-primary">
              <Download size={15} /> Download backup
            </a>
            <label className="btn-ghost inline-flex cursor-pointer">
              {restoring ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />} Restore…
              <input
                type="file"
                accept=".cnbdu,application/octet-stream"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) restoreBackupFile(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
          {backupMsg && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{backupMsg}</p>}
        </Section>

        {/* Re-sync */}
        <Section icon={<CloudDownload size={16} />} title="Re-sync from cloud">
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            Re-pull devices, rooms and local keys using your stored
            credentials. Manual devices and your local edits are kept.
          </p>
          <button
            onClick={resync}
            disabled={resyncing || !creds?.hasCreds}
            className="btn-primary"
          >
            {resyncing ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <CloudDownload size={15} />
            )}
            Re-sync now
          </button>
          {!creds?.hasCreds && (
            <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
              No credentials stored — add them below first.
            </p>
          )}
          {resyncMsg && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{resyncMsg}</p>}
        </Section>

        {/* LAN scan */}
        <Section icon={<Radar size={16} />} title="Scan LAN for devices">
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            If devices show <span className="text-amber-600 dark:text-slate-300">Unreachable</span>,
            your network may be blocking Tuya's discovery broadcast. This scans
            your Wi-Fi for the devices directly and saves their addresses.
          </p>
          <button
            onClick={scan}
            disabled={scanning}
            className="btn-primary"
          >
            {scanning ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Radar size={15} />
            )}
            {scanning ? "Scanning… (up to a minute)" : "Scan LAN now"}
          </button>
          {scanMsg && <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{scanMsg}</p>}
        </Section>

        {/* Credentials */}
        <Section icon={<KeyRound size={16} />} title="Tuya credentials">
          {creds?.hasCreds && (
            <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
              Current: <span className="font-medium text-slate-900 dark:text-slate-100">{creds.accessId}</span>{" "}
              at {creds.baseUrl}
            </p>
          )}
          <form onSubmit={saveCreds} className="space-y-3">
            <input value={accessId} onChange={(e) => setAccessId(e.target.value)} className={field} placeholder="Access ID / Client ID" />
            <input value={accessSecret} onChange={(e) => setAccessSecret(e.target.value)} className={field} placeholder="Access Secret (re-enter to update)" />
            <select value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} className={field}>
              {REGIONS.map((r) => (
                <option key={r.url} value={r.url}>
                  {r.label} — {r.url}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={savingCreds || !accessId || !accessSecret}
              className="btn-primary"
            >
              {savingCreds ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <CheckCircle2 size={15} />
              )}
              Verify &amp; save
            </button>
            {credsMsg && <p className="text-sm text-slate-600 dark:text-slate-300">{credsMsg}</p>}
          </form>
        </Section>

        {/* AI features */}
        <Section icon={<Sparkles size={16} />} title="AI features">
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            Powers Insights, the Assistant chat, and routine recommendations via
            an LLM: OpenRouter in the cloud, or a local model on the hub. They all
            turn off together when disabled.
          </p>

          {/* Enable / disable toggle */}
          <div className="mb-4 flex items-center justify-between rounded-xl border border-white/60 bg-white/40 px-3.5 py-3 dark:border-white/10 dark:bg-white/[0.05]">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                AI features
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {!ai?.configured
                  ? "Add an API key below to enable."
                  : ai.available
                    ? `On · ${ai.provider === "local" ? "local" : "OpenRouter"} model ${ai.model}`
                    : "Off"}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(ai?.available)}
              disabled={!ai?.configured || togglingAi}
              onClick={() => toggleAi(!ai?.enabled)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                ai?.available
                  ? "bg-brand-500"
                  : "bg-slate-300 dark:bg-slate-600"
              }`}
              title={ai?.configured ? "Toggle AI features" : "Add a key first"}
            >
              <span
                className={`absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  ai?.available ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          {ai && <AiProviderSettings ai={ai} onChanged={setAi} />}
          {ai?.provider === "local" && orMsg && <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">{orMsg}</p>}

          {ai?.provider !== "local" && (
          <form onSubmit={saveInsights} className="space-y-3">
            <input
              value={orKey}
              onChange={(e) => setOrKey(e.target.value)}
              className="field"
              placeholder={
                ai?.hasKey
                  ? "OpenRouter API key (re-enter to change)"
                  : "OpenRouter API key (sk-or-…)"
              }
            />
            <input
              value={orModel}
              onChange={(e) => setOrModel(e.target.value)}
              className="field"
              placeholder="Model (e.g. qwen/qwen3-coder:free)"
            />
            <button
              type="submit"
              disabled={savingOr || (!orKey && !orModel)}
              className="btn-primary"
            >
              {savingOr ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <CheckCircle2 size={15} />
              )}
              Save
            </button>
            {orMsg && <p className="text-sm text-slate-600 dark:text-slate-300">{orMsg}</p>}
          </form>
          )}
        </Section>

        {/* Voice (Realtime) */}
        <Section icon={<Mic size={16} />} title="Voice (Realtime)">
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            Hands-free voice control in the Sleek theme, powered by OpenAI's
            realtime model. Needs a separate OpenAI API key (it can't run through
            OpenRouter). The key stays on the server; the browser only gets a
            short-lived token.
          </p>

          {/* Enable / disable toggle */}
          <div className="mb-4 flex items-center justify-between rounded-xl border border-white/60 bg-white/40 px-3.5 py-3 dark:border-white/10 dark:bg-white/[0.05]">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Voice mode</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {!voice?.hasKey
                  ? "Add an OpenAI key below to enable."
                  : voice.available
                    ? `On · model ${voice.model}, voice ${voice.voice}`
                    : "Off"}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(voice?.available)}
              disabled={!voice?.hasKey || togglingVoice}
              onClick={() => toggleVoice(!voice?.enabled)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
                voice?.available ? "bg-brand-500" : "bg-slate-300 dark:bg-slate-600"
              }`}
              title={voice?.hasKey ? "Toggle voice mode" : "Add a key first"}
            >
              <span
                className={`absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  voice?.available ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>

          <form onSubmit={saveVoiceForm} className="space-y-3">
            <input
              value={voKey}
              onChange={(e) => setVoKey(e.target.value)}
              className="field"
              placeholder={voice?.hasKey ? "OpenAI API key (re-enter to change)" : "OpenAI API key (sk-…)"}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Model</span>
                <select value={voModel} onChange={(e) => setVoModel(e.target.value)} className="field">
                  {withCurrent(REALTIME_MODELS.map((m) => m.value), voModel).map((v) => {
                    const known = REALTIME_MODELS.find((m) => m.value === v);
                    return (
                      <option key={v} value={v}>
                        {known ? known.label : v}
                      </option>
                    );
                  })}
                </select>
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">Voice</span>
                <div className="flex items-center gap-2">
                  <select value={voVoice} onChange={(e) => setVoVoice(e.target.value)} className="field">
                    {withCurrent(REALTIME_VOICES, voVoice).map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <VoicePreview voice={voVoice} hasKey={Boolean(voice?.hasKey)} />
                </div>
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                Auto-end after silence (seconds) — 0 = end right after each reply
              </span>
              <input
                type="number"
                min={0}
                max={3600}
                value={voIdle}
                onChange={(e) => setVoIdle(e.target.value)}
                className="field"
                placeholder="10"
              />
            </label>
            <button type="submit" disabled={savingVo || (!voKey && !voModel && !voVoice)} className="btn-primary">
              {savingVo ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
              Save
            </button>
            {voMsg && <p className="text-sm text-slate-600 dark:text-slate-300">{voMsg}</p>}
          </form>
        </Section>

        {/* OpenRouter usage: tokens and dollars spent by the AI features */}
        <Section icon={<Coins size={16} />} title="AI usage (OpenRouter)">
          <AiUsageSettings />
        </Section>

        {/* Manual add */}
        <Section icon={<Plus size={16} />} title="Add a device manually">
          <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">
            Needs the device ID and 16-character local key. We'll connect over
            the LAN and detect its controls.
          </p>
          <ManualDeviceForm />
        </Section>
          </>
        )}
    </SettingsShell>
  );
}

/** Plays a short sample of a Realtime voice, made once by the hub and cached. */
function VoicePreview({ voice, hasKey }: { voice: string; hasKey: boolean }) {
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const [err, setErr] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  function stop() {
    audio.current?.pause();
    audio.current = null;
    setState("idle");
  }
  useEffect(() => {
    setErr(null);
    return stop;
  }, [voice]);

  async function play() {
    if (state !== "idle") return stop();
    setErr(null);
    setState("loading");
    try {
      const res = await fetch(`/api/voice/sample?voice=${encodeURIComponent(voice)}`);
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || "Couldn't load the sample");
      const url = URL.createObjectURL(await res.blob());
      const a = new Audio(url);
      a.onended = () => {
        URL.revokeObjectURL(url);
        if (audio.current === a) stop();
      };
      audio.current = a;
      await a.play();
      setState("playing");
    } catch (e) {
      setErr((e as Error).message);
      setState("idle");
    }
  }

  const label = state === "playing" ? `Stop ${voice} sample` : `Hear ${voice}`;
  return (
    <span className="relative shrink-0">
      <button
        type="button"
        onClick={play}
        disabled={!hasKey || !voice}
        title={hasKey ? label : "Save an OpenAI key first"}
        aria-label={label}
        className="icon-btn disabled:opacity-50"
      >
        {state === "loading" ? (
          <Loader2 size={15} className="animate-spin" />
        ) : state === "playing" ? (
          <Square size={14} />
        ) : (
          <Play size={15} />
        )}
      </button>
      {err && (
        <span role="alert" className="absolute right-0 top-full z-10 mt-1 w-56 rounded-lg bg-rose-600 px-2 py-1 text-xs text-white shadow">
          {err}
        </span>
      )}
    </span>
  );
}

const GROUP_ICONS: Record<SettingsGroupId, React.ReactNode> = {
  account: <UserRound size={18} />,
  home: <House size={18} />,
  power: <Zap size={18} />,
  safety: <ShieldAlert size={18} />,
  assistant: <Sparkles size={18} />,
  connections: <Plug size={18} />,
  devices: <HardDrive size={18} />,
};

// What the shell is showing: one group, or search results across groups.
const ViewContext = createContext<{ group: SettingsGroupId | null; query: string }>({ group: null, query: "" });

function SettingsShell({
  isAdmin,
  attention,
  children,
}: {
  isAdmin: boolean;
  attention: Partial<Record<SettingsGroupId, boolean>>;
  children: React.ReactNode;
}) {
  const groups = visibleGroups(isAdmin);
  const single = groups.length === 1;
  const [picked, setPicked] = useState<SettingsGroupId | null>(null);
  const [query, setQuery] = useState("");
  const [wide, setWide] = useState(false);
  // Back to the page Settings was opened from.
  const [homeHref, setHomeHref] = useState("/home");
  useEffect(() => setHomeHref(homeUrl()), []);

  useEffect(() => {
    const read = () => setPicked(groupFromHash(window.location.hash, isAdmin));
    read();
    window.addEventListener("popstate", read);
    window.addEventListener("hashchange", read);
    const mq = window.matchMedia("(min-width: 768px)");
    const onMq = () => setWide(mq.matches);
    onMq();
    mq.addEventListener("change", onMq);
    return () => {
      window.removeEventListener("popstate", read);
      window.removeEventListener("hashchange", read);
      mq.removeEventListener("change", onMq);
    };
  }, [isAdmin]);

  // Wide screens always show a group; phones show the list until one is picked.
  const group = single ? groups[0].id : (picked ?? (wide ? groups[0].id : null));
  const q = query.trim();
  const searching = q !== "";
  const showList = !single && !searching && group === null;
  const current = groups.find((g) => g.id === group);
  // On a phone inside a group, the header's back arrow returns to the group list.
  const inGroupOnPhone = !single && !wide && !searching && group !== null;
  const hits = searching
    ? SETTINGS_SECTIONS.filter(
        (s) => groups.some((g) => g.id === s.group) && sectionMatches(q, { ...s, group: groupLabel(s.group) }),
      ).length
    : 0;

  function open(id: SettingsGroupId) {
    setQuery("");
    window.history.pushState({ settings: true }, "", `#${id}`);
    setPicked(id);
    window.scrollTo({ top: 0 });
  }
  function backToList() {
    if (window.history.state?.settings) window.history.back();
    else {
      window.history.replaceState(null, "", window.location.pathname);
      setPicked(null);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <header className="mb-5 flex flex-wrap items-center gap-3">
        {inGroupOnPhone ? (
          <button type="button" onClick={backToList} className="icon-btn" aria-label="All settings">
            <ArrowLeft size={16} />
          </button>
        ) : (
          <Link href={homeHref} className="icon-btn" aria-label="Back to home">
            <ArrowLeft size={16} />
          </Link>
        )}
        <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Settings</h1>
        {!single && (
          <label className="relative order-last w-full sm:order-none sm:ml-auto sm:w-72">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search settings"
              aria-label="Search settings"
              className="field !pl-9 !pr-9"
            />
            {searching && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X size={15} />
              </button>
            )}
          </label>
        )}
      </header>

      <div className={single ? "" : "md:grid md:grid-cols-[230px_minmax(0,1fr)] md:items-start md:gap-6"}>
        {!single && (
          <nav
            aria-label="Settings groups"
            className={`${showList ? "block" : "hidden"} card p-2 md:sticky md:top-4 md:block md:rounded-2xl`}
          >
            {groups.map((g) => {
              const active = !searching && g.id === group;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => open(g.id)}
                  aria-current={active ? "page" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors md:py-2.5 ${
                    active
                      ? "bg-white/80 text-slate-900 shadow-sm dark:bg-white/[0.12] dark:text-white"
                      : "text-slate-700 hover:bg-white/50 dark:text-slate-300 dark:hover:bg-white/[0.06]"
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl md:h-8 md:w-8 ${
                      active
                        ? "bg-brand-500 text-white dark:bg-white dark:text-slate-900"
                        : "bg-white/60 text-brand-600 dark:bg-white/[0.08] dark:text-slate-200"
                    }`}
                  >
                    {GROUP_ICONS[g.id]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 text-sm font-medium">
                      {g.label}
                      {attention[g.id] && (
                        <span className="h-2 w-2 rounded-full bg-amber-500" aria-label="Needs attention" />
                      )}
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400 md:hidden">
                      {g.blurb}
                    </span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-slate-400 md:hidden" />
                </button>
              );
            })}
          </nav>
        )}

        <div className={showList ? "hidden md:block" : ""}>
          {!single && (
            <div className="mb-4 flex items-center gap-2">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {searching ? `Results for “${q}”` : current?.label}
                </h2>
                {!searching && current && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">{current.blurb}</p>
                )}
              </div>
            </div>
          )}
          {searching && hits === 0 && (
            <p className="card p-5 text-sm text-slate-500 dark:text-slate-400">
              Nothing matches “{q}”. Try another word, like “tariff” or “backup”.
            </p>
          )}
          <ViewContext.Provider value={{ group, query: q }}>
            <div className="flex flex-col gap-4">{children}</div>
          </ViewContext.Provider>
        </div>
      </div>
    </main>
  );
}

function groupLabel(id: SettingsGroupId): string {
  return visibleGroups(true).find((g) => g.id === id)?.label ?? id;
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  const view = useContext(ViewContext);
  const info = sectionInfo(title);
  const shown = info
    ? view.query
      ? sectionMatches(view.query, { ...info, group: groupLabel(info.group) })
      : info.group === view.group
    : true;
  // Hidden rather than unmounted, so half-typed forms survive switching groups.
  return (
    <section hidden={!shown} style={info ? { order: info.order } : undefined} className="card p-5">
      <div className="mb-3 flex items-center gap-2 text-slate-800 dark:text-slate-200">
        <span className="text-brand-600 dark:text-slate-200">{icon}</span>
        <h2 className="font-medium">{title}</h2>
        {view.query && info && (
          <span className="ml-auto rounded-full bg-white/60 px-2 py-0.5 text-[11px] text-slate-500 dark:bg-white/[0.08] dark:text-slate-400">
            {groupLabel(info.group)}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}
