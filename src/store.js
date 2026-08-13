import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const file = path.join(process.cwd(), "data.json");
const now = () => new Date().toISOString();
const id = (prefix = "id") => `${prefix}_${crypto.randomUUID()}`;
const hash = (v) => crypto.createHash("sha256").update(v).digest("hex");

const initial = {
  users: [],
  claims: [],
  evidence: [],
  agents: [],
  events: [],
  apiKeys: [],
  usage: [],
  transactions: [],
  reports: [],
  businesses: [],
  disputes: [],
  references: [],
  plans: [
    {
      id: "free",
      name: "Free",
      monthly: 0,
      features: [
        "Basic Trust Passport",
        "Basic verification",
        "Public profile",
        "QR/share link",
      ],
    },
    {
      id: "pro",
      name: "Pro",
      monthly: 15,
      features: [
        "Advanced verification",
        "Evidence reports",
        "Reputation analytics",
        "Priority verification",
      ],
    },
    {
      id: "business",
      name: "Business",
      monthly: 199,
      features: [
        "Candidate verification",
        "Vendor verification",
        "Team dashboard",
        "API access",
        "Audit history",
      ],
    },
    {
      id: "api",
      name: "API",
      monthly: 0,
      features: [
        "Metered verification API",
        "Agent verification API",
        "Webhook support",
      ],
    },
  ],
};

