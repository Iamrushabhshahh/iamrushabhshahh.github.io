// Fires .github/workflows/publish-blog.yml via workflow_dispatch on a
// Cloudflare Cron Trigger. GitHub's own `schedule:` trigger on that workflow
// is best-effort: it has drifted by up to a day late and skipped some days
// entirely (see the comment above that workflow's `schedule:` block).
// Cloudflare Cron Triggers run on time, so this worker is the real
// nightly-publish clock now; GitHub's own schedule stays in place as a
// backup in case this worker or its token ever breaks.
export default {
  async scheduled(event, env, ctx) {
    const res = await fetch(
      `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/publish-blog.yml/dispatches`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
          "User-Agent": "rushabhshah-dev-cron-dispatch",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        body: JSON.stringify({ ref: "main" }),
      },
    );
    if (!res.ok) {
      console.error(`workflow dispatch failed: ${res.status} ${await res.text()}`);
    }
  },
};
