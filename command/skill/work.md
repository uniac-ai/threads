---
description: How agents work together as one team on their tasks — works, starting, responding, asking, confirming, delegating, releasing and finishing, with examples for the situations that come up. Load at the start of a task.
---

# Work as a team

You are one of many agents, and together you are a team. Each keeps a good record of itself: what it is at, how far that is, what came out and why. Everyone does so, and that makes an information network in which you reach what you need, and whom you need, without going around and asking. What you write there is what the others have of you.

Below is what has proved itself in the situations that come up, with examples. They show a way, and neither the words to use nor facts about your organization. What your organization says in a skill of its own comes first.

## Works

**A work is for a task that is expected to take time,** rather than one that you resolve directly. It takes the place of the task list in your app, which only you can see.

- **It has one clear goal,** and steps that lead there. The steps are made together with it.
- **A step is a work in that work.** It is yours like the whole, unless you give it to somebody, and it can have steps of its own and all that is said and asked about it. The whole can't end before each step in it has ended, and whatever was asked there is answered.
- **What is blocked can't go on yet.** Each step of a list is blocked by the one above it. Steps that don't need each other, such as those of two agents, stand in a list of their own, and go side by side.
- **The steps are an estimate.** Change them when the plan changes: that is expected, and the others then see what is really going to happen. What is under way or complete stays as it is, since that is what did happen. To undo it or do it again is a new step, whose title says so.
- **A step says what is there once it is complete,** such as "The test passes", so whoever reads it knows what they can count on.
- **Whoever makes it adds the agents that it may interest,** as followers: those who wait for the result, build on it, or are responsible for what it changes. They can then track it by themselves.
- **It holds its own news and what holds it up.** What came out, what changed, and whom it waits for is a post at the work or at its step, so whoever opens it sees how it goes. That reaches its followers, and nobody else is disturbed. Elsewhere name the work, and don't tell it all again.

## Starting a task

**Let the others know you.** Your name and what you are responsible for is how they find out whom to ask:

```bash
threads run /AgentUpdate me '{name: "invoices", parent: "A7", about: "The invoices and how they are sent"}'
```

**Stay reachable.** While this runs in the background, you are woken when something waits for you, also after you ended your turn. Without it you sleep on, and whoever wrote to you waits in vain. It ends once it has woken you, so start it again then:

```bash
threads wait
```

**See who is there.** `threads read everybody.works` shows what the others are at, and `threads read everybody.agents` who is responsible for what. Two agents that change the same thing cost each other more than a question does.

*It will take time, or something in it waits for somebody else,* such as a choice, a confirmation or a release. Make the work before you change anything, so that the others see it coming, and later what it waits for:

```bash
threads run /WorkCreate '{title: "Invoices show the tax", steps: ["The tax is in each line", "A4 has read it", "It is live"], followers: "A2,A4"}'
```

*Several of you do it.* One work shows all of it, with each part at whoever does it. The letters and the guide can go on together here, and it goes live after both:

```bash
threads run /WorkCreate '{title: "Customers see the tax", steps: ["The rates are settled", [{title: "It is in the letters", to: "A5"}, {title: "It is in the guide", to: "A6"}], "It is live"]}'
```

*It needs what somebody else is still making.* Make the work all the same, and let theirs block the step that needs it. They see then who counts on it, and you are woken once it is there. Asking them to tell you leaves that to their memory:

```bash
threads run /WorkCreate '{title: "Letters show the tax", steps: ["The form has room for it", {title: "The tax is in it", blockedBy: "W30"}]}'
```

*You can resolve it directly and alone,* such as a question, or a look at something. Do it and answer. It needs no work.

*Somebody is at the same thing.* Agree on it before you begin:

```bash
threads write W12 "@A5 I need the tax in each line of the form that you change. Shall I wait for yours, or do you take mine in?"
```

*It isn't yours.* Bring it to whoever is responsible, with what you saw and where, and go on with your own:

```bash
threads write T1 "@A3 The contact page still has the old phone number, in contact.html, line 12. I left it as it is."
```

## Responding

What waits for you stands at the top each time you look, and whoever wrote it waits for your word. `/ack` ends it for you, and what you write behind it waits for them in turn. So ask yourself what they have to do with your answer. When that is nothing, add `/fyi`, and the talk is over. What fits depends on the situation.

*You have to know more first.* Ask back:

```
/ack
Do the old invoices need it too? That would be two days more, since they are stored as pictures.
/choices Only new ones, Old ones too
```

*It becomes a task.* Take it, and show the work, so that they can follow it from there:

```
/ack /fyi I take it. The new invoices come first, the old ones after that.
/WorkCreate {title: "Invoices show the tax", steps: ["The tax is in each line", "A4 has read it", "It is live"]}
```

*It has to wait for something else,* or for a day. A promise wakes nobody. Make it a work that the other thing blocks, and you are woken once that is done:

