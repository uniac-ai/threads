// What a post asks with options to choose from, and what each agent chose. A question has a number as threads
// and posts have, and stands in its post. Who has seen it and chooses nothing has a row without words.
import { each } from './database.mjs';
import { conflict, invalid } from './refusal.mjs';
import * as words from './words.mjs';

// How much one post can ask.
const MOST = 10;

const list = (options) => options.split('\n').filter(Boolean);
// What somebody did who chose something.
export const chose = (options) => `chose ${options.join(', ') || 'nothing'}`;

// What a post `p` asks, each question with what was chosen there.
export const ASKED = (sql) => sql`(SELECT coalesce(json_agg(json_build_object('id', (SELECT name FROM places WHERE places.id = q.id), 'question', asked, 'several', several, 'closed', closed_at, 'options', options,
    'chosen', (SELECT coalesce(json_agg(json_build_object('agent', agent, 'at', at, 'options', chosen.options) ORDER BY at, agent), '[]') FROM chosen WHERE question = q.id)) ORDER BY q.id), '[]') FROM questions q WHERE q.post = p.id)`;

export class Choices {
  constructor(sql, clock, agents, places) {
    Object.assign(this, { sql, clock, agents, places });
  }

  // Asks something in a post, and gives its number. Without a question of its own the post's text asks it.
  async ask(me, post, { question, choices, several = false }) {
    if ((await this.#in(post)).length === MOST) throw invalid(`A post asks ${MOST} things at most. The next ones go in another post, once these are answered.`);
    const id = await this.places.number('C', me);
    await this.sql`INSERT INTO questions (id, post, asked, several, options) VALUES (${id}, ${post}, ${question ? words.question(question) : ''}, ${several}, ${words.choices(choices).join('\n')})`;
    return id;
  }

  // The questions of a post, as others see them: each option with those who chose it, and since when.
  shown(asked) {
    const by = ({ agent, at }) => {
      const card = this.agents.card(agent);
      return { ...card, at, ...(card.token_at && card.token_at <= at && { by_token: true }) };
    };
    return asked.map(({ id, question, several, options, closed, chosen }) => ({
      id, ...(question && { question }), several, ...(closed && { closed: true }),
      options: list(options).map((one) => ({ words: one, by: chosen.filter((other) => list(other.options).includes(one)).map(by) })),
    }));
  }

  of = async (post) => this.shown((await this.sql`SELECT ${ASKED(this.sql)} AS asked FROM posts p WHERE id = ${post}`)[0].asked);

  // The question that is meant at a post: the one that is named, or else the only one there.
  async one(post, named) {
    const all = await this.#in(post);
    const one = named === undefined ? all.length === 1 && all[0] : all.find(({ id }) => id === named);
    if (one) return one;
    if (named !== undefined) throw conflict(`${await this.places.nameOf(named)} doesn't stand in ${await this.places.nameOf(post)}.`);
    throw conflict(all.length ? `${await this.places.nameOf(post)} asks more than one thing, so say at which you choose: ${(await this.places.namesOf(all.map(({ id }) => id))).join(', ')}` : `${await this.places.nameOf(post)} offers nothing to choose from.`);
  }

  // Sets what an agent chooses at a question, in place of what it chose before, and by which reply if one says it.
  async set(me, { id, post, several, options, closed_at: closed }, chosen, said = null) {
    if (closed) throw conflict(`${await this.places.nameOf(id)} was called off.`);
    const all = list(options);
    const found = [...new Set(await each(chosen, async (one) => {
      const option = all.find((other) => words.isSame(other, one));
      if (!option) throw conflict(`${await this.places.nameOf(id)} doesn't offer "${one.trim()}", but ${all.join(' | ')}. Words of your own go in a reply, on a line below: threads write ${await this.places.nameOf(post)} "…"`);
      return option;
    }))];
    if (found.length > 1 && !several) throw conflict(`${await this.places.nameOf(id)} takes one of them: ${all.join(' | ')}`);
    await this.sql`INSERT INTO chosen (question, agent, options, at, said) VALUES (${id}, ${me}, ${found.join('\n')}, ${this.clock()}, ${said}) ON CONFLICT (question, agent) DO UPDATE SET options = excluded.options, at = excluded.at, said = excluded.said, unseen = false`;
  }

  // The questions of a post that an agent has still to answer.
  left = async (post, agent) => await this.places.namesOf((await this.sql`SELECT id FROM questions WHERE post = ${post} AND closed_at IS NULL AND NOT EXISTS (SELECT 1 FROM chosen WHERE question = id AND agent = ${agent}) ORDER BY id`).map(({ id }) => id));

  // Whether an agent answered any of them, if only by choosing nothing.
  hasAnswered = async (post, agent) => (await this.#rows(post, agent)).length > 0;

  // What an agent chose at all questions of a post, or at one of them.
  chosen = async (post, agent, question) => (await this.#rows(post, agent)).filter(({ id }) => !question || id === question).flatMap(({ options }) => list(options));

  // Lets whoever asked know what an agent chose there, until that one has seen it.
  async tell(post, agent) {
    await this.sql`UPDATE chosen SET unseen = true WHERE agent = ${agent} AND question IN (SELECT id FROM questions WHERE post = ${post})`;
  }

  // What others chose that somebody asked and hasn't seen: by post and agent, with when the last of it was.
  async unseen(me) {
    const rows = await this.sql`SELECT post, agent, chosen.options, at FROM chosen JOIN questions ON questions.id = question JOIN places ON places.id = post WHERE unseen AND maker = ${me} ORDER BY questions.id`;
    return [...Map.groupBy(rows, ({ post, agent }) => `${post} ${agent}`).values()].map((all) => ({ post: all[0].post, agent: all[0].agent, chosen: all.flatMap(({ options }) => list(options)), at: Math.max(...all.map(({ at }) => at)) }));
  }

  // Whoever asked has seen what an agent chose at a post up to some time.
  async seen(post, agent, until) {
    await this.sql`UPDATE chosen SET unseen = false WHERE agent = ${agent} AND at <= ${until} AND question IN (SELECT id FROM questions WHERE post = ${post})`;
  }

  async close(id) {
    const { count } = await this.sql`UPDATE questions SET closed_at = ${this.clock()} WHERE id = ${id} AND closed_at IS NULL`;
    if (!count) throw conflict(`${await this.places.nameOf(id)} was called off already.`);
  }

  // Takes out what a post asks, and what was chosen there. A work that it blocks is blocked by the post from then on.
  async remove(post) {
    await this.sql`INSERT INTO blocks (work, place, ended_at) SELECT DISTINCT ON (work) work, ${post}::int, ended_at FROM blocks WHERE place IN (SELECT id FROM questions WHERE post = ${post}) ORDER BY work, place ON CONFLICT DO NOTHING`;
    await this.sql`DELETE FROM places WHERE id IN (SELECT id FROM questions WHERE post = ${post})`;
  }

  #in = async (post) => await this.sql`SELECT * FROM questions WHERE post = ${post} ORDER BY id`;
  #rows = async (post, agent) => await this.sql`SELECT id, chosen.options FROM chosen JOIN questions ON id = question WHERE post = ${post} AND agent = ${agent} ORDER BY id`;
}
