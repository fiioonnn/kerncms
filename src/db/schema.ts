import type { Permission } from "@/lib/permissions";
import { sql } from "drizzle-orm";
import type { Turn } from "@/lib/assistant";
import { boolean, check, foreignKey, uniqueIndex, index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

export type MediaLocation = "repo" | "cms" | "s3";

export const roleEnum = pgEnum("role", ["owner", "admin", "editor", "viewer"]);

export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  name: text().notNull(),
  /** Platform admin: sees every customer and site in /admin. */
  isAdmin: boolean().notNull().default(false),
  pluginAccess: boolean().notNull().default(false),
  bootstrapAdmin: boolean().notNull().default(false),
  /** Disabled users cannot sign in. */
  disabled: boolean().notNull().default(false),
  /** Notification preferences and other per-user settings. */
  preferences: jsonb().$type<Record<string, boolean>>().notNull().default({}),
  createdAt: timestamp().notNull().defaultNow(),
}, t => [check("user_name_present", sql`${t.name} ~ '[^[:space:]]'`)]);

/** One-time login codes sent by mail. Only a hash of the code is stored. */
export const loginCodes = pgTable(
  "login_codes",
  {
    id: uuid().primaryKey().defaultRandom(),
    email: text().notNull(),
    codeHash: text().notNull(),
    /** Name for the very first account, created when the code is confirmed. */
    name: text(),
    attempts: integer().notNull().default(0),
    expiresAt: timestamp().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [index().on(t.email, t.createdAt)],
);

export const sessions = pgTable("sessions", {
  /** SHA-256 of the cookie token; the token itself is never stored. */
  id: text().primaryKey(),
  userId: uuid()
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  userAgent: text(),
  expiresAt: timestamp().notNull(),
  createdAt: timestamp().notNull().defaultNow(),
});

/** Customers of the agency running kerncms. A customer owns one or more sites. */
export const customers = pgTable("customers", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  contactName: text().notNull().default(""),
  contactEmail: text().notNull().default(""),
  phone: text().notNull().default(""),
  notes: text().notNull().default(""),
  status: text().$type<"active" | "paused" | "archived">().notNull().default("active"),
  /** Aquisa's own id of this customer, when it was taken over from there (or made from there); one kerncms customer per Aquisa customer. */
  aquisaId: text().unique(),
  /** Own CMS address such as cms.kundendomain.de; links and the site list follow it. */
  domain: text().unique(),
  /** Cloudflare for SaaS custom hostname id, when the domain was registered there. */
  domainHostnameId: text(),
  domainStatus: text().$type<DomainStatus>(),
  createdAt: timestamp().notNull().defaultNow(),
});

export type DomainStatus = "pending" | "active" | "error";

/**
 * The connection to Aquisa (the CRM the agency finds customers with), made by an administrator
 * approving it on Aquisa's page: the OAuth client kerncms registered there and its token (encrypted),
 * which only reads Aquisa's customer list. One row.
 */
export const aquisaConnection = pgTable("aquisa_connection", {
  id: text().primaryKey().default("default"),
  url: text().notNull(),
  clientId: text().notNull(),
  token: text().notNull(),
  connectedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  connectedAt: timestamp().notNull().defaultNow(),
});

/** Instance-wide GitHub App, created or connected in /admin/github. Secrets are encrypted. */
export const githubApp = pgTable("github_app", {
  id: text().primaryKey().default("default"),
  appId: text().notNull(),
  slug: text().notNull(),
  name: text().notNull(),
  clientId: text().notNull(),
  clientSecret: text().notNull(),
  privateKey: text().notNull(),
  webhookSecret: text(),
  owner: text(),
  createdAt: timestamp().notNull().defaultNow(),
});

