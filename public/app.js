async function loadProfile(username = "arslan") {
  const r = await fetch("/api/profile/" + encodeURIComponent(username));
  const p = await r.json();
  if (!p.id) return;
  document.getElementById("heroScore").textContent = p.trust.score;
  document.getElementById("passportCard").innerHTML =
    `<div class="top"><div><span class="tag">IDENTITY VERIFIED</span><h3>${p.name}</h3><div>${p.headline || ""}</div></div><strong>${p.trust.score}/100</strong></div><hr><p><b>Evidence-backed profile</b><br>Verified claims are independently represented and can be inspected by category.</p>${p.claims.map((c) => `<div class="claim"><div>${c.title}</div><span>${c.status.replace("_", " ")}</span></div>`).join("")}`;
}
loadProfile();
document.getElementById("demoBtn").onclick = () =>
  document.getElementById("passport").scrollIntoView({ behavior: "smooth" });

const qp = new URLSearchParams(location.search);
if (qp.get("linkedin_verified") === "1" && qp.get("username")) {
  history.replaceState(null, "", location.pathname);
  setTimeout(() => {
    openModal();
    input.value = qp.get("username");
    runVerification(qp.get("username"));
  }, 0);
}

const modal = document.getElementById("verifyModal"),
  input = document.getElementById("verifyInput"),
  resultBox = document.getElementById("verifyResult");
const openModal = () => {
  modal.classList.remove("hidden");
  input.value = "";
  resultBox.innerHTML = "";
  input.focus();
};
const closeModal = () => modal.classList.add("hidden");
document.getElementById("verifyBtn").onclick = openModal;
document.getElementById("modalClose").onclick = closeModal;
modal.onclick = (e) => {
  if (e.target === modal) closeModal();
};
document.querySelectorAll(".quick-picks [data-u]").forEach(
  (b) =>
    (b.onclick = () => {
      input.value = b.dataset.u;
      runVerification(b.dataset.u);
    }),
);
document.getElementById("verifyRun").onclick = () =>
  runVerification(input.value.trim());
input.onkeydown = (e) => {
  if (e.key === "Enter") runVerification(input.value.trim());
};

const catLabel = {
  identity: "Identity",
  professionalHistory: "Professional history",
  workVerification: "Work verification",
  transactionHistory: "Transaction history",
  references: "References",
  consistency: "Consistency",
  riskSignals: "Risk signals",
};
async function runVerification(username) {
  if (!username) {
    resultBox.innerHTML = '<p class="hint">Enter a username to verify.</p>';
    return;
  }
  if (/^https?:\/\//i.test(username)) {
    resultBox.innerHTML = `<div class="not-found"><b>That looks like a link, not a Trustera username</b><p>This box looks up a Trustera profile by its short username (e.g. "arslan"), not an external GitHub/LinkedIn URL directly. Register a Trustera passport first, then add that GitHub or LinkedIn link as a claim on it.</p><button class="cp-open-btn" data-prefill="">Create a Trust Passport</button></div>`;
    return;
  }
  resultBox.innerHTML = '<p class="hint">Checking evidence…</p>';
  let report;
  try {
    const r = await fetch("/api/report/" + encodeURIComponent(username));
    if (r.status === 404) {
      resultBox.innerHTML = `<div class="not-found"><b>No Trustera record for "${username}"</b><p>This identity has no claims or evidence on file yet.</p><button class="cp-open-btn" data-prefill="${username}">Create a Trust Passport for "${username}"</button></div>`;
      return;
    }
    report = await r.json();
  } catch (e) {
    resultBox.innerHTML =
      '<p class="hint">Verification failed. Please try again.</p>';
    return;
  }
  const t = report.trust;
  const catWeight = {
    identity: 20,
    professionalHistory: 15,
    workVerification: 20,
    transactionHistory: 10,
    references: 15,
    consistency: 10,
    riskSignals: 10,
  };
  resultBox.innerHTML = `<div class="report">
   <div class="report-head"><div><span class="tag">${report.subject.type.toUpperCase()}</span><h4>${report.subject.name}</h4><span class="uname">@${report.subject.username}</span></div><div class="report-score"><div class="rs-num">${t.score}</div><div class="rs-risk risk-${t.risk}">${t.risk} risk</div></div></div>
   <div class="report-cats">${Object.entries(t.parts)
     .map(
       ([k, v]) =>
         `<div class="cat"><div class="cat-label">${catLabel[k] || k}</div><div class="cat-bar"><i style="width:${v}%"></i></div><div class="cat-val">${v}</div></div>`,
     )
     .join("")}</div>
   <button class="how-toggle" type="button">How is this score calculated? ▾</button>
   <div class="how-box hidden">
     <p>Each category (0-100) is the average confidence across every claim filed in that area &mdash; verified claims contribute their real confidence score, while unverified/contradicted claims count as 0 and pull the average down. It is computed directly from stored claims, not guessed by an AI.</p>
     <ul>${Object.entries(catWeight)
       .map(
         ([k, w]) =>
           `<li><b>${catLabel[k]}</b> (${w}% weight of the final score)</li>`,
       )
       .join("")}</ul>
     <p><b>Consistency</b> = % of all claims that are verified rather than contradicted/unverified. <b>Risk signals</b> drops if any claim is contradicted or revoked.</p>
     <p>Final <b>Trust Score</b> = weighted sum of the 7 category scores above using those weights, rounded to a whole number.</p>
   </div>
   <div class="report-claims"><b>Claims &amp; evidence (${t.verifiedCount}/${t.claimCount} verified)</b>${report.claims.map((c) => `<div class="claim-row"><div><span class="status status-${c.status}">${c.status.replace("_", " ")}</span> ${c.title}</div>${c.evidence.map((e) => `<div class="ev">↳ ${e.source} · ${e.method}</div>`).join("")}${c.evidenceHistoryCount > 1 ? `<div class="ev-history">+${c.evidenceHistoryCount - 1} earlier check${c.evidenceHistoryCount > 2 ? "s" : ""} on this claim (kept in the append-only evidence log, not deleted)</div>` : ""}</div>`).join("")}</div>
   <p class="disclaimer">This report summarizes available verification evidence and is not a statement of character or guaranteed future behavior.</p>
 </div>`;
  resultBox.querySelector(".how-toggle").onclick = (e) => {
    resultBox.querySelector(".how-box").classList.toggle("hidden");
  };
}
resultBox.addEventListener("click", (e) => {
  if (e.target.classList.contains("cp-open-btn")) {
    closeModal();
    openCreateModal(e.target.dataset.prefill);
  }
});