function seed(db) {
  if (db.users.length) return db;
  const u = {
    id: "usr_arslan",
    username: "arslan",
    name: "Arslan",
    headline: "Senior Full Stack Developer",
    type: "person",
    identityStatus: "verified",
    plan: "pro",
    createdAt: now(),
    public: true,
  };
  const b = {
    id: "biz_demo",
    username: "demo-business",
    name: "Demo Verified Business",
    headline: "Software & Consulting",
    type: "business",
    identityStatus: "verified",
    plan: "business",
    createdAt: now(),
    public: true,
  };
  const a = {
    id: "usr_agent_owner",
    username: "demo-agent",
    name: "Trustera Purchasing Agent",
    headline: "AI procurement agent",
    type: "agent",
    identityStatus: "verified",
    plan: "business",
    createdAt: now(),
    public: true,
  };
  db.users.push(u, b, a);
  const addClaim = (userId, title, status, category, confidence, source) => {
    const c = {
      id: id("clm"),
      userId,
      title,
      status,
      category,
      confidence,
      createdAt: now(),
    };
    db.claims.push(c);
    db.evidence.push({
      id: id("ev"),
      claimId: c.id,
      source,
      method: "demo verification",
      status,
      confidence,
      createdAt: now(),
    });
    return c;
  };
  addClaim(
    u.id,
    "Identity verified",
    "verified",
    "identity",
    0.99,
    "Identity provider",
  );
  addClaim(
    u.id,
    "React experience",
    "verified",
    "work",
    0.95,
    "Portfolio + client reference",
  );
  addClaim(
    u.id,
    "Node.js experience",
    "verified",
    "work",
    0.94,
    "Portfolio + client reference",
  );
  addClaim(
    u.id,
    "Professional history",
    "verified",
    "professional",
    0.93,
    "Employment evidence",
  );
  addClaim(
    u.id,
    "Client references",
    "verified",
    "references",
    0.96,
    "8 verified references",
  );
  addClaim(
    u.id,
    "Transaction history",
    "verified",
    "transaction",
    0.89,
    "Completed contracts",
  );
  addClaim(
    b.id,
    "Legal business identity",
    "verified",
    "identity",
    0.99,
    "Business registry",
  );
  addClaim(
    b.id,
    "Domain ownership",
    "verified",
    "business",
    0.98,
    "DNS/domain verification",
  );
  addClaim(
    b.id,
    "Customer history",
    "verified",
    "transaction",
    0.91,
    "Verified transactions",
  );
  addClaim(
    a.id,
    "Agent owner verified",
    "verified",
    "identity",
    0.99,
    "Owner authorization",
  );
  addClaim(
    a.id,
    "Agent purpose verified",
    "verified",
    "agent",
    0.98,
    "Signed policy",
  );
  addClaim(
    a.id,
    "Agent permissions scoped",
    "verified",
    "agent",
    0.97,
    "Authorization policy",
  );
  db.agents.push({
    id: "agt_demo",
    userId: a.id,
    owner: "Demo Verified Business",
    purpose: "Procurement",
    capabilities: ["vendor_search", "vendor_verification", "purchase_request"],
    permissions: ["read:trust", "create:purchase_request"],
    spendingLimit: 10000,
    currency: "USD",
    runtime: "Trustera Agent Runtime",
    model: "Configured Model",
    status: "active",
    reputation: 98,
    createdAt: now(),
    revokedAt: null,
  });
  db.apiKeys.push({
    id: "key_demo",
    name: "Demo API Key",
    prefix: "tr_demo_",
    hash: hash("tr_demo_123456789"),
    plan: "api",
    active: true,
    createdAt: now(),
  });
  save(db);
  return db;
}
function load() {
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, JSON.stringify(initial, null, 2));
  }
  return seed(JSON.parse(fs.readFileSync(file, "utf8")));
}
function save(db) {
  fs.writeFileSync(file, JSON.stringify(db, null, 2));
}
function appendEvent(db, type, actor, data = {}) {
  const previous = db.events.at(-1)?.hash || "";
  const event = {
    id: id("evt"),
    type,
    actor,
    data,
    timestamp: now(),
    previousHash: previous,
  };
  event.hash = hash(JSON.stringify(event));
  db.events.push(event);
  save(db);
  return event;
}
function score(db, userId) {
  const claims = db.claims.filter((c) => c.userId === userId);
  const verified = claims.filter((c) => c.status === "verified");
  const avg = (cat) => {
    const x = claims.filter((c) => c.category === cat);
    return x.length
      ? Math.round(
          (x.reduce((s, c) => s + (c.confidence || 0), 0) / x.length) * 100,
        )
      : 0;
  };
  const identity = avg("identity"),
    professional = Math.max(avg("professional"), avg("work")),
    work = avg("work"),
    transaction = avg("transaction"),
    references = avg("references"),
    consistency = Math.min(
      100,
      Math.round((verified.length / Math.max(1, claims.length)) * 100),
    );
  const risk = claims.some((c) => c.status === "contradicted")
    ? 60
    : claims.some((c) => c.status === "revoked")
      ? 25
      : 5;
  const parts = {
    identity,
    professionalHistory: professional,
    workVerification: work,
    transactionHistory: transaction,
    references,
    consistency,
    riskSignals: 100 - risk,
  };
  const weights = {
    identity: 0.2,
    professionalHistory: 0.15,
    workVerification: 0.2,
    transactionHistory: 0.1,
    references: 0.15,
    consistency: 0.1,
    riskSignals: 0.1,
  };
  const total = Math.round(
    Object.entries(weights).reduce((s, [k, w]) => s + parts[k] * w, 0),
  );
  return {
    score: total,
    parts,
    risk: risk < 15 ? "low" : risk < 40 ? "medium" : "high",
    claimCount: claims.length,
    verifiedCount: verified.length,
  };
}
function profile(db, username) {
  const u = db.users.find((x) => x.username === username);
  if (!u) return null;
  const claims = db.claims.filter((c) => c.userId === u.id);
  return {
    ...u,
    trust: score(db, u.id),
    claims: claims.map((c) => {
      const all = db.evidence
        .filter((e) => e.claimId === c.id)
        .map(({ id, source, method, status, confidence, createdAt }) => ({
          id,
          source,
          method,
          status,
          confidence,
          createdAt,
        }));
      return {
        ...c,
        evidence: all.slice(-1),
        evidenceHistoryCount: all.length,
      };
    }),
    agent: db.agents.find((a) => a.userId === u.id) || null,
  };
}
export { load, save, id, hash, now, appendEvent, score, profile };
