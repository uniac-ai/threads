// Posts: a text under a thread, a work or another post, whom it is told to, what it waits
// for, and what others put beside it.
import { BLOCKS, COMPLETES } from './blocks.mjs';
import { ASKED } from './choices.mjs';
import { opening } from './line.mjs';
import { BELOW, MEMBERS, NAME } from './places.mjs';
import { conflict } from './refusal.mjs';
import { first } from './threads.mjs';
import * as words from './words.mjs';

// What an agent can put at a post.
export const REACTIONS = ['looking', 'agree', 'thanks'];

// A post `p` in short: the name of the place where it stands, its role there and what it waits for.
const BRIEF = `p.id, w.kind || w.number AS name, p.text, w.maker, w.made_at, ${NAME('p.under')} AS place,
    (SELECT json_group_array(json_object('agent', agent, 'ended_at', ended_at, 'ended_by', ended_by, 'said', ${NAME('said')})) FROM waits WHERE post = p.id) AS waits,
    CASE WHEN p.id = (SELECT max(post) FROM descriptions WHERE thread = p.under) THEN 'description' WHEN EXISTS (SELECT 1 FROM descriptions WHERE post = p.id) THEN 'earlier'
      WHEN p.id = (SELECT outcome FROM threads WHERE id = p.under) OR EXISTS (SELECT 1 FROM waits WHERE said = p.id AND agent IS NOT ended_by) THEN 'outcome' WHEN EXISTS (SELECT 1 FROM waits WHERE said = p.id) THEN 'ack' END AS role`;
// And whole: which posts it acks or closes unless that is the one above it alone, what it asks, what it chose above, what was completed with it, what waits for it, and the reactions to it.
const WHOLE = `${BRIEF}, (SELECT json_group_array(name) FROM (SELECT DISTINCT post, ${NAME('post')} AS name FROM waits WHERE said = p.id) HAVING max(post IS NOT p.under)) AS ends,
    ${ASKED} AS asks, (SELECT json_group_array(json_object('id', ${NAME('question')}, 'words', options) ORDER BY question) FROM chosen WHERE said = p.id) AS chose, ${COMPLETES} AS completed, ${BLOCKS} AS blocks,
    (SELECT json_group_array(json_object('agent', agent, 'word', word)) FROM reactions WHERE post = p.id) AS reactions`;

// What stands in place of a text that was taken out begins so. Those words are no longer the writer's.
const REMOVED = /^Removed by A\d+: /;
export const isRemoved = (text) => REMOVED.test(text);

export class Posts {
  constructor(db, clock, agents, places, choices, works) {
    Object.assign(this, { db, clock, agents, places, choices, works });
  }

  // Writes under a place. Whom it names with an @ is a member of it then, and whoever subscribed is told of it.
  write(me, under, text) {
    this.places.mustBeOpen(under);
    const id = this.insert(me, under, text);
    for (const agent of this.namedIn(text, me)) this.places.stand(id, agent, { member: 1 });
    for (const agent of this.places.subscribers(me, under)) this.notify(id, agent, false);
    return id;
  }

  insert(me, under, text) {
    const id = this.places.make('P', me);
    this.db.prepare('INSERT INTO posts (id, under, text, changed_at) VALUES (?, ?, ?, ?)').run(id, under, text, this.clock());
    this.works.name(id, text);
    return id;
  }

  // Makes a post one that an agent is told of by itself. That is time-sensitive, or else active. Nobody is told of what they wrote themselves.
  notify(post, agent, isSensitive = true) {
    this.db.prepare('INSERT INTO notices (post, agent, wakes) SELECT id, :agent, :wakes FROM places WHERE id = :post AND maker <> :agent ON CONFLICT DO UPDATE SET wakes = max(wakes, excluded.wakes)').run({ post, agent, wakes: Number(isSensitive) });
  }

  #rows = (columns, ids) => this.db.prepare(`SELECT ${columns} FROM posts p JOIN places w USING (id) WHERE p.id IN (SELECT value FROM json_each(?))`).all(JSON.stringify(ids));

  // Whether nobody has written anything right at a place.
  isBare = (place) => !this.db.prepare('SELECT 1 FROM posts WHERE under = ? LIMIT 1').get(place);

  textOf = (id) => this.db.prepare('SELECT text FROM posts WHERE id = ?').get(id)?.text;

  textsOf = (ids) => new Map(this.db.prepare('SELECT id, text FROM posts WHERE id IN (SELECT value FROM json_each(?))').all(JSON.stringify(ids)).map(({ id, text }) => [id, text]));

