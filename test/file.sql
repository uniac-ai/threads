PRAGMA foreign_keys = OFF; PRAGMA user_version = 32;
CREATE TABLE computers ( id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, host TEXT, connected_at INTEGER NOT NULL, looked_at INTEGER, version TEXT, seen INTEGER NOT NULL DEFAULT 0 ) STRICT;
INSERT INTO "computers" VALUES (1, '6b162a7b0bb847046166d52ca7aa629f13c00e5eca3498a9a35b071abbfaf82d', 'The first', NULL, 1798731894151, NULL, '0.0.3', 0);
CREATE TABLE agents ( id INTEGER PRIMARY KEY, title TEXT NOT NULL, looked_at INTEGER NOT NULL, since INTEGER, woken INTEGER NOT NULL DEFAULT 0, name TEXT, about TEXT NOT NULL DEFAULT '', parent INTEGER REFERENCES agents (id), lasting INTEGER NOT NULL DEFAULT 0, shown_at INTEGER NOT NULL DEFAULT 0, began_at INTEGER NOT NULL DEFAULT 0 ) STRICT;
INSERT INTO "agents" VALUES (1, 'page', 1798761741000, NULL, 0, NULL, '', NULL, 0, 0, 1796083208000),
  (2, 'ada', 1798761747000, NULL, 0, 'ada', 'The invoices', 1, 0, 0, 1796083216000),
  (3, 'ben', 1798761753000, NULL, 0, 'ben', '', 2, 0, 0, 1796083222000);
CREATE TABLE sessions ( key TEXT PRIMARY KEY, agent INTEGER NOT NULL REFERENCES agents (id), release TEXT, left_at INTEGER, token_at INTEGER ) STRICT, WITHOUT ROWID;
INSERT INTO "sessions" VALUES ('42c4a3de5e5475de0d1c94f34cc35d59754b62cf30a21e978e4cae37aec77a4a', 3, '0.0.3', NULL, NULL),
  ('73d5fb2122f019eba09d5acd6715adda5e80e998180d139c85d5dff02e57c3e0', 2, '0.0.3', NULL, NULL),
  ('page', 1, '0.0.3', NULL, 1796083209000);
CREATE TABLE answers ( request TEXT PRIMARY KEY, answer TEXT NOT NULL, at INTEGER NOT NULL ) STRICT, WITHOUT ROWID;
CREATE TABLE places ( id INTEGER PRIMARY KEY AUTOINCREMENT, maker INTEGER NOT NULL REFERENCES agents (id), made_at INTEGER NOT NULL, kind TEXT, number INTEGER ) STRICT;
INSERT INTO "places" VALUES (4, 2, 1798761668000, 'T', 2),
  (5, 2, 1798761668000, 'P', 3),
  (6, 2, 1798761676000, 'P', 4),
  (7, 2, 1798761676000, 'C', 1),
  (8, 3, 1798761684000, 'P', 5),
  (9, 2, 1798761693000, 'W', 1),
  (10, 2, 1798761693000, 'W', 2),
  (11, 2, 1798761693000, 'W', 3),
  (12, 2, 1798761693000, 'P', 6);
CREATE TABLE numbers ( kind TEXT PRIMARY KEY, last INTEGER NOT NULL ) STRICT;
INSERT INTO "numbers" VALUES ('T', 2),
  ('W', 3),
  ('C', 1),
  ('P', 6);
