import { $, esc, relTime } from "./shared.js";

export function renderTabula(appState, { openTablet, openNewModal }) {
  const tablets = appState.data?.tablets || [];
  const stage = $("tabulaStage");
  const sigil = $("tabulaTablet");
  const prevBtn = $("btnTabulaPrev");
  const nextBtn = $("btnTabulaNext");
  const dotsEl = $("tabulaDots");
  if (!stage || !sigil) return;

  const brief = $("tabletBrief");
  if (tablets.length === 0) {
    brief.replaceChildren();
    stage.onkeydown = null;
    appState.featuredTabletId = null;
    stage.dataset.band = "warm";
    prevBtn.classList.add("hidden");
    nextBtn.classList.add("hidden");
    dotsEl.classList.add("hidden");

    sigil.className = "sigil-medallion blank";
    sigil.setAttribute("aria-label", "Create your first tablet");
    sigil.innerHTML = `
      <span class="sg-orb" aria-hidden="true">
        <span class="sg-halo"></span>
        <span class="sg-ring"></span>
        <span class="sg-wax"><img src="/seal.webp" alt="" /></span>
      </span>
      <span class="sg-caption">
        <strong class="sg-title">No tablets yet</strong>
        <span class="sg-meta mono">Create your first tablet</span>
      </span>`;
    sigil.onclick = () => openNewModal();
    return;
  }

  let idx = tablets.findIndex(t => t.id === appState.featuredTabletId);
  if (idx < 0) idx = 0;
  const t = tablets[idx];
  appState.featuredTabletId = t.id;
  document.querySelectorAll(".drop-t-item").forEach(el => {
    el.classList.toggle("selected", el.dataset.open === t.id);
  });

  const band = t.sealed ? "cold" : (t.band || "warm");
  stage.dataset.band = band;

  const noteCount = t.entries.length;
  const metaLine = t.sealed
    ? `Sealed · ${noteCount} ${noteCount === 1 ? "note" : "notes"}`
    : `${t.heat}° · ${noteCount} ${noteCount === 1 ? "note" : "notes"}`;

  sigil.className = `sigil-medallion ${esc(band)} ${t.sealed ? "sealed" : ""}`;
  sigil.setAttribute("aria-label", `Open tablet ${t.title}`);
  sigil.innerHTML = `
    <span class="sg-orb" aria-hidden="true">
      <span class="sg-halo"></span>
      <span class="sg-ring"></span>
      <span class="sg-wax"><img src="/seal.webp" alt="" /></span>
    </span>
    <span class="sg-caption">
      <strong class="sg-title">${esc(t.title)}</strong>
      <span class="sg-meta mono">
        <i aria-hidden="true"></i>
        <span>${esc(metaLine)}</span>
        <span>·</span>
        <time datetime="${esc(t.updatedAt)}">${relTime(t.updatedAt)}</time>
      </span>
    </span>`;

  sigil.onclick = () => openTablet(t.id);
  const task = t.handoffs.find(h => h.status === "open");
  const next = t.entries.slice().reverse().find(e => e.kind === "next");
  const summary = t.summary || t.entries.at(-1)?.text;
  const writer = t.activeAgent?.agent || t.entries.at(-1)?.agent;
  brief.innerHTML = `
    ${summary && (task || next?.text !== summary) ? `<p class="brief-summary">${esc(summary)}</p>` : ""}
    <div class="brief-details">
      ${writer ? `<span>Last writer <b>${esc(writer)}</b></span>` : ""}
      <span>${t.archivedCount} archived</span>
      <span>${t.slot ? "Slot " + t.slot : "Shelf"}${t.pinned ? " · Pinned" : ""}</span>
    </div>
    ${task || next ? `<button type="button" class="brief-next" ${task ? "data-open-handoff" : "data-open"}="${esc(t.id)}">
      <b>${task ? "Task · " + esc(task.progress?.owner ?? task.to) : "Next"}</b>
      <span>${esc(task?.task || next.text)}</span></button>` : ""}
    <button type="button" class="open-featured" data-open="${esc(t.id)}">Open tablet <span aria-hidden="true">↗</span></button>`;


  const multi = tablets.length > 1;
  prevBtn.classList.toggle("hidden", !multi);
  nextBtn.classList.toggle("hidden", !multi);
  dotsEl.classList.toggle("hidden", !multi);

  if (multi) {
    const step = dir => {
      const nextIdx = (idx + dir + tablets.length) % tablets.length;
      appState.featuredTabletId = tablets[nextIdx].id;
      sigil.classList.remove("turning");
      void sigil.offsetWidth;
      sigil.classList.add("turning");
      renderTabula(appState, { openTablet, openNewModal });
    };
    prevBtn.onclick = e => { e.stopPropagation(); step(-1); };
    nextBtn.onclick = e => { e.stopPropagation(); step(1); };
    stage.onkeydown = e => {
      if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
      else if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    };

    dotsEl.textContent = (idx + 1) + " / " + tablets.length;
  } else {
    stage.onkeydown = null;
  }
}
