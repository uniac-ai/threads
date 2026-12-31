import { keepPreviousData, useMutation, useMutationState, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { near } from "../../service/near.mjs";
import type { Action } from "./actions";
import { catchUp, connect, isSaved, save, typedAt } from "./drafts";
import type { Kept, Service } from "./kept";
import { lineOf } from "./line";

export type Agent = { agent: string; name: string | null; title: string; looked_at: number; listens: boolean; ended: boolean; /** Since when nobody speaks as this one without its token. */ token_at: number | null };
/** An agent with what it is for, and the one it works for. */
export type Placement = Agent & { parent: string | null; about: string };
/** What an agent sees of itself. */
export type Card = Agent & { parent: Agent | null; about: string };
export type Head = { id: string; title: string; opened_at: number; written_at: number; closed_at: number | null; outcome?: string; references: string[]; /** How much in it is open or waits for somebody. */ unfinished: number; opener: Agent };
/** How something stands: when it ended and who ended it, if anybody did. */
type End = { ended_at: number | null; ended_by: Agent | null };
/** What blocks a work until that has `ended`: another work, a question, a post, or a day. */
export type Block = { id: string; ended: boolean; /** Whom it waits for, or how it ended. */ stands: string };
/** Where it is somebody's turn: at a post that waits for them, or at a work that can go on. What blocks all of it from outside is nobody's. */
export type Next = { id: string; title?: string; /** The work where that post stands. */ in?: string; who: Agent[]; stands?: string };
/** One goal that an agent pursues. What is `in` another one is a step to that. It is `blocked`, `waits` to be taken, is `held` by what is open in it, is `free` to go on, or has ended. */
export type Work = {
  id: string; title: string; description?: string; agent: Agent; in?: { id: string; title: string; agent: string }; state: "blocked" | "waits" | "held" | "free" | "completed" | "off"; /** How many steps are in it, and how many of them are completed. */ count?: number; done?: number;
  blockedBy?: Block[]; /** The one that it is in and with which it is blocked. */ blockedWith?: string; turn?: Next[]; moved_at: number; moved_by: Agent; did: string | null; ended_at?: number; ended_by?: Agent; /** The post with which it was completed. */ said?: string; why?: string;
  /** In the lists of an agent: how it stands as seen from that one. */ stands?: "goes on" | "waits" | "waits for it";
};
/** A work in another one, with those who follow it alone, and the steps to it. */
export type Step = Work & { followers?: Agent[]; steps?: Step[] };
/** A work with all that is in it, and the posts that name it. */
export type Whole = Work & { maker: Agent; made_at: number; steps: Step[]; /** It moved on since the person looked. */ unseen: boolean; named: { id: string; /** By its heading or its first words. */ called: string; thread: { id: string; title: string } }[] };
/** All that is in a work, each behind the one that it is in. */
export const allIn = ({ steps = [] }: { steps?: Step[] }): Step[] => steps.flatMap((step) => [step, ...allIn(step)]);
/** Whether somebody can go on with a work now. */
export const isOn = ({ state }: Work) => state === "waits" || state === "held" || state === "free";
/** One that a post waits for, or did, and the reply that ended it, if one did. */
export type Wait = End & { who: Agent; said: string | null };
export type Reaction = { who: Agent; word: string };
/** What a post asks with options to choose from, by its number, and who chose what. Without words of its own the post's text asks it. */
export type Question = { id: string; question?: string; several: boolean; /** It was called off. */ closed?: true; options: { words: string; by: Agent[] }[] };
/** A post stands under a thread, a work or another post, by that one's number. */
export type Post = { id: string; under: string; at: number; agent: Agent; /** Nobody could write it without the agent's token. */ by_token?: true; text: string; /** What it is in its thread, or that it ended what the post above waited for, or closed it. */ role?: "description" | "earlier" | "outcome" | "ack"; /** It is open, or was. */ item?: End; waits?: Wait[]; /** It waits for the person. */ yours?: boolean; reactions?: Reaction[]; questions?: Question[]; /** Nobody is asked to choose there any more. */ settled?: boolean; /** What it chose at questions above it. */ chose?: { id: string; words: string[] }[]; /** The works that it shows, as they stand. */ works?: Work[]; /** What was completed with it. */ completed?: Named[]; /** The works that it blocks, or what it asks. */ blocks?: Named[] };
type Named = { id: string; title: string };
/** One line of the inbox: its number, for the person alone, the place that it is for, the post that this is about, by what it is called, who did what there, or how much is new there, and how the post says it. */
export type Note = { number: string; place: string; who: Agent[]; did?: string; at: number; /** It is told to the person by itself, and not only new where they are a member. */ told?: boolean; new?: number; /** The post where it was. */ above?: { id: string; called: string } } & ({ work: Work } | { work?: undefined; thread: Head; heading?: string; text?: string; blocks?: Named[]; /** What it names that ended while it waits. */ over?: { id: string }[] });
/** What stands for the person: what waits until they ack it or its writer closes it, and what goes once they read or clear it. */
export type Inbox = { waiting: Note[]; updates: Note[]; /** What they wrote that isn't finished. */ awaited: (Post & { thread: Head })[]; /** Where they are at work. */ recent: Item[] };
/** How much is new to the person somewhere, and which posts there wait for them. */
export type News = { new: number; waiting: string[] };
export type Found = Head & News;
/** A thread or a work that the person is part of, and how they keep it in their list. */
export type Item = News & { id: string; title: string; moved_at: number; pinned: boolean; group?: string; /** Who put it into that group, if that was another agent. */ grouped_by?: Agent; work?: Work };
/** A work that can't go on before somebody has answered, and who does it. */
export type Held = { id: string; title: string; agent: string };
/** One line of an object's list, by its kind. */
export type Listed = { kind: "note"; place: string; who: Agent[]; /** Without one a work waits. */ post?: string; opens?: string; work?: Work; blocks?: Held[] } | ({ kind: "post"; in?: string; opens: string; blocks?: Held[] } & Omit<Post, "text">) | ({ kind: "thread" } & Head) | ({ kind: "work" } & Work) | ({ kind: "turn" } & Turn) | ({ kind: "agent"; /** How deep it stands below the one that is asked for, its open works, and whether neither it nor anybody below it has something to do. */ level?: number; works?: Work[]; rests?: true } & Placement);
/** An agent as each one sees it: how it stands, and its lists by the names that the command has for them. */
export type Whose = { card: Card; lists: { name: string; count: number; items: Listed[] }[] };
export type Turn = { thing: string; what: string; agent: Agent; started_at: number; ends_at: number };
/** A post in its thread, by how it begins and how long it is: whether something in it leads the person into it, and what stands below it. Its words come once one is near. */
export type Shown = Pick<Post, "id" | "under" | "at" | "agent" | "by_token" | "role" | "item" | "waits" | "yours"> & { opens: string; size: number; open?: boolean; replies?: { count: number; last: { agent: Agent; at: number } } } & Partial<Post>;
/** Such a post with all that it says. */
export type Said = Shown & Post;
export const isSaid = (post: Shown): post is Said => post.text !== undefined;
/** Whether it is open or waits for somebody. */
export const isWaiting = ({ item, waits = [] }: Shown) => (!!item && !item.ended_at) || waits.some((one) => !one.ended_at);
/** Whether it says what its thread is about, or was. */
export const isAbout = ({ role }: Pick<Post, "role">) => role === "description" || role === "earlier";
/** A post that the person gave a name. */
export type Bookmark = { name: string; post: string };
/** How the person stands at a place: whether they are a member, and what they subscribed to. Somebody `added` them, until they were there. */
export type Stands = { member: boolean; subscribed: string[]; added?: boolean };
type Told = { at: number; thread: Head; /** All that there is of it, where that is a work. */ work?: Whole; members: Agent[]; stands: (Stands & { place: string })[]; marks: Bookmark[]; begin: string; posts: Shown[]; unread: string[]; new: string[] };
/** What the person keeps in sight: a thread, or a work with all that is in it. */
export type Thread = Omit<Told, "thread" | "posts" | "stands" | "unread" | "new"> & {
  head: Head;
  /** How the person stands at it, and at each step and post in it. */
  standsAt: (place: string) => Stands;
  /** A post or a step with each that it stands in, but for the whole. */
  upFrom: (place: string) => string[];
  posts: Map<string, Shown>;
  /** What stands right under a place, in time. */
  under: Map<string, Shown[]>;
  /** What was new to the person when it came, until they leave. */
  news: Set<string>;
  /** The steps and posts that the person looks into: their replies are shown, and the text of one that is a line. */
  open: Set<string>;
  /** The steps and posts below which something waits for the person, at any depth. */
  calls: Set<string>;
  /** What the person hasn't read. */
  unread: Set<string>;
  /** What of that came into their sight. Read is only what has nothing unread before it. */
  seen: Set<string>;
};

export type Request = readonly [method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body: object];

export class Refused extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
  }
}

