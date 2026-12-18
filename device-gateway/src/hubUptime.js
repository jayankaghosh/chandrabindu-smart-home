// Notices when the hub machine itself went down (power gone, crash, shutdown)
// and came back. Every 15 s it notes it is alive in data/hub/alive.json; on
// start, if the machine booted after the last note, the outage is appended to
// data/hub/downtime.jsonl as {down, up, back}:
//   down  last sign of life (ms)   up  when the machine booted
//   back  when the gateway was running again
// A service restart without a reboot isn't an outage. Shown on the web's Usage page.

const fs = require("fs");
const os = require("os");
const path = require("path");

const DIR = path.join(__dirname, "..", "..", "data", "hub");
const EVERY_MS = 15_000;
const SAME_BOOT_MS = 60_000; // the boot time worked out from uptime wobbles a little

class HubUptime {
  constructor({ dir = DIR, everyMs = EVERY_MS, bootAt = () => Date.now() - os.uptime() * 1000 } = {}) {
    this.dir = dir;
    this.everyMs = everyMs;
    this.bootAt = bootAt;
  }

  start(now = Date.now()) {
    const boot = Math.round(this.bootAt());
    let last = null;
    try {
      last = JSON.parse(fs.readFileSync(path.join(this.dir, "alive.json"), "utf8"));
    } catch {
      /* first start */
    }
    if (last && typeof last.aliveAt === "number" && boot - last.bootAt > SAME_BOOT_MS) {
      this.write("downtime.jsonl", JSON.stringify({ down: last.aliveAt, up: boot, back: now }) + "\n", true);
    }
    this.boot = boot;
    this.beat(now);
    this.timer = setInterval(() => this.beat(Date.now()), this.everyMs);
    if (this.timer.unref) this.timer.unref();
  }

  beat(now) {
    this.write("alive.json", JSON.stringify({ aliveAt: now, bootAt: this.boot }));
  }

  stop() {
    clearInterval(this.timer);
  }

  write(file, text, append = false) {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const p = path.join(this.dir, file);
      if (append) return fs.appendFileSync(p, text);
      fs.writeFileSync(p + ".tmp", text);
      fs.renameSync(p + ".tmp", p); // a power cut mid-write can't leave half a file
    } catch {
      /* best-effort, like the other recorders */
    }
  }
}

module.exports = { HubUptime };
