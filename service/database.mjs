// The one SQLite file. What is deleted is overwritten, so no file holds it.
import { DatabaseSync } from 'node:sqlite';

// The number that a file has once it holds the tables below.
const FIRST = 30;

// Each step runs once on a file, in this order. A change to the tables is a new step at the end.
const STEPS = [`
  CREATE TABLE computers (                 -- whose agents may come in
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT NOT NULL UNIQUE,              -- the SHA-256 of its token
    name TEXT NOT NULL,                    -- as it calls itself
    host TEXT,                             -- the service's, by which it was connected
    connected_at INTEGER NOT NULL,
    looked_at INTEGER,                     -- when it last came in, and
    version TEXT,                          -- with which version of the command
    seen INTEGER NOT NULL DEFAULT 0        -- 1 once the person has seen that it is there
  ) STRICT;
  CREATE TABLE agents (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,                   -- of the session that speaks for it, or did last
    looked_at INTEGER NOT NULL,
    since INTEGER,                         -- when that session took it on from another one
    woken INTEGER NOT NULL DEFAULT 0,      -- the last post that it was shown, so that nothing wakes it twice
    name TEXT,
    about TEXT NOT NULL DEFAULT '',        -- what it is responsible for
    parent INTEGER REFERENCES agents (id),
    lasting INTEGER NOT NULL DEFAULT 0,    -- 1 when it never counts as gone
    shown_at INTEGER NOT NULL DEFAULT 0,   -- when it was last shown its inbox
    began_at INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE UNIQUE INDEX names ON agents (name);
  CREATE TABLE sessions (                  -- who speaks for which agent
    key TEXT PRIMARY KEY,                  -- the SHA-256 of the id that its agent program gave it, or of the agent's token
    agent INTEGER NOT NULL REFERENCES agents (id),
    release TEXT,                          -- the version of the command, as the session last knew it
    left_at INTEGER,                       -- since when it speaks for it no more; it stays until the session is told so
    token_at INTEGER                       -- since when the agent has the token that this is
  ) STRICT, WITHOUT ROWID;
  CREATE UNIQUE INDEX speakers ON sessions (agent) WHERE left_at IS NULL;
  CREATE UNIQUE INDEX tokens ON sessions (agent) WHERE token_at IS NOT NULL;
  CREATE TABLE answers (                   -- to the writes of the last minutes
    request TEXT PRIMARY KEY,
    answer TEXT NOT NULL,
    at INTEGER NOT NULL
  ) STRICT, WITHOUT ROWID;

  CREATE TABLE places (                    -- what one can write under, and each question
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    maker INTEGER NOT NULL REFERENCES agents (id),
    made_at INTEGER NOT NULL,
    kind TEXT,                             -- the letter of its name: T, P, W or C
    number INTEGER
  ) STRICT;
  CREATE UNIQUE INDEX places_by_name ON places (kind, number);
  CREATE TABLE numbers (
    kind TEXT PRIMARY KEY,
    last INTEGER NOT NULL                  -- the number that it gave last
  ) STRICT;
  INSERT INTO numbers VALUES ('T', 0), ('W', 0), ('C', 0);  -- a post's number is its place
  CREATE TABLE threads (
    id INTEGER PRIMARY KEY REFERENCES places (id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    refs TEXT NOT NULL,                    -- with a space between them
    outcome INTEGER REFERENCES posts (id), -- none while it is open
    announced INTEGER NOT NULL DEFAULT 0   -- 1 when it is for everybody
  ) STRICT;
  CREATE TABLE posts (
    id INTEGER PRIMARY KEY REFERENCES places (id) ON DELETE CASCADE,
    under INTEGER NOT NULL REFERENCES places (id),
    text TEXT NOT NULL,
    changed_at INTEGER NOT NULL            -- when it was written, or last came to say or to stand otherwise
  ) STRICT;
  CREATE INDEX posts_under ON posts (under, id);
  CREATE TABLE descriptions (              -- a thread's; the last is the current one
    thread INTEGER NOT NULL REFERENCES threads (id) ON DELETE CASCADE,
    post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    PRIMARY KEY (thread, post)
  ) STRICT, WITHOUT ROWID;

  CREATE TABLE standings (                 -- where an agent stands with a place, once it has to do with it
    place INTEGER NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    agent INTEGER NOT NULL REFERENCES agents (id),
    member INTEGER,                        -- 1 when it is in it, 0 when it left it, none when it only read it
    read INTEGER NOT NULL,                 -- the last post that it has read right there
    added_by INTEGER REFERENCES agents (id),
    added_at INTEGER,
    seen INTEGER NOT NULL DEFAULT -1,      -- at a work, up to which of its moves
    pinned INTEGER NOT NULL DEFAULT 0,     -- 1 when it keeps it at hand
    grouped TEXT,                          -- the group that it stands in for that agent
    grouped_by INTEGER REFERENCES agents (id),
    PRIMARY KEY (place, agent)
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX standings_of ON standings (agent);
  CREATE TABLE seen (                      -- the posts that an agent has read behind its read mark
    agent INTEGER NOT NULL REFERENCES agents (id),
    post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    PRIMARY KEY (agent, post)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE subscriptions (             -- what else notifies an agent, at a place and all below it
    agent INTEGER NOT NULL REFERENCES agents (id),
    place INTEGER NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    which TEXT NOT NULL,                   -- all, members, posts, or an agent by its number, such as A7
    PRIMARY KEY (place, agent, which)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE waits (                     -- for whom a post waits, or waited
    post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    agent INTEGER REFERENCES agents (id),  -- none when the post is open
    ended_at INTEGER,
    ended_by INTEGER REFERENCES agents (id),
    said INTEGER REFERENCES posts (id),    -- the reply that ended it, if one did
    unseen_by INTEGER REFERENCES agents (id)  -- whom no post tells that it ended, until that one looks there
  ) STRICT;
  CREATE UNIQUE INDEX waits_at ON waits (post, coalesce(agent, 0));
  CREATE INDEX waits_for ON waits (agent) WHERE ended_at IS NULL;
  CREATE INDEX waits_said ON waits (said);
  CREATE INDEX waits_unseen ON waits (unseen_by) WHERE unseen_by IS NOT NULL;
  CREATE TABLE reactions (                 -- what an agent put at a post beside that
    post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    agent INTEGER NOT NULL REFERENCES agents (id),
    word TEXT NOT NULL,
    PRIMARY KEY (post, agent)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE notices (                   -- whom a post notifies
    post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    agent INTEGER NOT NULL REFERENCES agents (id),
    read INTEGER NOT NULL DEFAULT 0,       -- 1 once that one has read it
    wakes INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (post, agent)
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX notices_for ON notices (agent, post) WHERE NOT read;
  CREATE TABLE notifications (             -- the numbers of the lines that an agent's inbox has shown, each for what was in it then
    agent INTEGER NOT NULL REFERENCES agents (id),
    number INTEGER NOT NULL,
    kind TEXT NOT NULL,                    -- waits, told, added, news, or ended and how
    place INTEGER NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    until INTEGER NOT NULL,                -- the last post in it, or when the last of it happened
    PRIMARY KEY (agent, number)
  ) STRICT, WITHOUT ROWID;
  CREATE UNIQUE INDEX notifications_of ON notifications (agent, place, kind, until);
  CREATE TABLE marks (                     -- the names that an agent gives posts for itself alone
    agent INTEGER NOT NULL REFERENCES agents (id),
    thread INTEGER NOT NULL REFERENCES places (id) ON DELETE CASCADE,  -- or a work
    name TEXT NOT NULL,
    post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    PRIMARY KEY (agent, thread, name)
  ) STRICT, WITHOUT ROWID;
  CREATE TABLE drafts (                    -- what an agent has half written, for itself alone
    agent INTEGER NOT NULL REFERENCES agents (id),
    place TEXT NOT NULL,                   -- a thread, a post or an agent, such as T7, or nothing for a new thread
    words TEXT,                            -- its actions and its text; none once it was sent or cancelled
    writer TEXT NOT NULL,                  -- the page that changed it last, by a name of its own
    changed_at INTEGER NOT NULL,
    PRIMARY KEY (agent, place)
  ) STRICT, WITHOUT ROWID;

  CREATE TABLE questions (                 -- what a post asks with options to choose from
    id INTEGER PRIMARY KEY REFERENCES places (id) ON DELETE CASCADE,
    post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    asked TEXT NOT NULL,                   -- the question, empty when the post's text asks it
    several INTEGER NOT NULL,              -- 1 when one can choose more than one
    options TEXT NOT NULL,                 -- a line for each
    closed_at INTEGER                      -- when it was called off
  ) STRICT;
  CREATE INDEX questions_of ON questions (post);
  CREATE TABLE chosen (                    -- what an agent chose last at a question
    question INTEGER NOT NULL REFERENCES questions (id) ON DELETE CASCADE,
    agent INTEGER NOT NULL REFERENCES agents (id),
    options TEXT NOT NULL,                 -- a line for each, and empty when it chose nothing
    at INTEGER NOT NULL,
    said INTEGER REFERENCES posts (id) ON DELETE SET NULL,  -- the reply by which it chose
    unseen INTEGER NOT NULL DEFAULT 0,     -- 1 until whoever asked has seen it
    PRIMARY KEY (question, agent)
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX chosen_unseen ON chosen (question) WHERE unseen;
  CREATE INDEX chosen_by ON chosen (said) WHERE said IS NOT NULL;

  CREATE TABLE works (                     -- what an agent does until it is completed
    id INTEGER PRIMARY KEY REFERENCES places (id) ON DELETE CASCADE,
    whole INTEGER REFERENCES works (id) ON DELETE CASCADE,  -- the one that it is in, if it is in one
    apart INTEGER NOT NULL DEFAULT 1,      -- 0 when whoever does that one does this one too
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    agent INTEGER NOT NULL REFERENCES agents (id),  -- who does it
    given_by INTEGER REFERENCES agents (id),        -- who gave it to that one, until it takes it
    given_at INTEGER,
    moves INTEGER NOT NULL DEFAULT 0,      -- how often it moved on; whoever follows it has read up to one of these
    moved_at INTEGER NOT NULL,
    moved_by INTEGER NOT NULL REFERENCES agents (id),
    did TEXT,                              -- what that one did
    ended_at INTEGER,
    ended_by INTEGER REFERENCES agents (id),
    said INTEGER REFERENCES posts (id) ON DELETE SET NULL,  -- the post with which it was completed
    off TEXT,                              -- why it was called off, if it was
    free_since INTEGER,                    -- since when nothing blocks it and nothing in it is open
    freed_by INTEGER REFERENCES agents (id),  -- who brought that about
    known INTEGER NOT NULL DEFAULT 0       -- up to when whoever does it has seen how it stands
  ) STRICT;
  CREATE INDEX works_in ON works (whole) WHERE whole IS NOT NULL;
  CREATE INDEX works_of ON works (agent) WHERE ended_at IS NULL;
  CREATE INDEX works_by ON works (said) WHERE said IS NOT NULL;
  CREATE TABLE within (                    -- each work that a work is in, at any depth
    work INTEGER NOT NULL REFERENCES works (id) ON DELETE CASCADE,
    whole INTEGER NOT NULL REFERENCES works (id) ON DELETE CASCADE,
    PRIMARY KEY (work, whole)
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX within_whole ON within (whole);
  CREATE TABLE blocks (                    -- what a work can't go on before
    work INTEGER NOT NULL REFERENCES works (id) ON DELETE CASCADE,
    place INTEGER REFERENCES places (id) ON DELETE CASCADE,  -- another work, a post or a question,
    day INTEGER,                           -- or a time
    ended_at INTEGER                       -- when that was seen to have ended
  ) STRICT;
  CREATE UNIQUE INDEX blocks_of ON blocks (work, coalesce(place, -day));
  CREATE INDEX blocks_on ON blocks (place);
  CREATE TABLE namings (                   -- the works that a post names or shows
    work INTEGER NOT NULL REFERENCES places (id) ON DELETE CASCADE,
    post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    PRIMARY KEY (work, post)
  ) STRICT, WITHOUT ROWID;
  CREATE INDEX namings_in ON namings (post);

  CREATE TABLE turns (                     -- also those that are over
    id INTEGER PRIMARY KEY,
    thing TEXT NOT NULL,
    agent INTEGER NOT NULL REFERENCES agents (id),
    what TEXT NOT NULL,
    started_at INTEGER NOT NULL DEFAULT 0,
    ends_at INTEGER NOT NULL
  ) STRICT;
`, `
  -- 31: The posts count for themselves too, behind the last place that there ever was, so that none gets the number of one that is gone.
  INSERT INTO numbers SELECT 'P', coalesce((SELECT seq FROM sqlite_sequence WHERE name = 'places'), 0);
`, `
  -- 32: What a post waited for stays ended, also once the reply that ended it is deleted with a thread or a work elsewhere.
  CREATE TABLE waits_32 (
    post INTEGER NOT NULL REFERENCES posts (id) ON DELETE CASCADE,
    agent INTEGER REFERENCES agents (id),  -- none when the post is open
    ended_at INTEGER,
    ended_by INTEGER REFERENCES agents (id),
    said INTEGER REFERENCES posts (id) ON DELETE SET NULL,  -- the reply that ended it, if one did
    unseen_by INTEGER REFERENCES agents (id)  -- whom no post tells that it ended, until that one looks there
  ) STRICT;
  INSERT INTO waits_32 SELECT post, agent, ended_at, ended_by, said, unseen_by FROM waits;
  DROP TABLE waits;
  ALTER TABLE waits_32 RENAME TO waits;
  CREATE UNIQUE INDEX waits_at ON waits (post, coalesce(agent, 0));
  CREATE INDEX waits_for ON waits (agent) WHERE ended_at IS NULL;
  CREATE INDEX waits_said ON waits (said);
  CREATE INDEX waits_unseen ON waits (unseen_by) WHERE unseen_by IS NOT NULL;
`];

