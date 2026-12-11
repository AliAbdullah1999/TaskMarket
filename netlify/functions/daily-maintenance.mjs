/**
 * Netlify scheduled function: calls the app's daily maintenance endpoint once a day
 * (01:00 UTC, the same time as the Vercel cron in vercel.json). That endpoint expires
 * memberships, sends renewal reminders and job alert emails, and re-checks payments.
 * Needs CRON_SECRET in the site's environment variables.
 */
async function dailyMaintenance() {
  const base = (process.env.APP_URL || process.env.URL || "").replace(/\/+$/, "");
  const secret = process.env.CRON_SECRET;
  if (!base || !secret) {
    console.error("[daily-maintenance] APP_URL (or URL) and CRON_SECRET must be set.");
    return new Response("Not configured", { status: 500 });
  }
  const response = await fetch(`${base}/api/cron/daily`, { headers: { Authorization: `Bearer ${secret}` } });
  console.log(`[daily-maintenance] ${response.status} ${await response.text()}`);
  return new Response("Done", { status: response.ok ? 200 : 502 });
}

export default dailyMaintenance;

export const config = { schedule: "0 1 * * *" };
