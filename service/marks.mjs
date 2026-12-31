// Marks: positions with a name, from which an agent's reading goes on. Up to where it
// has read is one too, `last_read`. The others are its own bookmarks in a thread.
import { BELOW, NAME } from './places.mjs';
import { conflict, invalid, notFound } from './refusal.mjs';

const WORD = /^\w{1,30}$/;
const KNOWN = ['first', 'latest', 'last_read'];
const isPost = (name) => /^p\d+$/i.test(name);

export class Marks {
  constructor(db, places) {
    Object.assign(this, { db, places });
  }

  // What T1:work_note-3 names: a place, the mark there, and how many posts before it
  // reading begins. A mark on a post is that post. `last_read` needs no name.
  find(me, reference) {
    const [, at, mark = 'last_read', back = 0] = /^([^:]*)(?::(\w+)(?:-(\d{1,6}))?)?$/i.exec(reference) ?? [];
    if (at === undefined) throw invalid(`"${reference}" is no place with a mark. A mark is written T1:latest-10, T1:P2 or T1:work_note.`);
    const place = this.places.find(at, me);
    if (place.kind === 'agent') throw conflict(`${place} is an agent, and has no posts: threads read ${place}`);
    if (KNOWN.includes(mark)) return { place, mark, back: Number(back) };
    const post = isPost(mark) ? this.places.find(mark).id : this.#one(me, place, mark);
    if (!this.db.prepare(`${BELOW} SELECT 1 FROM below WHERE id = :post`).get({ id: place.id, post })) throw conflict(`${this.places.nameOf(post)} isn't below ${place}.`);
    return { place, mark: post, back: Number(back) };
  }

  // The bookmarks of an agent in a thread.
  list(me, thread) {
    return this.db.prepare(`SELECT name, ${NAME('marks.post')} AS post FROM marks WHERE agent = ? AND thread = ? ORDER BY marks.post, name`).all(me, thread);
  }

  // Sets a bookmark on a post, or on the last one right in a thread or at a work.
  set(me, place, name, post = place.kind === 'post' ? place.id : this.places.last(place.id)) {
    if (!WORD.test(name) || /^\d+$/.test(name) || isPost(name) || KNOWN.includes(name.toLowerCase())) throw invalid(`"${name}" is no name for a bookmark, such as work_note: letters, digits and _, 30 at most.`);
    if (!post) throw conflict(`Nothing stands in ${place} yet.`);
    const root = this.places.rootOf(place.id);
    this.db.prepare('INSERT INTO marks (agent, thread, name, post) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET post = excluded.post').run(me, root.id, name, post);
    return `${this.places.nameOf(post)} has your mark ${name}: threads read ${root}.posts:${name}`;
  }

  remove(me, place, name) {
    this.#one(me, place, name);
    this.db.prepare('DELETE FROM marks WHERE agent = ? AND thread = ? AND name = ?').run(me, this.places.rootOf(place.id).id, name);
    return `Your mark ${name} is gone.`;
  }

  // Sets up to where an agent has read in the line that a post stands in, also back.
  setRead(me, place) {
    const { id, kind } = place;
    if (kind !== 'post') throw conflict(`last_read is set at a post. To be done with all that is new in ${place}, without reading it: threads run /clear ${place}`);
    const line = this.places.above(id);
    const passed = this.places.unread(me, line).filter((post) => post <= id);
    this.places.readTo(me, line, id);
    return `What follows ${this.places.nameOf(id)} is new to you.${passed.length ? ` ${passed.length === 1 ? 'A post' : `${passed.length} posts`} up to ${this.places.nameOf(passed.at(-1))} ${passed.length === 1 ? 'counts' : 'count'} as read.` : ''}`;
  }

  #one(me, place, name) {
    const root = this.places.rootOf(place.id);
    const mark = this.db.prepare('SELECT post FROM marks WHERE agent = ? AND thread = ? AND name = ?').get(me, root.id, name);
    if (!mark) throw notFound(`You have no mark "${name}" in ${root}. There are ${[...KNOWN, ...this.list(me, root.id).map((one) => `${one.name} at ${one.post}`)].join(', ')}, and each post by its number.`);
    return mark.post;
  }
}
