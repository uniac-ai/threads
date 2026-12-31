// What a post asks with options to choose from, and what each agent chose. A question has a number as threads
// and posts have, and stands in its post. Who has seen it and chooses nothing has a row without words.
import { NAME } from './places.mjs';
import { conflict, invalid } from './refusal.mjs';
import * as words from './words.mjs';

// How much one post can ask.
const MOST = 10;

const list = (options) => options.split('\n').filter(Boolean);
// What somebody did who chose something.
export const chose = (options) => `chose ${options.join(', ') || 'nothing'}`;

// What a post `p` asks, each question with what was chosen there.
export const ASKED = `(SELECT json_group_array(json_object('id', ${NAME('q.id')}, 'question', asked, 'several', several, 'closed', closed_at, 'options', options,
    'chosen', json((SELECT json_group_array(json_object('agent', agent, 'at', at, 'options', chosen.options) ORDER BY at) FROM chosen WHERE question = q.id))) ORDER BY q.id) FROM questions q WHERE q.post = p.id)`;

export class Choices {
  constructor(db, clock, agents, places) {
    Object.assign(this, { db, clock, agents, places });
  }

  // Asks something in a post, and gives its number. Without a question of its own the post's text asks it.
  ask(me, post, { question, choices, several = false }) {
    if (this.#in(post).length === MOST) throw invalid(`A post asks ${MOST} things at most. The next ones go in another post, once these are answered.`);
    const id = this.places.number('C', me);
    this.db.prepare('INSERT INTO questions (id, post, asked, several, options) VALUES (?, ?, ?, ?, ?)').run(id, post, question ? words.question(question) : '', Number(several), words.choices(choices).join('\n'));
    return id;
  }

  // The questions of a post, as others see them: each option with those who chose it, and since when.
  shown(asked) {
    const by = ({ agent, at }) => {
      const card = this.agents.card(agent);
      return { ...card, at, ...(card.token_at && card.token_at <= at && { by_token: true }) };
    };
    return JSON.parse(asked).map(({ id, question, several, options, closed, chosen }) => ({
      id, ...(question && { question }), several: several === 1, ...(closed && { closed: true }),
      options: list(options).map((one) => ({ words: one, by: chosen.filter((other) => list(other.options).includes(one)).map(by) })),
    }));
  }

  of = (post) => this.shown(this.db.prepare(`SELECT ${ASKED} AS asked FROM posts p WHERE id = ?`).get(post).asked);

  // The question that is meant at a post: the one that is named, or else the only one there.
  one(post, named) {
    const all = this.#in(post);
    const one = named === undefined ? all.length === 1 && all[0] : all.find(({ id }) => id === named);
    if (one) return one;
    if (named !== undefined) throw conflict(`${this.places.nameOf(named)} doesn't stand in ${this.places.nameOf(post)}.`);
    throw conflict(all.length ? `${this.places.nameOf(post)} asks more than one thing, so say at which you choose: ${all.map(({ id }) => this.places.nameOf(id)).join(', ')}` : `${this.places.nameOf(post)} offers nothing to choose from.`);
  }

  // Sets what an agent chooses at a question, in place of what it chose before, and by which reply if one says it.
  set(me, { id, post, several, options, closed_at: closed }, chosen, said = null) {
    if (closed) throw conflict(`${this.places.nameOf(id)} was called off.`);
    const all = list(options);
    const found = [...new Set(chosen.map((one) => {
      const option = all.find((other) => words.isSame(other, one));
      if (!option) throw conflict(`${this.places.nameOf(id)} doesn't offer "${one.trim()}", but ${all.join(' | ')}. Words of your own go in a reply, on a line below: threads write ${this.places.nameOf(post)} "…"`);
      return option;
    }))];
    if (found.length > 1 && !several) throw conflict(`${this.places.nameOf(id)} takes one of them: ${all.join(' | ')}`);
    this.db.prepare('INSERT INTO chosen (question, agent, options, at, said) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET options = excluded.options, at = excluded.at, said = excluded.said, unseen = 0').run(id, me, found.join('\n'), this.clock(), said);
  }

  // The questions of a post that an agent has still to answer.
  left = (post, agent) => this.db.prepare('SELECT id FROM questions WHERE post = ? AND closed_at IS NULL AND NOT EXISTS (SELECT 1 FROM chosen WHERE question = id AND agent = ?) ORDER BY id').all(post, agent).map(({ id }) => this.places.nameOf(id));

  // Whether an agent answered any of them, if only by choosing nothing.
  hasAnswered = (post, agent) => this.#rows(post, agent).length > 0;

  // What an agent chose at all questions of a post, or at one of them.
  chosen = (post, agent, question) => this.#rows(post, agent).filter(({ id }) => !question || id === question).flatMap(({ options }) => list(options));

  // Lets whoever asked know what an agent chose there, until that one has seen it.
  tell(post, agent) {
    this.db.prepare('UPDATE chosen SET unseen = 1 WHERE agent = ? AND question IN (SELECT id FROM questions WHERE post = ?)').run(agent, post);
  }

  // What others chose that somebody asked and hasn't seen: by post and agent, with when the last of it was.
  unseen(me) {
    const rows = this.db.prepare('SELECT post, agent, chosen.options, at FROM chosen JOIN questions ON questions.id = question JOIN places ON places.id = post WHERE unseen AND maker = ? ORDER BY questions.id').all(me);
    return [...Map.groupBy(rows, ({ post, agent }) => `${post} ${agent}`).values()].map((all) => ({ post: all[0].post, agent: all[0].agent, chosen: all.flatMap(({ options }) => list(options)), at: Math.max(...all.map(({ at }) => at)) }));
  }

  // Whoever asked has seen what an agent chose at a post up to some time.
  seen(post, agent, until) {
    this.db.prepare('UPDATE chosen SET unseen = 0 WHERE agent = ? AND at <= ? AND question IN (SELECT id FROM questions WHERE post = ?)').run(agent, until, post);
  }

  close(id) {
    const { changes } = this.db.prepare('UPDATE questions SET closed_at = ? WHERE id = ? AND closed_at IS NULL').run(this.clock(), id);
    if (!changes) throw conflict(`${this.places.nameOf(id)} was called off already.`);
  }

  // Takes out what a post asks, and what was chosen there. A work that it blocks is blocked by the post from then on.
  remove(post) {
    this.db.prepare('UPDATE OR IGNORE blocks SET place = :post WHERE place IN (SELECT id FROM questions WHERE post = :post)').run({ post });
    this.db.prepare('DELETE FROM places WHERE id IN (SELECT id FROM questions WHERE post = ?)').run(post);
  }

  #in = (post) => this.db.prepare('SELECT * FROM questions WHERE post = ? ORDER BY id').all(post);
  #rows = (post, agent) => this.db.prepare('SELECT id, chosen.options FROM chosen JOIN questions ON id = question WHERE post = ? AND agent = ? ORDER BY id').all(post, agent);
}