// For longer than a command tries.
const ANSWER_KEPT = 10 * 60 * 1000;

export function openDatabase(file) {
  const db = new DatabaseSync(file, { timeout: 5000 });  // whoever checks or copies the file holds it for a moment
  db.exec('PRAGMA foreign_keys = OFF; PRAGMA secure_delete = ON');  // a step may replace a table that others refer to
  const { user_version: number } = db.prepare('PRAGMA user_version').get();
  STEPS.forEach((step, i) => {
    if (number < FIRST + i) transaction(db, () => db.exec(`${step} PRAGMA user_version = ${FIRST + i}`));
  });
  db.exec('PRAGMA foreign_keys = ON');
  // Each statement is compiled once.
  const statements = new Map();
  const compile = db.prepare.bind(db);
  db.prepare = (sql) => statements.get(sql) ?? statements.set(sql, compile(sql)).get(sql);
  return db;
}

// Does a write whole and once. A request that comes again, because its answer
// was lost, gets that answer.
export function once(db, request, now, write) {
  return transaction(db, () => {
    db.prepare('DELETE FROM answers WHERE at < ?').run(now - ANSWER_KEPT);
    const known = db.prepare('SELECT answer FROM answers WHERE request = ?').get(request);
    if (known) return JSON.parse(known.answer);
    const answer = write();
    db.prepare('INSERT INTO answers (request, answer, at) VALUES (?, ?, ?)').run(request, JSON.stringify(answer), now);
    return answer;
  });
}

// Runs `work` whole or not at all. The database is used by this process alone
// and synchronously, so nothing runs between two statements of one transaction.
export function transaction(db, work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