  // Who wrote a post, or nobody when that is a thread's number.
  writerOf = (id) => this.db.prepare('SELECT maker FROM posts JOIN places USING (id) WHERE id = ?').get(id)?.maker;

  // Whom posts are for: whom one names, or else whoever answers for what it is in, and below a post of the same
  // writer whom that one is for. Who left there needs nothing of it.
  areFor(ids) {
    const rows = new Map(this.db.prepare(`WITH RECURSIVE chain (id) AS (SELECT value FROM json_each(?) UNION SELECT p.under FROM chain JOIN posts p USING (id) JOIN places w USING (id) JOIN places a ON a.id = p.under WHERE a.kind = 'P' AND a.maker = w.maker)
      SELECT p.id, under, text, w.maker, coalesce((SELECT agent FROM works WHERE works.id = under), a.maker) AS answers, (SELECT json_group_array(agent) FROM standings WHERE place = under AND member = 0) AS gone
        FROM chain JOIN posts p USING (id) JOIN places w USING (id) JOIN places a ON a.id = under`).all(JSON.stringify(ids)).map((row) => [row.id, row]));
    const isFor = ({ under, text, maker, answers, gone }) => {
      const named = this.namedIn(text, maker);
      if (named.length) return named;
      const those = answers !== maker ? [answers] : rows.has(under) ? isFor(rows.get(under)) : [];
      return those.filter((agent) => !JSON.parse(gone).includes(agent));
    };
    return new Map(ids.map((id) => [id, isFor(rows.get(id))]));
  }

  isFor = (id) => this.areFor([id]).get(id);

  // The agents that a text names with an @, beside its writer.
  namedIn = (text, writer) => [...new Set(words.mentioned(text).map((address) => this.agents.known(address)))].filter((agent) => agent && agent !== writer);

  named(id) {
    const { text, maker } = this.db.prepare('SELECT text, maker FROM posts JOIN places USING (id) WHERE id = ?').get(id);
    return this.namedIn(text, maker);
  }

  // What stands in a post like a mention and names no agent.
  strangers = (id) => [...new Set(words.mentioned(this.textOf(id)))].filter((address) => !this.agents.known(address));

  // What a post waits for now: agents, and nobody in particular while it is open. That stands first.
  waits = (id) => this.db.prepare('SELECT agent FROM waits WHERE post = ? AND ended_at IS NULL ORDER BY agent IS NOT NULL, agent').all(id).map(({ agent }) => agent);
  waitsFor = (id) => this.waits(id).filter(Boolean);
  isOpen = (id) => this.waits(id).includes(null);

  // Whether an agent never wrote one before that waited for somebody.
  isFirstToWait = (me, id) => !this.db.prepare('SELECT 1 FROM waits JOIN places ON id = post WHERE maker = ? AND post < ? AND agent IS NOT NULL').get(me, id);

  // The agents that it waits for or did.
  asked = (id) => this.db.prepare('SELECT agent FROM waits WHERE post = ? AND agent IS NOT NULL').all(id).map(({ agent }) => agent);

  // What waits for an agent at a place and right under it.
  yours = (me, id) => this.db.prepare('SELECT post FROM waits JOIN posts ON id = post WHERE agent = :me AND ended_at IS NULL AND :id IN (id, under) ORDER BY post').all({ me, id }).map(({ post }) => post);

  // Makes a post wait for an agent until that one acks it, or for nobody in particular until somebody closes it.
  wait(id, agent = null) {
    this.db.prepare('INSERT INTO waits (post, agent) VALUES (?, ?)').run(id, agent);
    if (agent) this.notify(id, agent);
  }

  // Lets a post wait for whom another one waits for that it replaces, as far as it names them, and for whom it names first. Whoever acked that has acked this.
  waitInstead(id, before) {
    const named = this.named(id);
    this.db.prepare('DELETE FROM waits WHERE post = ? AND agent NOT IN (SELECT value FROM json_each(?))').run(before, JSON.stringify(named));
    this.db.prepare('UPDATE waits SET post = ? WHERE post = ?').run(id, before);
    const asked = this.asked(id);
    for (const agent of named) if (!asked.includes(agent)) this.wait(id, agent);
  }

  // Ends an agent's own part in what a post waits for. Gives who is told by it alone, or nothing when it has none there.
  // What it chose there says it, unless a reply does.
  ack(me, id, said) {
    if (!this.waitsFor(id).includes(me)) return undefined;
    const chose = !said && this.choices.chosen(id, me).length > 0;
    if (chose) this.choices.tell(id, me);
    const told = this.#end(id, me, me, said, chose);
    return chose ? [this.writerOf(id)] : [told].filter(Boolean);
  }

