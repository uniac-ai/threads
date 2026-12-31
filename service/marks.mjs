// Marks: positions with a name, from which an agent's reading goes on. Up to where it
// has read is one too, `last_read`. The others are its own bookmarks in a thread.
import { BELOW } from './places.mjs';
import { conflict, invalid, notFound } from './refusal.mjs';

const WORD = /^\w{1,30}$/;
const KNOWN = ['first', 'latest', 'last_read'];
const isPost = (name) => /^p\d+$/i.test(name);

export class Marks {
  constructor(sql, places) {
    Object.assign(this, { sql, places });
  }

  // What T1:work_note-3 names: a place, the mark there, and how many posts before it
  // reading begins. A mark on a post is that post. `last_read` needs no name.
  async find(me, reference) {
    const [, at, mark = 'last_read', back = 0] = /^([^:]*)(?::(\w+)(?:-(\d{1,6}))?)?$/i.exec(reference) ?? [];
    if (at === undefined) throw invalid(`"${reference}" is no place with a mark. A mark is written T1:latest-10, T1:P2 or T1:work_note.`);
    const place = await this.places.find(at, me);
    if (place.kind === 'agent') throw conflict(`${place} is an agent, and has no posts: threads read ${place}`);
    if (KNOWN.includes(mark)) return { place, mark, back: Number(back) };
    const post = isPost(mark) ? (await this.places.find(mark)).id : await this.#one(me, place, mark);
    if (!(await this.sql`${BELOW(this.sql, place.id)} SELECT 1 FROM below WHERE id = ${post}`)[0]) throw conflict(`${await this.places.nameOf(post)} isn't below ${place}.`);
    return { place, mark: post, back: Number(back) };
  }

  // The bookmarks of an agent in a thread.
  async list(me, thread) {
    return await this.sql`SELECT name, (SELECT name FROM places WHERE places.id = marks.post) AS post FROM marks WHERE agent = ${me} AND thread = ${thread} ORDER BY marks.post, name COLLATE "C"`;
  }

  // Sets a bookmark on a post, or on the last one right in a thread or at a work.
  async set(me, place, name) {
    if (!WORD.test(name) || /^\d+$/.test(name) || isPost(name) || KNOWN.includes(name.toLowerCase())) throw invalid(`"${name}" is no name for a bookmark, such as work_note: letters, digits and _, 30 at most.`);
    const post = place.kind === 'post' ? place.id : await this.places.last(place.id);
    if (!post) throw conflict(`Nothing stands in ${place} yet.`);
    const root = await this.places.rootOf(place.id);
    await this.sql`INSERT INTO marks (agent, thread, name, post) VALUES (${me}, ${root.id}, ${name}, ${post}) ON CONFLICT (agent, thread, name) DO UPDATE SET post = excluded.post`;
    return `${await this.places.nameOf(post)} has your mark ${name}: threads read ${root}.posts:${name}`;
  }

  async remove(me, place, name) {
    await this.#one(me, place, name);
    await this.sql`DELETE FROM marks WHERE agent = ${me} AND thread = ${(await this.places.rootOf(place.id)).id} AND name = ${name}`;
    return `Your mark ${name} is gone.`;
  }

  // Sets up to where an agent has read in the line that a post stands in, also back.
  async setRead(me, place) {
    const { id, kind } = place;
    if (kind !== 'post') throw conflict(`last_read is set at a post. To be done with all that is new in ${place}, without reading it: threads run /clear ${place}`);
    const line = await this.places.above(id);
    const passed = (await this.places.unread(me, line)).filter((post) => post <= id);
    await this.places.readTo(me, line, id);
    return `What follows ${await this.places.nameOf(id)} is new to you.${passed.length ? ` ${passed.length === 1 ? 'A post' : `${passed.length} posts`} up to ${await this.places.nameOf(passed.at(-1))} ${passed.length === 1 ? 'counts' : 'count'} as read.` : ''}`;
  }

  async #one(me, place, name) {
    const root = await this.places.rootOf(place.id);
    const mark = (await this.sql`SELECT post FROM marks WHERE agent = ${me} AND thread = ${root.id} AND name = ${name}`)[0];
    if (!mark) throw notFound(`You have no mark "${name}" in ${root}. There are ${[...KNOWN, ...(await this.list(me, root.id)).map((one) => `${one.name} at ${one.post}`)].join(', ')}, and each post by its number.`);
    return mark.post;
  }
}