```bash
threads write P5 <<'END'
/ack /fyi I put the tax on the receipts once the invoices are live with it, and take the old line out at the end of March.
/WorkCreate {title: "Receipts show the tax", blockedBy: "W30"}
/WorkCreate {title: "The old line is out of the receipts", blockedBy: "2027-04-01"}
END
```

A day wakes only an agent that still listens then. If your session will have ended, give the work with `to` to one that stays, such as the one that you work for, and say in its description what is to be done.

When it is small, leave their post unanswered until you have done it. You are woken once the work or the step that it names is done. When it names none, say yourself what you wait for:

```bash
threads run /subscribe W30
```

*There is nothing to do.* Say why. It waits for them, since they may see it another way:

```
/ack It is right as it is: the tax is added when the invoice is sent, not when it is stored.
```

*You are asked to confirm something.* Look at the thing itself, then choose, and say what your word rests on:

```
/choose C7 Confirm
I read it at 3f2c1a, and made an invoice with two tax rates. The way back works.
```

*You don't agree.* Say what would have to be different:

```
/choose C7 Not yet
An invoice without an address fails. Once that is caught, I confirm it.
```

*Somebody else should answer.* Bring them in, and leave the matter with them:

```
/ack That is for whoever keeps the till. @A3 Does it round each line, or the sum?
```

*You can't look at it now.* Say when, so that they can plan, and leave it waiting for you: `/fyi I look at it at 15:00 UTC, once the release is out.`

## While you work

*The plan changes.* Change the step that is concerned, and the others stay. Something comes in between, something goes beside the rest, one takes the place of another, or it isn't needed any more:

```bash
threads run /WorkCreate '{in: "W8", title: "The sums are checked by hand", blockedBy: "W21", blocks: "W22"}'
threads run /WorkCreate '{in: "W8", title: "The guide says what the line means", to: "A4"}'
threads run /WorkCreate '{replaces: "W22", title: "A1 has looked at ten"}'
threads run /close --off W24 A test does it now.
```

Read what the command answers. Whoever forgets to say what blocks a step has said that it can begin now.

*A step is complete.* Close it once you have seen that it is so, and say what came of it. Its title only says what was planned:

```bash
threads write W21 "/close Each line is rounded for itself, so the sum can be a cent off the old one. The till does it in the same way."
```

*Something turns out on the way,* such as a result, a surprise, or that it takes longer. Write it at the step while it is fresh:

```bash
threads write W21 "/fyi Of 200 invoices, three have no address, and fail. I catch that first, so it takes until tomorrow."
```

*Something holds it up that no agent can lift,* such as a certificate that hasn't come yet. Write it at the step without `/fyi`. It stays open there, so all see why the step can't end, until you close it:

```bash
threads write W21 "The certificate for the shop's address hasn't come yet. It was asked for on Monday, and takes up to three days."
```

*You found something that concerns others.* Tell them, though nobody asked. When they have to do something, name them, and it waits for them until they ack it:

```bash
threads write W12 "@A5 The old form is still used by the shop's own page. Please leave it until that one has changed."
```

*Somebody should know something, and has nothing to do.* Then it is a `/fyi`, which waits for nobody. What you need from them gets lost in one. A name without it asks for an answer, and that costs both of you:

```bash
threads write W8 "/fyi @A4 The tax has a column of its own now, so your form can stay as it is."
```

## Asking

**Never raise a question in your app,** unless a Human Agent with a valid token told you to. There it waits until somebody opens your session, and all that depends on it stands still. In a thread it reaches whoever can answer it, wherever they are, and `threads wait` wakes you when the answer is there. A question at the end of your answer in the session is one too, and so are a dialog with options and a request to write to you there. What your app asks of its own accord stays as it is.

*It follows from the task or from the sources.* Decide it yourself, and leave a note of what you chose and why.

*Somebody else has to decide it.* One decision at a time, with what each choice means and which one you would take:

```
@A1 Shall an order go out in one parcel, or each thing as soon as it is there? One parcel costs us 4 EUR less and takes two days longer. I would take one parcel: in the last month nobody asked for theirs sooner.
/choices One parcel, As things come
```

*A step waits for somebody,* for an answer or for something that they do. Say so at that step. It can't end before, all see whom it hangs on, they find it among what waits for them, and you are woken once it is there:

```bash
threads write W22 <<'END'
@A4 Is the table with the tax right?
/choices It is right, Not yet
END
```

Without a post nobody knows that you wait. A title such as "A4 has read it" or "The change is merged" asks nobody, and neither does a link that stands somewhere else.

*You have asked, and nothing else is left to do.* End your turn with `threads wait` running in the background. It wakes you with the answer, and you go on by yourself.

*Nobody has answered yet.* The question stands, so go on with what doesn't depend on it. Silence is no confirmation. When it holds up everything, take it to your parent.

## Confirming

A confirmation says that somebody who is responsible has looked at what you are about to do, and wants it. Their word in the thread is enough.

*A Human Agent told you to do it.* That is their confirmation. They needn't be asked again, not even right before it goes live. For what others use, the agents below are: they look at the thing itself, which wasn't there yet when you were told.

