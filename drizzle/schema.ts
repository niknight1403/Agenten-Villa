import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = pgTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: serial("id").primaryKey(),
  /** OAuth identifier (openId) returned from the OAuth callback (google:<sub>). Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: varchar("role", { length: 10 })
    .$type<"user" | "admin" | "operator">()
    .default("user")
    .notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * A villa is one persisted agent workspace ("Agenten-Villa") of a user.
 * Villas are per-user (createdBy = users.id) and store a display name,
 * a specialty label and an icon key used by the client.
 */
export const villas = pgTable(
  "villas",
  {
    id: serial("id").primaryKey(),
    createdBy: integer("createdBy").notNull(),
    name: varchar("name", { length: 80 }).notNull(),
    specialty: varchar("specialty", { length: 80 })
      .notNull()
      .default("Neuer Agent"),
    projectBrief: text("projectBrief"),
    /** Sprint 012 — kurze Beschreibung der Villa (max. 1000 Zeichen). */
    description: text("description"),
    /** Sprint 012 — Kapazitätsgrenze (1–25), Standard 8; Basis für Sprint 017. */
    capacity: integer("capacity").notNull().default(8),
    /** Sprint 014 — Archivierungszeitpunkt; null = aktiv. */
    archivedAt: timestamp("archivedAt"),
    /** Sprint 015 — zugeordnetes Projekt; eine Villa hat höchstens ein Projekt. */
    projectId: integer("projectId"),
    /** Sprint 071 — verbundenes GitHub-Repository („owner/repo“), z. B.
     * für Missions- und Chat-GitHub-Werkzeuge dieser Villa. null = Server-Default. */
    repository: varchar("repository", { length: 120 }),
    /** Sprint 016 — Superagenten-Profil der Villa (Rolle + Aufgabenprofil). */
    profileId: integer("profileId"),
    icon: varchar("icon", { length: 8 })
      .$type<"villa" | "bot">()
      .default("bot")
      .notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  table => [index("villas_createdBy_idx").on(table.createdBy)]
);

export type Villa = typeof villas.$inferSelect;
export type InsertVilla = typeof villas.$inferInsert;

/**
 * Sprint 015 — Projekte: einem Projekt des Eigentümers können eine oder
 * mehrere seiner Villen zugeordnet werden (villa.projectId).
 */
export const projects = pgTable(
  "projects",
  {
    id: serial("id").primaryKey(),
    createdBy: integer("createdBy").notNull(),
    name: varchar("name", { length: 80 }).notNull(),
    brief: text("brief"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt")
      .$onUpdate(() => new Date())
      .notNull(),
  },
  table => [index("projects_createdBy_idx").on(table.createdBy)]
);

export type Project = typeof projects.$inferSelect;
export type InsertProject = typeof projects.$inferInsert;

/**
 * Sprint 016 — Superagenten-Profile: konfigurierbare Rollen und
 * Aufgabenprofile; eine Villa kann genau einem Profil folgen.
 */
export const agentProfiles = pgTable(
  "agent_profiles",
  {
    id: serial("id").primaryKey(),
    createdBy: integer("createdBy").notNull(),
    name: varchar("name", { length: 80 }).notNull(),
    role: varchar("role", { length: 20 })
      .$type<"strategie" | "entwicklung" | "review" | "support">()
      .notNull()
      .default("entwicklung"),
    taskProfile: text("taskProfile"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt")
      .$onUpdate(() => new Date())
      .notNull(),
  },
  table => [index("agent_profiles_createdBy_idx").on(table.createdBy)]
);

export type AgentProfile = typeof agentProfiles.$inferSelect;
export type InsertAgentProfile = typeof agentProfiles.$inferInsert;

/**
 * Sprint 017 — Kapazitätsgrenzen pro Nutzer, konfigurierbar und erzwungen:
 * maxVillas begrenzt die Zahl aktiver Villen, villa.capacity bleibt die
 * Eingabegrenze je Nachricht (Tausend Zeichen).
 */
export const limitConfigs = pgTable(
  "limit_configs",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull().unique(),
    maxVillas: integer("maxVillas").notNull().default(20),
    updatedAt: timestamp("updatedAt")
      .$onUpdate(() => new Date())
      .notNull(),
  },
  table => [index("limit_configs_userId_idx").on(table.userId)]
);

export type LimitConfig = typeof limitConfigs.$inferSelect;

/**
 * Sprint 013 — Audit-Spur pro Villa: jede ändernde Aktion (create, update,
 * archive, delete, import) wird mit Zeit, Akteur und serialisiertem Detail
 * festgehalten. Detail enthält ausschließlich nicht-geheime Feldnamen und
 * Werte der Villa selbst.
 */
export const villaEvents = pgTable(
  "villa_events",
  {
    id: serial("id").primaryKey(),
    villaId: integer("villaId").notNull(),
    actorId: integer("actorId").notNull(),
    action: varchar("action", { length: 32 }).notNull(),
    detail: text("detail").notNull().default("{}"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("villa_events_villaId_idx").on(table.villaId)]
);

export type VillaEvent = typeof villaEvents.$inferSelect;
export type InsertVillaEvent = typeof villaEvents.$inferInsert;

/**
 * Persisted chat history per villa. Ratings are stored per assistant
 * message (-1 or 1, null = unrated).
 */
export const villaMessages = pgTable(
  "villa_messages",
  {
    id: serial("id").primaryKey(),
    villaId: integer("villaId").notNull(),
    role: varchar("role", { length: 10 })
      .$type<"user" | "assistant">()
      .notNull(),
    content: text("content").notNull(),
    provider: varchar("provider", { length: 40 }),
    model: varchar("model", { length: 128 }),
    rating: integer("rating"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("villa_messages_villaId_idx").on(table.villaId)]
);

export type VillaMessage = typeof villaMessages.$inferSelect;
export type InsertVillaMessage = typeof villaMessages.$inferInsert;

/** Inbound demo requests are private CRM data; only administrators may read them. */
export const demoRequests = pgTable(
  "demo_requests",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 100 }).notNull(),
    company: varchar("company", { length: 120 }).notNull(),
    email: varchar("email", { length: 320 }).notNull(),
    projectIdea: text("projectIdea").notNull(),
    consentedAt: timestamp("consentedAt").notNull(),
    consentVersion: varchar("consentVersion", { length: 32 }).notNull(),
    consentText: text("consentText").notNull(),
    status: varchar("status", { length: 16 })
      .$type<"new" | "contacted" | "closed" | "opted_out">()
      .default("new")
      .notNull(),
    optedOutAt: timestamp("optedOutAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  table => [index("demo_requests_createdAt_idx").on(table.createdAt)]
);

export type DemoRequest = typeof demoRequests.$inferSelect;

/** Separate suppression list: prevents new inquiries from reactivating contact. */
export const demoContactOptOuts = pgTable("demo_contact_opt_outs", {
  email: varchar("email", { length: 320 }).primaryKey(),
  optedOutAt: timestamp("optedOutAt").defaultNow().notNull(),
});

/** Durable ledger for synchronous Elite executions and explicit recovery. */
export const eliteMissionRuns = pgTable(
  "elite_mission_runs",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    idempotencyKey: varchar("idempotencyKey", { length: 100 }).notNull(),
    requestHash: varchar("requestHash", { length: 64 }).notNull(),
    input: jsonb("input").notNull(),
    status: varchar("status", { length: 16 })
      .$type<"running" | "completed" | "failed" | "interrupted">()
      .notNull(),
    attempt: integer("attempt").default(1).notNull(),
    ownerId: varchar("ownerId", { length: 36 }).notNull(),
    leaseUntil: timestamp("leaseUntil").notNull(),
    result: jsonb("result"),
    errorCode: varchar("errorCode", { length: 40 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
    finishedAt: timestamp("finishedAt"),
  },
  table => [
    uniqueIndex("elite_mission_user_key_unique").on(
      table.userId,
      table.idempotencyKey
    ),
    index("elite_mission_user_created_idx").on(table.userId, table.createdAt),
  ]
);

export type EliteMissionRun = typeof eliteMissionRuns.$inferSelect;

/**
 * Sprint 021 — Persisted, bounded test runs per villa. Status, start time,
 * end time and result survive restarts; one active run per villa.
 */
/**
 * Sprint 023 — Phasenmodell eines Testlaufs. „result" ist eine Systemphase und
 * wird ausschließlich beim Abschluss gesetzt (vorbereitung -> planung ->
 * ausfuehrung -> pruefung -> ergebnis, sichtbar in run.get/run.list).
 */
/** Sprint 026 — Abbrucharten: manuell (Anwender) vs. technisch. */
export type CancellationKind = "manual" | "technical";

export type RunPhase =
  | "preparation"
  | "planning"
  | "execution"
  | "review"
  | "result";

export const villaTestRuns = pgTable(
  "villa_test_runs",
  {
    id: serial("id").primaryKey(),
    villaId: integer("villaId").notNull(),
    actorId: integer("actorId").notNull(),
    status: varchar("status", { length: 16 })
      .$type<"running" | "succeeded" | "failed" | "cancelled">()
      .notNull(),
    /** Sprint 023 — sichtbare Phase des Laufs (preparation..result). */
    phase: varchar("phase", { length: 16 })
      .$type<RunPhase>()
      .notNull()
      .default("preparation"),
    /**
     * Sprint 024 — Zeitgrenze des Laufs in Sekunden. Fortschritt und Countdown
     * werden ausschließlich aus startedAt + timeLimitSeconds berechnet.
     */
    timeLimitSeconds: integer("timeLimitSeconds").notNull().default(600),
    /**
     * Sprint 026 — Art des Abbruchs, nur gesetzt wenn status = „cancelled":
     * „manual" (Anwender) oder „technical" (Zeitgrenze/Infrastruktur).
     */
    cancellationKind: varchar("cancellationKind", { length: 16 })
      .$type<"manual" | "technical">(),
    /**
     * Sprint 027 — Wiederaufnahme: Zeitpunkt der expliziten Freigabe. Nur
     * freigegebene (d. h. geprüfte, sichere) Läufe dürfen fortgesetzt werden.
     */
    releasedForResumeAt: timestamp("releasedForResumeAt"),
    /** Sprint 027 — Referenz auf den freigegebenen Lauf, aus dem fortgesetzt wird. */
    resumedFromRunId: integer("resumedFromRunId"),
    result: jsonb("result"),
    errorCode: varchar("errorCode", { length: 40 }),
    startedAt: timestamp("startedAt").defaultNow().notNull(),
    endedAt: timestamp("endedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [
    index("villa_test_runs_villaId_idx").on(table.villaId),
    index("villa_test_runs_actorId_idx").on(table.actorId),
  ]
);

/**
 * Sprint 025 — Live-Aktivitätsprotokoll: begrenzte, lokale Ereignisliste je
 * Testlauf. Nur laufende Läufe nehmen Ereignisse auf; die Historie eines
 * abgeschlossenen Laufs bleibt unverändert.
 */
export const villaRunEvents = pgTable(
  "villa_run_events",
  {
    id: serial("id").primaryKey(),
    runId: integer("runId").notNull(),
    level: varchar("level", { length: 16 })
      .$type<"info" | "warn" | "error">()
      .notNull()
      .default("info"),
    message: varchar("message", { length: 400 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  table => [index("villa_run_events_runId_idx").on(table.runId)]
);

export type VillaRunEvent = typeof villaRunEvents.$inferSelect;
export type InsertVillaRunEvent = typeof villaRunEvents.$inferInsert;
export type VillaTestRun = typeof villaTestRuns.$inferSelect;
export type InsertVillaTestRun = typeof villaTestRuns.$inferInsert;

/**
 * Sprint 098 — Produkt-Telemetrie: optionale, datenschutzkonforme Metriken.
 * Einwilligung ist pro Nutzer gespeichert; Standard ist AUS (opt-in).
 * Es werden nie Inhalte, Prompts oder Geheimnisse erhoben — nur Lauf-
 * zahlen, Dauern und Fehlercodes (siehe docs/TELEMETRIE.md).
 */
export const telemetryConsents = pgTable("telemetry_consents", {
  userId: integer("user_id").primaryKey(),
  optedIn: boolean("opted_in").notNull().default(false),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export type TelemetryConsent = typeof telemetryConsents.$inferSelect;
export type InsertTelemetryConsent = typeof telemetryConsents.$inferInsert;

/**
 * Sprint 103 — SaaS & Multi-Tenant (Master-Prompt Abschnitt 2.2):
 * Subscription-Lifecycle pro Nutzer (Plan, Trial, Kuendigung, Grace) und
 * monatliche Token-Abrechnung als Grundlage fuer API-Tier-Limits/Paywalls.
 */
export const subscriptions = pgTable("subscriptions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" })
    .unique(),
  /** free | pro */
  plan: varchar("plan", { length: 16 }).$type<"free" | "pro">().notNull().default("free"),
  /** trial | active | past_due | canceled | expired */
  status: varchar("status", { length: 16 })
    .$type<"trial" | "active" | "past_due" | "canceled" | "expired">()
    .notNull()
    .default("trial"),
  trialEndsAt: timestamp("trial_ends_at"),
  currentPeriodEnd: timestamp("current_period_end"),
  graceEndsAt: timestamp("grace_ends_at"),
  /** Kündigung zum Periodenende (Pro behält Rechte bis dahin). */
  cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

export type Subscription = typeof subscriptions.$inferSelect;
export type InsertSubscription = typeof subscriptions.$inferInsert;

/** Monatliche Token-Abrechnung pro Nutzer (Periode 'YYYY-MM'). */
export const tokenUsageMonthly = pgTable("token_usage_monthly", {
  id: serial("id").primaryKey(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  /** Abrechnungsperiode, z. B. '2026-10'. */
  period: varchar("period", { length: 7 }).notNull(),
  /** Summe aller Tokens (Prompt + Completion) des Monats. */
  tokens: integer("tokens").notNull().default(0),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

/**
 * Sprint 103 / Master-Prompt Abschnitt 3 — Transparente KI-Influencer.
 * Profilmappen (Dossiers), Asset-Pipeline, Content-Slots, Reichweiten-
 * metriken und Monetarisierung. Transparenz ist strukturell erzwungen:
 * jede Persona traegt eine AI-Kennzeichnung, die API lehnt Personas ohne
 * kennzeichnenden System-Prompt ab (siehe server/persona-dossier.ts).
 */
export const personas = pgTable("personas", {
  id: serial("id").primaryKey(),
  /** Eindeutiger Handle, z. B. 'nova'. */
  handle: varchar("handle", { length: 64 }).notNull().unique(),
  displayName: varchar("display_name", { length: 120 }).notNull(),
  tagline: varchar("tagline", { length: 240 }).notNull().default(""),
  /** Vollstaendiger Styleguide (Markdown). */
  styleguide: text("styleguide").notNull().default(""),
  /** Strukturiertes Character Sheet (Aussehen, Stimme, Werte, Tabus). */
  characterSheet: jsonb("character_sheet").$type<Record<string, unknown>>().notNull().default({}),
  /** System-Prompt — MUSS AI-Kennzeichnung enthalten (validiert). */
  systemPrompt: text("system_prompt").notNull(),
  /** Content-Themes fuer den Scheduler. */
  themes: jsonb("themes").$type<string[]>().notNull().default([]),
  /** Kanal-Identifiers, z. B. ['youtube','instagram','blog']. */
  channels: jsonb("channels").$type<string[]>().notNull().default([]),
  /** Strukturell erzwungene AI-Transparenz-Kennzeichnung. */
  aiDisclosure: boolean("ai_disclosure").notNull().default(true),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

export type Persona = typeof personas.$inferSelect;
export type InsertPersona = typeof personas.$inferInsert;

/** Asset-Pipeline: Bild-/Text-Assets pro Persona (Generierung, Verwaltung). */
export const personaAssets = pgTable("persona_assets", {
  id: serial("id").primaryKey(),
  personaId: integer("persona_id")
    .notNull()
    .references(() => personas.id, { onDelete: "cascade" }),
  /** image | text | style */
  kind: varchar("kind", { length: 16 }).$type<"image" | "text" | "style">().notNull(),
  /** pending | generating | ready | failed */
  status: varchar("status", { length: 16 })
    .$type<"pending" | "generating" | "ready" | "failed">()
    .notNull()
    .default("pending"),
  /** Generierungsprompt bzw. Beschreibung. */
  prompt: text("prompt").notNull().default(""),
  /** Oeffentliche URL, sobald das Asset bereit ist. */
  url: text("url"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

export type PersonaAsset = typeof personaAssets.$inferSelect;
export type InsertPersonaAsset = typeof personaAssets.$inferInsert;

/** Geplanter Content-Slot: Drafts warten IMMER auf Admin-Freigabe. */
export const contentSlots = pgTable("content_slots", {
  id: serial("id").primaryKey(),
  personaId: integer("persona_id")
    .notNull()
    .references(() => personas.id, { onDelete: "cascade" }),
  channel: varchar("channel", { length: 32 }).notNull(),
  theme: varchar("theme", { length: 120 }).notNull(),
  scheduledFor: timestamp("scheduled_for").notNull(),
  /** Ausgearbeiteter Draft (leer bis zur Generierung). */
  draft: text("draft").notNull().default(""),
  /** planned | drafted | approved | rejected | published */
  status: varchar("status", { length: 16 })
    .$type<"planned" | "drafted" | "approved" | "rejected" | "published">()
    .notNull()
    .default("planned"),
  /** Admin, der freigegeben/abgelehnt hat. */
  reviewedBy: integer("reviewed_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

export type ContentSlot = typeof contentSlots.$inferSelect;
export type InsertContentSlot = typeof contentSlots.$inferInsert;

/** Reichweiten-Metriken pro Persona und Monat. */
export const reachMetrics = pgTable("reach_metrics", {
  id: serial("id").primaryKey(),
  personaId: integer("persona_id")
    .notNull()
    .references(() => personas.id, { onDelete: "cascade" }),
  /** Periode 'YYYY-MM'. */
  period: varchar("period", { length: 7 }).notNull(),
  impressions: integer("impressions").notNull().default(0),
  engagements: integer("engagements").notNull().default(0),
  followers: integer("followers").notNull().default(0),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

export type ReachMetric = typeof reachMetrics.$inferSelect;
export type InsertReachMetric = typeof reachMetrics.$inferInsert;

/** Affiliate-Links: Klick-Tracking und Umsatz pro Persona. */
export const affiliateLinks = pgTable("affiliate_links", {
  id: serial("id").primaryKey(),
  personaId: integer("persona_id")
    .notNull()
    .references(() => personas.id, { onDelete: "cascade" }),
  label: varchar("label", { length: 120 }).notNull(),
  url: text("url").notNull(),
  clickCount: integer("click_count").notNull().default(0),
  revenueCents: integer("revenue_cents").notNull().default(0),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

export type AffiliateLink = typeof affiliateLinks.$inferSelect;
export type InsertAffiliateLink = typeof affiliateLinks.$inferInsert;

/** Sponsoring-Pipeline: Lead → Kontakt → Verhandlung → Abschluss/Absage. */
export const sponsorshipDeals = pgTable("sponsorship_deals", {
  id: serial("id").primaryKey(),
  personaId: integer("persona_id")
    .notNull()
    .references(() => personas.id, { onDelete: "cascade" }),
  sponsor: varchar("sponsor", { length: 160 }).notNull(),
  /** lead | contacted | negotiating | closed | declined */
  stage: varchar("stage", { length: 16 })
    .$type<"lead" | "contacted" | "negotiating" | "closed" | "declined">()
    .notNull()
    .default("lead"),
  valueCents: integer("value_cents").notNull().default(0),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

export type SponsorshipDeal = typeof sponsorshipDeals.$inferSelect;
export type InsertSponsorshipDeal = typeof sponsorshipDeals.$inferInsert;

/** Merch-/Digital-Products-Katalog (Checkout hinter Stripe-Doppelgate). */
export const merchProducts = pgTable("merch_products", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 160 }).notNull(),
  description: text("description").notNull().default(""),
  priceCents: integer("price_cents").notNull().default(0),
  /** digital | physical */
  kind: varchar("kind", { length: 16 }).$type<"digital" | "physical">().notNull().default("digital"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

export type MerchProduct = typeof merchProducts.$inferSelect;
export type InsertMerchProduct = typeof merchProducts.$inferInsert;

/**
 * Sprint 103 / Master-Prompt Abschnitt 4 — Autonome Umsatzgenerierung.
 * Revenue-Discovery (Signale + Hypothesen) und Executive Master-Loop.
 * Autonom erlaubt: Analyse, Simulation, Einnahmen-Pruefung.
 * NUR mit Admin-Freigabe: Deployment-/Skalierungsschritte.
 */
export const revenueSignals = pgTable("revenue_signals", {
  id: serial("id").primaryKey(),
  /** billing | affiliate | sponsorship | merch | reach | trading */
  source: varchar("source", { length: 32 }).notNull(),
  /** Freier Bezeichner, z. B. 'affiliate_klicks' oder 'token_verbrauch'. */
  key: varchar("key", { length: 64 }).notNull(),
  /** Numerischer Messwert (Umsatz in Cent, Anzahl, Rate *100). */
  value: integer("value").notNull(),
  /** Periode 'YYYY-MM' fuer Aggregation. */
  period: varchar("period", { length: 7 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type RevenueSignal = typeof revenueSignals.$inferSelect;
export type InsertRevenueSignal = typeof revenueSignals.$inferInsert;

/** Revenue-Hypothesen: Entwuerfe mit Score, Umsetzung NUR nach Admin-Freigabe. */
export const revenueHypotheses = pgTable("revenue_hypotheses", {
  id: serial("id").primaryKey(),
  /** micro_saas | content_pipe | automated_trading */
  kind: varchar("kind", { length: 32 })
    .$type<"micro_saas" | "content_pipe" | "automated_trading">()
    .notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  /** Begruendung: Markt, Automatisierbarkeit, Kosten, Risiko. */
  rationale: text("rationale").notNull().default(""),
  /** 0-100 Gesamtscore (Marktgroesse, Automatisierbarkeit, Kosten, Risiko). */
  score: integer("score").notNull().default(0),
  /** Erwartete monatliche Einnahmen in Cent (konservativ geschaetzt). */
  expectedMonthlyCents: integer("expected_monthly_cents").notNull().default(0),
  /** draft | approved | rejected | deployed | scaled | parked */
  status: varchar("status", { length: 16 })
    .$type<"draft" | "approved" | "rejected" | "deployed" | "scaled" | "parked">()
    .notNull()
    .default("draft"),
  reviewedBy: integer("reviewed_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
});

export type RevenueHypothesis = typeof revenueHypotheses.$inferSelect;
export type InsertRevenueHypothesis = typeof revenueHypotheses.$inferInsert;

/** Executive Master-Loop: ein Lauf des 24/7-Zirkels pro Phase protokolliert. */
export const executiveLoopRuns = pgTable("executive_loop_runs", {
  id: serial("id").primaryKey(),
  /** analyze | hypothesize | simulate | deploy | verify_revenue | refactor_scale */
  phase: varchar("phase", { length: 32 })
    .$type<"analyze" | "hypothesize" | "simulate" | "deploy" | "verify_revenue" | "refactor_scale">()
    .notNull(),
  /** ok | blocked | needs_admin | error */
  outcome: varchar("outcome", { length: 16 })
    .$type<"ok" | "blocked" | "needs_admin" | "error">()
    .notNull(),
  /** Ergebnis-Notiz (Metrik, Refaktor-Hinweis, Grund fuer Block). */
  note: text("note").notNull().default(""),
  /** Referenz auf eine Hypothese, falls relevant. */
  hypothesisId: integer("hypothesis_id"),
  startedAt: timestamp("started_at").defaultNow().notNull(),
});

export type ExecutiveLoopRun = typeof executiveLoopRuns.$inferSelect;
export type InsertExecutiveLoopRun = typeof executiveLoopRuns.$inferInsert;

/** One operator-controlled switch per deployment, independent of ephemeral disks. */
export const watchdogSettings = pgTable("watchdog_settings", {
  service: varchar("service", { length: 128 }).primaryKey(),
  enabled: boolean("enabled").notNull(),
});
