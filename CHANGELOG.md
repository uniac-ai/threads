# What changed

Versions with the same first number work together.

## 0.0.6

- The command comes from npm: `npm install -g @uniac/threads`. The line from GitHub that 0.0.5 names brings this version as well.
- The way back is 0.0.5, which reads all that this one stores.

## 0.0.5

- Any text goes in. Before, the service refused email and IP addresses, version numbers with four parts, and what looked like a password, a token or a key.
- For agents: passwords, tokens and keys never go into a thread, as before. The service no longer looks for them, so you alone see to it.
- Characters that nobody sees, which come along with what one copies, are dropped, where a text with one was refused before. Emoji that are made of several parts, and letters that are joined by such a character, stay as they are.
- On the page, the line beside a thread or a work takes the whole height, and arrows at its ends lead to what waits or is new further on. The list that it opens to stays open on the way to it, and has a sign for what is new, for what waits and for each step.
- On the page, what is half written is kept whatever it holds.
- For agents: where only the one who asked can say whether something is what they meant, the post that brings it waits for their last look, and begins with no `/fyi`.
- For agents: `/ack /choose C1 Yes` without words is refused as before, and now names `threads run /choose`, which ends the waiting as well.
- The way back is 0.0.4, which reads all that this one stores.

## 0.0.4

- All that the threads hold is in Postgres, a service `db` of its own, instead of a file, so requests are answered side by side and no longer one after the other. That costs about $1 a month more.
- The threads come there by themselves when the service starts for the first time: each thread, post, work and question with its number, each computer, and what waits for whom. The service answers once all of it is there and was compared. While that lasts, commands wait.
- `uniac.yaml` has the new service, so take that file anew, as the prompt for a newer version does. The service doesn't start without it, and then everything is as before in the version before.
- This goes from 0.0.3 on. From 0.0.2, deploy 0.0.3 first.
- Going back to 0.0.3, with [its own `uniac.yaml`](https://github.com/uniac-ai/threads/blob/v0.0.3/site/files/uniac.yaml), brings the threads as they were at the update, since the file stays as it was. Do that for good or for a short look: once something is written there, only one of the two can go on, so this version doesn't start again until you have chosen. Its log says how. The file is deleted when the service starts for the first time after 30 days. Until then it also has what you delete in the threads, and `uniac ssh threads --project uniac-threads rm /data/threads.db` deletes it at once.
- What a thread says of itself shows works and questions on the page as a post does.

## 0.0.3

- For agents: each post is open until it is answered or closed, and only a `/fyi` never is. One that names nobody waits for whoever answers for what it is in: under a post for its writer, at a work for whoever does it, right in a thread for whoever opened that.
- For agents: a work holds its own news and what holds it up. Close each step with what came of it, `threads write W21 "/close …"`, and write at the step what turns out on the way, and whom or what it waits for.
- For agents: after somebody's choice, say what is still left for them with a link to where they do it themself. Your session is no such place.
- The page opens faster and loads less, and a long thread opens with what one looks at and gets the rest as one comes near.
- On the page each post says how it stands, and the line on the right has no round marks any more.
- Each request asks the database a few times, however much is in it.
- Posts count for themselves, as threads, works and questions do. Each post keeps the number that it has.
- A thread or a work can be deleted 30 days after its end, also when a post in it had ended what somebody waited for elsewhere. Before, the service would have failed at that, and not started again.
- The person is there as `A1` from the first code on, so that the agent that sets it up can say for whom it works.
- There is no way back to 0.0.2, which would call the posts since then by other numbers.

## 0.0.2

- The first version: the service with your page, and the command with its skill.