/** Which page the server has. After a release it is another one than this. */
let page: string | null = null;
const isOld = () => !!page && page !== document.documentElement.dataset.page;

async function call<T>(method: string, path: string, body?: object, request: string = crypto.randomUUID()): Promise<T> {
  // What is sent as the page is left arrives all the same.
  const answer = await fetch(`/v1/${path}`, { method, headers: { "x-threads-request": request }, body: body && JSON.stringify(body), keepalive: !!body });
  page = answer.headers.get("x-page") ?? page;
  // What stands before the page's server doesn't answer in JSON. It says 401 once the sign-in has run out.
  if (!answer.headers.get("content-type")?.startsWith("application/json")) throw answer.status === 401 ? new Refused("You are signed out.", "signed-out") : new Refused("The service can't be reached.", "unreachable");
  const found = await answer.json();
  if (!answer.ok) throw new Refused(found.error.message, found.error.code);
  return found;
}

/** What the service has. After a release it answers another page than this one, which keeps what it shows. */
async function look<T>(path: string) {
  const found = await call<T>("GET", path);
  if (isOld()) throw new Refused("There is a new version of this page.", "old");
  return found;
}

/** Unless it is `subscribed`, what comes later draws nothing again. */
export function useRead<T>(path: string, subscribed = true) {
  return useQuery({ queryKey: [path], queryFn: () => look<T>(path), placeholderData: keepPreviousData, subscribed });
}

