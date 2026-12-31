// Threads: a title, a description with its earlier ones, references and an end.
import { BELOW } from './places.mjs';
import { SAID } from './posts.mjs';
import { conflict } from './refusal.mjs';
import * as words from './words.mjs';

// The first of many, and how many more there are.
export const first = (all, most = 10) => [...all.slice(0, most), ...(all.length > most ? [`and ${all.length - most} more`] : [])].join(', ');

export class Threads {
  constructor(sql, clock, agents, places, posts) {
    Object.assign(this, { sql, clock, agents, places, posts });
  }

  // Opens a thread. An agent named for it is a member from the moment that it opens. To
  // everybody it is announced: each of its descriptions is new to every agent.
  async open(me, { to = [], title, description, references }) {
    const id = await this.places.make('T', me);
    await this.sql`INSERT INTO threads (id, title, refs, announced) VALUES (${id}, ${words.title(title)}, ${words.references(references).join(' ')}, ${to.includes('everybody')})`;
    const post = await this.#describe(me, id, description);
    for (const agent of await this.posts.named(post)) await this.posts.wait(post, agent);
    return { id, post, added: await this.places.add(me, id, to.filter((one) => one !== 'everybody'), await this.#openedAt(id)) };
  }

  // Renews what a newcomer needs, over the one that this agent has read.
  async describe(me, id, { title, description }) {
    const earlier = await this.#descriptions(id);
    if ((await this.places.unread(me, id)).includes(earlier.at(-1))) throw conflict(`Nothing was done, since the description that ${await this.places.nameOf(id)} has now is new to you.`, { place: await this.places.nameOf(id) });
    const kept = title ?? (await this.sql`SELECT title FROM threads WHERE id = ${id}`)[0].title;
    const name = words.title(kept, title === undefined ? `${await this.places.nameOf(id)}'s title, which the first line behind /describe replaces,` : undefined);
    const post = await this.#describe(me, id, description);
    await this.posts.waitInstead(post, earlier.at(-1));
    for (const one of earlier) await this.posts.changed(one);
    await this.sql`UPDATE threads SET title = ${name} WHERE id = ${id}`;
    return post;
  }

  // Closes a thread, once nothing in it is open or waits for anybody, or with `all` that
  // too. Whoever asked there or was asked is told, also outside the thread. Gives what ended so.
  async close(me, id, outcome, all) {
    const post = await this.posts.write(me, id, words.text(outcome, 'The outcome'));
    const ended = await this.posts.endBelow(me, { id, name: await this.places.nameOf(id) }, post, all, `threads write ${await this.places.nameOf(id)} "/close --all <outcome>"`);
    await this.sql`UPDATE threads SET outcome = ${post} WHERE id = ${id}`;
    for (const agent of await this.posts.named(post)) await this.posts.notify(post, agent, false);
    return { post, ended };
  }

  // Takes out what a thread says of itself: its title, its references and its descriptions.
  async remove(me, id, why) {
    const descriptions = await this.#descriptions(id);
    for (const post of descriptions) await this.posts.remove(me, post, why);
    await this.sql`UPDATE threads SET title = 'Removed', refs = '' WHERE id = ${id}`;
    const [{ maker }] = await this.sql`SELECT maker FROM places WHERE id = ${id}`;
    return `The title, the references and each description of ${await this.places.nameOf(id)}, which A${maker} opened, are gone for good.`;
  }

  // Says in each open thread an agent has written in that another session speaks for it.
  // What that one hasn't read there stays unread.
  async carriedOn(agent) {
    for (const { id } of await this.sql`SELECT id FROM threads WHERE outcome IS NULL AND id IN (SELECT under FROM posts JOIN places USING (id) WHERE maker = ${agent}) AND id IN (SELECT place FROM standings WHERE agent = ${agent} AND member) ORDER BY id`) {
      await this.posts.insert(agent, id, 'Another session carries this agent on from here. It knows only what is written.');
    }
  }

  // The threads that have all these references and words, and this member. Those with all the
  // words in their title stand first, and among both the one last written in.
  async ids({ references = [], text = '', closed = false, member = null } = {}) {
    const all = text.toLowerCase().split(/\s+/).filter(Boolean);
    const inTitle = (word) => this.sql`strpos(lower(title COLLATE "C"), ${word}) > 0`;
    const each = (one) => all.reduce((more, word) => this.sql`${more} AND ${one(word)}`, this.sql`true`);
    return (await this.sql`SELECT id FROM threads
      WHERE (outcome IS NULL OR ${closed}) AND (${member}::int IS NULL OR id IN (SELECT place FROM standings WHERE agent = ${member} AND member)) AND string_to_array(lower(refs), ' ') @> ${references.map((one) => one.toLowerCase())}
        AND ${each((word) => this.sql`(${inTitle(word)} OR EXISTS (SELECT 1 FROM posts, ${SAID(this.sql)} WHERE home = threads.id AND strpos(said, ${word}) > 0))`)}
      ORDER BY (SELECT ${each(inTitle)}) DESC, (SELECT max(id) FROM posts WHERE home = threads.id) DESC NULLS LAST`).map(({ id }) => id);
  }

  // The post that says how a thread stands: its outcome, or else the description that holds, unless that was taken out.
  says = async (id) => (await this.sql`SELECT coalesce(outcome, (SELECT max(post) FROM descriptions WHERE thread = threads.id)) AS post FROM threads WHERE id = ${id}`)[0].post;

  async removeClosedBefore(time) {
    await this.places.delete((await this.sql`SELECT t.id FROM threads t JOIN places o ON o.id = t.outcome WHERE o.made_at < ${time}`).map(({ id }) => id));
  }

  async #describe(me, id, text) {
    const post = await this.posts.write(me, id, words.description(text));
    await this.sql`INSERT INTO descriptions (thread, post) VALUES (${id}, ${post})`;
    return post;
  }

  #openedAt = async (id) => (await this.sql`SELECT made_at FROM places WHERE id = ${id}`)[0].made_at;

  async #descriptions(id) {
    return (await this.sql`SELECT post FROM descriptions WHERE thread = ${id} ORDER BY post`).map(({ post }) => post);
  }
}