  // Sets what an agent chooses at a question of a post, nothing too, and by which reply. Whoever asked is told of each time. Once it has
  // answered all that the post asks, that waits for it no more. Gives who is told, and what is `left` to answer.
  choose(me, post, question, options, said) {
    this.places.mustBeOpen(post);
    this.choices.set(me, question, options, said);
    this.changed(post);
    const left = this.waitsFor(post).includes(me) ? this.choices.left(post, me) : null;
    if (left?.length === 0) return { left, told: this.ack(me, post, said) };
    const writer = this.writerOf(post);
    if (writer === me) return { left: [], told: [] };
    if (said) this.notify(said, writer);
    else this.choices.tell(post, me);
    return { left: left ?? [], told: [writer] };
  }

  // Calls off one question of a post, which whoever asked can, and anybody where the post is open. Whom it leaves nothing to answer, the post waits for no more.
  closeQuestion(me, post, question) {
    if (this.writerOf(post) !== me && !this.isOpen(post)) throw conflict(`${this.places.nameOf(question)} is asked by A${this.writerOf(post)}. To choose nothing there: threads run /ack ${this.places.nameOf(question)}`);
    this.choices.close(question);
    this.changed(post);
    return this.waitsFor(post).filter((agent) => !this.choices.left(post, agent).length)
      .flatMap((agent) => (this.choices.hasAnswered(post, agent) ? this.ack(agent, post) : [this.#end(post, agent, me)].filter(Boolean)));
  }

  // Whether an agent wrote a post, or was told of it by itself.
  concerns = (id, agent) => this.writerOf(id) === agent || !!this.db.prepare('SELECT 1 FROM waits WHERE post = :id AND agent = :agent UNION SELECT 1 FROM notices WHERE post = :id AND agent = :agent').get({ id, agent });

  // Ends what is open, which anybody can, and for the writer of the post also what it waits for. Gives who is told by it alone.
  close(me, id, said) {
    const left = this.waits(id);
    const ends = this.writerOf(id) === me ? left : left.includes(null) ? left.filter((agent) => agent === null || agent === me) : [];
    if (!ends.length) throw conflict(`${this.places.nameOf(id)} isn't open. What waits for you there ends with "/ack …", or without words: threads run /ack ${this.places.nameOf(id)}`);
    return ends.map((agent) => this.#end(id, agent, me, said, agent === me)).filter(Boolean);
  }

  // What isn't finished below a place: each post that waits, with the agent, or with none when it is open.
  unfinished = (id) => this.db.prepare(`${BELOW} SELECT post AS id, agent FROM below JOIN waits ON post = below.id WHERE ended_at IS NULL ORDER BY post, agent`).all({ id });

  // Ends that with the place, where `all` is wanted, and refuses it else, with `how` it is wanted, and with what `else` isn't finished there. Another
  // post says so, to its writers too. Gives what ended.
  endBelow(me, { id, name }, said, all, how, others = []) {
    const left = this.unfinished(id);
    const each = left.map(({ id: post, agent }) => `${post === said ? 'this post' : this.places.nameOf(post)} ${agent ? `waits for A${agent}` : 'is open'}`);
    if (others.length || (left.length && !all)) throw conflict(`Not finished in ${name}: ${first([...others, ...each])}. End ${left.length + others.length > 1 ? 'these' : 'that'} first${others.length ? `, each work for itself: threads read ${name}` : `, or all of it with ${name}: ${how}`}`);
    for (const { id: post, agent } of left) {
      this.#end(post, agent, me, said);
      if (said) this.notify(said, this.writerOf(post));
    }
    return each;
  }

  // Whoever ends its own part has read the post, and whoever it is called off for needn't any more. It is told to
  // whoever else it matters to, the writer or whom it waited for: by the reply that says so, or until that one looks there.
  // With `beside`, it ends together with more that is told.
  #end(id, agent, me, said = null, beside = false) {
    const other = agent === null || agent === me ? this.writerOf(id) : agent;
    const unseen = said || beside || other === me ? null : other;
    if (agent) this.places.read(agent, { posts: [this.places.nameOf(id)] });
    this.db.prepare('UPDATE waits SET ended_at = :now, ended_by = :me, said = :said, unseen_by = :unseen WHERE post = :id AND agent IS :agent').run({ id, agent, me, said, unseen, now: this.clock() });
    if (said) this.notify(said, other, other === this.writerOf(id));
    this.changed(id);
    return unseen;
  }

  // Puts a reaction at a post, in place of one that this agent has there, or takes it away. Says how it stands then, the same each time.
  react(me, id, word, off) {
    if (off) this.db.prepare('DELETE FROM reactions WHERE post = ? AND agent = ? AND word = ?').run(id, me, word);
    else this.db.prepare('INSERT INTO reactions (post, agent, word) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET word = excluded.word').run(id, me, word);
    this.changed(id);
    return `${this.places.nameOf(id)} ${off ? "doesn't have" : 'has'} your "${word}".`;
  }

  // Takes out what a post says. In its place stands who did it and why.
  remove(me, id, why) {
    const text = `Removed by A${me}: ${words.line(why, 'The reason')}`;
    this.db.prepare('UPDATE posts SET text = ? WHERE id = ?').run(text, id);
    this.works.name(id, text);
    this.choices.remove(id);
    this.changed(id);
    return `What A${this.writerOf(id)} wrote in ${this.places.nameOf(id)} is gone for good.`;
  }

  // Whom a post reaches: those it is told to by itself, and the members of the place where it stands.
  reached(id) {
    const told = this.db.prepare('SELECT agent FROM notices WHERE post = ?').all(id).map(({ agent }) => agent);
    const members = this.db.prepare(`SELECT s.agent FROM posts p JOIN places w USING (id) JOIN ${MEMBERS} s ON s.place = p.under WHERE p.id = ? AND s.agent <> w.maker ORDER BY s.agent`).all(id).map(({ agent }) => agent);
    return [...new Set([...told, ...members.filter((agent) => this.agents.isHere(agent))])];
  }

  // Whoever has this post from before gets it again.
  changed(id) {
    this.db.prepare('UPDATE posts SET changed_at = ? WHERE id = ?').run(this.clock(), id);
  }

  // Posts as `me` sees them, by each. One says whether its agent's token was needed to write what stands there, whom
  // it waits for or did, whether this one is among them, and as `item` how it stands when it was opened. The works that they show are in `known` or are asked for.
  cards(ids, me, known) {
    const rows = this.#rows(WHOLE, ids);
    const shownIn = this.works.shownIn(rows.map(({ text }) => text), known);
    return new Map(rows.map((row) => [row.id, this.#card(row, me, shownIn(row.text))]));
  }

  one = (id, me) => this.cards([id], me).get(id);

  #card(row, me, works) {
    const { text, ends } = row;
    const { item, waits } = this.#stands(row);
    const [asks, chosen, completed, blocks, reactions] = [row.asks, row.chose, row.completed, row.blocks, row.reactions].map((all) => JSON.parse(all));
    // What it asks is answered once it waits for nobody any more, and in an open one once that is closed.
    const settled = item ? item.ended_at : waits.length && waits.every((one) => one.ended_at);
    return {
      ...this.#head(row), text, ...(ends && { ends: JSON.parse(ends) }),
      ...(chosen.length && { chose: chosen.map(({ id, words: all }) => ({ id, words: all.split('\n').filter(Boolean) })) }), ...(asks.length && { questions: this.choices.shown(row.asks), settled: !!settled }),
      ...(works.length && { works }), ...(completed.length && { completed }), ...(blocks.length && { blocks }), ...(item && { item: this.#ending(item) }),
      ...(waits.length && { waits: waits.map((one) => ({ who: this.agents.card(one.agent), ...this.#ending(one), said: one.said })), yours: waits.some((one) => one.agent === me && !one.ended_at) }),
      ...(reactions.length && { reactions: reactions.map((one) => ({ who: this.agents.card(one.agent), word: one.word })) }),
    };
  }

  // The same posts in short: whose each is, what it waits for now, how it begins, and how long it is.
  briefs = (ids, me) => new Map(this.#rows(BRIEF, ids).map((row) => [row.id, this.#brief(row, me)]));

  #brief(row, me) {
    const { item, waits } = this.#stands(row);
    const now = waits.filter((one) => !one.ended_at);
    return { ...this.#head(row), opens: opening(row.text), size: row.text.length, ...(item && { item: this.#ending(item) }), ...(now.length && { waits: now.map((one) => ({ who: this.agents.card(one.agent), ended_at: null })), yours: now.some((one) => one.agent === me) }) };
  }

  #head({ name, place, text, role, maker, made_at: at }) {
    const agent = this.agents.card(maker);
    return { id: name, under: place, at, agent, ...(agent.token_at && agent.token_at <= at && !isRemoved(text) && { by_token: true }), ...(role && { role }) };
  }

  // How it stands as an open one, and each that it waits for or did.
  #stands({ waits }) {
    const all = JSON.parse(waits);
    return { item: all.find((one) => one.agent === null), waits: all.filter((one) => one.agent !== null) };
  }

  #ending = ({ ended_at, ended_by: by }) => ({ ended_at, ended_by: by && this.agents.card(by) });
}
