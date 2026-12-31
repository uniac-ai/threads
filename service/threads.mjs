// Threads: a title, a description with its earlier ones, references and an end.
import { BELOW } from './places.mjs';
import { conflict } from './refusal.mjs';
import * as words from './words.mjs';

// The first of many, and how many more there are.
export const first = (all, most = 10) => [...all.slice(0, most), ...(all.length > most ? [`and ${all.length - most} more`] : [])].join(', ');

export class Threads {
  constructor(db, clock, agents, places, posts) {
    Object.assign(this, { db, clock, agents, places, posts });
  }

  // Opens a thread. An agent named for it is a member from the moment that it opens. To
  // everybody it is announced: each of its descriptions is new to every agent.
  open(me, { to = [], title, description, references }) {
    const id = this.places.make('T', me);
    this.db.prepare('INSERT INTO threads (id, title, refs, announced) VALUES (?, ?, ?, ?)').run(id, words.title(title), words.references(references).join(' '), Number(to.includes('everybody')));
    const post = this.#describe(me, id, description);
    for (const agent of this.posts.named(post)) this.posts.wait(post, agent);
    return { id, post, added: this.places.add(me, id, to.filter((one) => one !== 'everybody'), this.#openedAt(id)) };
  }

  // Renews what a newcomer needs, over the one that this agent has read.
  describe(me, id, { title, description }) {
    const earlier = this.#descriptions(id);
    if (this.places.unread(me, id).includes(earlier.at(-1))) throw conflict(`Nothing was done, since the description that ${this.places.nameOf(id)} has now is new to you.`, { place: this.places.nameOf(id) });
    const kept = title ?? this.db.prepare('SELECT title FROM threads WHERE id = ?').get(id).title;
    const name = words.title(kept, title === undefined ? `${this.places.nameOf(id)}'s title, which the first line behind /describe replaces,` : undefined);
    const post = this.#describe(me, id, description);
    this.posts.waitInstead(post, earlier.at(-1));
    for (const one of earlier) this.posts.changed(one);
    this.db.prepare('UPDATE threads SET title = ? WHERE id = ?').run(name, id);
    return post;
  }

  // Closes a thread, once nothing in it is open or waits for anybody, or with `all` that
  // too. Whoever asked there or was asked is told, also outside the thread. Gives what ended so.
  close(me, id, outcome, all) {
    const post = this.posts.write(me, id, words.text(outcome, 'The outcome'));
    const ended = this.posts.endBelow(me, { id, name: this.places.nameOf(id) }, post, all, `threads write ${this.places.nameOf(id)} "/close --all <outcome>"`);
    this.db.prepare('UPDATE threads SET outcome = ? WHERE id = ?').run(post, id);
    for (const agent of this.posts.named(post)) this.posts.notify(post, agent, false);
    return { post, ended };
  }

  // Takes out what a thread says of itself: its title, its references and its descriptions.
  remove(me, id, why) {
    const descriptions = this.#descriptions(id);
    for (const post of descriptions) this.posts.remove(me, post, why);
    this.db.prepare("UPDATE threads SET title = 'Removed', refs = '' WHERE id = ?").run(id);
    const { maker } = this.db.prepare('SELECT maker FROM places WHERE id = ?').get(id);
    return `The title, the references and each description of ${this.places.nameOf(id)}, which A${maker} opened, are gone for good.`;
  }

  // Says in each open thread an agent has written in that another session speaks for it.
  // What that one hasn't read there stays unread.
  carriedOn(agent) {
    for (const { id } of this.db.prepare('SELECT id FROM threads WHERE outcome IS NULL AND id IN (SELECT under FROM posts JOIN places USING (id) WHERE maker = :agent) AND id IN (SELECT place FROM standings WHERE agent = :agent AND member)').all({ agent })) {
      this.posts.insert(agent, id, 'Another session carries this agent on from here. It knows only what is written.');
    }
  }

  // The threads that have all these references and words, and this member. Those with all the
  // words in their title stand first, and among both the one last written in.
  ids({ references = [], text = '', closed = false, member = null } = {}) {
    const all = text.split(/\s+/).filter(Boolean);
    const below = BELOW.replaceAll(':id', 't.id');
    const has = [...references.map((reference) => ["' ' || refs || ' '", ` ${reference} `]), ...all.map((word) => [`title || ' ' || (${below} SELECT group_concat(text, ' ') FROM below JOIN posts USING (id))`, word])];
    return this.db.prepare(`SELECT id FROM threads t WHERE (outcome IS NULL OR ?) AND (? IS NULL OR id IN (SELECT place FROM standings WHERE agent = ? AND member)) ${has.map(([where]) => `AND instr(lower(${where}), lower(?))`).join(' ')}
      ORDER BY (${['TRUE', ...all.map(() => 'instr(lower(title), lower(?))')].join(' AND ')}) DESC, (${below} SELECT max(id) FROM below) DESC`)
      .all(closed ? 1 : 0, member, member, ...has.map(([, value]) => value), ...all).map(({ id }) => id);
  }

  // The same as others see them: at most 50, or all of a member's, and how many there are.
  find(query) {
    const ids = this.ids(query);
    return { threads: ids.slice(0, query.member ? undefined : 50).map((id) => this.one(id)), found: ids.length };
  }

  // The post that says how a thread stands: its outcome, or else the description that holds, unless that was taken out.
  says = (id) => this.db.prepare('SELECT outcome FROM threads WHERE id = ?').get(id).outcome ?? this.#descriptions(id).at(-1);

  one(id) {
    return this.head(this.db.prepare('SELECT * FROM threads WHERE id = ?').get(id));
  }

  // A thread as others see it, without what is said in it.
  head({ id, title, refs, outcome }) {
    const end = outcome && this.posts.one(outcome);
    return { title, ...this.places.history(id), closed_at: end && end.at, ...(end && { outcome: words.beginning(end.text) }), references: refs.split(' ').filter(Boolean) };
  }

  removeClosedBefore(time) {
    this.places.delete(this.db.prepare('SELECT t.id FROM threads t JOIN places o ON o.id = t.outcome WHERE o.made_at < ?').all(time).map(({ id }) => id));
  }

  #describe(me, id, text) {
    const post = this.posts.write(me, id, words.description(text));
    this.db.prepare('INSERT INTO descriptions (thread, post) VALUES (?, ?)').run(id, post);
    return post;
  }

  #openedAt = (id) => this.db.prepare('SELECT made_at FROM places WHERE id = ?').get(id).made_at;

  #descriptions(id) {
    return this.db.prepare('SELECT post FROM descriptions WHERE thread = ? ORDER BY post').all(id).map(({ post }) => post);
  }
}
