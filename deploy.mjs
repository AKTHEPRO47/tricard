import { spawnSync } from "node:child_process";

const domain = "tricard.neilaryankota.com";
const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!token || !account)
  throw new Error("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN first.");

async function cloudflare(path) {
  const response = await fetch(
    "https://api.cloudflare.com/client/v4/accounts/" +
      encodeURIComponent(account) +
      "/pages/projects" +
      path,
    {
      headers: { Authorization: "Bearer " + token },
      signal: AbortSignal.timeout(20000),
    },
  );
  const data = await response.json();
  if (!response.ok || !data.success)
    throw new Error("Cloudflare Pages API failed: " + response.status);
  return data;
}

let project;
for (let page = 1; ; page++) {
  const data = await cloudflare("?per_page=25&page=" + page);
  project = data.result.find((item) => item.domains?.includes(domain));
  if (project || page >= (data.result_info?.total_pages ?? 1)) break;
}
if (!project) throw new Error("No Pages project found for " + domain);
const details = (await cloudflare("/" + encodeURIComponent(project.name)))
  .result;
if (!details.domains?.includes(domain) || !details.production_branch)
  throw new Error("Verify the production domain and branch.");
for (const key of ["PRICING_ACCESS_KEY", "CARDOS_API_KEY"]) {
  if (
    details.deployment_configs.production.env_vars?.[key]?.type !==
    "secret_text"
  ) {
    throw new Error(
      "Add the encrypted production secret " + key + " in Cloudflare Pages.",
    );
  }
}

const result = spawnSync(
  "npx",
  [
    "--yes",
    "wrangler@4",
    "pages",
    "deploy",
    "dist",
    "--project-name",
    details.name,
    "--branch",
    details.production_branch,
  ],
  { stdio: "inherit" },
);
if (result.status !== 0) throw new Error("Pages deployment failed.");
for (let attempt = 0; attempt < 12; attempt++) {
  const response = await fetch("https://" + domain + "/api/cert", {
    redirect: "manual",
    cache: "no-store",
  }).catch(() => null);
  if (
    response?.status === 401 &&
    response.headers.get("content-type")?.includes("application/json")
  ) {
    console.log("Pricing endpoint requires authentication at " + domain);
    process.exit(0);
  }
  await new Promise((resolve) => setTimeout(resolve, 5000));
}
throw new Error(
  "Deployment sent. The production pricing endpoint could not be verified.",
);