// --- Create Trust Passport wizard: registration + live GitHub API check + live DNS TXT domain challenge ---
const createModal = document.getElementById("createModal");
const cpState = { userId: null, username: null, domainClaimId: null };
function openCreateModal(prefill) {
  createModal.classList.remove("hidden");
  document.getElementById("cpUsername").value = prefill || "";
  document.getElementById("cpName").value = "";
  document.getElementById("cpHeadline").value = "";
  document.getElementById("cpRegisterResult").innerHTML = "";
  document.getElementById("cpIdentityResult").innerHTML = "";
  document.getElementById("cpGithubResult").innerHTML = "";
  document.getElementById("cpLinkedinResult").innerHTML = "";
  document.getElementById("cpDomainInstructions").innerHTML = "";
  document.getElementById("cpIdentityStep").style.display = "none";
  document.getElementById("cpWorkStep").style.display = "none";
  document.getElementById("cpDomainStep").style.display = "none";
  document.getElementById("cpFinalStep").style.display = "none";
  cpState.userId = null;
  cpState.username = null;
  cpState.domainClaimId = null;
}
const closeCreateModal = () => createModal.classList.add("hidden");
document.getElementById("createBtn").onclick = () => openCreateModal("");
document.getElementById("createModalClose").onclick = closeCreateModal;
createModal.onclick = (e) => {
  if (e.target === createModal) closeCreateModal();
};

document.querySelectorAll(".source-tab").forEach(
  (tab) =>
    (tab.onclick = () => {
      document
        .querySelectorAll(".source-tab")
        .forEach((t) => t.classList.remove("active"));
      tab.classList.add("active");
      document.getElementById("cpGithubPanel").style.display =
        tab.dataset.src === "github" ? "block" : "none";
      document.getElementById("cpLinkedinPanel").style.display =
        tab.dataset.src === "linkedin" ? "block" : "none";
    }),
);

