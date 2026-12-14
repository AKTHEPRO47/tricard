import { asSGD, bindPricing, validPricing } from "./pricing.js";
const $ = (id) => document.getElementById(id),
  uid = () =>
    globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2),
  seed = [];
let state = {
  cards: seed,
  bank: 0,
  cash: 0,
  debt: 0,
  fx: 1.298,
  discount: 20,
  currency: "SGD",
  trades: [],
};
try {
  const saved = JSON.parse(localStorage.getItem("tricard-v1"));
  if (valid(saved)) state = { ...state, ...saved };
} catch {}
let selected = 0,
  editing = null,
  photo = "",
  sceneUpdate = () => fallback();
const save = () => {
    try {
      localStorage.setItem("tricard-v1", JSON.stringify(state));
    } catch {
      alert(
        "Storage is full or unavailable. Export a JSON backup before closing.",
      );
    }
  },
  money = (v) =>
    new Intl.NumberFormat("en-SG", {
      style: "currency",
      currency: state.currency,
      maximumFractionDigits: 0,
    }).format(state.currency === "USD" ? v / state.fx : v),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
function render() {
  const total = state.cards.reduce((a, c) => a + c.value, 0),
    known = state.cards.filter((c) => c.cost !== null),
    cost = known.reduce((a, c) => a + c.cost, 0),
    kv = known.reduce((a, c) => a + c.value, 0);
  $("total").textContent = money(total);
  $("liquid").textContent = money(total * (1 - state.discount / 100));
  $("nw").textContent = money(total + state.bank + state.cash - state.debt);
  $("pnl").textContent = known.length ? money(kv - cost) : "—";
  $("costCoverage").textContent =
    `${known.length}/${state.cards.length} cards have cost data`;
  $("discount").value = state.discount;
  $("discountLabel").textContent = `${state.discount}% hypothetical haircut`;
  $("scenario").textContent =
    `Cash + discounted cards − debt: ${money(total * (1 - state.discount / 100) + state.bank + state.cash - state.debt)}`;
  $("currency").textContent =
    `Display ${state.currency === "SGD" ? "USD" : "SGD"}`;
  const groups = Object.create(null);
  for (const c of state.cards) groups[c.name] = (groups[c.name] || 0) + c.value;
  $("risk").innerHTML =
    Object.entries(groups)
      .sort((a, b) => b[1] - a[1])
      .map(([n, v]) => {
        let p = total ? (v / total) * 100 : 0;
        return `<div class="line"><span>${esc(n)}</span><b>${p.toFixed(1)}%</b></div><div class="bar"><span style="width:${p}%"></span></div>`;
      })
      .join("") || "No cards";
  renderRows();
  detail();
  renderTrades();
  save();
}
function renderRows() {
  const q = $("search").value.toLowerCase(),
    sort = $("sort").value;
  let cards = state.cards.filter((c) =>
    [c.name, c.set, c.grade, c.cert].join(" ").toLowerCase().includes(q),
  );
  cards.sort((a, b) =>
    sort === "value"
      ? b.value - a.value
      : String(a[sort]).localeCompare(String(b[sort])),
  );
  $("rows").innerHTML = cards
    .map(
      (c) =>
        `<tr><td><b>${esc(c.name)}</b><br><small>${esc(c.set)}</small></td><td>${esc(c.grade)}</td><td>${esc(c.cert || "—")}</td><td>${money(c.value)}</td><td>${c.cost === null ? "—" : money(c.cost)}</td><td><small>${esc(c.source || "Manual")}<br>${esc(c.date)}</small></td><td><button data-edit="${esc(c.id)}">Edit</button> <button data-del="${esc(c.id)}">Delete</button></td></tr>`,
    )
    .join("");
}
function detail() {
  let c = state.cards[selected];
  $("detail").innerHTML = c
    ? `<b>${esc(c.name)} · ${esc(c.grade)}</b><br><small>${esc(c.set)} · ${selected + 1}/${state.cards.length}</small><div class="line"><span>Estimated value</span><b>${money(c.value)}</b></div><small>${esc(c.source)} · ${esc(c.date)}</small><br><a target="_blank" rel="noopener noreferrer" href="https://www.ebay.com/sch/i.html?LH_Sold=1&amp;LH_Complete=1&amp;_nkw=${encodeURIComponent([c.name, c.set, c.grade].join(" "))}">Search sold listings ↗</a>${c.cert && /^PSA\b/i.test(c.grade) && /^\d+$/.test(c.cert) ? ` · <a target="_blank" rel="noopener noreferrer" href="https://www.psacard.com/cert/${encodeURIComponent(c.cert)}">PSA cert ↗</a>` : ""}`
    : "No cards in vault";
}
function select(i) {
  if (!state.cards.length) return;
  selected =
    ((i % state.cards.length) + state.cards.length) % state.cards.length;
  detail();
  sceneUpdate(false);
}
$("prev").onclick = () => select(selected - 1);
$("next").onclick = () => select(selected + 1);
$("search").oninput = renderRows;
$("sort").onchange = renderRows;
$("currency").onclick = () => {
  state.currency = state.currency === "SGD" ? "USD" : "SGD";
  render();
};
$("discount").oninput = (e) => {
  state.discount = +e.target.value;
  render();
};
function edit(c) {
  editing = c?.id ?? null;
  photo = c?.photo ?? "";
  $("editorTitle").textContent = c ? "Edit card" : "Add card";
  const f = $("cardForm");
  f.reset();
  for (const k of [
    "name",
    "set",
    "grade",
    "cert",
    "value",
    "cost",
    "source",
    "date",
  ])
    f.elements[k].value =
      c?.[k] ?? (k === "date" ? new Date().toISOString().slice(0, 10) : "");
  pricing.reset(c);
  preview();
  $("editor").showModal();
}
function preview() {
  $("photoPreview").style.display = photo ? "block" : "none";
  if (photo) $("photoPreview").src = photo;
}
$("photo").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 20 * 1024 * 1024) {
    alert("Choose an image smaller than 20 MB");
    return;
  }
  try {
    const img = await createImageBitmap(file);
    const canvas = document.createElement("canvas"),
      scale = Math.min(1, 720 / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    photo = canvas.toDataURL("image/jpeg", 0.8);
    img.close();
    preview();
  } catch {
    alert("Could not read this photo");
  }
};
$("add").onclick = () => edit();
$("cancel").onclick = () => $("editor").close();
$("cardForm").onsubmit = (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target)),
    c = {
      ...d,
      id: editing ?? uid(),
      value: +d.value,
      cost: d.cost === "" ? null : +d.cost,
      photo,
    };
  if (
    c.cert.trim() &&
    state.cards.some(
      (other) =>
        other.id !== editing &&
        (other.cert || "").replace(/[\s-]/g, "") ===
          c.cert.replace(/[\s-]/g, "") &&
        (other.grade.match(/^(PSA|CGC|BGS)\b/i)?.[0] || "PSA").toUpperCase() ===
          (c.grade.match(/^(PSA|CGC|BGS)\b/i)?.[0] || "PSA").toUpperCase(),
    )
  ) {
    alert("This certificate is already in your collection.");
    return;
  }
  if ($("cardForm").querySelector("[type=submit]").disabled) return;
  if (
    !c.name.trim() ||
    !c.grade.trim() ||
    !Number.isFinite(c.value) ||
    c.value < 0 ||
    (c.cost !== null && (!Number.isFinite(c.cost) || c.cost < 0))
  ) {
    alert("Enter a valid name, grade and non-negative values");
    return;
  }
  const linkedPrice = pricing.currentPricing(c);
  if (linkedPrice) c.pricing = linkedPrice;
  if (editing) state.cards = state.cards.map((x) => (x.id === editing ? c : x));
  else state.cards.push(c);
  $("editor").close();
  render();
  sceneUpdate(true);
};
$("rows").onclick = (e) => {
  let id = e.target.dataset.edit;
  if (id) edit(state.cards.find((c) => c.id === id));
  id = e.target.dataset.del;
  if (id && confirm("Remove this card from inventory?")) {
    state.cards = state.cards.filter((c) => c.id !== id);
    selected = Math.max(0, Math.min(selected, state.cards.length - 1));
    render();
    sceneUpdate(true);
  }
};
$("autoFx").onchange = () => {
  $("prefsForm").elements.fx.readOnly = $("autoFx").checked;
};
$("settings").onclick = () => {
  $("autoFx").checked = state.autoFx !== false;
  $("autoFx").onchange();
  for (const k of ["bank", "cash", "debt", "fx"])
    $("prefsForm").elements[k].value = state[k];
  $("prefs").showModal();
};
$("closePrefs").onclick = () => $("prefs").close();
$("prefsForm").onsubmit = (e) => {
  e.preventDefault();
  const values = Object.fromEntries(
    [...new FormData(e.target)].map(([k, v]) => [k, +v]),
  );
  if (
    Object.values(values).some((v) => !Number.isFinite(v) || v < 0) ||
    values.fx <= 0
  )
    return;
  if (values.fx !== state.fx) {
    for (const card of state.cards) {
      if (card.pricing) card.value = asSGD(card.pricing.usd, values.fx);
    }
  }
  Object.assign(state, values);
  state.autoFx = $("autoFx").checked;
  $("prefs").close();
  render();
  void updateFX();
};
function download(name, body, type) {
  const u = URL.createObjectURL(new Blob([body], { type })),
    a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
$("export").onclick = () => {
  const keys = [
    "name",
    "set",
    "grade",
    "cert",
    "value",
    "cost",
    "source",
    "date",
  ];
  const quote = (x) =>
    '"' +
    String(x ?? "")
      .replace(/^\s*[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  download(
    "tricard-inventory.csv",
    [
      keys.join(","),
      ...state.cards.map((c) => keys.map((k) => quote(c[k])).join(",")),
    ].join("\n"),
    "text/csv",
  );
};
$("backup").onclick = () =>
  download(
    "tricard-backup.json",
    JSON.stringify(state, null, 2),
    "application/json",
  );
$("restore").onclick = () => $("restoreFile").click();
$("restoreFile").onchange = async (e) => {
  try {
    const s = JSON.parse(await e.target.files[0].text());
    if (!valid(s)) throw Error();
    if (confirm("Replace local inventory with this backup?")) {
      state = { ...s, trades: s.trades ?? [] };
      selected = 0;
      render();
      sceneUpdate(true);
      void updateFX();
      void pricing.refresh();
    }
  } catch {
    alert("Invalid backup file");
  }
  e.target.value = "";
};

function valid(s) {
  return (
    !!s &&
    Array.isArray(s.cards) &&
    s.cards.length <= 2000 &&
    new Set(s.cards.map((c) => c?.id)).size === s.cards.length &&
    s.cards.every(
      (c) =>
        c &&
        ["id", "name", "grade"].every(
          (k) => typeof c[k] === "string" && c[k].length > 0,
        ) &&
        ["set", "cert", "source", "date"].every(
          (k) => c[k] == null || typeof c[k] === "string",
        ) &&
        (!c.pricing || validPricing(c.pricing)) &&
        Number.isFinite(c.value) &&
        c.value >= 0 &&
        (c.cost === null || (Number.isFinite(c.cost) && c.cost >= 0)) &&
        (!c.photo ||
          (typeof c.photo === "string" &&
            /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(
              c.photo,
            ))),
    ) &&
    ["bank", "cash", "debt", "fx", "discount"].every(
      (k) => Number.isFinite(s[k]) && s[k] >= 0,
    ) &&
    s.fx > 0 &&
    s.discount <= 60 &&
    ["SGD", "USD"].includes(s.currency) &&
    (!s.trades ||
      (Array.isArray(s.trades) &&
        s.trades.every(
          (t) =>
            t &&
            typeof t.id === "string" &&
            typeof t.label === "string" &&
            typeof t.date === "string" &&
            Number.isFinite(t.incoming) &&
            t.incoming >= 0 &&
            Number.isFinite(t.outgoing) &&
            t.outgoing >= 0,
        )))
  );
}
function fallback() {
  const host = $("vault");
  $("vaultStatus").textContent = "CSS 3D / OFFLINE READY";
  host.replaceChildren();
  const frame = document.createElement("div");
  frame.className = "css-vault";
  host.append(frame);
  if (!state.cards.length) {
    frame.textContent =
      "Your vault is empty. Add a card or restore a private backup.";
    return;
  }
  for (
    let i = Math.max(0, selected - 2);
    i <= Math.min(state.cards.length - 1, selected + 2);
    i++
  ) {
    const c = state.cards[i],
      d = i - selected,
      b = document.createElement("button");
    b.className = "css-slab";
    b.style.setProperty("--offset", d);
    b.style.zIndex = 5 - Math.abs(d);
    b.setAttribute("aria-label", `${c.name} ${c.grade}`);
    b.innerHTML = `<small>TRICARD / VAULT</small><strong>${esc(c.name)}</strong><span>${esc(c.grade)}</span><div class="art">${esc(c.name.slice(0, 1))}</div><small>COLLECTOR RECORD</small>`;
    if (c.photo && /^data:image\/(jpeg|png|webp);base64,/i.test(c.photo)) {
      const im = document.createElement("img");
      im.src = c.photo;
      im.alt = c.name;
      b.querySelector(".art").replaceChildren(im);
    }
    b.onclick = () => select(i);
    frame.append(b);
  }
}
function renderTrades() {
  const a = (state.trades ??= []);
  $("tradeRows").innerHTML =
    a
      .map(
        (t) =>
          `<tr><td>${esc(t.date)}</td><td>${esc(t.label)}</td><td>${money(t.outgoing)}</td><td>${money(t.incoming)}</td><td>${money(t.incoming - t.outgoing)}</td><td><button data-trade="${esc(t.id)}">Delete</button></td></tr>`,
      )
      .join("") || '<tr><td colspan="6">No recorded trades.</td></tr>';
}
$("tradeAdd").onclick = () => {
  $("tradeForm").reset();
  $("tradeForm").elements.date.value = new Date().toISOString().slice(0, 10);
  $("tradeDialog").showModal();
};
$("tradeCancel").onclick = () => $("tradeDialog").close();
$("tradeForm").onsubmit = (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  const t = { ...d, id: uid(), incoming: +d.incoming, outgoing: +d.outgoing };
  if (
    !t.label.trim() ||
    ![t.incoming, t.outgoing].every((x) => Number.isFinite(x) && x >= 0)
  )
    return;
  (state.trades ??= []).push(t);
  $("tradeDialog").close();
  render();
};
$("tradeRows").onclick = (e) => {
  if (e.target.dataset.trade && confirm("Delete this trade note?")) {
    state.trades = state.trades.filter((t) => t.id !== e.target.dataset.trade);
    render();
  }
};

const pricing = bindPricing({
  editor: $("editor"),
  form: $("cardForm"),
  getCards: () => state.cards,
  getFX: () => state.fx,
  changed: render,
});
render();
fallback();
async function updateFX() {
  const original = state;
  $("fxStatus").textContent =
    "US$1 = S$" +
    state.fx +
    (state.autoFx === false ? " · manual" : " · saved rate");
  if (state.autoFx === false) return;
  try {
    const response = await fetch("/api/fx");
    const { rate, date } = await response.json();
    if (
      !response.ok ||
      original !== state ||
      state.autoFx === false ||
      !Number.isFinite(rate) ||
      rate <= 0 ||
      $("editor").open ||
      $("prefs").open
    )
      return;
    state.fx = rate;
    for (const card of state.cards) {
      if (card.pricing) card.value = asSGD(card.pricing.usd, rate);
    }
    $("fxStatus").textContent = "US$1 = S$" + rate + " · " + date;
    render();
  } catch {
    // Keep the saved rate when the daily feed is offline.
  }
}
void updateFX();
setInterval(updateFX, 6 * 60 * 60 * 1000);
void pricing.refresh();
async function init3D() {
  try {
    const T = await import(
      "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js"
    );
    const host = $("vault"),
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    host.replaceChildren(renderer.domElement);
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 2.1, 10);
    camera.lookAt(0, 0, 0);
    scene.add(new T.AmbientLight(0xffffff, 2));
    const light = new T.DirectionalLight(0xffdba5, 3);
    light.position.set(4, 6, 8);
    scene.add(light);
    let slabs = [],
      target = 0,
      angle = 0,
      drag = false,
      startX = 0,
      startAngle = 0,
      moved = false;
    const group = new T.Group();
    scene.add(group);
    function texture(c) {
      const cn = document.createElement("canvas");
      cn.width = 512;
      cn.height = 768;
      const x = cn.getContext("2d");
      let g = x.createLinearGradient(0, 0, 512, 768);
      g.addColorStop(0, "#35233f");
      g.addColorStop(1, "#130f18");
      x.fillStyle = g;
      x.fillRect(0, 0, 512, 768);
      x.strokeStyle = "#e4bd76";
      x.lineWidth = 5;
      x.strokeRect(18, 18, 476, 732);
      x.fillStyle = "#f1d3a0";
      x.font = "bold 26px sans-serif";
      x.fillText("TRICARD / VAULT", 42, 58);
      x.font = "bold 38px sans-serif";
      x.fillText(c.name.slice(0, 21), 42, 115);
      x.font = "25px sans-serif";
      x.fillText(c.grade, 42, 155);
      x.fillStyle = "#b79aba";
      x.font = "19px sans-serif";
      x.fillText("COLLECTOR RECORD", 42, 718);
      if (c.photo && /^data:image\//.test(c.photo)) {
        const im = new Image();
        im.onload = () => {
          const r = Math.min(420 / im.width, 500 / im.height);
          x.drawImage(
            im,
            (512 - im.width * r) / 2,
            180,
            im.width * r,
            im.height * r,
          );
          tex.needsUpdate = true;
        };
        im.src = c.photo;
      } else {
        x.strokeStyle = "#aa7db4";
        for (let i = 0; i < 6; i++) {
          x.beginPath();
          x.ellipse(
            256,
            420,
            90 + i * 15,
            155 - i * 12,
            i * 0.6,
            0,
            Math.PI * 2,
          );
          x.stroke();
        }
        x.fillStyle = "#e7c889";
        x.font = "bold 70px serif";
        x.textAlign = "center";
        x.fillText(c.name.slice(0, 1), 256, 444);
        x.textAlign = "left";
      }
      const tex = new T.CanvasTexture(cn);
      tex.colorSpace = T.SRGBColorSpace;
      return tex;
    }
    function build() {
      for (const m of slabs) {
        group.remove(m);
        m.geometry.dispose();
        for (const mat of m.material) {
          mat.map?.dispose();
          mat.dispose();
        }
      }
      slabs = [];
      state.cards.forEach((c, i) => {
        const mat = () =>
          new T.MeshStandardMaterial({
            color: 0x665568,
            metalness: 0.5,
            roughness: 0.32,
          });
        const face = new T.MeshStandardMaterial({
          map: texture(c),
          roughness: 0.48,
          metalness: 0.08,
        });
        const mesh = new T.Mesh(new T.BoxGeometry(1.62, 2.55, 0.14), [
          mat(),
          mat(),
          mat(),
          mat(),
          face,
          mat(),
        ]);
        mesh.userData.index = i;
        slabs.push(mesh);
        group.add(mesh);
      });
      target = selected;
      angle = selected;
    }
    sceneUpdate = (rebuild) => {
      if (rebuild) build();
      target = selected;
    };
    build();
    $("vaultStatus").textContent = "3D ACTIVE";
    const resize = () => {
      let w = Math.max(1, host.clientWidth),
        h = Math.max(1, host.clientHeight);
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    new ResizeObserver(resize).observe(host);
    resize();
    const ray = new T.Raycaster(),
      pointer = new T.Vector2();
    renderer.domElement.addEventListener("pointerdown", (e) => {
      drag = true;
      moved = false;
      startX = e.clientX;
      startAngle = angle;
      renderer.domElement.setPointerCapture(e.pointerId);
    });
    renderer.domElement.addEventListener("pointermove", (e) => {
      if (drag) {
        const dx = e.clientX - startX;
        if (Math.abs(dx) > 5) moved = true;
        if (moved) angle = startAngle - dx / 100;
      }
    });
    renderer.domElement.addEventListener("pointerup", (e) => {
      drag = false;
      if (moved) {
        select(Math.round(angle));
        return;
      }
      let r = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        (-(e.clientY - r.top) / r.height) * 2 + 1,
      );
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects(slabs)[0];
      if (hit) select(hit.object.userData.index);
    });
    renderer.domElement.addEventListener("pointercancel", () => {
      drag = false;
    });
    renderer.setAnimationLoop(() => {
      if (!drag) angle += (target - angle) * 0.09;
      for (let i = 0; i < slabs.length; i++) {
        let d = i - angle;
        const m = slabs[i];
        m.position.set(d * 1.86, 0, -Math.abs(d) * 0.52);
        m.rotation.y = Math.max(-0.75, Math.min(0.75, -d * 0.23));
        m.visible = Math.abs(d) < 4.5;
      }
      renderer.render(scene, camera);
    });
  } catch (e) {
    $("vaultStatus").textContent = "2D FALLBACK";
    fallback();
  }
}
init3D();