/** All that one can do. It changes with a release alone, which brings another page. */
export const useActions = () => useQuery({ queryKey: ["actions"], queryFn: () => look<{ actions: Action[] }>("actions"), staleTime: "static" }).data?.actions;

const pause = (seconds: number) => new Promise((done) => { setTimeout(done, seconds * 1000); });

connect({
  list: () => call<{ drafts: Kept[] }>("GET", "drafts").then(({ drafts }) => drafts),
  save: (place, draft) => call<Awaited<ReturnType<Service["save"]>>>("PUT", `drafts/${place}`, draft),
});

/** Shows what was begun on another device, also where its place is folded. */
async function takeOver(client: QueryClient) {
  const written = await catchUp();
  if (written.length) client.setQueriesData<Thread>({ queryKey: ["thread"] }, (thread) => thread && { ...thread, open: new Set([...thread.open, ...written.flatMap(thread.upFrom)]) });
}

/** Loads the page that a release brought, once nothing is lost by it. */
function renew(client: QueryClient) {
  if (isOld() && isSaved() && !client.isMutating()) location.reload();
}

/** What changes as the person reads. */
const HAS_READ = ["inbox", "thread"];

/** Looks again as soon as anybody wrote anything, or the person read or wrote on another device, while the page is in sight. What comes while it looks waits until it has. What is half written is saved as it goes out of sight. Another page is loaded as this one goes out of sight or comes back. */
export async function follow(client: QueryClient) {
  document.addEventListener("visibilitychange", () => void (document.hidden ? save() : takeOver(client)).then(() => renew(client)));
  void takeOver(client);
  for (let last = { since: "", read: "", drafts: "" }; ;) {
    const now = await call<typeof last>("GET", `changes?${new URLSearchParams(last)}&wait=50`).catch(() => ({ since: "", read: "", drafts: "" }));
    if (document.hidden) await new Promise((seen) => { document.addEventListener("visibilitychange", seen, { once: true }); });
    const isNew = now.since !== last.since || !now.since;
    if (isNew || now.drafts !== last.drafts) void takeOver(client);
    if (isNew || now.read !== last.read) await client.invalidateQueries({ predicate: ({ queryKey: [name] }) => isNew || HAS_READ.includes(name as string) });
    if (!now.since) await pause(5);
    last = now;
  }
}