function unlockWizardSteps(username) {
  document.getElementById("cpIdentityStep").style.display = "block";
  document.getElementById("cpWorkStep").style.display = "block";
  document.getElementById("cpDomainStep").style.display = "block";
  document.getElementById("cpFinalStep").style.display = "block";
  const oauthBtn = document.getElementById("cpLinkedinOAuthBtn");
  oauthBtn.href =
    "/api/linkedin/oauth/start?userId=" + encodeURIComponent(cpState.userId);
}
document.getElementById("cpRegisterBtn").onclick = async () => {
  const username = document
    .getElementById("cpUsername")
    .value.trim()
    .toLowerCase();
  const name = document.getElementById("cpName").value.trim();
  const box = document.getElementById("cpRegisterResult");
  if (!username || !name) {
    box.innerHTML = '<p class="hint">Username and name are required.</p>';
    return;
  }
  box.innerHTML = '<p class="hint">Registering…</p>';
  const r = await fetch("/api/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username,
      name,
      headline: document.getElementById("cpHeadline").value.trim(),
    }),
  });
  let data = await r.json();
  if (r.status === 409) {
    const existing = await (
      await fetch("/api/profile/" + encodeURIComponent(username))
    ).json();
    if (!existing.id) {
      box.innerHTML = '<p class="hint">Username taken.</p>';
      return;
    }
    cpState.userId = existing.id;
    cpState.username = existing.username;
    box.innerHTML = `<p class="hint">Found existing passport for @${existing.username}. Continuing — you can re-run any check below and it will update live.</p>`;
    unlockWizardSteps();
    return;
  }
  if (!r.ok) {
    box.innerHTML = `<p class="hint">${data.message || data.error}</p>`;
    return;
  }
  cpState.userId = data.id;
  cpState.username = data.username;
  box.innerHTML = `<p class="hint">Registered as @${data.username}. Continue through the steps below — each one is a real, live check.</p>`;
  unlockWizardSteps();
};

document.getElementById("cpIdentityBtn").onclick = async () => {
  if (!cpState.userId) {
    document.getElementById("cpIdentityResult").innerHTML =
      '<p class="hint">Register first.</p>';
    return;
  }
  const box = document.getElementById("cpIdentityResult");
  box.innerHTML = '<p class="hint">Checking…</p>';
  const r = await fetch("/api/identity/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId: cpState.userId }),
  });
  const data = await r.json();
  box.innerHTML = `<div class="not-found"><b>Not available yet</b><p>${data.message}</p></div>`;
};

document.getElementById("cpGithubBtn").onclick = async () => {
  if (!cpState.userId) {
    document.getElementById("cpGithubResult").innerHTML =
      '<p class="hint">Register first.</p>';
    return;
  }
  const gh = document.getElementById("cpGithub").value.trim();
  if (!gh) return;
  const box = document.getElementById("cpGithubResult");
  box.innerHTML = '<p class="hint">Calling the live GitHub API…</p>';
  const r = await fetch("/api/github/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId: cpState.userId, username: gh }),
  });
  const data = await r.json();
  const ev = data.evidence?.[data.evidence.length - 1];
  box.innerHTML = `<div class="claim-row"><div><span class="status status-${data.claim.status}">${data.claim.status.replace("_", " ")}</span> ${data.claim.title}</div>${ev ? `<div class="ev">↳ ${ev.source} · ${ev.method}</div>` : ""}</div>`;
};

document.getElementById("cpLinkedin").addEventListener("input", () => {
  const url = document.getElementById("cpLinkedin").value.trim();
  document.getElementById("cpLinkedinOpenBtn").href = url || "#";
});

document.getElementById("cpLinkedinGoodBtn").onclick = () =>
  submitLinkedinVerdict("looks_legitimate");
document.getElementById("cpLinkedinBadBtn").onclick = () =>
  submitLinkedinVerdict("looks_suspicious");
async function submitLinkedinVerdict(verdict) {
  if (!cpState.userId) {
    document.getElementById("cpLinkedinResult").innerHTML =
      '<p class="hint">Register first.</p>';
    return;
  }
  const url = document.getElementById("cpLinkedin").value.trim();
  if (!url) {
    document.getElementById("cpLinkedinResult").innerHTML =
      '<p class="hint">Paste the LinkedIn profile URL first.</p>';
    return;
  }
  const box = document.getElementById("cpLinkedinResult");
  box.innerHTML = '<p class="hint">Recording your review…</p>';
  const r = await fetch("/api/linkedin/manual-review", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId: cpState.userId, url, verdict }),
  });
  const data = await r.json();
  if (!r.ok) {
    box.innerHTML = `<p class="hint">${data.error === "invalid_linkedin_url" ? "Enter a valid linkedin.com/in/... profile URL." : data.error}</p>`;
    return;
  }
  const ev = data.evidence?.[data.evidence.length - 1];
  box.innerHTML = `<div class="claim-row"><div><span class="status status-${data.claim.status}">${data.claim.status.replace("_", " ")}</span> ${data.claim.title}</div>${ev ? `<div class="ev">↳ ${ev.source} · ${ev.method}</div>` : ""}</div>`;
}

