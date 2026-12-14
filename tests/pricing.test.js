import test from "node:test";
import assert from "node:assert/strict";
import worker from "../public/_worker.js";
import { asSGD, validPricing } from "../src/pricing.js";

const origin = "https://tricard.neilaryankota.com";
const env = {
  CARDOS_API_KEY: crypto.randomUUID(),
  PRICING_ACCESS_KEY: crypto.randomUUID(),
};
const lookup = (cookie = "") => worker.fetch(
  new Request(origin + "/api/cert?grader=PSA&cert=00123456", { headers: { cookie } }), env
);

test("unconfigured or locked clients cannot spend credits", async () => {
  assert.equal((await lookup()).status, 401);
  assert.equal((await worker.fetch(new Request(origin + "/api/cert"), {})).status, 503);
});

test("only verified, unqualified exact grades receive a Card Ladder estimate", async t => {
  const login = await worker.fetch(new Request(origin + "/api/pricing-session", {
    method: "POST", headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify({ key: env.PRICING_ACCESS_KEY }),
  }), env);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  assert.equal((await lookup(cookie + "x")).status, 401);
  const certificate = { provider: "PSA", certNumber: "00123456", grade: "NM 7",
    verificationStatus: "verified", cardName: "Example" };
  const cardLadder = { gradingCompany: "PSA", grade: "7", asOf: new Date().toISOString(), clValue: 100 };
  const data = { certificate, cardLadder, cardLadderStatus: "found" };
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://service.rip.fun/api/v1/grading/certs/PSA/00123456");
    assert.equal(options.headers["X-API-Key"], env.CARDOS_API_KEY);
    return Response.json({ success: true, data });
  });
  const get = async () => (await lookup(cookie)).json();
  const {price, grader} = await get();
  assert.ok(validPricing({...price, grader}));
  assert.equal(asSGD(price.usd, 1.2955), 129.55);
  cardLadder.grade = "8";
  assert.equal((await get()).price, null);
  cardLadder.grade = "7";
  certificate.gradeQualifier = "OC";
  assert.equal((await get()).price, null);
  delete certificate.gradeQualifier;
  data.cardLadderStatus = "pending";
  assert.equal((await get()).status, "pending");
  certificate.certNumber = "99999999";
  assert.equal((await lookup(cookie)).status, 502);
});
