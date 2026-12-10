// Fires workflow_dispatch on a Cloudflare Cron Trigger for every workflow in
// JOBS below. GitHub's own `schedule:` trigger is best-effort: it has
// drifted by up to a day late and skipped some days entirely, in both
// iamrushabhshahh.github.io's publish-blog.yml and Iamrushabhshahh's
// sync-talks.yml. Cloudflare Cron Triggers run on time, so this worker is
// the real daily clock for both now; each repo's own `schedule:` stays in
// place as a backup in case this worker or its token ever breaks.
//
// sync-talks reads rushabhshah.dev/speaking/talks.json, which publish-blog
// regenerates and deploys, so its cron fires 15 minutes after publish-blog's
// to give that build+deploy (normally under a minute) time to land.
const JOBS = {
  "40 18 * * *": {
    repo: "iamrushabhshahh/iamrushabhshahh.github.io",
    workflow: "publish-blog.yml",
  },
  "55 18 * * *": {
    repo: "Iamrushabhshahh/Iamrushabhshahh",
    workflow: "sync-talks.yml",
  },
};

async function dispatch(job, env) {
  return fetch(
    `https://api.github.com/repos/${job.repo}/actions/workflows/${job.workflow}/dispatches`,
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
}

export default {
  async scheduled(event, env, ctx) {
    const job = JOBS[event.cron];
    if (!job) {
      console.error(`no job configured for cron "${event.cron}"`);
      return;
    }

    // GitHub's dispatch endpoint occasionally blips (5xx, or a cold
    // moment right at the top of the run). One retry after a short wait
    // covers that without piling up duplicate runs on a genuine failure.
    let res = await dispatch(job, env);
    if (!res.ok) {
      console.error(`dispatch failed for ${job.repo}/${job.workflow}: ${res.status} ${await res.text()}, retrying once`);
      await new Promise((r) => setTimeout(r, 10_000));
      res = await dispatch(job, env);
    }
    if (!res.ok) {
      console.error(`dispatch failed again for ${job.repo}/${job.workflow}: ${res.status} ${await res.text()}`);
    }
  },
};
