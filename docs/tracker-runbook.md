# Running the free 14-day tracker

Written for: whichever founder is handling tracker requests this week.

Someone asks, usually from the Rival Watch page: "Please track example.com for me for 14 days." Here is the whole job.

## Day 1

1. Check the store works: open `https://flittle.space/rival/?u=example.com`. If it shows a result, we can track it. If it says the store opts out, reply that we can't track that one and why.
2. Save the first snapshot:

   ```
   node tools/digest.mjs example.com
   ```

   It prints "first snapshot saved". Nothing to send yet.
3. Reply to the person: "Done. You'll get the first update tomorrow morning, then one every morning for 14 days."
4. Add them to the tracker sheet: name, contact, store, start date, end date (start + 14 days).

## Every morning (aim for before 9 am)

```
node tools/digest.mjs --all
```

This reads every tracked store, saves today's snapshot and prints one short message per store. Copy each message into WhatsApp to the person who asked. If a store had no changes, still send the message: "no changes" is useful information.

If a store prints an error, run it again on its own (`node tools/digest.mjs example.com`). If it keeps failing, tell the person today's update is late and look into it; that is exactly the kind of fix the paid Dashboard does automatically.

## Day 14

Send the last message, then: "That's the 14 days. If you'd like this to keep going every day, with history, alerts and logins for your team, that's Flittle Dashboard. Shall we set up a call?" Then delete their folder in `data/trackers/` unless they become a customer.

## Rules

- Only stores Rival Watch can read. Never work around a store that opts out.
- Snapshots are the person's request, not ours to publish. They stay in `data/trackers/`, which is never committed.
- When more than five trackers are running at once, it's time to automate sending (WhatsApp Business API). Raise it with the team.
