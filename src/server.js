import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import dns from "node:dns/promises";
import {
  load,
  save,
  id,
  hash,
  now,
  appendEvent,
  score,
  profile,
} from "./store.js";

const db = load();
const PORT = process.env.PORT || 3000;
const publicDir = path.join(process.cwd(), "public");
const json = (res, status, data, headers = {}) => {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...headers,
  });
  res.end(JSON.stringify(data));
};
const readBody = async (req) => {
  let b = "";
  for await (const c of req) b += c;
  try {
    return b ? JSON.parse(b) : {};
  } catch {
    return null;
  }
};
const auth = (req) => {
  const raw = req.headers.authorization || "";
  if (!raw.startsWith("Bearer ")) return null;
  const h = hash(raw.slice(7));
  return db.apiKeys.find((k) => k.hash === h && k.active) || null;
};
const usage = (key, endpoint) => {
  let x = db.usage.find(
    (u) =>
      u.keyId === key.id && u.month === new Date().toISOString().slice(0, 7),
  );
  if (!x) {
    x = {
      keyId: key.id,
      month: new Date().toISOString().slice(0, 7),
      count: 0,
    };
    db.usage.push(x);
  }
  x.count++;
  save(db);
  return x.count;
};
const serveFile = (res, pathname) => {
  const clean = pathname === "/" ? "/index.html" : pathname;
  const p = path.normalize(path.join(publicDir, clean));
  if (!p.startsWith(publicDir)) {
    res.writeHead(403);
    return res.end();
  }
  if (!fs.existsSync(p) || !fs.statSync(p).isFile()) {
    res.writeHead(404);
    return res.end("Not found");
  }
  const ext = path.extname(p);
  const types = {
    ".html": "text/html",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".svg": "image/svg+xml",
  };
  res.writeHead(200, {
    "content-type": types[ext] || "application/octet-stream",
  });
  res.end(fs.readFileSync(p));
};