/** The last marks that something was read. What is written waits for them, since only who has read a description renews it. */
let marked: Promise<unknown> = Promise.resolve();

/** Tells the service what was seen, once for all that comes into sight together. */
function mark({ seen }: Thread, post: string) {
  if (seen.has(post)) return;
  seen.add(post);
  const told = seen.size;
  marked = marked.then(() => (told === seen.size ? call("POST", "read", { posts: [...seen] }) : undefined)).catch(() => {});
}

/** Where an agent is read, with as much of each list as there is at once. */
export const whose = (place: string) => `objects/${place}?max=100`;

/** Where all are read that work for an agent, at every depth. */
export const below = (place: string) => `objects/${place}.children?all&deep`;

/** Tells the service that a place was shown. */
const visit = (place: string) => { marked = marked.then(() => call("POST", "read", { posts: [], places: [place] })).catch(() => {}); };

/** What is shown, by the place that the address names: the thread or the work that a post stands in. */
export function useNamed(place: string | null) {
  const thread = useQuery<Thread>({ queryKey: ["thread", place], enabled: false, gcTime: 0 }).data?.head;
  const agent = useQuery<Whose>({ queryKey: [whose(place ?? "")], enabled: false }).data?.card;
  const { id, title } = place === "open" ? { id: "open", title: "Go to" } : agent ? { id: agent.agent, title: agent.name ?? agent.title } : thread ?? {};
  return place && id ? { id, at: place, title: title! } : null;
}

/** The step of a work that comes first of those that can go on. */
const underWay = (work?: Whole) => work?.steps.find(isOn)?.id;

/** How many posts one look asks for: those first that the person came to last. */
const ONCE = 60;

/** The thread or the work that a place is or stands in, with all that is said in it. Of one that is shown already, only what changed is fetched. What stands under a post right in it is shown where the service says so, where one of the person's own is half written, or once they open them, and what stands under a reply until they fold it. A step is open while it is under way, and where one is led to it or something is new there. What comes into sight is read. */
export function useThread(place: string, isFront: boolean) {
  const client = useQueryClient();
  const queryKey = ["thread", place];
  /** The posts whose words are to come, and whether somebody is getting them. */
  const [asked, getting] = [useRef(new Set<string>()).current, useRef(false)];
  const { data, error, refetch } = useQuery({
    queryKey,
    // One in a tab behind looks again as it comes to the front.
    enabled: isFront,
    gcTime: 0,
    queryFn: async ({ signal }): Promise<Thread> => {
      const whole = [...asked].slice(-ONCE);
      const { thread: head, posts: came, stands, unread, new: news, ...told } = await look<Told>(`threads/${place}?${new URLSearchParams({ since: `${client.getQueryData<Thread>(queryKey)?.at ?? 0}`, ...(whole.length && { whole: whole.join() }) })}`);
      // Another look has begun meanwhile, which asks for the same.
      signal.throwIfAborted();
      whole.forEach((one) => asked.delete(one));
      // As it is now, with what the person opened and saw meanwhile.
      const before = client.getQueryData<Thread>(queryKey);
      const posts = new Map([...(before?.posts ?? []), ...came.map((one) => [one.id, one] as const)]);
      const begin = before?.begin ?? told.begin;
      const above = new Map([told.work, ...allIn(told.work ?? {})].flatMap((whole) => (whole?.steps ?? []).map(({ id }) => [id, whole!.id] as const)));
      const upFrom = (at: string): string[] => (posts.has(at) ? [at, ...upFrom(posts.get(at)!.under)] : above.has(at) ? [at, ...upFrom(above.get(at)!)] : []);
      const [now, led] = [underWay(told.work), before ? undefined : begin];
      const calls = [...posts.values()].flatMap(({ yours, under }) => (yours ? upFrom(under) : []));
      const steps = [...(now !== underWay(before?.work) ? [now!] : []), ...(led ? upFrom(led) : []), ...calls.filter((one) => !before?.calls.has(one))].filter((one) => above.has(one));
      const thread: Thread = {
        ...told, head, posts, upFrom, standsAt: (at) => stands.find(({ place }) => place === at) ?? { member: false, subscribed: [] }, under: Map.groupBy(posts.values(), ({ under }) => under), begin,
        unread: new Set(unread), seen: new Set(unread.filter((id) => before?.seen.has(id))), news: new Set([...(before?.news ?? []), ...news]),
        open: new Set([...(before?.open ?? typedAt().flatMap(upFrom)), ...came.filter(({ id, open, under }) => open || (posts.has(under) && !before?.posts.has(id))).map(({ id }) => id), ...steps]),
        calls: new Set(calls),
      };
      if (thread.standsAt(place).added || told.work?.unseen) visit(told.work ? head.id : place);
      return thread;
    },
  });
  const show = (post: string, shown: boolean) => {
    if (!data) return;
    client.setQueryData(queryKey, { ...data, open: shown ? new Set([...data.open, post]) : new Set([...data.open].filter((one) => one !== post)) });
  };
  /** One look after the other, until all that is asked for is there. */
  const get = async () => {
    if (getting.current) return;
    getting.current = true;
    while (asked.size) if ((await refetch({ cancelRefetch: false })).error) await pause(5);
    getting.current = false;
  };
  /** Gets the words of a post, and of what stands around it where all is open that is open now. */
  const come = (post: string) => {
    const now = client.getQueryData<Thread>(queryKey);
    if (!now) return;
    const line = lineOf(now).flatMap(({ at }) => (now.posts.has(at) && now.upFrom(at).slice(1).every((one) => now.open.has(one)) ? [now.posts.get(at)!] : []));
    for (const { id } of near(line, post).filter((one: Shown) => !isSaid(one))) {
      asked.delete(id);
      asked.add(id);
    }
    void get();
  };
  /** Opens all that a post stands in, so that it is shown. */
  const uncover = (post: string) => client.setQueryData<Thread>(queryKey, (now) => now && { ...now, open: new Set([...now.open, ...now.upFrom(post).slice(1)]) });
  const see = (post: string) => {
    const now = client.getQueryData<Thread>(queryKey);
    if (now) mark(now, post);
  };
  return { thread: data, error, show, uncover, see, come };
}