document.getElementById("cpLinkedinBtn").onclick = async () => {
  if (!cpState.userId) {
    document.getElementById("cpLinkedinResult").innerHTML =
      '<p class="hint">Register first.</p>';
    return;
  }
  const url = document.getElementById("cpLinkedin").value.trim();
  if (!url) return;
  const box = document.getElementById("cpLinkedinResult");
  box.innerHTML = '<p class="hint">Submitting…</p>';
  const r = await fetch("/api/linkedin/submit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId: cpState.userId, url }),
  });
  const data = await r.json();
  if (!r.ok) {
    box.innerHTML = `<p class="hint">${data.error === "invalid_linkedin_url" ? "Enter a valid linkedin.com/in/... profile URL." : data.error}</p>`;
    return;
  }
  const ev = data.evidence?.[data.evidence.length - 1];
  box.innerHTML = `<div class="claim-row"><div><span class="status status-${data.claim.status}">${data.claim.status.replace("_", " ")}</span> ${data.claim.title}</div>${ev ? `<div class="ev">↳ ${ev.source} · ${ev.method}</div>` : ""}</div>`;
};

// --- Dashboard: live platform stats + recent verification reports ---
const dashboardModal = document.getElementById("dashboardModal");
document.getElementById("dashboardLink").onclick = async (e) => {
  e.preventDefault();
  dashboardModal.classList.remove("hidden");
  const statsBox = document.getElementById("dashboardStats"),
    reportsBox = document.getElementById("dashboardReports");
  statsBox.innerHTML = '<p class="hint">Loading…</p>';
  reportsBox.innerHTML = "";
  const [stats, reports] = await Promise.all([
    fetch("/api/dashboard").then((r) => r.json()),
    fetch("/api/reports/recent").then((r) => r.json()),
  ]);
  statsBox.innerHTML = [
    ["Users", "users"],
    ["Claims", "claims"],
    ["Evidence records", "evidence"],
    ["AI agents", "agents"],
    ["Transactions", "transactions"],
    ["Ledger events", "events"],
    ["API calls metered", "apiUsage"],
  ]
    .map(
      ([label, key]) =>
        `<div class="dash-stat"><div class="dash-stat-num">${stats[key]}</div><div class="dash-stat-label">${label}</div></div>`,
    )
    .join("");
  reportsBox.innerHTML = reports.reports.length
    ? reports.reports
        .map(
          (rp) =>
            `<div class="claim-row"><div><b>@${rp.subject.username}</b> · ${rp.subject.name} <span class="status risk-${rp.risk}">${rp.score}/100 · ${rp.risk} risk</span></div><div class="ev">${new Date(rp.generatedAt).toLocaleString()}</div></div>`,
        )
        .join("")
    : '<p class="hint">No reports generated yet — run "Verify a profile" on any username.</p>';
};
document.getElementById("dashboardClose").onclick = () =>
  dashboardModal.classList.add("hidden");
dashboardModal.onclick = (e) => {
  if (e.target === dashboardModal) dashboardModal.classList.add("hidden");
};

document.getElementById("cpDomainStartBtn").onclick = async () => {
  if (!cpState.userId) {
    document.getElementById("cpDomainInstructions").innerHTML =
      '<p class="hint">Register first.</p>';
    return;
  }
  const domain = document.getElementById("cpDomain").value.trim().toLowerCase();
  if (!domain) return;
  const box = document.getElementById("cpDomainInstructions");
  box.innerHTML = '<p class="hint">Preparing DNS challenge…</p>';
  const r = await fetch("/api/domain/start", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId: cpState.userId, domain }),
  });
  const data = await r.json();
  if (!r.ok) {
    box.innerHTML = `<p class="hint">${data.error}</p>`;
    return;
  }
  cpState.domainClaimId = data.claimId;
  box.innerHTML = `<div class="token-box"><p>Add this TXT record at your DNS provider:</p><code>${data.txtRecordName}</code><br><code>${data.txtRecordValue}</code><p class="hint">DNS changes can take a few minutes to propagate.</p><button id="cpDomainCheckBtn">I added it — check now</button><div id="cpDomainCheckResult"></div></div>`;
  document.getElementById("cpDomainCheckBtn").onclick = async () => {
    const res = document.getElementById("cpDomainCheckResult");
    res.innerHTML = '<p class="hint">Querying DNS…</p>';
    const cr = await fetch("/api/domain/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ claimId: cpState.domainClaimId }),
    });
    const cd = await cr.json();
    const ev = cd.evidence?.[cd.evidence.length - 1];
    res.innerHTML = `<div class="claim-row"><div><span class="status status-${cd.claim.status}">${cd.claim.status.replace("_", " ")}</span> ${cd.claim.title}</div>${ev ? `<div class="ev">↳ ${ev.source} · ${ev.method}</div>` : ""}</div>`;
  };
};

document.getElementById("cpViewBtn").onclick = () => {
  if (!cpState.username) return;
  closeCreateModal();
  openModal();
  input.value = cpState.username;
  runVerification(cpState.username);
};
