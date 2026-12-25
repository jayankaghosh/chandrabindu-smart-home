// Next.js runs this once when the server starts, before the first request. The
// timers belong here and not in a page: after a restart nobody may open one.
export async function register() {
  // The check has to wrap the imports, so the Edge build leaves them out.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    const { startAutomationScheduler } = await import("./lib/automationScheduler");
    const { startScheduleRunner } = await import("./lib/schedules");
    startAutomationScheduler();
    startScheduleRunner();
  }
}
