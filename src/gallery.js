const samples = ["White Tiger", "Eclipse Dragon", "Red Crown"].map(
  (name, art) => ({
    name,
    art,
    grade: "ART",
    set: "Tricard Originals",
  }),
);
const byId = (id) => document.getElementById(id);

function slab(card) {
  const frame = document.createElement("button");
  frame.className = "slab";
  frame.innerHTML =
    '<span class="plate"><span><b></b><small></small></span><strong></strong></span><span class="print"></span>';
  frame.querySelector("b").textContent = card.name;
  frame.querySelector("small").textContent = card.set || "Tricard";
  frame.querySelector("strong").textContent = card.grade;
  const art = frame.querySelector(".print");
  if (card.photo && /^data:image\/(jpeg|webp|png);base64,/i.test(card.photo)) {
    const image = new Image();
    image.src = card.photo;
    image.alt = card.name;
    art.append(image);
  } else if (card.art !== undefined && samples.includes(card)) {
    art.classList.add("sample");
    art.style.backgroundPosition = card.art * 50 + "% center";
  } else {
    art.classList.add("monogram");
    art.textContent = card.name.slice(0, 1).toUpperCase();
  }
  return frame;
}

export function gallery(getCards, onSelect) {
  const vault = byId("vault");
  const deck = byId("deck");
  let index = 0;
  let sampleIndex = 1;
  let start;
  let moving = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cards = () => (getCards().length ? getCards() : samples);
  function show(selected) {
    index = getCards().length ? selected : sampleIndex;
    const list = cards();
    const current = list[index];
    byId("caption").textContent = getCards().length
      ? current.name
      : "Showcase · " + current.name;
    const slots =
      list.length === 1 ? [0] : list.length === 2 ? [1, 0] : [-1, 1, 0];
    for (const name of ["prev", "next"])
      byId(name).disabled = list.length === 1;
    const old = new Map(Array.from(deck.children, (node) => [node.card, node]));
    const next = slots.map((offset) => {
      const card = list[(index + offset + list.length) % list.length];
      const frame = old.get(card) || slab(card);
      frame.card = card;
      old.delete(card);
      frame.dataset.position = String(offset);
      frame.onclick = () => (offset ? shift(offset) : inspect());
      return frame;
    });
    for (const retired of old.values()) retired.remove();
    for (const frame of next) if (!frame.isConnected) deck.append(frame);
  }
  function shift(delta) {
    if (getCards().length) return onSelect(index + delta);
    sampleIndex = (sampleIndex + delta + samples.length) % samples.length;
    show(0);
  }
  function inspect() {
    const view = byId("viewer");
    const card = cards()[index];
    byId("viewerTitle").textContent = card.name;
    const face = slab(card);
    face.onclick = () => view.close();
    byId("focusCard").replaceChildren(face);
    if (!getCards().length)
      byId("detail").textContent = "Tricard Originals · Sample artwork";
    view.showModal();
  }
  function motion() {
    vault.classList.toggle("paused", !moving);
    byId("motion").setAttribute(
      "aria-label",
      moving ? "Pause motion" : "Play motion",
    );
    vault.style.removeProperty("--tilt");
    vault.style.removeProperty("--lift");
  }
  motion();
  byId("motion").onclick = () => {
    moving = !moving;
    motion();
  };
  byId("prev").onclick = () => shift(-1);
  byId("next").onclick = () => shift(1);
  byId("inspect").onclick = inspect;
  vault.onkeydown = (event) => {
    if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      shift(event.key === "ArrowLeft" ? -1 : 1);
      vault.focus({ preventScroll: true });
    }
  };
  vault.onpointerdown = (event) => {
    start = event.clientX;
  };
  vault.onpointercancel = () => {
    start = undefined;
  };
  vault.onpointermove = (event) => {
    if (!moving) return;
    const rect = vault.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    vault.style.setProperty("--tilt", (x - 0.5) * 30 + "deg");
    vault.style.setProperty("--lift", (0.5 - y) * 18 + "deg");
    vault.style.setProperty("--glint", x * 100 + "%");
  };
  vault.onpointerleave = () => {
    motion();
    start = undefined;
  };
  vault.onpointerup = (event) => {
    if (start !== undefined && Math.abs(event.clientX - start) > 38) {
      shift(event.clientX < start ? 1 : -1);
    }
    start = undefined;
  };
  return show;
}
