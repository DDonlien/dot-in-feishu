import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
export const subscriptions = sqliteTable('subscriptions', {
  id: text('id').primaryKey(), owner: text('owner').notNull(), name: text('name').notNull(),
  args: text('args').notNull(), conversation: text('conversation').notNull(), thread: text('thread'),
  callback: text('callback').notNull(), secret: text('secret'), secretHash: text('secret_hash').notNull(),
  previousSecret: text('previous_secret'), previousSecretExpiresAt: integer('previous_secret_expires_at'),
  verifiedAt: integer('verified_at').notNull(), createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(), active: integer('active').notNull(),
});

// No Slack identifiers or payloads: the key is a domain-separated keyed hash.
export const eventDedup = sqliteTable('event_dedup', {
  key: text('key').primaryKey(),
  state: text('state', {enum:['processing','delivered','failed']}).notNull(),
  claimToken: text('claim_token'),
  claimExpiresAt: integer('claim_expires_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
}, table=>[index('event_dedup_expiry').on(table.expiresAt)]);

export const progress = sqliteTable('progress', {
  id:text('id').primaryKey(), scope:text('scope').notNull(), source:text('source').notNull(),
  stage:text('stage').notNull(), chatKind:text('chat_kind'), reaction:text('reaction'), reply:text('reply'), question:text('question'),
  created:integer('created').notNull(), received:integer('received').notNull(), transport:text('transport').notNull(),
  delivered:integer('delivered'), started:integer('started'), sending:integer('sending'), sent:integer('sent'),
  locked:integer('locked').notNull().default(0), problem:text('problem')
},t=>[index('feedback_scope').on(t.scope,t.stage),index('progress_age').on(t.received)]);

export const pendingReactions = sqliteTable('pending_reactions', {
  id:text('id').primaryKey(), scope:text('scope').notNull(), state:text('state').notNull(),
  reaction:text('reaction'), created:integer('created').notNull()
},t=>[index('pending_reactions_age').on(t.created)]);

export const topicJobs = sqliteTable('topic_jobs', {
  id:text('id').primaryKey(), intent:text('intent').notNull(), result:text('result'),
  created:integer('created').notNull(), rootAt:integer('root_at'), replyAt:integer('reply_at'),
  locked:integer('locked').notNull().default(0)
},t=>[index('topic_jobs_age').on(t.created)]);

// Route keys contain a keyed digest of the chat and a message or thread id. No message bodies.
export const routes = sqliteTable('dot_routes', {
  id:text('id').primaryKey(), expiresAt:integer('expires_at').notNull(),
},t=>[index('dot_route_expiry').on(t.expiresAt)]);

export const grants = sqliteTable('dot_grants', {
  id:text('id').primaryKey(), value:text('value').notNull(),
  expiresAt:integer('expires_at').notNull(), locked:integer('locked').notNull().default(0),
});

export const ingress = sqliteTable('dot_ingress', {
  kind:text('kind').primaryKey(), seen:integer('seen').notNull(), total:integer('total').notNull(),
});

// Opaque owner/source bindings, encrypted metadata and short-lived binary parts.
export const mediaJobs=sqliteTable('media_jobs',{
 id:text('id').primaryKey(),scope:text('scope').notNull(),state:text('state').notNull(),
 meta:text('meta').notNull(),size:integer('size').notNull(),expires:integer('expires').notNull(),
},t=>[index('media_jobs_expiry').on(t.expires)]);
export const mediaParts=sqliteTable('media_parts',{
 id:text('id').primaryKey(),job:text('job').notNull(),body:text('body').notNull(),expires:integer('expires').notNull(),
},t=>[index('media_parts_job').on(t.job),index('media_parts_expiry').on(t.expires)]);
