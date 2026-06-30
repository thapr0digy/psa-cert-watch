// Minimal vanilla-JS dashboard client.

const KEY_STORAGE = "psa-cert-watch-api-key";

function apiKey() {
  return localStorage.getItem(KEY_STORAGE) || "";
}

async function api(pathname, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const key = apiKey();
  if (key) headers["x-api-key"] = key;
  const res = await fetch(pathname, { ...options, headers });
  if (res.status === 401) {
    const entered = prompt("Dashboard API key required:");
    if (entered) {
      localStorage.setItem(KEY_STORAGE, entered);
      return api(pathname, options);
    }
    throw new Error("unauthorized");
  }
  if (!res.ok && res.status !== 204) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else if (k === "html") node.innerHTML = v;
    else if (k.startsWith("on") && typeof v === "function")
      node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) node.setAttribute(k, v);
  }
  for (const c of children) {
    if (c == null) continue;
    node.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return node;
}

function fmtPrice(m) {
  if (m.listing.price === undefined || m.listing.price === null) return "";
  return `${m.listing.currency || ""} ${m.listing.price}`.trim();
}

function setStatus(text) {
  document.getElementById("status").textContent = text;
}

// --- Status panel ----------------------------------------------------------
async function loadStatus() {
  const s = await api("/api/status");
  const body = document.getElementById("statusBody");
  body.innerHTML = "";

  const last = s.lastRun
    ? `${new Date(s.lastRun.finishedAt).toLocaleString()} · ${
        s.lastRun.newMatches
      } new / ${s.lastRun.listingsSeen} listings`
    : "never";

  const pills = [
    ["Schedule", s.cron],
    ["Last scan", last],
    ["Scanning now", s.scanRunning ? "yes" : "no"],
    ["Watchlist", `${s.watchlistSize} item(s)`],
    [
      "Notifications",
      s.notificationsConfigured ? "configured" : "none (dashboard only)",
    ],
  ];
  for (const [k, v] of pills) {
    body.append(el("div", { class: "pill" }, el("span", { class: "k" }, k), v));
  }

  for (const a of s.adapters) {
    const ok = a.enabled;
    body.append(
      el(
        "div",
        { class: "pill" },
        el("span", { class: "k" }, a.label),
        el(
          "span",
          { class: ok ? "adapter-ok" : "adapter-off" },
          ok ? "● active" : `○ ${a.disabledReason || "off"}`,
        ),
      ),
    );
  }
}

// --- Watchlist -------------------------------------------------------------
async function loadWatchlist() {
  const items = await api("/api/watchlist");
  const tbody = document.querySelector("#watchTable tbody");
  tbody.innerHTML = "";
  if (!items.length) {
    tbody.append(
      el("tr", {}, el("td", { colspan: "5", class: "empty" }, "No cards watched yet.")),
    );
    return;
  }
  for (const it of items) {
    const toggle = el("input", {
      type: "checkbox",
      onchange: async (e) => {
        await api(`/api/watchlist/${it.id}`, {
          method: "PATCH",
          body: JSON.stringify({ active: e.target.checked }),
        });
        loadStatus();
      },
    });
    if (it.active) toggle.checked = true;

    tbody.append(
      el(
        "tr",
        {},
        el("td", {}, el("code", {}, it.certNumber || "—")),
        el("td", {}, it.cardName),
        el("td", {}, it.notes || ""),
        el("td", {}, toggle),
        el(
          "td",
          {},
          el(
            "button",
            {
              class: "ghost",
              onclick: async () => {
                if (!confirm(`Remove watch for "${it.cardName}"?`)) return;
                await api(`/api/watchlist/${it.id}`, { method: "DELETE" });
                loadWatchlist();
                loadStatus();
              },
            },
            "Remove",
          ),
        ),
      ),
    );
  }
}

// --- Matches ---------------------------------------------------------------
async function loadMatches() {
  const conf = document.getElementById("filterConfidence").value;
  const ack = document.getElementById("filterAck").value;
  const params = new URLSearchParams();
  if (conf) params.set("confidence", conf);
  if (ack) params.set("acknowledged", ack);
  const matches = await api(`/api/matches?${params}`);
  const wrap = document.getElementById("matches");
  wrap.innerHTML = "";
  if (!matches.length) {
    wrap.append(el("div", { class: "empty" }, "No matches yet."));
    return;
  }
  for (const m of matches) {
    const right = el(
      "div",
      { class: "right" },
      el("span", { class: `badge ${m.confidence}` }, m.confidence),
      el(
        "button",
        {
          class: "ghost",
          onclick: async () => {
            await api(`/api/matches/${m.id}/ack`, {
              method: "POST",
              body: JSON.stringify({ acknowledged: !m.acknowledged }),
            });
            loadMatches();
          },
        },
        m.acknowledged ? "Unreview" : "Mark reviewed",
      ),
    );

    const meta = [
      `${m.source}`,
      `cert ${m.certNumber}`,
      m.reasons.join(", "),
      fmtPrice(m),
      new Date(m.createdAt).toLocaleString(),
    ]
      .filter(Boolean)
      .join(" · ");

    const card = el(
      "div",
      { class: `match ${m.confidence}${m.acknowledged ? " acknowledged" : ""}` },
      m.listing.imageUrl
        ? el("img", { src: m.listing.imageUrl, alt: "", loading: "lazy" })
        : el("div", {}),
      el(
        "div",
        {},
        el(
          "div",
          { class: "title" },
          el(
            "a",
            { href: m.listing.url, target: "_blank", rel: "noopener" },
            m.listing.title || "(untitled listing)",
          ),
        ),
        el("div", { class: "meta" }, `watching: ${m.cardName}`),
        el("div", { class: "meta" }, meta),
      ),
      right,
    );
    wrap.append(card);
  }
}

// --- Wiring ----------------------------------------------------------------
document.getElementById("addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const data = Object.fromEntries(new FormData(form));
  try {
    await api("/api/watchlist", { method: "POST", body: JSON.stringify(data) });
    form.reset();
    loadWatchlist();
    loadStatus();
  } catch (err) {
    alert(`Could not add: ${err.message}`);
  }
});

document.getElementById("scanBtn").addEventListener("click", async () => {
  setStatus("scan requested…");
  try {
    await api("/api/scan", { method: "POST" });
    setStatus("scan running — results will appear shortly");
    pollAfterScan();
  } catch (err) {
    setStatus(`error: ${err.message}`);
  }
});

document
  .getElementById("filterConfidence")
  .addEventListener("change", loadMatches);
document.getElementById("filterAck").addEventListener("change", loadMatches);

// Poll status/matches a few times after a manual scan kicks off.
function pollAfterScan() {
  let n = 0;
  const t = setInterval(async () => {
    n += 1;
    const s = await api("/api/status").catch(() => null);
    await loadMatches();
    if (s) await loadStatus();
    if (!s || (!s.scanRunning && n > 1) || n > 20) {
      clearInterval(t);
      setStatus("");
    }
  }, 3000);
}

async function refreshAll() {
  await Promise.all([loadStatus(), loadWatchlist(), loadMatches()]);
}

refreshAll().catch((err) => setStatus(`error: ${err.message}`));
setInterval(() => loadStatus().catch(() => {}), 30000);