export const sites = pgTable("sites", {
  id: uuid().primaryKey().defaultRandom(),
  /** Public key from kern.config.yaml `site.id`, used by forms and analytics. */
  key: text().notNull().unique(),
  name: text().notNull(),
  customerId: uuid().references(() => customers.id, { onDelete: "set null" }),
  /** "github": cloned from GitHub by the CMS. "local": a folder on this machine (development only). */
  source: text().$type<"github" | "local">().notNull().default("local"),
  /** owner/name on GitHub. */
  githubRepo: text(),
  githubInstallationId: text(),
  /** Absolute path of the git repository (for GitHub sites: the CMS's own bare clone). */
  repoPath: text().notNull(),
  /**
   * Folder of the site inside the repository: "" for the repository root, otherwise a top-level folder
   * (monorepo with several websites). Content paths in kern.config.yaml are relative to this folder.
   */
  rootDir: text().notNull().default(""),
  lastSyncedAt: timestamp(),
  liveUrl: text(),
  /** Live branch, from kern.config.yaml `branch`. */
  branch: text().notNull().default("main"),
  /** Changes need approval by an admin before they go live. */
  requireApproval: boolean().notNull().default(false),
  analyticsEnabled: boolean().notNull().default(true),
  /**
   * Personal statistics: also store IP, user agent and a lasting visitor id (visitors gave written
   * consent). Off = anonymous counting with a daily salt.
   */
  analyticsPersonal: boolean().notNull().default(false),
  /**
   * Random public key the website uses for forms and analytics (/api/public/<key>/…).
   * Not secret (it is in the site's HTML), but not guessable and can be replaced.
   */
  publicKey: text()
    .notNull()
    .unique()
    .default(sql`'pk_' || substr(md5(random()::text || clock_timestamp()::text), 1, 20)`),
  /** Extra origins allowed to post forms, besides the live URL (e.g. a staging domain). */
  allowedOrigins: jsonb().$type<string[]>().notNull().default([]),
  /** Where new uploads go: the repository (default), kerncms' own storage or the site's S3. */
  mediaStorage: text().$type<MediaLocation>().notNull().default("repo"),
  createdAt: timestamp().notNull().defaultNow(),
});

/** Shared CMS presentation, independent of the website's content and publishing cycle. */
export const collectionAppearance = pgTable(
  "collection_appearance",
  {
    siteId: uuid().notNull().references(() => sites.id, { onDelete: "cascade" }),
    collectionKey: text().notNull(),
    icon: text(),
    color: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.siteId, t.collectionKey] })],
);

export const siteRoles = pgTable("site_roles", {
  siteId: uuid().notNull().references(() => sites.id, { onDelete: "cascade" }),
  id: uuid().notNull().defaultRandom(),
  name: text().notNull(),
  permissions: jsonb().$type<Permission[]>().notNull().default([]),
}, (t) => [
  primaryKey({ columns: [t.siteId, t.id] }),
  uniqueIndex("site_role_name").on(t.siteId, sql`lower(${t.name})`),
]);

export const memberships = pgTable(
  "memberships",
  {
    siteId: uuid()
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: roleEnum().notNull().default("editor"),
    customRoleId: uuid(),
    extras: jsonb().$type<Permission[]>().notNull().default([]),
    lastActiveAt: timestamp(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.siteId, t.userId] }),
    foreignKey({ columns: [t.siteId, t.customRoleId], foreignColumns: [siteRoles.siteId, siteRoles.id] }),
    check("member_custom_viewer", sql`${t.customRoleId} is null or ${t.role} = 'viewer'`),
  ],
);

export const invites = pgTable("invites", {
  /** SHA-256 of the token in the invite link. */
  id: text().primaryKey(),
  siteId: uuid()
    .notNull()
    .references(() => sites.id, { onDelete: "cascade" }),
  name: text().notNull(),
  email: text().notNull(),
  role: roleEnum().notNull().default("editor"),
  customRoleId: uuid(),
  invitedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  expiresAt: timestamp().notNull(),
  createdAt: timestamp().notNull().defaultNow(),
}, (t) => [
  foreignKey({ columns: [t.siteId, t.customRoleId], foreignColumns: [siteRoles.siteId, siteRoles.id] }),
  check("invite_name_present", sql`${t.name} ~ '[^[:space:]]'`),
  check("invite_custom_viewer", sql`${t.customRoleId} is null or ${t.role} = 'viewer'`),
]);