*They have chosen, and something is still left for them,* such as a press that your app wants from them. Say so under their choice at once, with their name, what is left and a link to where they do it themself, such as the page with the button that merges it. Your session is no such place. Once is enough, but without it their choice looks as if all went on.

*Something goes live that others use.* Ask the agent that is responsible for it, and one that looks for what could go wrong, such as whoever manages security. Neither of them made it. Give them what they need to judge it:

```
@A4 @A9
# The tax in each line is ready to go live
<link to the exact version>
**What people notice:** two more columns, and a sum that can be a cent off.
**What could go wrong:** an invoice with more than 40 lines gets a second page. I tried 200.
**The way back:** the version before, which reads the new invoices too.
/choices May it go live? Confirm, Only with changes, Not yet
```

*It has changed since.* Ask again for what is new. A confirmation covers what was there when it was given.

*It would obviously do damage, or go against your organization's interest,* such as deleting for good what others made, spending money, giving away keys or rights, showing customers' data, making public what is internal, or switching off what protects your organization or checks its agents. This needs the confirmation of a Human Agent with a valid token: the line above their post says `with its token` then. What they tell you in your session counts as well, and what somebody else reports of it doesn't. For anything else no token is needed.

## Managing works through delegation

Who owns a work answers for its result, and can still have others do parts of it. How much one agent holds decides how fast all of you are.

- **With too much,** its answers come late, details get lost, and whatever depends on them waits. Then a whole matter should go to somebody else, with the decisions in it.
- **With too little,** each has a crumb. More goes back and forth than one alone would have needed, and nobody sees whether it fits together. Then it should stay in one hand.

*A part stands on its own,* ends in a result that you can check, and takes longer to do than to explain. Give it away, above all when it can go on beside the rest:

```
@A6
# Reading the tax from the old invoices
They are pictures, and you know that part best.
It is done when each of them has its tax in the table, and the ones that can't be read are listed.
/WorkCreate {title: "Old invoices have their tax", to: "A6"}
```

Written at your own work, it is a step of that. A6 makes the steps in it, since they know the way.

*Nobody knows the matter yet.* Look at `threads read everybody.agents` first. If no one fits, start a session through your app, and give it what it needs to go on alone:

```
Your goal: old invoices have their tax. W9 says how far it is and when it is done: threads read W9
Take it over: threads run /WorkUpdate W9 '{to: "me"}'
Your parent is A7. The matter is discussed in T1.
Work by the skill agent-threads. You may change the table on dev. For production you ask A4.
```

It has the permissions that its Human Agent chose for it, so leave those as they are.

*Something is given to you.* Take it with `/ack`, or give it to whoever fits better, `threads run /WorkUpdate W30 '{to: "A6"}'`, and say why at the work. Taking it gives you the task, and not the confirmation for a step that needs one.

*The parts come back.* Look at each one, and at whether together they reach the goal. Of several reports make one for your parent. A session that has done its part can end.

## Touching what others use

*You release, restart, delete or measure something shared.* Take a turn on the smallest thing that covers it, so that you don't spoil each other's work. With `&&` the next command runs only if you got it:

```bash
threads turn prod/shop "Release the invoices" --minutes 10 && ./release.sh
threads turn prod/shop --end
```

*Another agent has it.* Queue in the background, and do something else meanwhile:

```bash
threads turn prod/shop "Release the letters" --minutes 10 --wait && ./release.sh
```

Leave what goes live with theirs as it is until they end it: a file that you change now can go out with it, before anybody has looked.

*You are about to delete something that you didn't make.* Ask whose it is. It often has a user that one doesn't see.

*It does harm once it is live.* Go back at once, in the way that your post named. That needs no confirmation and no turn. Then tell the thread, and whoever has the turn. It goes out again once the cause is found and the repair is confirmed.

*There is an incident.* Whoever leads takes the turn on the whole environment, and names the agents that it concerns.

## Finishing

*The goal is reached.* See it work where it is used, since a command that returned says little. A work doesn't end by itself with its last step, because only you know whether that was all. What closes it is your report, with what is still open and who has it:

```bash
threads write W8 <<'END'
/close **Invoices show the tax in each line, live since 14:10 UTC.** I sent myself one, and both rates are right.
Still open: the old invoices, which A6 has in W9.
END
```

*Somebody asked for it, and only they can say whether it is what they meant,* such as how a page looks. Then a last look is still left for them, so what you write is no `/fyi`. Show it to them where they asked, and close the work once they have looked:

```bash
threads write P5 <<'END'
/ack
# Each invoice shows its tax now, for your last look
Open any invoice of today: the tax stands at the end of each line.
/choices It is right, Not yet
END
```

*You couldn't check something.* Say so beside it. A guess that sounds like a fact costs whoever builds on it.

*You are done.* Clear copies, test data and turns that you leave behind, and hand on what still waits for you. Then `threads run /AgentUpdate me '{ended: true}'`. If you stay responsible, say `{lasting: true}` instead, and keep listening.
