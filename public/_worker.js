const graders = new Set(["PSA", "CGC", "BGS"]);
const sessionName = "__Host-tricard-pricing";
const duration = 30 * 24 * 60 * 60;
const encoder = new TextEncoder();

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

async function sign(secret, expires) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode("tricard-pricing:" + expires),
    ),
  );
}

function equal(a, b) {
  let difference = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) difference |= (a[i] || 0) ^ b[i];
  return difference === 0;
}

async function authenticated(request, secret) {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(
    /(?:^|;\s*)__Host-tricard-pricing=(\d{10})\.([a-f0-9]{64})(?:;|$)/,
  );
  if (!match || Number(match[1]) <= Date.now() / 1000) return false;
  return equal(
    Uint8Array.from(match[2].match(/../g), (byte) => parseInt(byte, 16)),
    await sign(secret, match[1]),
  );
}

async function signIn(request, secret) {
  const input = await request.json().catch(() => null);
  if (typeof input?.key !== "string" || input.key.length > 256) {
    return json({ error: "Enter the pricing access key." }, 400);
  }
  const hash = async (value) =>
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(value)),
    );
  if (!equal(await hash(input.key), await hash(secret))) {
    return json({ error: "Incorrect pricing access key." }, 401);
  }
  const expires = Math.floor(Date.now() / 1000) + duration;
  const signature = Array.from(await sign(secret, expires), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return json({ ok: true }, 200, {
    "Set-Cookie": `${sessionName}=${expires}.${signature}; Max-Age=${duration}; Path=/; Secure; HttpOnly; SameSite=Strict`,
  });
}

function normalizeGrade(value) {
  return String(value ?? "")
    .trim()
    .match(/(?:^|\s)(10|[1-9])(?:\.(\d+))?$/)?.[0]
    .trim();
}

function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

function priceFrom(data, certificate, grader) {
  const ladder = data.cardLadder;
  const issue = normalizeGrade(certificate.grade);
  const comparable = normalizeGrade(ladder?.grade);
  const checkedAt = Date.parse(ladder?.asOf);
  if (
    data.cardLadderStatus !== "found" ||
    ladder?.gradingCompany?.toUpperCase() !== grader ||
    !issue ||
    !comparable ||
    Number(issue) !== Number(comparable) ||
    certificate.gradeQualifier ||
    certificate.autographGrade ||
    certificate.signers?.length ||
    typeof ladder.clValue !== "number" ||
    !Number.isFinite(ladder.clValue) ||
    ladder.clValue <= 0 ||
    !Number.isFinite(checkedAt)
  )
    return null;
  return { usd: ladder.clValue, asOf: new Date(checkedAt).toISOString() };
}

async function lookup(url, env) {
  const grader = url.searchParams.get("grader");
  const cert = url.searchParams.get("cert");
  if (!graders.has(grader) || !/^\d{4,20}$/.test(cert ?? "")) {
    return json({ error: "Enter a valid certificate number." }, 400);
  }

  const response = await fetch(
    `https://service.rip.fun/api/v1/grading/certs/${grader}/${cert}`,
    {
      headers: { "X-API-Key": env.CARDOS_API_KEY, Accept: "application/json" },
      signal: AbortSignal.timeout(150_000),
    },
  );
  if (!response.ok) {
    if (response.status === 404)
      return json({ error: "Certificate not found for this grader." }, 404);
    if (response.status === 402 || response.status === 429) {
      return json(
        { error: "Pricing quota or rate limit reached. Try again later." },
        429,
      );
    }
    if (response.status === 401 || response.status === 403) {
      return json(
        { error: "The CardOS key needs attention in Cloudflare." },
        503,
      );
    }
    return json(
      { error: "Certificate lookup is temporarily unavailable." },
      502,
    );
  }
  const payload = await response.json();
  const data = payload.data;
  const certificate = data?.certificate;
  if (
    !payload.success ||
    certificate?.provider?.toUpperCase() !== grader ||
    certificate.certNumber !== cert ||
    certificate.verificationStatus !== "verified"
  ) {
    return json(
      { error: "The provider could not verify this certificate." },
      502,
    );
  }

  const card = data.match?.status === "exact" ? data.card : null;
  const name = clean(certificate.cardName) || clean(card?.name);
  const set = [
    clean(certificate.cardYear),
    clean(certificate.cardSet) || clean(card?.setName),
    clean(certificate.cardVariety),
    clean(certificate.cardNumber) && "#" + clean(certificate.cardNumber),
  ]
    .filter(Boolean)
    .join(" · ");
  const grade = [
    grader,
    clean(certificate.grade),
    clean(certificate.gradeQualifier),
  ]
    .filter(Boolean)
    .join(" ");
  const price = name && priceFrom(data, certificate, grader);
  return json({
    cert,
    grader,
    name,
    set,
    grade,
    price: price || null,
    status: price
      ? "found"
      : data.cardLadderStatus === "pending"
        ? "pending"
        : "unpriced",
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/fx" && request.method === "GET") {
      try {
        const response = await fetch(
          "https://api.frankfurter.dev/v2/rate/USD/SGD",
          {
            signal: AbortSignal.timeout(5000),
            cf: { cacheTtl: 3600, cacheEverything: true },
          },
        );
        const { rate, date, base, quote } = await response.json();
        if (
          response.ok &&
          base === "USD" &&
          quote === "SGD" &&
          Number.isFinite(rate) &&
          rate > 0 &&
          Number.isFinite(Date.parse(date))
        )
          return json({ rate, date });
      } catch {}
      return json({ error: "FX unavailable" }, 503);
    }
    if (!["/api/cert", "/api/pricing-session"].includes(url.pathname)) {
      if (url.pathname.startsWith("/api/") || url.pathname === "/_worker.js") {
        return new Response("Not found", { status: 404 });
      }
      return env.ASSETS.fetch(request);
    }
    if (
      !env.CARDOS_API_KEY ||
      env.PRICING_ACCESS_KEY?.length < 24 ||
      !env.PRICING_ACCESS_KEY
    ) {
      return json(
        { error: "Automatic pricing is awaiting setup in Cloudflare." },
        503,
      );
    }
    try {
      if (
        url.pathname === "/api/pricing-session" &&
        request.method === "POST"
      ) {
        if (
          request.headers.get("Origin") !== url.origin ||
          !request.headers.get("Content-Type")?.startsWith("application/json")
        ) {
          return json({ error: "Invalid request origin." }, 403);
        }
        return await signIn(request, env.PRICING_ACCESS_KEY);
      }
      if (url.pathname !== "/api/cert" || request.method !== "GET") {
        return json({ error: "Method not allowed." }, 405);
      }
      if (!(await authenticated(request, env.PRICING_ACCESS_KEY))) {
        return json(
          { error: "Unlock automatic pricing on this browser." },
          401,
        );
      }
      return await lookup(url, env);
    } catch {
      return json(
        { error: "Pricing service is temporarily unavailable." },
        502,
      );
    }
  },
};