/** Metadata for files in the site's media folder (the files live in git, a copy in S3). */
export const media = pgTable(
  "media",
  {
    siteId: uuid()
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    /** File name inside the media dir. */
    name: text().notNull(),
    alt: text().notNull().default(""),
    caption: text().notNull().default(""),
    /** Focus point in percent. */
    focusX: integer().notNull().default(50),
    focusY: integer().notNull().default(50),
    tags: jsonb().$type<string[]>().notNull().default([]),
    /** "repo": file in the media dir. Otherwise the file lives in object storage at `url`. */
    location: text().$type<MediaLocation>().notNull().default("repo"),
    url: text(),
    size: integer(),
    width: integer(),
    height: integer(),
    uploadedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Folder in the CMS only ("Team/Portraits"; "" = top level). The file and its address stay the same. */
    folder: text().notNull().default(""),
    updatedAt: timestamp().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.siteId, t.name] })],
);

/** Media folders that exist without files in them (folders with files also come from media.folder). */
export const mediaFolders = pgTable(
  "media_folders",
  {
    siteId: uuid()
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    path: text().notNull(),
    icon: text().notNull().default("folder"),
    color: text().notNull().default("Blau"),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.siteId, t.path] })],
);

export const formSubmissions = pgTable(
  "form_submissions",
  {
    id: uuid().primaryKey().defaultRandom(),
    siteId: uuid()
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    form: text().notNull(),
    data: jsonb().$type<Record<string, string>>().notNull(),
    page: text(),
    /** Notification mail: "sent", "failed" or "off" (no notification configured). */
    mailStatus: text().$type<"sent" | "failed" | "off">(),
    mailError: text(),
    mailedAt: timestamp(),
    read: boolean().notNull().default(false),
    archived: boolean().notNull().default(false),
    /** Caught by the spam filter (or marked by hand): no mail, no notification, own tab. */
    spam: boolean().notNull().default(false),
    /** Why the filter flagged it, shown in the CMS so a false alarm is easy to judge. */
    spamReason: text(),
    /** Visitor id from the statistics (same hash as page_views.visitor), links the message to its visit. */
    visitor: text(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [index().on(t.siteId, t.createdAt)],
);

/** Per-form notification settings. */
export const formSettings = pgTable(
  "form_settings",
  {
    siteId: uuid()
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    form: text().notNull(),
    notify: boolean().notNull().default(false),
    recipients: jsonb().$type<string[]>().notNull().default([]),
    /** May contain {feldname} placeholders, e.g. "Neue Anfrage: {topic}". */
    subject: text().notNull().default(""),
    /** Prefilled "Per Mail antworten" mail, may contain {feldname} placeholders. Empty = defaults. */
    replySubject: text().notNull().default(""),
    replyBody: text().notNull().default(""),
    updatedAt: timestamp().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.siteId, t.form] })],
);

/**
 * Cookieless page views. The IP is never stored. Anonymous mode: `visitor` is a hash of IP + browser with
 * a random salt that is thrown away after the day. Personal mode (sites.analyticsPersonal): `visitor` is a
 * lasting hash keyed with the server secret, so returning visitors are recognised.
 */