async function handler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const p = url.pathname;
  if (req.method === "GET" && p === "/api/health")
    return json(res, 200, {
      ok: true,
      service: "trustera",
      time: now(),
      version: "0.1.0",
    });
  if (req.method === "GET" && p === "/api/plans")
    return json(res, 200, { plans: db.plans });
  if (req.method === "GET" && p.startsWith("/api/profile/")) {
    const prof = profile(
      db,
      decodeURIComponent(p.slice("/api/profile/".length)),
    );
    return prof
      ? json(res, 200, prof)
      : json(res, 404, { error: "profile_not_found" });
  }
  if (req.method === "GET" && p.startsWith("/api/report/")) {
    const prof = profile(
      db,
      decodeURIComponent(p.slice("/api/report/".length)),
    );
    if (!prof) return json(res, 404, { error: "profile_not_found" });
    const report = {
      id: id("rpt"),
      generatedAt: now(),
      subject: {
        id: prof.id,
        name: prof.name,
        username: prof.username,
        type: prof.type,
      },
      trust: prof.trust,
      claims: prof.claims,
      disclaimer:
        "This report summarizes available verification evidence. It is not a statement of moral character, safety, or guaranteed future behavior.",
    };
    db.reports.push(report);
    save(db);
    return json(res, 200, report);
  }
  if (req.method === "GET" && p === "/api/events/integrity") {
    let previous = "";
    let ok = true;
    for (const e of db.events) {
      if (e.previousHash !== previous) {
        ok = false;
        break;
      }
      const copy = {
        id: e.id,
        type: e.type,
        actor: e.actor,
        data: e.data,
        timestamp: e.timestamp,
        previousHash: e.previousHash,
      };
      if (hash(JSON.stringify(copy)) !== e.hash) {
        ok = false;
        break;
      }
      previous = e.hash;
    }
    return json(res, 200, { ok, events: db.events.length });
  }
  if (req.method === "POST" && p === "/api/register") {
    const body = await readBody(req);
    const uname = String(body?.username || "")
      .toLowerCase()
      .trim();
    if (!/^[a-z0-9][a-z0-9-]{2,29}$/.test(uname))
      return json(res, 400, {
        error: "invalid_username",
        message:
          "Username must be 3-30 chars: lowercase letters, numbers, hyphens.",
      });
    if (db.users.find((u) => u.username === uname))
      return json(res, 409, { error: "username_taken" });
    if (!body?.name) return json(res, 400, { error: "name required" });
    const user = {
      id: id("usr"),
      username: uname,
      name: String(body.name),
      headline: String(body.headline || ""),
      type: "person",
      identityStatus: "unverified",
      plan: "free",
      createdAt: now(),
      public: true,
    };
    db.users.push(user);
    appendEvent(db, "USER_REGISTERED", user.id, { username: uname });
    save(db);
    return json(res, 201, user);
  }
  if (req.method === "POST" && p === "/api/identity/verify") {
    const body = await readBody(req);
    const user = db.users.find((u) => u.id === body?.userId);
    if (!user) return json(res, 404, { error: "user_not_found" });
    return json(res, 501, {
      error: "not_configured",
      message:
        "Identity verification requires a licensed KYC provider (e.g. Stripe Identity, Persona, Onfido). No provider is connected in this build, so no result is being fabricated. See docs/PRODUCTION.md for how to wire one in.",
    });
  }
  if (req.method === "POST" && p === "/api/linkedin/manual-review") {
    const body = await readBody(req);
    const user = db.users.find((u) => u.id === body?.userId);
    if (!user) return json(res, 404, { error: "user_not_found" });
    const url = String(body?.url || "").trim();
    if (
      !/^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[a-z0-9-]+\/?$/i.test(url)
    )
      return json(res, 400, { error: "invalid_linkedin_url" });
    const verdict = body?.verdict;
    if (!["looks_legitimate", "looks_suspicious"].includes(verdict))
      return json(res, 400, {
        error: "verdict must be looks_legitimate or looks_suspicious",
      });
    const note = String(body?.note || "").slice(0, 300);
    let claim = db.claims.find(
      (c) =>
        c.userId === user.id &&
        c.category === "professional" &&
        c.title.startsWith("LinkedIn"),
    );
    const status =
      verdict === "looks_legitimate" ? "partially_verified" : "contradicted";
    const confidence = verdict === "looks_legitimate" ? 0.55 : 0;
    const title = `LinkedIn profile: ${url}`;
    if (claim) {
      claim.title = title;
      claim.status = status;
      claim.confidence = confidence;
      claim.createdAt = now();
    } else {
      claim = {
        id: id("clm"),
        userId: user.id,
        title,
        category: "professional",
        status,
        confidence,
        createdAt: now(),
      };
      db.claims.push(claim);
    }
    db.evidence.push({
      id: id("ev"),
      claimId: claim.id,
      source: "Manual review (human-attested)",
      method: `A Trustera user opened this LinkedIn profile directly and attested it "${verdict === "looks_legitimate" ? "appears legitimate" : "appears suspicious/fake"}"${note ? ` — note: ${note}` : ""}. This is a human judgment recorded by Trustera, not an automated LinkedIn API result (LinkedIn blocks automated lookups).`,
      status,
      confidence,
      createdAt: now(),
    });
    appendEvent(db, "CLAIM_VERIFIED", user.id, {
      claimId: claim.id,
      source: "linkedin_manual_review",
    });
    save(db);
    return json(res, 200, {
      claim,
      evidence: db.evidence.filter((e) => e.claimId === claim.id),
    });
  }
  if (req.method === "POST" && p === "/api/linkedin/submit") {
    const body = await readBody(req);
    const user = db.users.find((u) => u.id === body?.userId);
    if (!user) return json(res, 404, { error: "user_not_found" });
    const url = String(body?.url || "").trim();
    if (
      !/^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/in\/[a-z0-9-]+\/?$/i.test(url)
    )
      return json(res, 400, { error: "invalid_linkedin_url" });
    let claim = db.claims.find(
      (c) =>
        c.userId === user.id &&
        c.category === "professional" &&
        c.title.startsWith("LinkedIn"),
    );
    const applyClaim = (title, status, confidence) => {
      if (claim) {
        claim.title = title;
        claim.status = status;
        claim.confidence = confidence;
        claim.createdAt = now();
      } else {
        claim = {
          id: id("clm"),
          userId: user.id,
          title,
          category: "professional",
          status,
          confidence,
          createdAt: now(),
        };
        db.claims.push(claim);
      }
      return claim;
    };
    try {
      const r = await fetch(url, {
        redirect: "follow",
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; TrusteraVerify/1.0)",
        },
      });
      const finalUrl = r.url || url;
      if (r.status === 404) {
        claim = applyClaim(`LinkedIn profile: ${url}`, "contradicted", 0);
        db.evidence.push({
          id: id("ev"),
          claimId: claim.id,
          source: "LinkedIn (live HTTP check)",
          method: `LinkedIn returned HTTP 404 for this URL — no profile found.`,
          status: "contradicted",
          confidence: 0,
          createdAt: now(),
        });
      } else if (r.status === 999 || r.status === 403) {
        claim = applyClaim(`LinkedIn profile: ${url}`, "unverified", 0.2);
        db.evidence.push({
          id: id("ev"),
          claimId: claim.id,
          source: "LinkedIn (live HTTP check)",
          method: `LinkedIn returned HTTP ${r.status}, its standard anti-automation block for any non-browser request. This is LinkedIn blocking the request, not a statement about the profile itself — it neither confirms nor denies the claim. Use "Sign in with LinkedIn" below for a real verified result.`,
          status: "unverified",
          confidence: 0.2,
          createdAt: now(),
        });
      } else if (/authwall|login|uas\/login/i.test(finalUrl)) {
        claim = applyClaim(
          `LinkedIn profile: ${url}`,
          "partially_verified",
          0.35,
        );
        db.evidence.push({
          id: id("ev"),
          claimId: claim.id,
          source: "LinkedIn (live HTTP check)",
          method: `Live request redirected to LinkedIn's authentication wall (${finalUrl}). The URL format is real and LinkedIn is gating it behind login, which is consistent with a genuine profile, but Trustera cannot read the profile content without the owner signing in via OAuth.`,
          status: "partially_verified",
          confidence: 0.35,
          createdAt: now(),
        });
      } else if (r.ok) {
        claim = applyClaim(
          `LinkedIn profile: ${url}`,
          "partially_verified",
          0.5,
        );
        db.evidence.push({
          id: id("ev"),
          claimId: claim.id,
          source: "LinkedIn (live HTTP check)",
          method: `Live request reached the URL (HTTP ${r.status}) without an auth-wall redirect. Trustera does not scrape page content, so full profile data is not independently confirmed.`,
          status: "partially_verified",
          confidence: 0.5,
          createdAt: now(),
        });
      } else {
        claim = applyClaim(`LinkedIn profile: ${url}`, "unverified", 0);
        db.evidence.push({
          id: id("ev"),
          claimId: claim.id,
          source: "LinkedIn (live HTTP check)",
          method: `Live request returned HTTP ${r.status}.`,
          status: "unverified",
          confidence: 0,
          createdAt: now(),
        });
      }
    } catch (e) {
      claim = applyClaim(`LinkedIn profile: ${url}`, "unverified", 0);
      db.evidence.push({
        id: id("ev"),
        claimId: claim.id,
        source: "LinkedIn (live HTTP check)",
        method: `Could not reach LinkedIn: ${e.message}`,
        status: "unverified",
        confidence: 0,
        createdAt: now(),
      });
    }
    appendEvent(db, "CLAIM_VERIFIED", user.id, {
      claimId: claim.id,
      source: "linkedin_live_check",
    });
    save(db);
    return json(res, 200, {
      claim,
      evidence: db.evidence.filter((e) => e.claimId === claim.id),
    });
  }
  if (req.method === "GET" && p === "/api/linkedin/oauth/start") {
    const userId = url.searchParams.get("userId");
    const user = db.users.find((u) => u.id === userId);
    if (!user) return json(res, 404, { error: "user_not_found" });
    const clientId = process.env.LINKEDIN_CLIENT_ID,
      redirectUri = process.env.LINKEDIN_REDIRECT_URI;
    if (!clientId || !redirectUri)
      return json(res, 501, {
        error: "not_configured",
        message:
          'LinkedIn OAuth requires LINKEDIN_CLIENT_ID and LINKEDIN_REDIRECT_URI (create an app at linkedin.com/developers, enable "Sign In with LinkedIn using OpenID Connect"). Not configured in this build, so no result is being fabricated.',
      });
    const authUrl = new URL("https://www.linkedin.com/oauth/v2/authorization");
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("client_id", clientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("scope", "openid profile email");
    authUrl.searchParams.set("state", userId);
    res.writeHead(302, { location: authUrl.toString() });
    return res.end();
  }
  if (req.method === "GET" && p === "/api/linkedin/oauth/callback") {
    const code = url.searchParams.get("code");
    const userId = url.searchParams.get("state");
    const user = db.users.find((u) => u.id === userId);
    const clientId = process.env.LINKEDIN_CLIENT_ID,
      clientSecret = process.env.LINKEDIN_CLIENT_SECRET,
      redirectUri = process.env.LINKEDIN_REDIRECT_URI;
    if (!user || !code || !clientId || !clientSecret)
      return json(res, 400, { error: "oauth_not_configured_or_invalid" });
    try {
      const tokenRes = await fetch(
        "https://www.linkedin.com/oauth/v2/accessToken",
        {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            redirect_uri: redirectUri,
            client_id: clientId,
            client_secret: clientSecret,
          }),
        },
      );
      const tokenData = await tokenRes.json();
      if (!tokenData.access_token)
        return json(res, 400, {
          error: "token_exchange_failed",
          detail: tokenData,
        });
      const infoRes = await fetch("https://api.linkedin.com/v2/userinfo", {
        headers: { authorization: `Bearer ${tokenData.access_token}` },
      });
      const info = await infoRes.json();
      if (!info.sub)
        return json(res, 400, { error: "userinfo_failed", detail: info });
      let claim = db.claims.find(
        (c) =>
          c.userId === user.id &&
          c.category === "professional" &&
          c.title.startsWith("LinkedIn"),
      );
      if (!claim) {
        claim = {
          id: id("clm"),
          userId: user.id,
          category: "professional",
          createdAt: now(),
        };
        db.claims.push(claim);
      }
      claim.title = `LinkedIn account (OAuth-verified): ${info.name || info.sub}`;
      claim.status = "verified";
      claim.confidence = 0.96;
      claim.createdAt = now();
      db.evidence.push({
        id: id("ev"),
        claimId: claim.id,
        source: "LinkedIn OAuth (OpenID Connect)",
        method: `Live OAuth sign-in confirmed by LinkedIn: sub=${info.sub}, email_verified=${info.email_verified ?? "n/a"}`,
        status: "verified",
        confidence: 0.96,
        createdAt: now(),
      });
      appendEvent(db, "CLAIM_VERIFIED", user.id, {
        claimId: claim.id,
        method: "linkedin_oauth",
      });
      save(db);
      res.writeHead(302, {
        location: `/?linkedin_verified=1&username=${encodeURIComponent(user.username)}`,
      });
      return res.end();
    } catch (e) {
      return json(res, 500, {
        error: "linkedin_oauth_failed",
        message: e.message,
      });
    }
  }
  if (req.method === "POST" && p === "/api/github/verify") {
    const body = await readBody(req);
    const user = db.users.find((u) => u.id === body?.userId);
    if (!user) return json(res, 404, { error: "user_not_found" });
    const raw = String(body?.username || "").trim();
    const urlMatch = raw.match(/github\.com\/([a-z0-9-]+)/i);
    const ghUsername = urlMatch
      ? urlMatch[1]
      : raw.replace(/^@/, "").replace(/\/+$/, "");
    if (!ghUsername) return json(res, 400, { error: "username required" });
    let claim = db.claims.find(
      (c) =>
        c.userId === user.id &&
        c.category === "work" &&
        c.title.startsWith("GitHub account"),
    );
    const applyClaim = (title, status, confidence) => {
      if (claim) {
        claim.title = title;
        claim.status = status;
        claim.confidence = confidence;
        claim.createdAt = now();
      } else {
        claim = {
          id: id("clm"),
          userId: user.id,
          title,
          category: "work",
          status,
          confidence,
          createdAt: now(),
        };
        db.claims.push(claim);
      }
      return claim;
    };
    try {
      const r = await fetch(
        `https://api.github.com/users/${encodeURIComponent(ghUsername)}`,
        {
          headers: {
            "user-agent": "trustera-verify",
            accept: "application/vnd.github+json",
          },
        },
      );
      if (r.status === 404) {
        claim = applyClaim(`GitHub account: ${ghUsername}`, "contradicted", 0);
        db.evidence.push({
          id: id("ev"),
          claimId: claim.id,
          source: "GitHub public API",
          method: "Live lookup: no account found for this username",
          status: "contradicted",
          confidence: 0,
          createdAt: now(),
        });
      } else if (r.ok) {
        const gh = await r.json();
        const ageDays = Math.floor(
          (Date.now() - new Date(gh.created_at).getTime()) / 86400000,
        );
        const conf = Math.max(
          0.3,
          Math.min(
            0.98,
            0.4 +
              Math.min(gh.public_repos, 30) / 60 +
              (ageDays > 365 ? 0.25 : ageDays > 30 ? 0.1 : 0),
          ),
        );
        const status = ageDays > 30 ? "verified" : "partially_verified";
        claim = applyClaim(
          `GitHub account: ${gh.login}`,
          status,
          Number(conf.toFixed(2)),
        );
        db.evidence.push({
          id: id("ev"),
          claimId: claim.id,
          source: `GitHub public API (${gh.html_url})`,
          method: `Live lookup: account created ${gh.created_at}, ${gh.public_repos} public repos, ${gh.followers} followers`,
          status,
          confidence: Number(conf.toFixed(2)),
          createdAt: now(),
        });
      } else {
        claim = applyClaim(`GitHub account: ${ghUsername}`, "unverified", 0);
        db.evidence.push({
          id: id("ev"),
          claimId: claim.id,
          source: "GitHub public API",
          method: `Lookup returned HTTP ${r.status}`,
          status: "unverified",
          confidence: 0,
          createdAt: now(),
        });
      }
    } catch (e) {
      claim = applyClaim(`GitHub account: ${ghUsername}`, "unverified", 0);
      db.evidence.push({
        id: id("ev"),
        claimId: claim.id,
        source: "GitHub public API",
        method: `Lookup failed: ${e.message}`,
        status: "unverified",
        confidence: 0,
        createdAt: now(),
      });
    }
    appendEvent(db, "CLAIM_VERIFIED", user.id, {
      claimId: claim.id,
      method: "github_live_lookup",
    });
    save(db);
    return json(res, 200, {
      claim,
      evidence: db.evidence.filter((e) => e.claimId === claim.id),
    });
  }
  if (req.method === "POST" && p === "/api/domain/start") {
    const body = await readBody(req);
    const user = db.users.find((u) => u.id === body?.userId);
    if (!user) return json(res, 404, { error: "user_not_found" });
    const domain = String(body?.domain || "")
      .toLowerCase()
      .trim();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain))
      return json(res, 400, { error: "invalid_domain" });
    const token = crypto.randomBytes(8).toString("hex");
    const claim = {
      id: id("clm"),
      userId: user.id,
      title: `Domain ownership: ${domain}`,
      category: "business",
      status: "pending",
      confidence: 0,
      createdAt: now(),
      meta: { domain, token },
    };
    db.claims.push(claim);
    appendEvent(db, "DOMAIN_VERIFICATION_STARTED", user.id, {
      claimId: claim.id,
      domain,
    });
    save(db);
    return json(res, 201, {
      claimId: claim.id,
      domain,
      txtRecordName: `_trustera-verify.${domain}`,
      txtRecordValue: `trustera-verify=${token}`,
      instructions:
        "Add this TXT record at your DNS provider, then call the check endpoint.",
    });
  }
  if (req.method === "POST" && p === "/api/domain/check") {
    const body = await readBody(req);
    const claim = db.claims.find((c) => c.id === body?.claimId);
    if (!claim || !claim.meta?.domain)
      return json(res, 404, { error: "claim_not_found" });
    try {
      const records = await dns.resolveTxt(
        `_trustera-verify.${claim.meta.domain}`,
      );
      const flat = records.map((r) => r.join("")).join(" ");
      const found = flat.includes(`trustera-verify=${claim.meta.token}`);
      if (found) {
        claim.status = "verified";
        claim.confidence = 0.97;
        db.evidence.push({
          id: id("ev"),
          claimId: claim.id,
          source: "DNS TXT record",
          method: `_trustera-verify.${claim.meta.domain} matched expected token`,
          status: "verified",
          confidence: 0.97,
          createdAt: now(),
        });
        appendEvent(db, "DOMAIN_VERIFIED", claim.userId, {
          claimId: claim.id,
          domain: claim.meta.domain,
        });
      } else {
        claim.status = "unverified";
        db.evidence.push({
          id: id("ev"),
          claimId: claim.id,
          source: "DNS TXT record",
          method: "TXT record found but token did not match",
          status: "unverified",
          confidence: 0,
          createdAt: now(),
        });
      }
    } catch (e) {
      claim.status = "unverified";
      db.evidence.push({
        id: id("ev"),
        claimId: claim.id,
        source: "DNS TXT record",
        method: `TXT record not found yet (${e.code || e.message})`,
        status: "unverified",
        confidence: 0,
        createdAt: now(),
      });
    }
    save(db);
    return json(res, 200, {
      claim,
      evidence: db.evidence.filter((e) => e.claimId === claim.id),
    });
  }
  if (req.method === "POST" && p === "/api/claims") {
    const key = auth(req);
    if (!key) return json(res, 401, { error: "unauthorized" });
    const body = await readBody(req);
    if (!body?.userId || !body?.title || !body?.category)
      return json(res, 400, { error: "userId,title,category required" });
    const c = {
      id: id("clm"),
      userId: body.userId,
      title: String(body.title),
      category: String(body.category),
      status: "unverified",
      confidence: 0,
      createdAt: now(),
    };
    db.claims.push(c);
    appendEvent(db, "CLAIM_CREATED", key.id, {
      claimId: c.id,
      userId: c.userId,
    });
    return json(res, 201, c);
  }
  if (req.method === "POST" && p === "/api/verify") {
    const key = auth(req);
    if (!key) return json(res, 401, { error: "unauthorized" });
    usage(key, p);
    const body = await readBody(req);
    if (!body?.username) return json(res, 400, { error: "username required" });
    const prof = profile(db, body.username);
    if (!prof) return json(res, 404, { error: "subject_not_found" });
    appendEvent(db, "VERIFICATION_REQUESTED", key.id, {
      username: body.username,
    });
    return json(res, 200, { subject: prof, verification: prof.trust });
  }
  if (req.method === "POST" && p === "/api/agents") {
    const key = auth(req);
    if (!key) return json(res, 401, { error: "unauthorized" });
    const body = await readBody(req);
    if (!body?.userId || !body?.purpose)
      return json(res, 400, { error: "userId,purpose required" });
    const agent = {
      id: id("agt"),
      userId: body.userId,
      owner: body.owner || "Unknown",
      purpose: body.purpose,
      capabilities: body.capabilities || [],
      permissions: body.permissions || [],
      spendingLimit: Number(body.spendingLimit || 0),
      currency: body.currency || "USD",
      runtime: body.runtime || "Unknown",
      model: body.model || "Unknown",
      status: "active",
      reputation: 0,
      createdAt: now(),
      revokedAt: null,
    };
    db.agents.push(agent);
    appendEvent(db, "AGENT_REGISTERED", key.id, { agentId: agent.id });
    return json(res, 201, agent);
  }
  if (req.method === "POST" && p === "/api/agents/revoke") {
    const key = auth(req);
    if (!key) return json(res, 401, { error: "unauthorized" });
    const body = await readBody(req);
    const a = db.agents.find((x) => x.id === body?.agentId);
    if (!a) return json(res, 404, { error: "agent_not_found" });
    a.status = "revoked";
    a.revokedAt = now();
    appendEvent(db, "AGENT_REVOKED", key.id, { agentId: a.id });
    return json(res, 200, a);
  }
  if (req.method === "POST" && p === "/api/transactions") {
    const key = auth(req);
    if (!key) return json(res, 401, { error: "unauthorized" });
    const body = await readBody(req);
    if (!body?.from || !body?.to || body?.amount)
      return json(res, 400, { error: "from,to,amount required" });
    const t = {
      id: id("txn"),
      from: body.from,
      to: body.to,
      amount: Number(body.amount),
      currency: body.currency || "USD",
      status: "completed",
      createdAt: now(),
    };
    db.transactions.push(t);
    appendEvent(db, "TRANSACTION_COMPLETED", key.id, t);
    return json(res, 201, t);
  }
  if (req.method === "GET" && p === "/api/dashboard") {
    return json(res, 200, {
      users: db.users.length,
      claims: db.claims.length,
      evidence: db.evidence.length,
      agents: db.agents.length,
      transactions: db.transactions.length,
      events: db.events.length,
      apiUsage: db.usage.reduce((s, x) => s + x.count, 0),
    });
  }
  if (req.method === "GET" && p === "/api/reports/recent") {
    const recent = db.reports
      .slice(-20)
      .reverse()
      .map((r) => ({
        id: r.id,
        generatedAt: r.generatedAt,
        subject: r.subject,
        score: r.trust.score,
        risk: r.trust.risk,
      }));
    return json(res, 200, { reports: recent });
  }
  return serveFile(res, p);
}
http
  .createServer((req, res) =>
    handler(req, res).catch((e) =>
      json(res, 500, {
        error: "internal_error",
        message:
          process.env.NODE_ENV === "production"
            ? "Internal server error"
            : e.message,
      }),
    ),
  )
  .listen(PORT, () =>
    console.log(`Trustera running on http://localhost:${PORT}`),
  );
