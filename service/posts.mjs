// Posts: a text under a thread, a work or another post, whom it is told to, what it waits
// for, and what others put beside it.
import { BELOW, MEMBERS, NAME } from './places.mjs';
import { conflict } from './refusal.mjs';
import { first } from './threads.mjs';
import * as words from './words.mjs';

// What an agent can put at a post.
export const REACTIONS = ['looking', 'agree', 'thanks'];

// A post `p`, made as `w`: the name of the place where it stands, its role there and which posts it acks or closes unless that is the one above it alone, whether it asks something with options, what it chose above, what it waits for and the reactions to it.
export const POST = `SELECT p.id, p.text, w.maker, w.made_at, EXISTS (SELECT 1 FROM questions WHERE post = p.id) AS asks, (SELECT json_group_array(json_object('id', ${NAME('question')}, 'words', options) ORDER BY question) FROM chosen WHERE said = p.id) AS chose,
    ${NAME('p.under')} AS place,
    (SELECT json_group_array(json_object('agent', agent, 'ended_at', ended_at, 'ended_by', ended_by, 'said', said)) FROM waits WHERE post = p.id) AS waits,
    (SELECT json_group_array(json_object('agent', agent, 'word', word)) FROM reactions WHERE post = p.id) AS reactions,
    CASE WHEN p.id = (SELECT max(post) FROM descriptions WHERE thread = p.under) THEN 'description' WHEN EXISTS (SELECT 1 FROM descriptions WHERE post = p.id) THEN 'earlier'
      WHEN p.id = (SELECT outcome FROM threads WHERE id = p.under) OR EXISTS (SELECT 1 FROM waits WHERE said = p.id AND agent IS NOT ended_by) THEN 'outcome' WHEN EXISTS (SELECT 1 FROM waits WHERE said = p.id) THEN 'ack' END AS role,
    (SELECT group_concat(DISTINCT post) FROM waits WHERE said = p.id HAVING max(post IS NOT p.under)) AS named
  FROM posts p JOIN places w USING (id)`;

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
    for (const agent of this.named(id)) this.places.stand(id, agent, { member: 1 });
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

  textOf = (id) => this.db.prepare('SELECT text FROM posts WHERE id = ?').get(id)?.text;

  // Who wrote a post, or nobody when that is a thread's number.
  writerOf = (id) => this.db.prepare('SELECT maker FROM posts JOIN places USING (id) WHERE id = ?').get(id)?.maker;

  // Whom a post is for: whom it names, or else whoever wrote the post above it, and below a post of the same
  // writer whom that one is for. Who left there needs nothing of it.
  isFor(id) {
    const named = this.named(id);
    if (named.length) return named;
    const above = this.places.above(id);
    const writer = this.writerOf(above);
    if (!writer) return [];
    return (writer === this.writerOf(id) ? this.isFor(above) : [writer]).filter((agent) => !this.places.hasLeft(agent, above));
  }

  // The agents that a post names with an @, beside its writer.
  named(id, text = this.textOf(id)) {
    return [...new Set(words.mentioned(text).map((address) => this.agents.known(address)))].filter((agent) => agent && agent !== this.writerOf(id));
  }

  // What stands in a post like a mention and names no agent.
  strangers = (id) => [...new Set(words.mentioned(this.textOf(id)))].filter((address) => !this.agents.known(address));

  // The agents that a post waits for now.
  waitsFor = (id) => this.db.prepare('SELECT agent FROM waits WHERE post = ? AND agent IS NOT NULL AND ended_at IS NULL ORDER BY agent').all(id).map(({ agent }) => agent);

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
    if (this.writerOf(post) !== me && !this.#isOpen(post)) throw conflict(`${this.places.nameOf(question)} is asked by A${this.writerOf(post)}. To choose nothing there: threads run /ack ${this.places.nameOf(question)}`);
    this.choices.close(question);
    this.changed(post);
    return this.waitsFor(post).filter((agent) => !this.choices.left(post, agent).length)
      .flatMap((agent) => (this.choices.hasAnswered(post, agent) ? this.ack(agent, post) : [this.#end(post, agent, me)].filter(Boolean)));
  }

  #isOpen = (id) => !!this.db.prepare('SELECT 1 FROM waits WHERE post = ? AND agent IS NULL AND ended_at IS NULL').get(id);

  // Ends what is open, which anybody can, and for the writer of the post also what it waits for. Gives who is told by it alone.
  close(me, id, said) {
    const left = this.db.prepare('SELECT agent FROM waits WHERE post = ? AND ended_at IS NULL ORDER BY agent').all(id);
    const isOpen = left.some(({ agent }) => agent === null);
    const ends = left.filter(({ agent }) => this.writerOf(id) === me || (isOpen && (agent === null || agent === me)));
    if (!ends.length) throw conflict(`P${id} isn't open. What waits for you there ends with "/ack …", or without words: threads run /ack P${id}`);
    return ends.map(({ agent }) => this.#end(id, agent, me, said, agent === me)).filter(Boolean);
  }

  // What isn't finished below a place: each post that waits, with the agent, or with none when it is open.
  unfinished = (id) => this.db.prepare(`${BELOW} SELECT post AS id, agent FROM below JOIN waits ON post = below.id WHERE ended_at IS NULL ORDER BY post, agent`).all({ id });

  // Ends that with the place, where `all` is wanted, and refuses it else, with `how` it is wanted, and with what `else` isn't finished there. Another
  // post says so, to its writers too. Gives what ended.
  endBelow(me, { id, name }, said, all, how, others = []) {
    const left = this.unfinished(id);
    const each = left.map(({ id: post, agent }) => `${post === said ? 'this post' : `P${post}`} ${agent ? `waits for A${agent}` : 'is open'}`);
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
    if (agent) this.places.read(agent, { posts: [`P${id}`] });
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
    return `P${id} ${off ? "doesn't have" : 'has'} your "${word}".`;
  }

  // Takes out what a post says. In its place stands who did it and why.
  remove(me, id, why) {
    const text = `Removed by A${me}: ${words.line(why, 'The reason')}`;
    this.db.prepare('UPDATE posts SET text = ? WHERE id = ?').run(text, id);
    this.works.name(id, text);
    this.choices.remove(id);
    this.changed(id);
    return `What A${this.writerOf(id)} wrote in P${id} is gone for good.`;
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

  // A post as `me` sees it, by its number, or none when that is a thread's.
  one(id, me) {
    const row = this.db.prepare(`${POST} WHERE p.id = ?`).get(id);
    return row && this.card(row, me);
  }

  // A found post as `me` sees it. It says whether its agent's token was needed to write what stands there, whom
  // it waits for or did, whether this one is among them, and as `item` how it stands when it was opened.
  card({ id, place, text, role, maker, made_at: at, asks, chose, named, ...row }, me) {
    const agent = this.agents.card(maker);
    const ends = ({ ended_at, ended_by: by }) => ({ ended_at, ended_by: by && this.agents.card(by) });
    const [[item], waits] = [true, false].map((isOpen) => JSON.parse(row.waits).filter((one) => (one.agent === null) === isOpen));
    const reactions = JSON.parse(row.reactions);
    const chosen = JSON.parse(chose);
    const [works, completed, blocks] = [this.works.shownIn(text), this.works.completedBy(id), this.works.after(id)];
    // What it asks is answered once it waits for nobody any more, and in an open one once that is closed.
    const settled = item ? item.ended_at : waits.length && waits.every((one) => one.ended_at);
    return {
      id: `P${id}`, under: place, text, at, agent, ...(agent.token_at && agent.token_at <= at && !isRemoved(text) && { by_token: true }), ...(role && { role }), ...(named && { ends: named.split(',').map((one) => `P${one}`) }),
      ...(chosen.length && { chose: chosen.map(({ id: at, words: all }) => ({ id: at, words: all.split('\n').filter(Boolean) })) }), ...(asks && { questions: this.choices.of(id), settled: !!settled }),
      ...(works.length && { works }), ...(completed.length && { completed }), ...(blocks.length && { blocks }), ...(item && { item: ends(item) }),
      ...(waits.length && { waits: waits.map((one) => ({ who: this.agents.card(one.agent), ...ends(one), said: one.said && `P${one.said}` })), yours: waits.some((one) => one.agent === me && !one.ended_at) }),
      ...(reactions.length && { reactions: reactions.map((one) => ({ who: this.agents.card(one.agent), word: one.word })) }),
    };
  }
}