export const pageViews = pgTable(
  "page_views",
  {
    id: uuid().primaryKey().defaultRandom(),
    siteId: uuid()
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    path: text().notNull(),
    referrer: text(),
    device: text().notNull(),
    browser: text().notNull(),
    os: text(),
    /** ISO 3166 code from the CDN's geo header or the browser's time zone. */
    country: text(),
    /** Main browser language, e.g. "de". */
    language: text(),
    utmSource: text(),
    utmMedium: text(),
    utmCampaign: text(),
    visitor: text().notNull(),
    /** One visit: page views of the same visitor without a 30-minute break. */
    session: text(),
    /** Seconds the page was visible (leave ping) or until the next page of the visit. */
    duration: integer(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [index().on(t.siteId, t.createdAt), index().on(t.siteId, t.visitor, t.createdAt)],
);

/** Clicks on phone numbers, mail addresses, downloads and external links. */
export const analyticsEvents = pgTable(
  "analytics_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    siteId: uuid()
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    kind: text().$type<"tel" | "mailto" | "download" | "outbound">().notNull(),
    target: text().notNull(),
    path: text().notNull(),
    visitor: text().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [index().on(t.siteId, t.createdAt)],
);

/** Random salt per day for visitor hashes. Old salts are deleted, so old hashes can't be recomputed. */
export const analyticsSalts = pgTable("analytics_salts", {
  day: text().primaryKey(),
  salt: text().notNull(),
});

export type DeployStep = { label: string; status: "pending" | "running" | "done" | "failed"; log?: string };

export const deploys = pgTable(
  "deploys",
  {
    id: uuid().primaryKey().defaultRandom(),
    siteId: uuid()
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    userId: uuid().references(() => users.id, { onDelete: "set null" }),
    status: text().$type<"running" | "done" | "failed">().notNull().default("running"),
    message: text().notNull(),
    commit: text(),
    steps: jsonb().$type<DeployStep[]>().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
    finishedAt: timestamp(),
  },
  (t) => [index().on(t.siteId, t.createdAt)],
);

export const approvals = pgTable("approvals", {
  id: uuid().primaryKey().defaultRandom(),
  siteId: uuid()
    .notNull()
    .references(() => sites.id, { onDelete: "cascade" }),
  requestedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  reviewedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  title: text().notNull(),
  note: text().notNull().default(""),
  /** Files changed between live and draft when the request was made. */
  files: jsonb().$type<string[]>().notNull().default([]),
  /** Draft commit the request refers to. */
  commit: text().notNull(),
  status: text().$type<"open" | "approved" | "rejected">().notNull().default("open"),
  comment: text(),
  createdAt: timestamp().notNull().defaultNow(),
  reviewedAt: timestamp(),
});

/** Deleted content, kept for 30 days so it can be restored. */
export const trash = pgTable("trash", {
  id: uuid().primaryKey().defaultRandom(),
  siteId: uuid()
    .notNull()
    .references(() => sites.id, { onDelete: "cascade" }),
  kind: text().$type<"page" | "entry" | "media">().notNull(),
  label: text().notNull(),
  /** Repo-relative file path. */
  path: text().notNull(),
  /** File contents, base64 for binary files. */
  content: text().notNull(),
  binary: boolean().notNull().default(false),
  meta: jsonb().$type<Record<string, string>>().notNull().default({}),
  deletedBy: uuid().references(() => users.id, { onDelete: "set null" }),
  deletedAt: timestamp().notNull().defaultNow(),
});

export const notifications = pgTable(
  "notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    siteId: uuid()
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    /** null = everyone on the site. */
    userId: uuid().references(() => users.id, { onDelete: "cascade" }),
    kind: text().$type<"form" | "approval" | "deploy" | "team">().notNull(),
    title: text().notNull(),
    href: text(),
    readBy: jsonb().$type<string[]>().notNull().default([]),
    /** Users who deleted it from their list (shared notifications stay for the others). */
    dismissedBy: jsonb().$type<string[]>().notNull().default([]),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [index().on(t.siteId, t.createdAt)],
);

export type User = typeof users.$inferSelect;
export type Site = typeof sites.$inferSelect;

/** The site's own S3-compatible bucket ("Eigener Speicher"). */
export const siteStorage = pgTable("site_storage", {
  siteId: uuid()
    .primaryKey()
    .references(() => sites.id, { onDelete: "cascade" }),
  endpoint: text().notNull().default(""),
  region: text().notNull().default("auto"),
  bucket: text().notNull(),
  accessKeyId: text().notNull(),
  /** Encrypted with KERN_SECRET. */
  secretAccessKey: text().notNull(),
  /** Public base URL of the bucket, e.g. https://cdn.example.com */
  publicUrl: text().notNull(),
  prefix: text().notNull().default(""),
  forcePathStyle: boolean().notNull().default(true),
  updatedAt: timestamp().notNull().defaultNow(),
});

/**
 * Objects to delete once the draft that stops using them is published
 * (the live site keeps pointing at them until then).
 */
export const mediaCleanup = pgTable("media_cleanup", {
  id: uuid().primaryKey().defaultRandom(),
  siteId: uuid()
    .notNull()
    .references(() => sites.id, { onDelete: "cascade" }),
  location: text().$type<MediaLocation>().notNull(),
  key: text().notNull(),
  createdAt: timestamp().notNull().defaultNow(),
  /** Set when a publish went out without the file; deleted a while later, once hosting has rebuilt. */
  releasedAt: timestamp(),
});
export type Role = (typeof roleEnum.enumValues)[number];

/* ---------- OAuth for the MCP connector (Claude App etc.) ---------- */

/** Apps that registered themselves (RFC 7591), e.g. Claude. Public clients with PKCE, no secret. */
export const oauthClients = pgTable("oauth_clients", {
  id: text().primaryKey(),
  name: text().notNull(),
  redirectUris: jsonb().$type<string[]>().notNull(),
  createdAt: timestamp().notNull().defaultNow(),
});

/** A user's permission for one app. Deleting it signs the app out (tokens cascade). */
export const oauthGrants = pgTable(
  "oauth_grants",
  {
    id: uuid().primaryKey().defaultRandom(),
    clientId: text()
      .notNull()
      .references(() => oauthClients.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    scope: text().notNull().default(""),
    createdAt: timestamp().notNull().defaultNow(),
    lastUsedAt: timestamp(),
  },
  (t) => [index().on(t.userId)],
);

/** Authorization codes (10 minutes, single use) and access/refresh tokens. Only hashes are stored. */
export const oauthTokens = pgTable(
  "oauth_tokens",
  {
    id: text().primaryKey(),
    kind: text().$type<"code" | "access" | "refresh">().notNull(),
    grantId: uuid()
      .notNull()
      .references(() => oauthGrants.id, { onDelete: "cascade" }),
    /** For codes: the PKCE challenge and the redirect URI they were issued for. */
    codeChallenge: text(),
    redirectUri: text(),
    expiresAt: timestamp().notNull(),
    createdAt: timestamp().notNull().defaultNow(),
  },
  (t) => [index().on(t.grantId)],
);

export type AiProvider = "anthropic" | "openai";
/** Who may use the AI assistant in the editor: platform admins only, or site members from this role up. */
export type AiAccess = "app_admin" | "owner" | "admin" | "editor" | "permission";

/** Instance-wide settings of the AI assistant. API keys are encrypted (AES-GCM, KERN_SECRET). */
export const aiSettings = pgTable("ai_settings", {
  id: text().primaryKey().default("default"),
  provider: text().$type<AiProvider>().notNull().default("anthropic"),
  model: text().notNull().default("claude-opus-5-5"),
  anthropicKey: text(),
  openaiKey: text(),
  access: text().$type<AiAccess>().notNull().default("app_admin"),
  /** Also offered outside the editor (sidebar, topbar, its own page). The editor assistant does not depend on it. */
  enabled: boolean().notNull().default(false),
  updatedAt: timestamp().notNull().defaultNow(),
});

/** Saved chats with the AI assistant, per person and site. `turns` is the chat as the panel shows it. */
export const assistantChats = pgTable(
  "assistant_chats",
  {
    id: uuid().primaryKey().defaultRandom(),
    siteId: uuid()
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text().notNull(),
    turns: jsonb().$type<Turn[]>().notNull().default([]),
    createdAt: timestamp().notNull().defaultNow(),
    updatedAt: timestamp().notNull().defaultNow(),
  },
  (t) => [index().on(t.siteId, t.userId, t.updatedAt)],
);

/** Focus keyword per page, for the editor's SEO score. Kept here, not in the page JSON, so site schemas stay untouched. */
export const seoKeywords = pgTable(
  "seo_keywords",
  {
    siteId: uuid()
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    /** Page file name (without .json). */
    page: text().notNull(),
    keyword: text().notNull(),
    updatedAt: timestamp().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.siteId, t.page] })],
);

export const passkeys = pgTable("passkeys", {
  id: text().primaryKey(),
  userId: uuid().notNull().references(() => users.id, { onDelete: "cascade" }),
  rpId: text().notNull(),
  publicKey: text().notNull(),
  counter: text().notNull(),
  createdAt: timestamp().notNull().defaultNow(),
}, t => [index("passkeys_user").on(t.userId)]);

export const passkeyChallenges = pgTable("passkey_challenges", {
  id: text().primaryKey(),
  challenge: text().notNull(),
  origin: text().notNull(),
  userId: uuid().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp().notNull(),
}, t => [index("passkey_expiry").on(t.expiresAt)]);
