const DAY = 86_400_000;
const wait = (delay) => new Promise((resolve) => setTimeout(resolve, delay));
export const asSGD = (usd, fx) => Math.round(usd * fx * 100) / 100;
const graders = new Set(["PSA", "CGC", "BGS"]);

function asCert(value) {
  if (typeof value !== "string") return "";
  const link = value
    .trim()
    .match(
      /^https?:\/\/(?:www\.)?psacard\.com\/cert\/(\d{4,20})(?:[/?#].*)?$/i,
    );
  if (link) return link[1];
  const cert = value
    .trim()
    .replace(/^cert(?:ification)?\s*#?\s*/i, "")
    .replace(/[\s-]/g, "");
  return /^\d{4,20}$/.test(cert) ? cert : "";
}

export function validPricing(pricing) {
  return (
    !!pricing &&
    graders.has(pricing.grader) &&
    Number.isFinite(pricing.usd) &&
    pricing.usd > 0 &&
    Number.isFinite(Date.parse(pricing.asOf))
  );
}

async function api(path, options) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => null);
  if (!data || !response.ok) {
    throw Object.assign(
      new Error(data?.error || "Pricing service is temporarily unavailable."),
      { status: response.status },
    );
  }
  return data;
}

function requestCert(grader, cert, signal) {
  return api("/api/cert?" + new URLSearchParams({ grader, cert }), { signal });
}

export function bindPricing({ editor, form, getCards, getFX, changed }) {
  const byId = (id) => document.getElementById(id);
  const cert = byId("cert");
  const grader = byId("grader");
  const button = byId("lookupCert");
  const status = byId("pricingStatus");
  const unlock = byId("pricingUnlock");
  const key = byId("pricingKey");
  const unlockButton = byId("unlockPricing");
  const fields = form.elements;
  let controller;
  let quote;
  let timer;
  let originalId;
  let previousIdentity;
  let refreshing = false;
  const saveButton = form.querySelector("[type=submit]");
  const refreshStatus = byId("refreshStatus");

  function stopLookup() {
    clearTimeout(timer);
    saveButton.disabled = false;
    controller?.abort();
    controller = undefined;
    button.disabled = false;
  }

  function reset(card) {
    stopLookup();
    quote = card?.pricing;
    originalId = card?.id;
    previousIdentity = card?.cert ? [card.name, card.set, card.grade] : null;
    grader.value =
      quote?.grader ||
      card?.grade?.match(/^(PSA|CGC|BGS)\b/i)?.[0].toUpperCase() ||
      "PSA";
    status.textContent = "";
    unlock.hidden = true;
    key.value = "";
  }

  function currentPricing(card) {
    if (!quote || !asCert(card.cert) || quote.grader !== grader.value) return;
    return quote;
  }

  function clearPrice() {
    if (!quote) return;
    if (fields.source.value === "Card Ladder") {
      fields.value.value = "";
      fields.source.value = "";
      fields.date.value = "";
    }
    quote = undefined;
  }

  async function lookUp() {
    const number = asCert(cert.value);
    if (!number) {
      status.textContent = "Enter the certificate number printed on the slab.";
      return;
    }
    stopLookup();
    if (
      getCards().some(
        (card) =>
          card.id !== originalId &&
          asCert(card.cert) === number &&
          (card.pricing?.grader ||
            card.grade.match(/^(PSA|CGC|BGS)\b/i)?.[0]?.toUpperCase() ||
            "PSA") === grader.value,
      )
    ) {
      status.textContent =
        "Already in your collection. Edit the existing card to update it.";
      return;
    }
    saveButton.disabled = true;
    const active = new AbortController();
    controller = active;
    button.disabled = true;
    const selected = grader.value;
    status.textContent = "Checking the certificate and Card Ladder…";
    try {
      for (let attempt = 0; attempt < 7; attempt++) {
        const data = await requestCert(selected, number, active.signal);
        if (active.signal.aborted) return;
        cert.value = data.cert;
        for (const field of ["name", "set", "grade"]) {
          if (data[field]) fields[field].value = data[field];
        }
        previousIdentity = [data.name, data.set, data.grade];
        if (data.price) {
          quote = { ...data.price, grader: selected, checkedAt: Date.now() };
          const value = asSGD(quote.usd, getFX());
          fields.value.value = value.toFixed(2);
          fields.source.value = "Card Ladder";
          fields.date.value = quote.asOf.slice(0, 10);
          status.textContent = `Card Ladder estimate · US$${quote.usd.toFixed(2)} · S$${value.toFixed(2)}`;
          return;
        }
        if (data.status !== "pending") break;
        status.textContent =
          "Certificate verified. Card Ladder is still finding the price…";
        if (attempt < 6) await wait(20_000);
        if (active.signal.aborted) return;
      }
      status.textContent =
        "No Card Ladder price returned for this certificate and grade. Try again later or enter a manual estimate.";
    } catch (error) {
      if (active.signal.aborted) return;
      if (error.status === 401) unlock.hidden = false;
      status.textContent = error.message;
    } finally {
      if (controller === active) stopLookup();
    }
  }

  cert.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (!button.disabled && unlock.hidden) void lookUp();
  });
  key.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (!unlockButton.disabled) unlockButton.click();
  });
  for (const field of [cert, grader]) {
    field.addEventListener("input", () => {
      stopLookup();
      clearPrice();
      if (previousIdentity) {
        for (const [index, name] of ["name", "set", "grade"].entries()) {
          if (fields[name].value === previousIdentity[index])
            fields[name].value = "";
        }
        previousIdentity = null;
      }
      if (unlock.hidden && asCert(cert.value).length >= 8) {
        timer = setTimeout(lookUp, 900);
      }
      status.textContent = "";
    });
  }
  for (const field of ["name", "set", "grade", "value", "date", "source"]) {
    fields[field].addEventListener("input", () => {
      stopLookup();
      if (quote && field !== "source") fields.source.value = "Manual override";
      quote = undefined;
      status.textContent = "";
    });
  }
  button.addEventListener("click", lookUp);
  unlockButton.addEventListener("click", async () => {
    unlockButton.disabled = true;
    try {
      await api("/api/pricing-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: key.value }),
      });
      key.value = "";
      unlock.hidden = true;
      if (editor.open) await lookUp();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      unlockButton.disabled = false;
    }
  });
  editor.addEventListener("close", () => {
    stopLookup();
    key.value = "";
  });

  async function refresh() {
    if (refreshing || document.hidden) return;
    refreshing = true;
    try {
      const now = Date.now();
      const stale = getCards().filter(
        ({ pricing, cert }) =>
          validPricing(pricing) &&
          asCert(cert) &&
          now - Date.parse(pricing.asOf) >= DAY &&
          (!pricing.checkedAt || now - pricing.checkedAt >= DAY),
      );
      let updated = 0;
      if (!stale.length) return;
      for (const original of stale) {
        if (document.hidden) break;
        if (
          !getCards().includes(original) ||
          (editor.open && original.id === originalId)
        )
          continue;
        refreshStatus.textContent = "Refreshing linked prices…";
        try {
          const data = await requestCert(
            original.pricing.grader,
            asCert(original.cert),
          );
          if (
            !getCards().includes(original) ||
            (editor.open && original.id === originalId)
          )
            continue;
          if (data.status === "pending") {
            await wait(2500);
            continue;
          }
          if (
            data.price &&
            Date.parse(data.price.asOf) >= Date.parse(original.pricing.asOf)
          ) {
            updated++;
            original.value = asSGD(data.price.usd, getFX());
            original.date = data.price.asOf.slice(0, 10);
            Object.assign(original.pricing, data.price);
          }
          original.pricing.checkedAt = now;
          changed();
        } catch (error) {
          if (error.status !== 404) {
            refreshStatus.textContent =
              error.status === 401
                ? "Open Add card to unlock price updates."
                : "Refresh paused. Previous estimates retained.";
            return;
          }
          if (getCards().includes(original)) {
            original.pricing.checkedAt = now;
            changed();
          }
        }
        await wait(2500);
      }
      refreshStatus.textContent =
        updated + " of " + stale.length + " linked estimates refreshed.";
    } finally {
      refreshing = false;
    }
  }

  document.addEventListener("visibilitychange", refresh);
  setInterval(refresh, 60 * 60 * 1000);
  return { reset, currentPricing, refresh };
}