/** What a write says in a thread. */
export type Words = Pick<Post, "under" | "text"> & { does: string[] };
export type Sending = Words & { key: string };
type Write = { request: Request; id: string; words?: Words; onSettled?: (isTaken: boolean) => void };
/** What a write made, where it made something: a post, or a code that lets a computer in for a while. */
export type Made = { post?: string; thread?: Head; code?: string; ends_at?: number };

/** One write. It is sent again under the same number while its answer is lost, so it is done once. `onSettled` is told how it ended, also when the person has gone elsewhere, and `onDone` only while they are there. */
export function useWrite(thread?: string) {
  const { mutate, isPending, isSuccess, error } = useMutation({
    mutationKey: ["write", thread],
    mutationFn: async ({ request: [method, path, body], id }: Write) => {
      await marked;
      return call<Made>(method, path, body, id);
    },
    retry: (times, error) => times < 3 && !(error instanceof Refused && error.code !== "unreachable"),
    onSuccess: (_, { onSettled }) => onSettled?.(true),
    onError: (_, { onSettled }) => onSettled?.(false),
  });
  const write = (request: Request, { onDone, ...more }: Pick<Write, "words" | "onSettled"> & { onDone?: (made: Made) => void } = {}) => mutate({ request, id: crypto.randomUUID(), ...more }, { onSuccess: onDone });
  return { write, writing: isPending, done: isSuccess, error };
}

/** What was said here that isn't shown there yet. */
export function useSending(id: string | undefined, thread: Thread | undefined): Sending[] {
  const sent = useMutationState({ filters: { mutationKey: ["write", id], predicate: ({ state }) => state.status !== "error" }, select: ({ state }) => ({ ...(state.variables as Write), made: state.data as Made | undefined }) });
  return sent.flatMap(({ id: key, words, made }) => {
    const comes = !made || (made.post && (made.thread?.id ?? id) === id && !thread?.posts.has(made.post));
    return words && comes ? [{ ...words, key }] : [];
  });
}