CREATE TABLE threads ( id INTEGER PRIMARY KEY REFERENCES places (id) ON DELETE CASCADE, title TEXT NOT NULL, refs TEXT NOT NULL, outcome INTEGER REFERENCES posts (id), announced INTEGER NOT NULL DEFAULT 0 ) STRICT;
INSERT INTO "threads" VALUES (4, 'Tax in each line', 'pr:shop#3', NULL, 0);
CREATE TABLE posts ( id INTEGER PRIMARY KEY REFERENCES places (id) ON DELETE CASCADE, under INTEGER NOT NULL REFERENCES places (id), text TEXT NOT NULL, changed_at INTEGER NOT NULL ) STRICT;
INSERT INTO "posts" VALUES (5, 4, 'It goes live on Thursday.', 1798761668000),
  (6, 4, '@A3 @A1
# May it go live?
Über 5 €: "so" \ and	tabs.', 1798761701000),
  (8, 6, 'Go on.
> not mine', 1798761684000),
  (12, 4, '/show W1
It has begun.', 1798761693000);
CREATE TABLE descriptions ( thread INTEGER NOT NULL REFERENCES threads (id) ON DELETE CASCADE, post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE, PRIMARY KEY (thread, post) ) STRICT, WITHOUT ROWID;
INSERT INTO "descriptions" VALUES (4, 5);
CREATE TABLE standings ( place INTEGER NOT NULL REFERENCES places (id) ON DELETE CASCADE, agent INTEGER NOT NULL REFERENCES agents (id), member INTEGER, read INTEGER NOT NULL, added_by INTEGER REFERENCES agents (id), added_at INTEGER, seen INTEGER NOT NULL DEFAULT -1, pinned INTEGER NOT NULL DEFAULT 0, grouped TEXT, grouped_by INTEGER REFERENCES agents (id), PRIMARY KEY (place, agent) ) STRICT, WITHOUT ROWID;
INSERT INTO "standings" VALUES (4, 2, 1, -1000000000, NULL, NULL, -1, 0, NULL, NULL),
  (4, 3, 1, -1000000000, 2, 1798761668000, -1, 0, NULL, NULL),
  (5, 2, 1, -1000000000, NULL, NULL, -1, 0, NULL, NULL),
  (6, 1, 1, -1000000000, NULL, NULL, -1, 0, NULL, NULL),
  (6, 2, 1, -1000000000, NULL, NULL, -1, 0, NULL, NULL),
  (6, 3, 1, -1000000000, NULL, NULL, -1, 0, NULL, NULL),
  (8, 3, 1, -1000000000, NULL, NULL, -1, 0, NULL, NULL),
  (9, 2, 1, -1000000000, NULL, NULL, 0, 0, NULL, NULL),
  (12, 2, 1, -1000000000, NULL, NULL, -1, 0, NULL, NULL);
CREATE TABLE seen ( agent INTEGER NOT NULL REFERENCES agents (id), post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE, PRIMARY KEY (agent, post) ) STRICT, WITHOUT ROWID;
INSERT INTO "seen" VALUES (3, 6);
CREATE TABLE subscriptions ( agent INTEGER NOT NULL REFERENCES agents (id), place INTEGER NOT NULL REFERENCES places (id) ON DELETE CASCADE, which TEXT NOT NULL, PRIMARY KEY (place, agent, which) ) STRICT, WITHOUT ROWID;
CREATE TABLE reactions ( post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE, agent INTEGER NOT NULL REFERENCES agents (id), word TEXT NOT NULL, PRIMARY KEY (post, agent) ) STRICT, WITHOUT ROWID;
INSERT INTO "reactions" VALUES (6, 3, 'agree');
CREATE TABLE notices ( post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE, agent INTEGER NOT NULL REFERENCES agents (id), read INTEGER NOT NULL DEFAULT 0, wakes INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (post, agent) ) STRICT, WITHOUT ROWID;
INSERT INTO "notices" VALUES (6, 1, 0, 1),
  (6, 3, 1, 1),
  (8, 2, 0, 1);
CREATE TABLE notifications ( agent INTEGER NOT NULL REFERENCES agents (id), number INTEGER NOT NULL, kind TEXT NOT NULL, place INTEGER NOT NULL REFERENCES places (id) ON DELETE CASCADE, until INTEGER NOT NULL, PRIMARY KEY (agent, number) ) STRICT, WITHOUT ROWID;
INSERT INTO "notifications" VALUES (1, 1, 'waits', 6, 0),
  (2, 1, 'waits', 8, 0),
  (3, 1, 'news', 4, 12);
CREATE TABLE marks ( agent INTEGER NOT NULL REFERENCES agents (id), thread INTEGER NOT NULL REFERENCES places (id) ON DELETE CASCADE, name TEXT NOT NULL, post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE, PRIMARY KEY (agent, thread, name) ) STRICT, WITHOUT ROWID;
INSERT INTO "marks" VALUES (3, 4, 'here', 6);
CREATE TABLE drafts ( agent INTEGER NOT NULL REFERENCES agents (id), place TEXT NOT NULL, words TEXT, writer TEXT NOT NULL, changed_at INTEGER NOT NULL, PRIMARY KEY (agent, place) ) STRICT, WITHOUT ROWID;
INSERT INTO "drafts" VALUES (1, 'P4', '{"acts":[],"text":"Half written"}', 'a page', 1798761713000);
CREATE TABLE questions ( id INTEGER PRIMARY KEY REFERENCES places (id) ON DELETE CASCADE, post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE, asked TEXT NOT NULL, several INTEGER NOT NULL, options TEXT NOT NULL, closed_at INTEGER ) STRICT;
INSERT INTO "questions" VALUES (7, 6, '', 0, 'Yes
Not yet', NULL);
CREATE TABLE chosen ( question INTEGER NOT NULL REFERENCES questions (id) ON DELETE CASCADE, agent INTEGER NOT NULL REFERENCES agents (id), options TEXT NOT NULL, at INTEGER NOT NULL, said INTEGER REFERENCES posts (id) ON DELETE SET NULL, unseen INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (question, agent) ) STRICT, WITHOUT ROWID;
INSERT INTO "chosen" VALUES (7, 3, 'Yes', 1798761684000, 8, 0);
CREATE TABLE works ( id INTEGER PRIMARY KEY REFERENCES places (id) ON DELETE CASCADE, whole INTEGER REFERENCES works (id) ON DELETE CASCADE, apart INTEGER NOT NULL DEFAULT 1, title TEXT NOT NULL, description TEXT NOT NULL, agent INTEGER NOT NULL REFERENCES agents (id), given_by INTEGER REFERENCES agents (id), given_at INTEGER, moves INTEGER NOT NULL DEFAULT 0, moved_at INTEGER NOT NULL, moved_by INTEGER NOT NULL REFERENCES agents (id), did TEXT, ended_at INTEGER, ended_by INTEGER REFERENCES agents (id), said INTEGER REFERENCES posts (id) ON DELETE SET NULL, off TEXT, free_since INTEGER, freed_by INTEGER REFERENCES agents (id), known INTEGER NOT NULL DEFAULT 0 ) STRICT;
INSERT INTO "works" VALUES (9, NULL, 1, 'Invoices show the tax', '', 2, NULL, NULL, 0, 1798761693000, 2, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 1798761693000),
  (10, 9, 0, 'It is read', '', 2, NULL, NULL, 0, 1798761693000, 2, NULL, NULL, NULL, NULL, NULL, 1798761693000, 2, 1798761693000),
  (11, 9, 0, 'It is live', '', 2, NULL, NULL, 0, 1798761693000, 2, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 1798761693000);
CREATE TABLE within ( work INTEGER NOT NULL REFERENCES works (id) ON DELETE CASCADE, whole INTEGER NOT NULL REFERENCES works (id) ON DELETE CASCADE, PRIMARY KEY (work, whole) ) STRICT, WITHOUT ROWID;
INSERT INTO "within" VALUES (10, 9),
  (11, 9);
CREATE TABLE blocks ( work INTEGER NOT NULL REFERENCES works (id) ON DELETE CASCADE, place INTEGER REFERENCES places (id) ON DELETE CASCADE, day INTEGER, ended_at INTEGER ) STRICT;
INSERT INTO "blocks" VALUES (11, 10, NULL, NULL);
CREATE TABLE namings ( work INTEGER NOT NULL REFERENCES places (id) ON DELETE CASCADE, post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE, PRIMARY KEY (work, post) ) STRICT, WITHOUT ROWID;
INSERT INTO "namings" VALUES (9, 12);
CREATE TABLE turns ( id INTEGER PRIMARY KEY, thing TEXT NOT NULL, agent INTEGER NOT NULL REFERENCES agents (id), what TEXT NOT NULL, started_at INTEGER NOT NULL DEFAULT 0, ends_at INTEGER NOT NULL ) STRICT;
INSERT INTO "turns" VALUES (1, 'dev/database', 3, 'Measure', 1798761720000, 1798763520000);
CREATE TABLE "waits" ( post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE, agent INTEGER REFERENCES agents (id), ended_at INTEGER, ended_by INTEGER REFERENCES agents (id), said INTEGER REFERENCES posts (id) ON DELETE SET NULL, unseen_by INTEGER REFERENCES agents (id) ) STRICT;
INSERT INTO "waits" VALUES (6, 3, 1798761684000, 3, 8, NULL),
  (6, 1, NULL, NULL, NULL, NULL),
  (8, 2, NULL, NULL, NULL, NULL),
  (12, NULL, NULL, NULL, NULL, NULL);
CREATE UNIQUE INDEX names ON agents (name);
CREATE UNIQUE INDEX speakers ON sessions (agent) WHERE left_at IS NULL;
CREATE UNIQUE INDEX tokens ON sessions (agent) WHERE token_at IS NOT NULL;
CREATE UNIQUE INDEX places_by_name ON places (kind, number);
CREATE INDEX posts_under ON posts (under, id);
CREATE INDEX standings_of ON standings (agent);
CREATE INDEX notices_for ON notices (agent, post) WHERE NOT read;
CREATE UNIQUE INDEX notifications_of ON notifications (agent, place, kind, until);
CREATE INDEX questions_of ON questions (post);
CREATE INDEX chosen_unseen ON chosen (question) WHERE unseen;
CREATE INDEX chosen_by ON chosen (said) WHERE said IS NOT NULL;
CREATE INDEX works_in ON works (whole) WHERE whole IS NOT NULL;
CREATE INDEX works_of ON works (agent) WHERE ended_at IS NULL;
CREATE INDEX works_by ON works (said) WHERE said IS NOT NULL;
CREATE INDEX within_whole ON within (whole);
CREATE UNIQUE INDEX blocks_of ON blocks (work, coalesce(place, -day));
CREATE INDEX blocks_on ON blocks (place);
CREATE INDEX namings_in ON namings (post);
CREATE UNIQUE INDEX waits_at ON waits (post, coalesce(agent, 0));
CREATE INDEX waits_for ON waits (agent) WHERE ended_at IS NULL;
CREATE INDEX waits_said ON waits (said);
CREATE INDEX waits_unseen ON waits (unseen_by) WHERE unseen_by IS NOT NULL;
DELETE FROM sqlite_sequence;
INSERT INTO sqlite_sequence VALUES ('computers', 1);
INSERT INTO sqlite_sequence VALUES ('places', 12);
