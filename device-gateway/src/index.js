// Entry point: start persistent connections to every device, then serve the
// local HTTP API the Next app talks to.

try {
  require("dotenv/config"); // optional — env can also come from the process/systemd
} catch {
  /* dotenv not installed; rely on real env vars */
}
const { Gateway } = require("./gateway");
const { createServer } = require("./server");
const { RuleEngine } = require("./rules");
const { ProtectedGuard } = require("./protect");
const { GroupSyncEngine } = require("./groups");
const { LoopGuard } = require("./loopguard");
const history = require("./history");
const { EnergyRecorder } = require("./energy");
const { WattageLearner } = require("./wattage");
const { PowerQuality } = require("./powerQuality");
const { HubUptime } = require("./hubUptime");
const { READING_CODES } = require("./readings");
const { HomeKitBridge } = require("./homekit");

const PORT = Number(process.env.GATEWAY_PORT || 4000);
const HOST = process.env.GATEWAY_HOST || "127.0.0.1"; // localhost-only by default
const secret = process.env.GATEWAY_SECRET || "";

const gateway = new Gateway();
gateway.start();

// Automation rule engine: evaluates data/automations.json on every state change.
const rules = new RuleEngine(gateway);
rules.start();

// Protected-control guard: turns a protected control back ON if it goes off.
const guard = new ProtectedGuard(gateway);
guard.start();

// Switch-group sync: keeps each group's members on/off together.
const groups = new GroupSyncEngine(gateway);
groups.start();

// Loop-protection kill switch: LOCKS the app if a switch toggles too fast.
const loopGuard = new LoopGuard(gateway);
loopGuard.start();

// Apple Home bridge (opt-in in Settings): every iPhone controls the house from
// the built-in Home app. Commands go through gateway.command(), so the lock and
// super-protected rules apply here too.
const homekit = new HomeKitBridge(gateway, { runRoutine: (id) => rules.runRoutine(id) });
homekit.start();

// Energy use of every power-monitoring plug, in 10-minute windows (data/energy/).
new EnergyRecorder(gateway).start();
// Low / high voltage and sudden sags on the mains plug (data/energy/quality-*.jsonl).
new PowerQuality(gateway).start();
new HubUptime().start();
// What each switch draws, learned from the mains plug around every change (data/wattage.json).
new WattageLearner(gateway).start();

// Log changes to stdout so `journalctl`/pm2 logs show live activity, and record
// Boolean on/off transitions to the usage-history store.
gateway.on("change", (e) => {
  if (READING_CODES.has(e.code)) return; // power readings change every few seconds; not worth a log line
  console.log(`[change] ${e.deviceName} · ${e.name} (${e.code}) = ${JSON.stringify(e.value)} [${e.source}]`);
  history.record(e);
});

const server = createServer(gateway, {
  secret,
  homekit,
  // Re-init rebuilds connections from a fresh catalog AND re-primes the rules.
  onReinit: () => {
    const health = gateway.reinit();
    rules.reload();
    groups.reload();
    loopGuard.reload();
    homekit.scheduleSync(); // the set of reachable devices may have changed
    return health;
  },
});
server.listen(PORT, HOST, () => {
  console.log(`Device gateway listening on http://${HOST}:${PORT} (secret ${secret ? "on" : "off"})`);
});

function shutdown() {
  console.log("Shutting down — disconnecting devices cleanly…");
  gateway.stop();
  server.close();
  setTimeout(() => process.exit(0), 500);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
