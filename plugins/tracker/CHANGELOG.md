# Changelog

## [0.71.0] - 2026-12-22

### Added

- A Stop button on every repeating task's DM and on both digests (Rackbops/rackbops-bot-plugins#420; Rod, 2026-12-22: "all DMs should have a stop button"). On a repeating task of any type -- scout, news, price, want-list, reminder, renewal -- the owner's copy carries it beside Reply, also when the run failed. It pauses the task exactly as Pause on the web does and answers, to the presser only, that `/task resume` starts it again; it never ends or deletes anything, and the DM and its other buttons stay. A one-off reminder or a research request has none, and a recipient's copy keeps its opt-out instead. Someone who has left the server can still press it. Pressed on a task on hold for failed DMs, it makes the hold the owner's own pause, so the task does not go on by itself when that person can be DMed again.
- The daily digest and the gift digest carry Stop too. The daily digest's stops that person's daily digest; the gift digest's stops that occasion's. Reminders and renewals still arrive.
- `/settings digest on:True` starts every digest you stopped again, and `on:False` stops the daily one. Setting an occasion's `digest` to `true` through the task API also lifts that occasion's stop.

### Changed

- Done, Snooze and a renewal's buttons, pressed on a paused task, now tell its owner how to resume it rather than only that it is paused.
- After Done, Snooze or a decision edits a repeating task's DM, Stop stays beside Reply.

### Schema

- No change. Still at 13. Stopped digests are kept in a side table, `digest_stops`, made on open; an older version ignores it, so rolling back is safe (and sends the digests again). Forget-me erases it.

## [0.70.0] - 2026-12-09

### Fixed

- A judged eBay look that city-hall refuses because it cannot forget eBay jobs now says so in its DM: "unchecked: the queue cannot forget eBay jobs yet." rather than "unchecked: the check failed." (Rackbops/rackbops-bot-plugins#414, the tracker half of Rackbops/docket#110). 0.66.0 said this was done, but the tracker still threw a plain error at both places it refuses such a Job, so docket never saw the refusal; both now throw docket's `ExecutorRefusedError` with `no_forget`. The run still fails uncharged and the listings still go out unchecked, as before. Live city-hall has forgotten eBay Jobs since Rackbops/city-hall#6, so this path most likely never fires today (inferred).

### Schema

- No change. Still at 13.

## [0.69.0] - 2026-12-07

### Changed

- A want-list watch takes a `confirm` word it searches for (Rod, 2026-12-07, on "The Innsmouth Conspiracy Investigator Expansion AHC81": "it seems to be catching on this, which is not confirm"). A one-word `confirm` entry that a Shopify or eBay-API watch searches for was refused, since every listing found there has it, so nothing would be double-checked; but that is what an empty field does too, so the refusal only stopped a watch from being saved. Such a word is now kept, on `/want`, the web editor and the task API, new or edited; the field's help on the web says it confirms every listing found there. `exclude` still refuses a searched word, which would leave out every listing.
- The web editor's "Not saved" names each field by the label the form shows, not the name `/want` and the task API use: "Double-check titles without" has "...", not `confirm` has "...". The task API's and `/want`'s refusals are unchanged.

### Schema

- No change. Still at 13.

## [0.68.0] - 2026-12-07

### Added

- A Done button on your task's web page (Rod, 2026-12-07: "why is there no done button here that archives the watch?"). Until now a task could only be marked done by answering one of its runs (`/task done` or a DM's Done button), which needs a run that has already reached you, is refused while the task is paused, and ends the task only for watches, price trackers and one-off reminders; so a paused watch could only be deleted, and a renewal, scout or news watch could never be ended as done. Done asks once, then ends the task as finished, the way docket ends one that is complete: it leaves your lists, its queued runs are dropped, and a DM about it that has not gone out yet is not sent. A check already waiting on the model is collected but what it finds is dropped; only a run that was interrupted mid-send may still send once. On a repeating reminder, Done ends the whole series (a DM's Done marks only that day's run); the confirmation says it stops for good. Its history and findings stay on its page, with Delete still offered. It works on active and paused tasks of every type.

### Schema

- No change. Still at 13.

## [0.67.0] - 2026-12-07

### Changed

- Scout and news DMs are no longer cut short (docket 0.35.0, Rackbops/docket#168; Rod, 2026-12-06: "docket is truncating, why?"). Each scout explanation and "Fewer than 5" note, and each news summary, was cut at 300 characters with "...", and a DM past one Discord message dropped its last lines. The caps are now 900 (the model is asked to stay under 450), and a long scout or news DM is split between lines into several messages, as want-list DMs already are.
- `@rackbops/docket-core` and `@rackbops/docket-types` move from `^0.34.0` to `^0.35.0`.

### Schema

- No change. Still at 13.

## [0.66.0] - 2026-12-04

### Changed

- Scouts and news watches no longer give up on a shop after a wrong page (docket 0.34.0, Rackbops/docket#166). Rod's scout of 2026-12-04 got through DXL and Cabela's with Firecrawl's plain fetch but opened DXL's not-found page and a Cabela's promo page, then listed DXL as refused. A not-found page, or one that opens without the items needed, is now a wrong address: the run searches the site for its listing page and tries at most two more addresses a search found. Only a 403, block, CAPTCHA, challenge page or sign-in wall counts as a refusal in the scout's "Could not open" line.
- Meant to make a judged eBay look that city-hall refuses because it cannot forget eBay jobs say so in its DM, rather than only "the check failed" (docket 0.34.0, Rackbops/docket#164, Rackbops/docket#110). It did not: the tracker still threw a plain error there, so the DM still said "the check failed". Fixed in 0.70.0.
- `@rackbops/docket-core` and `@rackbops/docket-types` move from `^0.33.0` to `^0.34.0`.

### Schema

- No change. Still at 13.

## [0.65.0] - 2026-12-03

### Changed

- Scouts and news watches now reach shops that refuse the model's plain page fetch (docket 0.33.0, Rackbops/docket#160; Rod, 2026-12-03: "fix the issues that the watches are having accessing web sites"). That morning's scout reported that DXL's and Cabela's pages returned 403 and that a guessed Duluth Trading address returned 404. A page that refuses WebFetch is now read once more through Firecrawl's plain fetch (`proxy: "basic"`, never a disguising proxy, never eBay), the way web research has done since docket 0.11.0. Runs find a page's address by search or from a page's own links instead of guessing it. A scout's DM ends with "Could not open (refused automated reads): ..." when a site refused both, whatever the number of finds. A news watch's reviewer opens only the pages it was given.
- A long research summary no longer pushes every finding out of the DM: the first finding's line is kept (docket 0.32.0, Rackbops/docket#158).
- `@rackbops/docket-core` and `@rackbops/docket-types` move from `^0.31.0` to `^0.33.0`.

### Schema

- No change. Still at 13.

## [0.64.0] - 2026-11-16

### Added

- Every new-task form in the web area can be filled in from a link (Rod, 2026-11-16: "Can we document an API contract to pre fill a docket watch?"). `/new/wantlist?name=...&source=ebay,nobleknight&target_ebay=...&max=350&judge=no` shows the want-list form with those fields filled in and those places ticked; the same works for `/new/reminder`, `/new/renewal`, `/new/price`, `/new/research`, `/new/scout` and `/new/news` by their own field names. The link only fills the form: nothing is made until the person presses the button, through the usual post with the session's CSRF token. Only the form's own fields are taken (a choice only to one of its options, a place only to a real place), and a want-list link may use the task API's `target` for a watch of one place. The README's "A new task's form filled in from a link" is the contract, and a test holds its want-list field table to the form.

### Schema

- No change. Still at 13.

## [0.63.0] - 2026-11-15

### Added

- The model can check a want-list watch of several places (Rod, 2026-11-15: "start it right after 59"; docket 0.31.0). `judge: yes` with several places is no longer refused, and the web form keeps its "Check listings with the model" choice when several boxes are ticked. Each look reads every place that is due; the model then checks everything they found in one look, and one DM tells the ones worth a look, each by its own place. The model may open listings only on a page, Noble Knight or BGG place's own site, never eBay's. A judged watch with an eBay API place (searched with this bot's eBay keys) among several has its city-hall Job erased within six hours (`forgetAfterSeconds`), as a judged eBay watch's is.

### Changed

- A watch of several places made without `judge` now follows the same default as a watch of one place: checked by the model where the model runner is set up (each check counts against the daily model budget), as `/want`, the task API and tracker-mcp do for one place. Before, several places always made a plain watch. Watches already made keep their kind. `notes` is accepted with several places for the same reason.
- The 6-hour clearing of eBay's lines (0.62.0) also takes several indented note lines under one eBay listing, not only the first.

### Schema

- No change. Still at 13.

## [0.62.0] - 2026-11-15

### Changed

- Want-list DMs show every listing a look takes, up to 20, past one Discord message (docket#152, Rod's choice of 2026-11-15: "several messages at once"). They come from docket 0.30.0 (released inside 0.31.0) and go out in several messages as 0.60.0 sends them, with Done on the last. Until now a judged eBay look with long notes showed four or five of its listings, and the clip at 2,000 characters lost the rest and the "Press Done" line.
- The 6-hour clearing of eBay's lines from a recorded DM of a watch of several places now works to docket's want-DM length (`MAX_WANT_DM_CHARS`, 24,000) and no longer to 2,000. A long DM keeps every other place's line. Only a DM within reach of that length gives up its last lines to make room for the note.
- The same clearing takes a judged listing's indented note line ("  looks right: ... Seller: ...") with its eBay listing, so no seller name stays. Not reachable yet, since a judged watch looks in one place, but docket 0.31.0 can judge several.
- `@rackbops/docket-core` and `@rackbops/docket-types` 0.31.0 (from 0.29.0). 0.31.0 also carries a judged watch of several places, which this tracker does not offer yet.

### Schema

- No change. Still at 13.

## [0.61.0] - 2026-11-15

### Added

- One want-list watch can look in several places (Rod, 2026-11-15, on the web area's New want-list watch form: "This should be check boxes for multiple selections, not single pull down choices"). The form's "Where to look" is now a box for each place (a listing page, BoardGameGeek, eBay, Shopify, Noble Knight), each with its own box below for its target (the page's address, the BGG game, the words to search eBay or Shopify for, which default to the name, or the Noble Knight product page). Over the task API (not Discord's `/want`, whose `source` is still one choice), `source` takes one place as before or several separated by commas (`page,ebay`), with `target_page`, `target_bgg`, `target_ebay`, `target_shopify` and `target_nobleknight`; with one place, `target` works as before. The watch is stored as docket 0.29.0's `WantConfig`: its first place in `source`/`target` and the rest in `also`, so every watch made before reads as it did. One look reads every place that is due, all of a look's new listings go out in one DM, a listing is never told twice (the same copy on two sites is two listings), and one Done stops the watch everywhere. A watch of several places looks as often as its most often read place by default (any 1 to 168 hours); Shopify's paid search in one is read at most every 24 hours (`everyHours`). It is a plain watch: one the model checks (`judge: yes`) looks in one place, so the API refuses `judge: yes` with several, and the web form, whose judge choice defaults to yes where the model runner is set up, leaves it out when more than one box is ticked. A field error names the place's own box (`target_bgg`) on the web form and for several places. Only the first place is read when the watch is made. Places are fixed once made; an edit keeps them.
- `GET /tasks/<id>` shows a watch of several places' `places`, each shaped as the watch's own `source`, `target` and inbox fields (additive). `GET /types` lists the five `target_<source>` fields, and `source`'s options are no longer an `enum`, since one string may name several.

### Changed

- Every path that read a watch's one source reads each place: listings sent in through `POST /tasks/<id>/listings` go to the watch's inbox place for their site; an eBay alert email reaches an eBay inbox place among several; duplicates (#390) match when any one place repeats any one of another watch's; the 6-hour clearing of eBay's listings from a recorded DM takes out only the eBay lines of a watch with other places, keeping theirs; the edit page and the confirmation name every place.
- A form body may now be up to 40 KiB (was 32 KiB): the new want-list form, with a target for each place, is the longest editor form.
- `@rackbops/docket-core` and `@rackbops/docket-types` 0.29.0 (from 0.28.0): `WantConfig.also` and the several-place run.

### Schema

- No change. Still at 13.

## [0.60.0] - 2026-11-15

### Changed

- A DM longer than one Discord message goes as several messages in a row (docket#152, Rod's choice of 2026-11-15: "several messages at once"), split between lines, a break before a listing ("- ...") taken first so a listing and its note stay together; the buttons ride on the last part, whose message id is the delivery's. Up to 25 parts (a cap: a typical 20-listing want DM takes 8 to 11); a single line too long for a message is cut as before. Until now every DM was cut at 2,000 characters, so a judged eBay look with long notes lost the end of its listings and its Done button. A failure of the first part is read as before; once a part went out, a later failure settles the send unconfirmed and is never resent, so no part arrives twice. Docket's want DMs show every listing a look takes from the docket release after 0.29.0; until then they stay within one message.

### Schema

- No change. Still at 13.

## [0.58.0] - 2026-11-15

### Added

- Save a scout finding as a gift idea (docket 0.27.0, docket#101, #386). The owner's copy of a scout or news run's DM carries "N. Save as gift idea" on each item of that run whose stored finding its address matches, numbered as the DM numbers the items (none on an eBay finding); a press saves the finding to the presser's own gift list as an `idea` item linked back by `source: {kind: "scout", ref: "<task>/<finding>"}`, answers ephemerally "Saved as a gift idea" (with a `/gifts` link when the web area is set up), and "Already saved as a gift idea" when a live item is already linked; another person's press is refused. `POST /api/v1/gifts/finding-ideas` `{taskId, findingId, title?}` does the same from the task API for the owner's finding of any task type (research too; the button is on scout and news DMs only): `201`, `409 already_saved`, `404` for a task or finding not the caller's. Neither ever writes the task or its findings. `GET /tasks/<id>`'s `findings` carry each finding's `id` (additive).
- The watches a gift follows (docket#101): `POST /api/v1/gifts/items/<id>/watches` `{expectedRevision, watchTaskIds}` links an item to the caller's own price and want-list watches through docket's `linkGiftWatches`: live ones only (not deleted, not done), or ones the item already follows (`400 invalid` for any other id, type or a finished watch, `409` when stale, `404` for a missing or another person's item). An item create, `PATCH` or batch row that names `watchTaskIds` is now `400 invalid`: docket's record checks cannot see tasks, so this route is the one way to set it. On the web, `/gifts/items/<id>` shows the item, "From scout: <task>" for one saved from a finding, its watches by title, and a form to pick them; each gift on `/gifts` links to it, and a new "Ideas not given to anyone yet" list shows items with no gift.
- Import a list of gifts (docket#102): `POST /api/v1/gifts/import/review` (`read_gifts`: it writes no gift record; with an `Idempotency-Key` its answer is kept like any API answer) parses a CSV or a one-gift-a-line list and reviews it against the caller's people and occasions, with a `reviewToken`; `POST /api/v1/gifts/import` (`write_gifts`) brings in only the approved rows of the review the token names (`409 stale_review` otherwise) and answers each row's outcome. Re-importing the same rows creates nothing twice. Text up to 200 KiB in a body up to 640 KiB (over either, `413` and on the web page alike: "That list is too large: import it in parts."). On the web, `/gifts/import` (linked from `/gifts`) reviews the pasted list, offers a checkbox on each ready or new row and imports the ticked ones.
- Gift digests (docket#103): the web occasion form takes a shop-by day and a "Send me a digest" checkbox (the API already passed `deadline` and `digest` through). On each notify tick, each registered person with an opted-in live occasion gets docket's `decideGiftDigest`: at most one DM a day per occasion at their preferred hour, when someone still needs a gift or a gift is awaiting arrival and that changed or the shop-by day is near, naming people and counts only (no price, note or item title). Claimed once with `gift-digest:<occasion>:<day>` before sending; never calls a model. Before the person's hour or once an occasion's digest went today, nothing of the ledger is read. Off whenever the daily digest is (`digest: false`).

### Schema

- No migration; still at 13. A new table `gift_digest_state (owner_id, occasion_id, sent_on, fingerprint)` is made `IF NOT EXISTS` with the other gift tables (additive, as they are), and forget-me erases it.

## [0.57.0] - 2026-11-14

### Fixed

- `/want source: nobleknight` (0.52.0) refused every product page: the bot's Fetch port hands a page back rebuilt for price extraction, which takes the markup apart, so docket's `nobleKnightSource` found no copy rows it could read and counted a changed layout ("I could not read Noble Knight's page just now"). Rod's first two watches failed that way on 2026-11-14. A Noble Knight read now asks the port for the page as sent (a new `RAW_BODY` directive, never sent, like `NEVER_EBAY`), still fenced and capped at 3 MB. Every other read is rebuilt as before. The tests had faked the port, so they never saw the rebuild; one now reads through the real fenced fetch. A raw read refuses a redirect to another site, so no other site's page reaches Noble Knight's parser.
- The shop check could let an unchecked Shopify listing through (docket#128, the release blocker for docket#120). With the execute lane off, the shop list was not passed to Shopify watches at all, so they told every listing unmarked, even from a flagged shop. It is now always passed: a shop that passed is told, a flagged one is kept out, and one with no fresh check is held, its request kept until the lane runs it. A check is recorded only when its run reports a web search (docket 0.28.0's `webSearches`, from the CLI's `modelUsage`, which the result now carries through: `readJobResult` keeps it). A flagged shop stays flagged after a re-check that finds too little. Every "ok" and "unknown" stored before this is dropped once on start, so each such shop is checked again; a flagged shop stays flagged. **Deploy docket-runner with Rackbops/docket-runner#63 first**: an older runner passes no `modelUsage`, so every check counts no search, records nothing, and is asked (and charged) again on each look while every Shopify listing stays held.

### Changed

- `@rackbops/docket-core` and `@rackbops/docket-types` 0.28.0 (from 0.27.0): a want-list watch holds a listing priced at 150% or more of its usual price (docket#144), kept as a `price-spike` finding and never DMed; Noble Knight pages are read in linear time on any body.

### Schema

- No version change; still at 13. A new table, `shop_check_marks`, made IF NOT EXISTS beside the shop tables, holds the one-time mark above; it names no person.

## [0.56.0] - 2026-11-13

### Changed

- The research help texts stop offering Bluesky as a searched platform (#400; Rackbops/docket#125, roshne's decision of 2026-11-13: Bluesky's public search refuses automated readers, so docket 0.27.0 leaves it out of the `auto` set and searches it for nobody until a Bluesky service exists). `social`'s error text, the web form's help and the README name YouTube, TikTok and Instagram and say `bluesky` is accepted but not searched; the `/research` option's example names YouTube and TikTok. `bluesky` is still accepted, so an older request keeps working, and the confirmation reply names only what docket will search (`socialPlatforms`) and, from docket's own filter, what the list named that it will not ("social posts from YouTube (Bluesky is not searched)"; a list of Bluesky alone reads "no social posts (Bluesky is not searched)"). The stored value is unchanged. Needs docket-types 0.27.0 or later for the help texts and the tests to be true (the reply follows `socialPlatforms` either way), which 0.54.0 pins.

### Schema

- No change. Still at 13.

## [0.54.0] - 2026-11-13

### Added

- Filter groups (docket 0.27.0, docket#98, #386): a gift group may be `filter: {"labels": [...]}` instead of a list, its members the owner's live people carrying every label. It round-trips through the task API's group create, read and `PATCH` (`filter: null` turns it back into a list; docket's refusals are `400 invalid`), the sync preview resolves it over every recipient of the owner -- the list docket's `applyGiftSync` resolves it over again -- so a label moving moves the `previewToken`, and `POST /gifts/groups/<id>/members` refuses one with `409 filter_group` before any dry run or write. On the web page a group can be made from labels, the occasion form previews and saves its matches, and the overview's group filter and choices show it with its labels.
- Roll over to next year (docket#99): `GET|POST /api/v1/gifts/occasions/<id>/rollover` previews next year's occasion (title, date, shop-by day, roster with each staying person's target and budget, who is left off, and the picked unbought gifts, `?ideaIds=`) with a `previewToken`, and makes exactly that preview, refused as `409 stale_preview` once the token no longer names it. A second rollover to an occasion that already exists (a live one of the same kind, title, year and date) is refused with `409 occasion_exists` whether or not an `Idempotency-Key` is sent; a retry with the same key replays the first answer (api.ts). Another person's occasion is the unknown 404. Under the delegation operations `read_gifts` (GET) and `write_gifts` (POST). On the web page, "Roll over to next year" on each occasion opens a review with the gifts to pick and a Set it up button that posts through the same code.
- Duplicate warnings (docket#100): `POST /gifts/allocations` and a batch's allocation create ask docket's `giftDuplicates` first, and so does a `PATCH` or batch update of an allocation that changes its item, occasion or people (checked as an edit). Not checked (known gaps): a sync's `reassign` decision, restoring an archived gift, and a `PATCH` to an item's link or product key. Docket refuses no write for a warning; this is the host's "shown when allocating" step: a warning the body's `repeatOf` does not name is `409 possible_duplicate` with the report (`warnings`, `possible`) and nothing is written, and resending with `repeatOf` set to the warned ids is the owner accepting it (stored on the gift); no refusal is kept under an `Idempotency-Key`, so the resend may reuse the key. Possible duplicates alone never refuse and come back on the `201` as `duplicates`. The web page's gift form shows the warnings and a "Give it anyway" that saves with `repeatOf`; `/gift idea` names a possible duplicate in its answer, and a warning would plan nothing and point to the web page.

### Changed

- `@rackbops/docket-core` and `@rackbops/docket-types` 0.27.0 (from 0.26.0). docket's `previewGroupSync` now takes the owner's recipients; every roster preview on the web page resolves filter groups first.

### Schema

- No change. Still at 13.

## [0.53.0] - 2026-11-13

### Added

- A finding's tags on the task's page and in the task API (#396). `GET /api/v1/tasks/<id>`'s `findings` entries carry `tags`, the finding's tags as stored (additive: nothing existing changes), and the task's page shows them after each finding's time, escaped. A social post finding's tags include `social` and its platform, and once docket#124 is released also `published:<date>` and `read` or `snippet` when the run gave them; until now tags reached the database and nothing else.

### Schema

- No change. Still at 13.

## [0.52.0] - 2026-11-13

### Added

- `/want source: nobleknight` (Rod, 2026-11-13: "make sure that https://www.nobleknight.com/ is a trusted seller and is included in board game want tasks"; docket 0.26.0's `nobleKnightSource`, Rackbops/docket#133). `target` is a Noble Knight product page's address, kept in its one form `https://www.nobleknight.com/P/<id>`; the page is read once at once ("Noble Knight has N copies in stock now"), and each look reads it in USD. Each copy in stock is a listing with its grade, note and sale price, Noble Knight Games named as the seller, so a new copy is told once; no shop check runs. A `currency` other than USD is refused, on the create and on an edit. The web editor offers it ("Noble Knight Games: a product page I paste"), the edit page shows "Noble Knight's page <address>", and the duplicate check (#390) matches two watches of one product whatever form of its address each was given.

### Schema

- No change. Still at 13.

## [0.50.0] - 2026-11-13

### Added

- `/gift` (Rackbops/docket#94, #385): quick capture on your own gift list from Discord. `/gift idea` plans a gift for a person on an open occasion, or saves it as an idea noted "For <name>"; `/gift bought` records a planned gift as bought, found by its title (and person or occasion when more than one matches), priced in the occasion's own currency digits and dated in your time zone; `/gift needs` says who on an occasion still needs a gift, by the same coverage rules as the web page and the task API. Every answer is ephemeral, with a link to `/gifts` when the web area is set up. A new command name: the bot registers it on the next start.

### Schema

- No change. Still at 13.

## [0.49.0] - 2026-11-13

### Added

- Gifts in the web area (Rackbops/docket#94, #384): `/gifts`, the family overview of one occasion -- how many people are at each stage (needs planning, planned, purchased or awaiting, ready, given, skipped) by docket's coverage rules, each person with their groups, the budget and the occasion's gifts, and money per currency over every occasion -- filtered by occasion, person or household, group and stage. Forms add a person or household, a group, an occasion (previewing who it covers first), a gift and a purchase; `/gifts/occasions/<id>/sync` reviews and applies an occasion's sync with its groups, one choice per affected gift. Only the owner's own ledger is ever read or written; nothing is posted to Discord. A "Gifts" link joins the top bar.

### Schema

- No change. Still at 13.

## [0.48.0] - 2026-11-13

### Added

- Duplicate check on the task API (#390). `POST /tasks` refuses with `409 duplicate` a new task that looks for the same thing as one of the owner's active or paused tasks, naming them in the message and in a `duplicates` list (`id`, `title`, `status`, `type`), unless the body carries `allowDuplicate: true`. The same thing means a want-list watch (plain or judged) with the same source and search: an eBay or Shopify search's words (the name when no target is given), a BGG game's id, a page's address, or an inbox eBay or BGG watch's words; a news watch with the same subject; or a price with the same page. Words are compared trimmed, lower-cased and with runs of space as one. `POST /tasks/validate` takes `allowDuplicate` too and answers `duplicates` (empty when none), saying so in its message, without refusing. Reminders, renewals, scouts and research requests are not compared. On 2026-11-11 a setup prompt run a second time through the ChatGPT connector made six copies of existing watches, each of which DMed every current listing again. The check is read outside the write queue, so two creates sent at the same instant can both pass it. Discord and the web editor do not check yet.

### Schema

- No change. Still at 13.

## [0.47.0] - 2026-11-13

### Added

- Gift routes in the task API (Rackbops/docket#94, #383): the owner's gift ledger under `/api/v1/gifts/` -- recipients, groups and their members, occasions and their rosters, items, purchases and allocations, the reviewed roster sync with an occasion's groups, an occasion's coverage, budget and cost, and spend per currency, plus a batch of up to 25 writes with an outcome per row. Writes take an `expectedRevision` (a stale one is 409 and changes nothing) and `Idempotency-Key`. Another person's ids are the unknown record's 404, and sharing a task gives no gift access. Two new usr delegation operations, `read_gifts` and `write_gifts`, cover every gift read and every gift write; a service link made before 0.47.0 does not cover them until it is made again. `GET /capabilities` lists them under `gifts`. No model call and no runner.

### Schema

- No change. Still at 13.

## [0.46.0] - 2026-11-12

### Added

- Shop checks for Shopify watches (Rackbops/docket#120, plan item 162; docket 0.25.0). Before a Shopify watch tells a listing, its shop needs a fresh verdict from one web search, "is <shop> a legitimate website", run as a `claude -p` Job through city-hall on the execute lane (WebSearch only, 4 turns, 0.10 USD, charged to the owner of the watch that asked first; a usage limit or a refused credential is not charged). A shop that passes, with at least one source behind it, is told for 6 months, then checked again (a pass with no source counts as too little found). A flagged shop's listings are not DMed: each is kept as a finding marked `shop-flagged`, and the shop is checked again after 6 months. A shop the search says too little about is DMed marked "unvetted shop -- check before buying" and checked again after 30 days. A listing whose shop has no verdict yet is held, and when the verdict lands its watch runs again at once, unless a run is already due or a follow-up waits, when that run tells it (the extra run does not count against the owner's own run-now allowance). At most 5 checks are asked for per look. One check is sent at a time; one whose owner is at a daily ceiling waits without holding up anyone else's, and one with no answer 48 h after it was sent, or given up by the paused-runner cap, is dropped, its listings held until the next look asks again. While the execute lane is off, Shopify watches send as before, unchecked and unmarked.

### Changed

- Needs docket 0.25.0.

### Schema

- Still at 13. Three new tables, `shop_checks`, `shop_check_requests` and `shop_check_waiters`, are made on start when absent, outside the numbered schema, so 0.44.0 and older still start against the database after a rollback (they never read them). Forget-me erases a person's check requests and waiting watches; the verdicts name no one and stay. No existing table, index or row changes. After a rollback, an older forget-me does not erase the two new tables' rows (a later 0.46.0 drops a request whose owner is gone), and a waiting watch's queued shop run counts against its owner's run-now allowance.

## [0.44.0] - 2026-11-11

### Added

- The gift ledger's store (Rackbops/docket#94, #382; docket 0.24.0): docket's `GiftStore` port on the tracker's SQLite database, passing every `GIFT_STORE_CONTRACT` case. Nothing reads or writes it yet: the task API, the web page and the `/gift` commands come in later releases. Forget-me erases a person's gift records, their history and their idempotency keys.

### Changed

- Needs docket 0.24.0.

### Schema

- Still at 13. Three new tables, `gift_records`, `gift_events` and `gift_idempotency`, are made on start when absent, outside the numbered schema, so 0.43.0 and older still start against the database after a rollback (they never read the gift tables, and their forget-me does not erase them). No existing table, index or row changes.

## [0.43.0] - 2026-11-10

### Added

- Social platforms for research (Rackbops/docket#107; docket 0.23.0). `/research` takes `social` and `since`. `social` is `auto` (the default: the research searches YouTube, TikTok, Instagram and Bluesky for what people say when the question asks what people recommend, think or experienced), `none`, or the platforms to search, separated by commas (`youtube`, `tiktok`, `instagram`, `bluesky`; `yt`, `ig`, `insta` and `bsky` are read too; `off` and `no` mean `none`). Reddit is never read and is refused by name. `since` is a day (`2026-09-01`, `3 months ago`, `a week ago`), on or before today in your own zone: posts before it do not count. Neither goes with `sources: browser`, whose pages come from your browser and search no platform (`auto`, the default, passes). The web form and the task API take both on a new request (`GET /types` lists them), and `settings.social` (the list or `none`; `auto` is not written) and `settings.since` (the day, as an instant) read them back. The confirmation names the platforms, or none, when `social` was given, and the day when `since` was.

### Changed

- Needs docket 0.23.0. Every web research request's first pass now gets 20 turns in place of 15 and the social rules (`social: none` restores 15 turns and the 0.42.0 prompt text; the Job's result schema carries the post fields for every run); its DM may carry a "Social:" line naming each platform searched, empty, unavailable or skipped, Reddit always unavailable; a finding from a post shows its platform, date and whether the post was opened; a stock, price or availability claim resting on posts alone moves to the DM's uncertain list. The 1 USD cap per run is unchanged. A request made with `sources: browser` searches no platform, as before.

### Schema

- No change. Still at 13.

## [0.42.0] - 2026-11-08

### Added

- Judged eBay API watches (L1 of #368). An eBay API watch is judged like any watch since this release (default yes while the model runner is set up; `judge: false` keeps it plain). Its judge Job carries the listings to city-hall, so the tracker sends that Job with `forgetAfterSeconds: 21600`, and city-hall erases its prompt and answer 15 minutes after it ends, never later than six hours after it was submitted (Rackbops/city-hall#6, Rod's choice of 2026-11-08: "Queue wipes eBay jobs"). A city-hall that answers without `forgottenAt` does not forget: it keeps that one Job, the error is logged, and the admins are told once for each such job (`city-hall:no-forget:<job id>`) to remove it by hand before a runner takes it; after a restart another may land the same way. Until the bot restarts, no other judged eBay Job is sent: those looks fail uncharged and, after docket's one retry, send their listings unchecked, as a plain eBay watch does; other model runs go on. Deploy city-hall#6 first. The watch keeps only the item numbers it holds for its next look and re-reads each through eBay's getItem (docket 0.22.0).
- Notes on a judged watch (L3 of #368). `/want` takes `notes`: in your own words, what counts and what to skip, at most 500 characters, given to the model with each look. Refused on a plain watch. The web editor and the task API take it on a new watch and on a judged watch's edit (an empty one or `-` clears it), `settings.notes` reads it back, and `GET /types` lists it.

### Changed

- The `/want` confirmation for an eBay API watch says whether the model checks its listings.
- A judged look whose result city-hall erased before the tracker read it, or a resubmit under a key city-hall already forgot, says so instead of an unreadable result or another prompt.
- On the web, a new eBay API watch with words to double-check needs judge set to no, as a page or Shopify watch always has (the form sends judge, preset to yes); before, an eBay API watch was made plain whatever it said.
- Needs docket 0.22.0: a judged eBay watch's held item numbers, and a news watch re-alerting on a changed detail (docket#104).

### Schema

- No change. Still at 13.

## [0.41.0] - 2026-10-30

### Added

- Notes on a news watch (docket#86, for the Platinum Blonde and Rhythm Corps pilots of #368). `/news new` and `/news edit` take `notes`: in your own words, what is worth sending -- who it is for, what to skip, what to point out -- at most 500 characters; `-` clears it on an edit. Both the search and the review read it. The web editor and the task API take it on a new watch and an edit (an empty one clears it), `settings.notes` reads it back, and `GET /types` lists it.
- A news DM shows each item's release date, price and availability when the search finds them, and a Note: line for what your notes ask to point out; the review drops an item with a detail its page does not bear out.

### Changed

- A news DM shows no link but each item's page and a show's tickets: a summary, date, detail or show field holding a link is left out, and an item whose title holds one is not sent. Needs docket 0.21.0.

### Schema

- No change. Still at 13.

## [0.40.0] - 2026-10-30

### Added

- Confirm words on want-list watches (docket#87, the Arkham pilot of #368). `/want` takes `confirm` and `unconfirmed`: words or phrases separated by commas, at most 300 characters each. A listing whose title has no `confirm` word is read in full where its source can (eBay's getItem for an eBay API watch: its item specifics and description), then DMed if that has one, left out if its title or full listing has an `unconfirmed` word, and otherwise DMed marked `check: not confirmed as "..."`. The confirmation says so. The web editor and the task API take both fields on a new watch and an edit (an empty one clears it), `settings.confirm` and `settings.unconfirmed` read them back, and `GET /types` lists them. For a plain watch only: with `judge: true` they are refused (but an eBay API watch is never judged, so it takes them whatever `judge` says), and with `judge` left out they make a plain watch; the web editor always sends `judge`, so set it to no there. `unconfirmed` needs `confirm`, and for a Shopify or eBay-API watch a one-word `confirm` entry that it searches for is refused.

### Changed

- Membership is checked through the host's own member lookup when the bot offers one (`HostApi.member`, rackbops-discord-bot#623), so after a restart the task API, the web area and intake no longer wait for someone to use a command or button before they can check (the 503 `membership_unknown` ChatGPT showed). On an older bot, nothing changes. The 503's message now says the restart case applies to an older bot only.
- A one-off reminder answered done is now finished (docket 0.20.0, docket#89); it stayed active before, and a second done was refused as already answered.
- An eBay API watch reads each new listing in full once (at most 20 a run, together), so its DM lines show shipping too ("4.99 USD shipping", "free shipping"). Nothing of the read is kept but that shipping text in the DM, which is cut after six hours like the rest of an eBay DM. Needs docket 0.20.0.

### Schema

- No change. Still at 13.

## [0.39.0] - 2026-10-30

### Added

- News watches (plan item 153, docket#78; the Platinum Blonde and Rhythm Corps pilots of #368). `/news new` takes a `subject`, what counts (`include`), what never counts (`exclude`), how to tell it apart (`disambiguate`), `shows` and `every` days (default 7). Each run searches the web for items from the last 30 days; repeats, eBay links and excluded items are dropped in plain code, and a second run checks each remaining item against its own page before only the kept ones are DMed, each kept as a finding. A run with nothing new sends nothing and says "no news" in its history. `/news edit` changes one, and the web editor (`/new/news`) and the task API (`POST /tasks` with `type: "news"`, `PATCH`, `POST /tasks/validate`, `GET /types`, and `limits.newsWatches` in `GET /capabilities`) take the same fields; `POST /tasks/<id>/run` runs one now. Made only while the model runner is set up; at most 3 per person; each run counts against the daily model budget, up to 1.50 USD for the search and 0.75 USD for the review, each try (a failed try is retried once). Three failed runs in a row are told once. Needs docket 0.19.0.

### Schema

- No change. Still at 13.

## [0.38.0] - 2026-10-29

### Added

- Exclude words on want-list watches (docket#77, the Arkham pilot of #368). `/want` takes `exclude`: words or phrases separated by commas, at most 20; a listing whose title has any of them, as whole words in that order, is left out before it is DMed or judged, from every source, and the confirmation names them. The web editor and the task API take the same field on a new watch and an edit (an empty one clears it), `settings.exclude` reads it back, and `GET /types` lists it, so the plain-language intake can set it too. For a Shopify or eBay-API watch, a one-word entry that is one of the words searched for is refused, since it would leave out every listing. eBay API watches stay unjudged. Needs docket 0.17.0 or later (the tracker pins ^0.18.0).

### Schema

- No change. Still at 13.

## [0.37.0] - 2026-10-29

### Added

- The task API's writes can be retried safely and made conditional (rackbops-bot-plugins#369, for the ChatGPT client of #368). A write that carries `Idempotency-Key` is done once: a retry with the same key and request within 24 hours gets the first answer again (`Idempotency-Replayed: true`), the same key for another request is `409 idempotency_conflict`, and one sent while the first still runs is `409 idempotency_in_progress`. Only a successful answer is kept, so a refused write can be retried; one that failed partway answers `500 outcome_unknown` to a retry, since it may have made its change. Every task now shows a `version` (and an `ETag`), which moves when its title, settings, schedule, status or capabilities change, not when it runs (unless the run finishes the task); `If-Match` on an edit, delete, pause or resume refuses with `412 version_mismatch` when the task changed since it was read. Both headers are optional; a client that sends neither sees only the new `version` field and `ETag` header.
- The task API takes usr delegation tokens (rackbops-bot-plugins#370), so tracker-mcp can act for a signed-in person. Off until `TRACKER_API_DELEGATES` names the acting services' usr key ids. Such a token is checked offline against usr's JWKS (`typ` `dlg+jwt`, `aud` the tracker's usr app, unexpired with at most 30 minutes left, give or take a minute of clock skew, a listed `act.sub`), acts for the registered person linked to its `sub`, and does only the operations its `scope` names (`tracker:list_tasks`, `tracker:create_task`, ...): `403 insufficient_scope` otherwise. usr's keys out of reach is `503 usr_unavailable`. `trk_` tokens work as before; `GET /me` shows a delegation's acting service in place of a token. The token carries no roles, so the acting service must check `tracker:member` itself (tracker-mcp does, on every OAuth refresh).
- `GET /tasks` pages (rackbops-bot-plugins#369): `limit` (1 to 200) and the `nextCursor` it answers, sent back as `cursor`. Every task still there is listed exactly once across pages, even when tasks are made or deleted between them. Without `limit` it answers every task, as before.
- `GET /capabilities` (rackbops-bot-plugins#369): the types and their fields (as `GET /types`), the owner's zone and preferred hour, the caps on tasks per person, the page size and request limits, and which sources are set up (`runner`, `bgg`, `ebay`, `shopify`, `mail`, `webArea`) as true or false, never a configured value. A delegation token needs `tracker:get_capabilities` for it.
- `POST /tasks/<id>/run` (rackbops-bot-plugins#369): one extra run now, off the schedule, for a repeating reminder, a price, a want-list watch or a scout; at most 10 a day per person (`409 limit_reached`), and `409 cannot_run_now` for a one-off, a renewal, a research request, a task with a run already due or one waiting on a retry. The owner's pause drops a run now not yet taken. A reschedule of a paused task no longer takes a queued run now, a follow-up or a snooze's run for its held scheduled run (`heldRuns`). Delegation tokens name it `run_task`. Needs docket-core 0.18.0 (`runNowKey`).
- Delivery state per run in `GET /tasks/<id>`'s history (rackbops-bot-plugins#369): each run's `delivery` says whether its message was delivered, failed (with the reason), is unconfirmed or still sending, had nothing to send, or has not run, with each copy's status; a recipient's view lists only their own copy.
- `POST /tasks/validate` (rackbops-bot-plugins#369): a create's body checked and nothing written. A reminder, a renewal or a scout gets its create's every check before the write, and its first two runs in the owner's zone (`firstAt`, `thenAt`); a price, a want-list watch or a research request only its fields and the live-task cap. Delegation tokens name it `validate_task`.

### Schema

- 13: adds `api_idempotency`, purely additive. Forget-me erases a person's rows. A database at 13 is refused by 0.36.0 and older, so going back to 0.36.0 needs the database backup taken before the upgrade.

## [0.36.0] - 2026-10-29

### Changed

- Adopts docket 0.16.0's audit fixes (rackbops-bot-plugins#364). The store settles a delivery only while its status is the one the caller read, deletes a run only while no event has landed after the last one read (an unknown event id refuses), lists equal-time series points in insertion order, and returns no points for a limit below 1. An edit to a task's schedule is checked against the task's type, so a reminder can no longer be given a `poll` schedule. A price watch's `near` text is checked with docket-types' `patternProblem` when it is saved. Deleting a task, or a research request's fuller pass, keeps a run whose Job went out mid-delete. A reply that docket refuses for consent is answered, not thrown. On docket 0.16.0, so scout item keys drop per-view parameters (an item remembered under a `utm_*` URL is reported once more), a price the page declares in another currency is a miss, and an eBay watch in a non-USD currency warns at once.

### Schema

- No change. Still at 12.

## [0.35.0] - 2026-10-24

### Changed

- The plain-language intake may search the web, and nothing else, so a request that hangs on a public fact gets it looked up: asked "what time do they play?" for a game tomorrow, Clerk finds the kickoff and suggests a time instead of telling the person to look it up. No page is opened. A turn's caps rise to 8 model turns, 0.25 USD and 120 s; it is told to search at most twice, keep the person's own details out of a search, and copy no link into its reply (rules the model follows, not filters in code), still inside the 5-minute wait, and each turn is still one call, now up to 0.25 USD, against the daily budget. On docket 0.15.0, which also carries docket's audit fixes: research on pages your browser sent searches but opens no other page, a price read of 0 is a miss (and a stored baseline of 0 is replaced by the next real read), and a price is read differently in a few cases: "$12.99 2 left" is 12.99, and a JSON-LD price "29.990" is 29.99.

## [0.34.0] - 2026-10-21

### Added

- The plain-language intake (plan E10). With `TRACKER_INTAKE` set to `admins` (or `everyone`), a person DMs Clerk what they want in their own words; Clerk asks one question at a time, then shows a draft with Save, Change and Cancel. Only Save makes the task, through the task API's own create, as that person and under the same rules; its history reads `created: in conversation`. The card shows every value whole, and only one press acts on it. A turn whose Job hits a usage limit or a refused credential tells the person at once that the assistant is busy, uncharged. Each turn is a `claude -p` Job with no tools through city-hall, on `TRACKER_INTAKE_CAPABILITY`'s tag when set. The conversation is kept in the tracker, deleted seven days after it ends and at once by forget-me. Off by default. Needs a bot host with the DM seam (rackbops-discord-bot#620), and declares the `DirectMessages` intent. On docket 0.14.0.
- A person can change one of their own tasks the same way: Clerk is shown the ids, types and titles of their newest 30 active or paused tasks it could make (not research, not judged watches), the card names the task and what changes, and Save goes through the task API's own edit; the history rows it writes read `edited: in conversation` or `schedule changed: in conversation`.
- `GET /types` marks the one field an edit clears with `null` (a watch's `max`) with `"nullable": true`.

### Schema

- 12: adds `intake_conversations`, purely additive. A database at 12 is refused by 0.33.1 and older, so going back to 0.33.1 needs the database backup taken before the upgrade.

## [0.33.1] - 2026-10-20

### Fixed

- A test of the history page could fail by chance, about one run in a hundred, when the page's random sign-out token happened to hold the id it checks is absent; the page itself named no one. 0.33.0 was tagged but never published because of it, so this is the first release with the eBay and Shopify watches of 0.32.0 and 0.33.0. On docket 0.13.0.

### Schema

- No change. Still at 11.

## [0.33.0] - 2026-10-20

### Added

- `/want source: ebay` searches eBay through eBay's own Browse API when `TRACKER_EBAY_CLIENT_ID` and `TRACKER_EBAY_CLIENT_SECRET` are set (an eBay developer Production keyset's App ID and Cert ID). Each look is one search of eBay US, the newest fifty listings, at or under your top price, and a listing counts only when its title has every word you are watching for. The DM shows the price (an auction's current bid, or its Buy It Now price when it has one), the condition and the seller's name, feedback percentage and score. It looks every hour by default. eBay US prices in USD, so such a watch takes no other `currency`.
- Such a watch keeps no eBay data: no listing is stored in its history, the stored copy of each DM is cleared six hours after the run, and it is never checked by the model, whatever `judge` says. A DM still owed after six hours keeps its first line and links eBay's own search instead of the listings. That lets the eBay keyset opt out of eBay's account-deletion notices, which eBay allows only for apps that keep no eBay data. No eBay page is ever opened, and a judged inbox eBay watch opens none either. Without the keys, `source: ebay` is an inbox watch as before, and a watch made before the keys were set stays one. On docket 0.13.0.

### Schema

- No change. Still at 11.

## [0.32.0] - 2026-10-19

### Added

- `/want source: shopify` watches Shopify stores for new copies in stock, at or under your top price, and DMs the new ones like any watch. `target` is the words to search for (the name when empty), and a product counts only when its title has every word. It looks once a day by default and never more often, since each look is one Firecrawl search (5 credits). It needs `TRACKER_FIRECRAWL_KEY`; without it, `source: shopify` is refused. The web editor and the task API take `shopify` as a source too. Not published on its own: it ships in 0.33.1, on docket 0.13.0.

### Schema

- No change. Still at 11.

## [0.31.4] - 2026-10-18

### Fixed

- A research answer the reviewer approves now reaches you even when the reviewer doesn't copy the answer back. On docket 0.11.1, an approve without a copied answer sends the draft, where before it was refused as malformed and you got "The reviewer run could not check the answer, so it is not sent". A failed or rejected review still sends nothing.

## [0.31.3] - 2026-10-18

### Changed

- On docket 0.11.0. When a page refuses the web read, web research and its reviewer read it with Firecrawl's scrape instead, and may also use Firecrawl's search. The prompt keeps Firecrawl on its basic proxy and keeps eBay out of every tool; permission rules can't check either.
- Every research run answers with the best source's own categories: for board games, BoardGameGeek's eight, with "none yet" for an empty one.
- Needs docket-runner 0.0.6. It uses Firecrawl only when it has a Firecrawl key, and otherwise reads with WebFetch alone. Runner 0.0.5 refuses these Jobs.

## [0.31.2] - 2026-10-18

0.31.1 was prepared but never published, so its two fixes (the last two below) ship here.

### Changed

- `/task history`, the web task page and `GET /api/v1/tasks/<id>` load only the runs and changes they show; SQLite counts the older ones (#265, #349).

### Fixed

- Accept or Decline on a deleted or done task now replies "That task was deleted." or "That task is done." and records nothing, including invitations still open on tasks that ended before this release (#348).
- Deleting a task, or it finishing, withdraws the invitations nobody has answered yet, so a late Accept or Decline confirms nothing and writes no block against the owner (from 0.31.1: #205, #343).
- Deleting or finishing an inbox watch now deletes its stored inbox rows, which nothing could read again (from 0.31.1: #208, #346).

## [0.31.1] - 2026-10-17

Prepared but never published (no `tracker-v0.31.1` tag); these fixes ship in 0.31.2, where #348 changes the late-press reply below to "That task was deleted." or "That task is done."

### Fixed

- Deleting a task, or it finishing, withdraws the invitations nobody has answered yet. After a delete, a late Accept or Decline from one of those invitees is refused ("That is not yours to answer.") and writes no block against the owner; invitees who already accepted or declined are left alone (Rackbops/rackbops-bot-plugins#205, #343).
- Deleting or finishing an inbox watch now deletes its stored inbox rows, which nothing could read again (#208, #346).

## [0.31.0] - 2026-10-17

### Added

- **Refresh usr links.** The admin page's "usr links" section has a second button. One press asks usr again for everyone on the list who is linked and keeps the account usr has for each of them now, so someone usr moved to an account they already had can sign in through usr straight after, without an admin running `/allow` for them one at a time. It ends with a summary of how many changed, are new, failed or were skipped, and names each failure. A refresh changes usr: it puts the tracker's member role back for everyone still linked and in the server, and someone whose usr link a usr admin removed gets a new usr account (Rackbops/rackbops-bot-plugins#170, #316).

### Fixed

- A city-hall key or Access value that is not visible ASCII is refused when it is set (#214, #314).
- A renewal amount is capped at 1,000,000, in the command, the web editor and the Task API; a renewal saved earlier with a larger amount must be lowered before an edit that carries the amount will be accepted (#209, #315).

## [0.30.0] - 2026-10-16

### Changed

- **Research on docket 0.10.0: every part of the question, from its best source.** A research
  answer now covers every part of your question: the run splits it into its parts and answers
  each one.
- The run names each part's best source -- BoardGameGeek for a board game, say -- and tries it.
  BoardGameGeek is tried like any other site, with an honest read.
- With the web area on, a best source that refuses the run (a 403, a CAPTCHA, a sign-in wall) is
  listed on the answer's "Couldn't open:" list, with its address and why, rather than as a
  "didn't check" line in the answer; that list is what starts the fuller pass (0.29.0), so
  Claude in Chrome can gather it for you. Without the web area, no fuller pass can follow, so the
  answer names it as a gap.
- eBay is never opened by any research run (eBay's User Agreement, section 3). A `sources:
  browser` request still answers only from the pages you send in.

### Schema

- No change.

## [0.29.0] - 2026-10-14

### Added

- **A fuller pass on pages the research could not open** (docket-types 0.9.0). A research request
  whose first answer listed pages its run could not open (BoardGameGeek refusing the runner, a
  403, a CAPTCHA, a sign-in wall) still DMs you its reviewed answer, now with a "Couldn't open:"
  list, and then waits for pages for up to 14 days (or until 10 minutes before its deadline), on
  one queued follow-up that sends, runs and charges nothing. Ask Claude in Chrome to gather pages
  for it: the task API's `POST /api/v1/tasks/<id>/sources` takes them as for a `sources: browser`
  request, and `POST /api/v1/tasks/<id>/sources/ready` moves the request to now and deletes the
  follow-up, in that order, under the task's lock; the next execute tick runs a second pass on the
  pages, which DMs you an "Update to ..." of what it adds or corrects. A request whose `ready`
  never comes runs that second pass at its expiry on whatever pages are in, as a browser request
  does; with none in it makes no model call and ends, the first answer standing. `ready` is a 409 on a paused request,
  and once the follow-up has started, has fired or has its Job out at the runner (a try put back
  pending is queued again, and deleting it would orphan its Job); both routes refuse the request
  once the second pass has started.
- The task API's JSON shows such a request's `waitingForPages`, `pages`, top-level `sources`
  (`web`) and a new `blocked` list of `{site, url?, why}` -- the pages to gather -- for every
  research request whose state lists any, and for a browser request (an empty list);
  `settings.sources` stays `web`. `/tasks` and `/task history` add `(N pages in; waiting for
  pages for a fuller pass)` to its line.

### Changed

- A request waiting for pages for a fuller pass does not count against the 5 research requests
  one person may have waiting: its first answer is already delivered, and it runs nothing until
  `ready` or its expiry.
- The fuller pass needs the web area, whose task API is the only way pages arrive: on a bot
  without `TRACKER_WEB_URL` the research type gets no page store, so a first answer with blocked
  pages is sent and the request ends, as before 0.29.0, instead of waiting for pages nobody could
  send.
- Only a bot with `TRACKER_WEB_URL` set gives the research type its page store (`readSources`).
  A bot restarted without the web area while a `sources: browser` request is still in flight loses
  that request's stored pages: its run reads none and the request ends with a DM saying so, as no
  new pages could reach it there anyway. A request already waiting for a fuller pass on such a bot
  ends at its expiry, its first answer standing.
- Since a request waiting for a fuller pass does not count against the cap of 5 and `ready` does
  not check the cap again, one person whose fuller passes are readied can briefly have more than 5
  research requests in work at once, and so can one whose waits reach their expiry with pages in;
  the daily ceiling still bounds what they spend.
- The 14-day wait, the 10-minute deadline margin and `sourcesExpiry` are docket-types' own now
  (0.9.0), the tracker's copies gone; the tracker keeps its refusal of a browser request whose
  deadline leaves less than 20 minutes.
- docket-core and docket-types go to 0.9.0. No schema change.

## [0.28.0] - 2026-10-13

### Added

- **Research on pages your own browser gathered** (#125, docket-types 0.8.0's `sources: "sent"`).
  BoardGameGeek refuses the runner's reads and declined API access, and the tracker never opens
  eBay, so `/research sources: browser` (and `sources` on the web form and `POST /tasks`) makes a
  request that waits for pages instead of searching for them: ask Claude in Chrome, in your own
  browser, to gather them, and it sends each page's address, title and text to the new
  `POST /api/v1/tasks/<id>/sources` (up to 10 a request, and 10 pages and 99,800 characters of
  page text per request in all -- what docket's 100,000-character budget uses whole -- each cleaned
  by docket-types' `gatheredPages`; the same address sent again replaces its page; a page past the
  text budget is left out whole and counted apart as `overBudget`), then
  `POST /api/v1/tasks/<id>/sources/ready`, which moves the queued run to now. The research run and
  its reviewer both read the pages into their prompts and may not fetch BoardGameGeek or eBay.
  Until then the run waits 14 days out, or 10 minutes before the deadline when that is sooner (a
  run started past the deadline makes no call; the margin makes that unlikely on an idle lane, not
  impossible, and a deadline less than 20 minutes away is refused); a request whose `ready` never comes runs then on
  whatever pages are in, and with none makes no model call, DMs you that no pages were gathered,
  and ends it.
- Only the token owner's own live browser request still waiting takes pages or `ready`: anyone
  else's is the API's 404, a web request or one already started a 409 (started includes a run put
  back unsent, so the pages a run read are the ones its next try reads), and `ready` with no page in
  a 409. Both routes take the task's lock: while the model runner has the task, a 409 `busy`.
  `at` is refused with `sources: browser`, and so is the option on a bot without the web area,
  where the task API lives.
- `/tasks`, `/task history` and the task API show a browser request's pages: `(sources: browser,
  N pages in; waiting for pages)` on its line (a paused one's too), and `sources: "browser"`,
  `pages` and `waitingForPages` in its JSON (`settings.sources` is `web` or `browser` for every
  research request). A request's pages go once it ends, at the execute tick's housekeeping, so only
  while the execute lane is configured; forget-me always erases them with the person's tasks.

### Changed

- docket-core and docket-types go to 0.8.0.
- Every secret setting's format is spelled `^[!-~]+$` (printable ASCII, no spaces) instead of
  `^\S+$`, which POSIX ERE leaves undefined: glibc read it as non-space, a BSD regcomp as a literal
  `S` (#202, #307). What a valid value is does not change.
- A person's digest never comes twice within 20 hours: one whose due hour is less than 20 hours
  after the last one claimed is passed over for that local day, so a move east sends nothing more
  until the next day's hour (#211, #308). Ordinary days across a clock change are unaffected.

### Schema

- Migration 11: a new `research_sources` table and its index, purely additive. A database at 11 is
  refused by 0.27.0 and older.

## [0.27.0] - 2026-10-13

### Fixed

- **Gmail's forwarding confirmation, again** (#83). 0.26.0 also left the re-sent one unread: from
  `forwarding-noreply@google.com`, plain text, forwarding named, but no code where it looked. The
  code is now a run of 6 to 12 digits standing alone in the subject (never digits inside an
  address), or one shortly after the word "code" in the body (never inside an address); and
  Gmail's verify link (an https `/mail/vf-` address on `mail.google.com`,
  `mail-settings.google.com` or a subdomain of either; never its `/mail/uf-` cancel link or any
  other) is DMed too, or alone when there is no code.
- An unread message from one of Google's no-reply senders now also logs its subject's shape
  (letters `a`, digits `9`, each address `<addr>`), its body's length (plain text, else the
  HTML's text), how many digit runs and https links it has, and whether it says "code" -- still
  never its words.

### Schema

- No change. Still at 10.

## [0.26.0] - 2026-10-13

### Fixed

- **Gmail's forwarding confirmation reaches its owner** (#83). The first real one, sent to Rod's
  alert address on 2026-10-13, was logged as ignored and its code never DMed. It is now read
  loosely: any sender at Google, forwarding named in the subject or body, and the code as
  `#<digits>` in the subject or after "confirmation code" in the plain or HTML body -- or, in any
  language, a Google subject that starts `(#<digits>)`. A quoted-printable soft line break with
  white space before it is now taken as one.
- A message that does nothing is logged with why -- the owner is not registered, or its sender's
  domain (a Google no-reply sender whole), which bodies it had, and whether its subject names forwarding --
  never its words or a stranger's name. The answer to the Worker is unchanged.

### Schema

- No change. Still at 10.

## [0.25.0] - 2026-10-13

### Added

- **eBay's saved-search alert emails reach eBay watches** (#83, Rod's "build the email route"),
  while `TRACKER_MAIL_DOMAIN` and `TRACKER_MAIL_KEY` are set. Each person gets one private alert
  address at the domain (`m-` and 24 random hex digits), shown by `/want source: ebay` and on the
  web settings page. Cloudflare Email Routing hands the domain's mail to the Email Worker in
  `mail-worker/worker.js`, which posts each message as it came to the new
  `POST /tracker/mail/inbound` (its own bearer, `TRACKER_MAIL_KEY`). An eBay alert's matches -- never
  its "You might also like" suggestions -- go into the inbox of each of the person's live eBay
  watches with the saved search's words, as listings sent through the task API do; Gmail's
  forwarding confirmation code is DMed; an alert no watch searches for gets a DM saying so each time it comes; anything
  else is dropped, and no message is stored or logged. The reader was built from the first real
  alert (2026-10-13), kept, with its tracking and account names taken out, as a test fixture.
  Forget-me deletes the address.

### Schema

- Migration 10: a new `mail_addresses` table, purely additive. A database at 10 is refused by
  0.24.0 and older.

## [0.24.0] - 2026-10-13

The fixes from the 2026-10-07 code review (epics #265 and #266).

### Added

- **Resume DMs on the web** (#168, #288): a person whose DMs are paused sees a banner on every
  signed-in page with a Resume DMs button (`POST /resume-dms`). It resumes them as their next
  command would, and My tasks then says so.

### Fixed

- A paused person's DM is held by pausing every task that still DMs them (#168, #279).
- A delivered DM is kept when its failure count cannot be cleared (#169, #278).
- A recipient's delivery pause shows only to them, the task's owner and admins (#167, #275).
- A recipient's reply is kept and shown as one plain line (#205, #289).
- `/tasks` fits in one message by whole lines and keeps the paused tasks; a pressed button keeps
  its status (#161, #274).
- The daily digest fits in one message (#211, #280).
- `/task history` for a want watch sends its findings as a second message, up to a run's worth
  (#166, #281).
- A near price ends at its last digit, so "19.99," reads as 19.99 (#164, #271).
- A page's tags are read at the right offsets whatever its letters, and up to 200 JSON-LD blocks
  are kept (#163, #277).
- A refused route is named, an unreachable city-hall is logged, Jobs are pruned by key, and a bad
  redirect is refused (#214, #282).
- The execute lane starts on every host tick, a failed start is closed, and dispose waits for
  running ticks (#203, #284).

### Changed

- Docs and comments say what is true: `/price` may track an eBay page and only the want-list
  watcher refuses eBay (#165, #270); the queue, the membership gate and the task API (#204, #283);
  city-hall's requeue cap as how a `usage_limit` reaches docket (#213, #285); the core's comments,
  with the unused `localIdentity` dropped (#202, #290).
- The 48 h hold's comment and tests say that city-hall's requeue cap fails a Job inside it at the
  runner's hourly pace, and which paths let the hold end first (#287, #293).
- Tests pin the Reply path's membership and registration gates (#162, #272), and close what each
  opened before removing its temp directory, so the suite passes on Windows (#232, #276).

### Schema

- No change.

## [0.23.1] - 2026-10-13

### Fixed

- `/allow` with the usr link on no longer tells someone usr already knew that "they can finish
  their usr sign-up with `/register`" as if they were new. When usr linked an account it already
  had, the reply now says "Linked to usr, to the usr account it already had for them; if they have
  not signed up there yet, they can with `/register`." (usr does not say whether that account
  finished signing up); the plain sign-up hint stays for someone usr made a new account for.

### Schema

- No change.

## [0.23.0] - 2026-10-07

### Added

- **Link everyone to usr**, on the admin page while the usr link is on: one press starts a run in
  the background that, for each person on the list with a Discord id and no usr link, checks they
  are a member of the server as `/allow` does, allows them in usr as `tracker:member` with the
  pressing admin as the one who allowed them, and links them. The admin page shows how far it has
  got and then how it ended; a second press while it runs starts nothing. usr records each link
  against `TRACKER_GUILD_ID`'s first server, so with no gate it refuses and says to `/allow` in the
  server. Someone forgotten before their turn is never sent to usr. Only a 400 from usr about the
  person's own details is theirs; any other refusal or failure stops the run, since it would fail everyone the same way.

### Schema

- No change.

## [0.22.0] - 2026-10-07

### Added

- **Web sign-in through our usr**, while the usr link is on (`TRACKER_USR_URL`, 0.20.0). A GET to
  the web area with no session checks usr's `nz_id` cookie offline against usr's JWKS (ES256, `iss`
  "usr", not expired, never a delegation token). If the account holds `tracker:member`, is linked to
  a registered person and is in the server, it opens a session as the one-time link does and goes on
  to the page and query asked for. With no valid cookie the browser goes to usr once for one and
  comes back to the same address; still without one, or with an account that lacks the role or is
  linked to no one here, the page says why instead of looping. A signed-in person whose usr cookie
  loses `tracker:member` is signed out and loses their API tokens. Sign out ends the tracker's
  session, not usr's: for 12 hours only the sign-in page's "Sign in with usr" button, or a `/web`
  link, signs back in. The `/web` one-time link stays.
  usr's cookie domain (`USR_SSO_COOKIE_DOMAIN`) must cover `TRACKER_WEB_URL`.

### Schema

- No change.

## [0.21.0] - 2026-10-07

### Added

- **`/allow` and `/register` through our usr**, while the usr link is on (`TRACKER_USR_URL` and
  `TRACKER_USR_KEY`, 0.20.0). `/allow`, run in a server, also allows the person in usr as
  `tracker:member` (the admin running it must be linked in usr and hold `tracker:register` and
  `tracker:member` there) and keeps the usr user id usr answers with. usr only ever adds, so running
  it again asks usr again: it links someone not yet linked and relinks someone whose usr link was
  made anew. It never links two people to one usr account, and when usr refuses it says what to do
  (get linked, which roles are missing, or that the key's usr Discord service names another app
  than `TRACKER_USR_APP`). `/register`, run in a server, gives a linked person their one-time usr
  sign-up link until usr says they have signed up, and a configured admin not yet linked usr's open
  sign-up link, the first admin's way in (README, "First admin and usr"). When usr says a linked
  person is not allowed yet (their usr link was removed), `/register` forgets their link so the next `/allow` makes it anew. A usr refusal or
  outage never undoes the admission or the registration; a member sees a plain "try again later",
  an admin sees usr's reason. In a DM both say to run them in the server. With the link off nothing
  changes, and no schema change.

### Changed

- `TRACKER_USR_KEY` needs `usr:discord` only, not `usr:service` as 0.20.0 said: nothing the tracker
  does looks up roles, and usr's own setup gives a bot key nothing else.

## [0.20.0] - 2026-10-07

### Added

- **The link to our usr, off until set** (Rod's "Wire it", 2026-10-07: people stay in the tracker,
  each linked to an account on our usr, Rackbops/usr). Three new settings, all optional:
  `TRACKER_USR_URL` (usr's https origin), `TRACKER_USR_KEY` (the tracker's usr API key, holding
  `usr:discord` and `usr:service`; secret, never logged) and `TRACKER_USR_APP` (the usr app the
  tracker's roles live under, `tracker` unless set; it must match the app on the key's usr Discord
  service row, which is what usr goes by). With none set the tracker behaves as before; a URL
  without a key, or a key or app without a URL, refuses to load. Set, the log says `usr link on`.
  Nothing calls usr yet: `/allow`, `/register` and the web sign-in through usr come in the next
  releases.
- Schema migration 9, purely additive: `users.usr_subject`, the person's usr user id, null until
  they are linked, unique when set. A database at 9 is refused by 0.19.0 and older, so going back
  needs the backup taken before the upgrade.

## [0.19.0] - 2026-10-05

### Added

- **`/want source: ebay` makes a watch now** (Rod's choice: Clerk watches eBay and BoardGameGeek
  for what people want through listings sent in, never by reading either site itself). It was an
  answer only -- an eBay search to save on eBay. Now it is an inbox watch (docket-types 0.7.0's
  `inbox` source): `target` is the words to search eBay for (the name when empty), and listings
  reach the watch when you search eBay in your own browser, such as with Claude in Chrome, and send
  what it finds to the task API's new `POST /api/v1/tasks/<id>/listings`; eBay's saved-search alert
  emails are meant to follow. Each look (hourly by default, since reading what was sent in costs
  nothing) DMs the new listings within your top price and currency, once each, with a Done button,
  as every watch does; a judged one has the model look at each first, from what the listing says,
  with no page opened. The answer still gives the eBay search link, with your top price in it.
- **`/want source: bgg` without BGG's API makes the same kind of watch**: BGG declined the
  application, so instead of refusing, the watch takes the BoardGameGeek listings you send in.
  `target` is a BGG game (its address or id) or the words to look for. With `TRACKER_BGG_TOKEN`
  set it reads BGG's API as before.
- **`POST /api/v1/tasks/<id>/listings`**: `{"listings": [{title, url, price?, currency?, condition?,
  seller?}, ...]}`, 1 to 40 a request, each cleaned by docket-types' `submittedListing`; the usable
  ones are kept and the rest counted (`200 {"accepted", "rejected", "message"}`); none usable is a
  400. Only your own live inbox watch: anyone else's is the API's usual 404, and a page or BGG-API
  watch a 409. The newest 100 per watch are kept, as many as one look reads.
- `GET /api/v1/tasks` shows an inbox watch's `site` (`ebay` or `bgg`), its words to `search` for,
  and a BGG `game` when one was named, beside its top price and currency, so a browser helper knows
  what to look for.
- The web editor offers eBay as a source too.
- Schema migration 8, purely additive: `want_inbox`, the listings sent in per watch. Forget-me
  erases a person's with their tasks. A database at 8 is refused by 0.18.1 and older.

### Changed

- Every word that said the tracker does nothing for eBay now says what it does: the `/want`
  source choice (eBay, from listings you send in), the web form's help, and pasting an eBay page
  as `source: page`, which now points to `source: ebay`.
- An inbox watch needs the web area (`TRACKER_WEB_URL`), where listings are sent in; without it,
  `/want source: ebay` (or `bgg` without the token) is refused rather than made to wait forever.
- docket-core and docket-types go to 0.7.0.

## [0.18.1] - 2026-10-05

### Changed

- **The scout and want-list types now come from `@rackbops/docket-types` 0.6.0** (plan item 104,
  Rackbops/docket#25), and docket-core goes to 0.6.0 with them. `scout`, `wantlist`, `wantjudge`
  and their page and BGG sources moved there unchanged; the plugin's own copies
  (`scout-type.ts`, `wantlist-type.ts`, `wantjudge-type.ts`, `want-sources.ts`, `want-bgg.ts`)
  are gone, and their unit tests moved with them. The fenced page fetch still honours and strips
  the `NEVER_EBAY` header, now imported from docket-types. No behaviour change: same commands,
  same DMs, same stored state.

## [0.18.0] - 2026-10-05

### Added

- **The daily "today and overdue" digest** (plan 5.5). Once a day, at each person's preferred hour
  in their own zone (the hour `/register` and `/settings` set, 9:00 by default), Clerk DMs them one
  message listing their own reminders and renewals that are **overdue** -- the latest run fired
  before today and was never marked done or decided -- and those **due today**: a run still to come
  today, or one that already went out today and waits on an answer. Each line names the task id
  and the time, and the message ends with the commands that answer them (`/task done`,
  `/task decide`, `/task snooze`). Price checks, want-list watches, scouts and research run on
  their own and owe nothing, so they are not listed; nor are tasks the person only receives, since
  only the owner answers a run. A renewal's line says when it was asked (its lead days before the
  date), not the date itself. A snoozed run is not overdue: its snooze is what is due. At most 10
  lines a section, the rest counted.
- Nothing due and nothing overdue: no DM at all.
- Exactly once per person per day, by research-triage's claim pattern: the day is claimed in the
  store (docket's once-only notice key `digest:<person>:<date>`) before their tasks are read or anything is sent,
  so a restart or an overlapping tick never sends it twice; a send that fails is logged and not
  retried that day. Notify lane only, on the `notify` tick after the runs due now, with no model
  call. A digest the bot was down for goes out when it is back, until the person's midnight; a
  person whose DMs are paused after failures gets theirs later that day if the pause lifts.
- Forget-me erases the person's digest claims too.

## [0.17.0] - 2026-10-04

### Added

- **The model's look at new want-list listings** (#83; plan 5.4 and item 63, the rest of E9). A
  watch made while the model runner is set up is judged (the plugin's own `wantjudge` type,
  `src/wantjudge-type.ts`, on the execute lane): the page or BGG is still read in plain code, and
  only when that read finds listings it has not told you of does one `claude -p` Job run, through
  the queue and the runner on the subscription. For each listing the model says whether it is the
  thing you want (`match`, `maybe`, or `no` for an accessory, another product, a replica, parts),
  why, in one sentence, and what the listing's own page shows about the seller and the offer --
  ratings, sales, returns, where it ships from, anything that looks wrong -- as signals, never a
  verdict about a person. The DM lists the listings worth a look, best first, each with that note;
  the ones it calls `no` are not DMed but are kept as findings with the verdict, so
  `/task history` shows them. The Job may open only the listings' pages on the watch's own site
  (`WebFetch` scoped to the pasted page's host, or BGG's; never eBay's, never a host a listing
  merely names) and may not search the web or read the runner's files; 12 turns, 0.50 USD, 5 minutes a look
  (proposed, like the scout's caps). A look that fails for good sends the listings unchecked, so an
  alert never waits on the model past its retry.
- `/want judge:` (yes or no; the web form's and the task API's `judge`, `"yes"` or `"no"`): left
  out, a watch is judged whenever the model runner is set up; `judge: false` makes a plain watch as
  before; `judge: true` without the runner is refused. Fixed once made: to change it, make a new
  watch. Watches made before 0.17.0 stay plain.
- A judged watch's plain-code reads are not charged; its looks are, like any model run, and while
  its owner is at a daily ceiling (with the budgets on) or the runner is down, the watch waits.
- **The Discord-role check** (plan 1.1 and 5.5, item 46). `TRACKER_GUILD_ROLES` (new, optional):
  comma-separated `serverId:roleId` pairs. In a server named there, a member passes the membership
  gate only while they hold one of its roles, read off the same forced single-member lookup the
  gate already makes (no privileged intent); a `TRACKER_GUILD_ID` server not named stays
  membership-only, and every server named must be in `TRACKER_GUILD_ID` or the plugin refuses to
  load. The `TRACKER_ADMIN_DISCORD_IDS` admins skip the role, never the membership. Lacking the role
  is exactly like leaving the server: commands, buttons, `/allow` and `/task share` refuse, the web area and API
  tokens sign out and revoke on their next re-check, and the person's tasks, history and DMs stay.
  When none of a server's named roles exists there, the answer is a logged unknown (refused, never
  a no); a server's own id (@everyone) refuses to load. Unset = as before.

### Changed

- The refusals that said "not a member of this tracker's server" now also name the role.

## [0.16.0] - 2026-10-04

### Added

- **The want-list watcher** (#83; plan E9, category 2 of plan 1.2). `/want name source [target]
  [max] [currency] [hours]` watches for one wanted thing until you have it. `source: page` reads a
  shop's listing or search page you paste (roshne, 2026-10-04, "Pages too"), through the same
  fenced Fetch port as `/price`, and only its structured data: JSON-LD `ItemList`s of products and
  standalone `Product`s, with name, address, price, currency, condition and seller. The page is
  read once at once, and nothing is made unless it lists something. `source: bgg` reads a
  BoardGameGeek game's marketplace through BGG's XML API with `TRACKER_BGG_TOKEN` (new, secret),
  only while that is set: BGG has not approved the application yet, so the parser runs on a
  hand-written fixture until a real response can be captured. `source: ebay` makes nothing: the
  answer is an eBay search, with the top price in it, and how to save it on eBay, whose own alerts
  do the watching; the tracker never reads eBay, and an eBay page is refused as a `page`.
- Each watch runs on the `poll` tick every `hours` (default 12 for a page, 24 for BGG), with no
  model, and DMs each listing within the limits that it has not DMed before -- up to 5 lines, the
  rest in `/task history` -- with a Done button that ends the watch; each listing DMed is a
  finding, and the newest 500 are remembered. A listing over the top price is not remembered, so
  it is sent once it drops under. Three reads in a row with nothing tell the owner once (BGG
  refusing the token, at once). At most 20 watches per person. The web editor (`/new/wantlist`,
  Edit: name, top price, currency, hours) and the task API (`type: "wantlist"`) take the same
  fields by the same rules.
- Fences for it: a page read with the watcher refuses eBay on every redirect hop, not only the
  pasted address; the BGG read follows no redirect at all, and the fenced Fetch port never carries
  a caller's `Authorization` (or cookie) to another origin; the BGG parser looks for each
  listing's tags only inside that listing, so a hostile 3 MB answer parses in linear time; a BGG read due
  within 5 s of the last (or while one is in flight) is put back for the next tick rather than
  waited on, so many BGG watches cannot hold the poll tick; at most 20 new listings a run; shop text in a DM has any address in it broken, so only the
  listing's own link is a link; per-view query parameters (`utm_*`, Shopify's `_pos`/`_sid`/`_ss`,
  `srsltid`, click ids) are dropped from a listing's address, so it keeps one id. A search page
  whose list is empty is a search with no results, not a miss. A watch whose source cannot be read
  at all (BGG refusing the token) tells the owner once per run of misses.
- The task API answers `409 limit_reached` at the watch cap and `503` for BGG while it is off,
  takes `max: null` on a watch's `PATCH` to clear the top price, and leaves an unset number out of a
  task's `settings` instead of showing 0.
- The wantlist type is defined in this plugin (`src/wantlist-type.ts`), as the scout's is. The
  model's judgment of new candidates and sellers (plan 5.4) is a later piece.

### Fixed

- `/scout new` with `for` or `notes` set to `-` now leaves it empty, as `/scout edit` does,
  rather than storing a dash.

### Schema

- No migration. Still at 7.

## [0.15.0] - 2026-10-04

### Added

- **The interest scout** (#83; plan E9, category 1 of plan 1.2). `/scout new interests [lens]
  [for] [notes] [every]` makes a scout that runs every `every` days (default 1, at most 30) at the
  owner's preferred hour: one `claude -p` Job on the execute lane, through the queue and the
  runner like research, which looks on the web for 5 to 10 things published or available in the
  last 30 days that fit the interests through a gift lens -- `general`, `birthday` (fun or a
  little grandiose), `anniversary` (a romantic angle) or `christmas` (tied to their interests),
  the requirement's own nuances -- and DMs them, each with its page, why it fits and a price if
  shown; fewer than five come with the run's reason, never padding (plan item 60). The prompt,
  schema and caps are the web-search spike's scout case: 30 turns, 1.50 USD, 10 minutes (item 61,
  proposed). A link it showed is not shown again: the task's state keeps a digest of each item's URL
  (the newest 300), the next prompt names the latest 40, and a repeat is dropped from the DM
  whatever the model returns; each item shown is a finding, keyed by the same digest. Tier 0
  only (`notify`); model output is cleaned before it reaches a DM or a finding, and an item
  without an http(s) URL is dropped. A failed run is retried once (an `auth_failed` one an hour
  later; `turn_cap` and `budget_cap` not at all); one that fails for good says so in one
  DM, and the scout goes on to its next run. At most 3 scouts per person. Off, with `/scout`
  saying so, while the execute lane is not configured.
- **`/scout edit task ...`** changes a scout's interests (the whole list), lens, who it is for,
  notes or days between runs; the web editor (`/new/scout`, Edit) and the task API (`POST
  /tasks` with `type: "scout"`, `PATCH`) take the same fields by the same rules. A scout is the
  first execute-lane task that is edited in place, and the first on a recurring schedule:
  `/settings hour` moves it with the owner's reminders.
- The scout type is defined in this plugin (`src/scout-type.ts`), since docket-types 0.5.0 has
  none; giving it back to Rackbops/docket is a follow-up.

### Schema

- No migration. Still at 7.

## [0.14.1] - 2026-10-04

### Fixed

- **`/research` refuses a stray question** (#82). A `question` shorter than 3 characters, or with
  no letter in it, is refused before any task is made, with the same words from Discord, the web
  editor and the task API: "Put the whole question in `question`: it needs at least 3 characters,
  with a letter in it. `context` is only for background." Found live: on Clerk, task t2
  (2026-10-04) went in with `0` as its question and the real question in `context`, so the reply
  echoed "queued: 0" while the run answered the question in `context`. roshne chose to add the
  guard ("Add the guard", 2026-10-04).

### Schema

- No migration. Still at 7.

## [0.14.0] - 2026-10-02

### Added

- **Budgets off for the alpha** (#82; plan 5.7). roshne, 2026-10-02, choosing option A: "A.  but
  lets build in an unlimited budget "flag" during alpha, evaluate usage during alpha, then test
  budgets during beta."
  A new operator setting, `TRACKER_BUDGET_UNLIMITED`: `true` or `1` turns it on, bot-wide; unset, empty,
  `false` or `0` is off (the default, so nothing changes unless it is set); anything else refuses to
  load, naming it. On, the execute lane hands docket's `budgetHold` a policy with no ceiling of
  either kind (`BudgetLimits` null, docket-core 0.5.0), so neither a person's daily ceiling nor the
  global one holds a run, and no ceiling notice goes out. Each Job's own caps (research: 15 turns,
  1 USD) are unchanged, and every run is still charged to the `usage` table. The bot logs one line
  at start saying budgets are off (or, when the execute lane is not configured, that the flag is
  set but no model work runs); the admin's People and Usage pages carry a "Budgets off (alpha):
  unlimited" banner; the person page's ceiling section says the ceiling is not enforced, and its
  form still records a raise or a reset (its answer says the same). Proposed defaults, reversible:
  the switch is bot-wide, not per person, and an operator env var, not a web toggle.
- **`/admin/usage`**, an admin-only, read-only page linked from every admin page: model spend per
  budget day for the last 14 days, newest first -- dollars and calls in all and per person -- each
  measured against the default ceilings (2 USD / 20 calls a person, 10 USD / 100 calls in all, not
  a person's raise): a "would have hit the ... limit" marker on a day that reached one, and how
  many calls were charged after it had (roughly what the ceiling would have held). A non-admin gets
  the unknown page's 404, as on every admin route.

### Schema

- No migration: the page reads the `usage` table docket already writes. Still at 7.

## [0.13.0] - 2026-10-01

### Added

- An admin raises a person's daily model ceiling from the web area (#82; plan 5.7, "The admin
  raises a person's ceiling from the web area (5.10)"). A person's admin page gains a Daily model
  budget section: what they spent today, their ceiling now, a form for both numbers (dollars to the
  cent, whole model calls), **Back to the default**, and the latest 20 changes, newest first (older
  ones stay in the table). Proposed on #82 for roshne to confirm, not decided: **a raise stands
  until an admin changes it** (reversible: a today-only raise is a small change -- `limitsOf` and
  `isRaised` plus a clock in `Ceilings`, and the page's badge), and **the bounds**, at least the
  default 2 USD / 20 calls and at most the global 10 USD / 100. Setting exactly the default is a
  reset to it, not a raise. The execute lane's budget is now docket's defaults plus `personFor`,
  which reads the person's newest change before every run, so a held request runs on the next tick
  after a raise; the global ceiling is still checked first. Every change -- raise or reset -- also
  deletes that person's `budget:person:<id>:<day>` notice key for the current budget day, in the
  same transaction, so meeting the new ceiling the same day tells the person and the admins again
  (plan 5.7: "nothing fails silently"). Every change is an append-only row and a log line.
  `POST /admin/people/<id>/ceiling` is admin only, behind the session, `Origin` and CSRF checks of
  every admin act; a non-admin gets the unknown page's 404.
- Forget-me deletes the person's ceiling changes, and a change they made to someone else's ceiling
  keeps its row with `set_by` = `forgotten`.

### Schema

- **Migration 7, purely additive**: one new table, `ceiling_changes` (`user_id`, `usd`, `calls`,
  `set_by`, `at`; both values null = back to the default, a `CHECK` keeps them together), and its
  index `ceiling_changes_user`. No existing table, column or row changes. A database at 7 is
  refused by 0.12.0 and older (their `migrate` throws on a newer schema), so a rollback past 0.13.0
  needs the database from before the upgrade.

## [0.12.0] - 2026-10-01

### Added

- A research request from the web editor and the JSON task API (#82). `/new/research` takes
  `/research`'s options -- the question, an optional context, deadline and start, in `/research`'s
  words -- and makes the request through the same function, so the same limits, the cap of 5
  waiting per person (counted across Discord, the web and the API) and the daily budget apply. My
  tasks links to it only while research is available; without the city-hall Executor the page says
  research is not available instead of showing a form, and a post makes nothing. `POST
  /api/v1/tasks` takes `type: "research"` with `question`, `context`, `deadline` and `at`, and
  answers `503 unavailable` in `/research`'s words while research is not available. A research
  request is never edited, as in Discord: its page has Pause, Resume and Delete but no Edit, and a
  `PATCH` of one answers `409 conflict`. Making one only queues its run; nothing reaches city-hall
  until the execute tick.
- `GET /api/v1/types` lists `research` while it is available, and gives every type an `editable`
  flag (false for research, whose `edit` is empty). A research request read over the API carries
  what was asked in `settings` (`question`, and `context` and `deadline` when given), to its owner
  only.

### Changed

- The task API answers `409 busy`, not `400 invalid`, for a task the execute tick holds ("That task
  is with the model runner right now"), as it does for a price page still being read.

## [0.11.0] - 2026-10-01

### Added

- `/research question [context] [deadline] [at]`: a one-off research request (docket's `research`
  type, plan category 5). A research run looks it up on the web, a reviewer run checks the draft
  against its sources, and only a passed answer is DMed to the owner and accepted recipients; its
  claims are kept as findings. `at` becomes the `once` schedule (default now), `deadline` goes into
  the request as an instant (a run past it makes no call and says so). At most 5 waiting per
  person. Research DMs go out with no allowed mentions, as every host DM does.
- The city-hall Executor (`src/executor.ts`): docket's Executor port as a city-hall source, on
  Lepid-Labs/city-hall#18's proposed `POST /api/execute/jobs` and `GET /api/execute/jobs/:id` (not
  agreed by Nazu; it may change). Each Job is submitted with the configured capability tag under a
  prefixed key, `rackbops-tracker:<database id>:<docket's Job key>`: the database id is random,
  made once and kept in `tracker_meta`, so two tracker databases never collide at city-hall. A
  `200` for a key city-hall already knew must hold this Job's prompt, or the run is refused (a
  plain error) and the mismatch logged. city-hall's job id is kept in the tracker's own
  `executor_jobs` table before the first answer, so a Job out is found again by key; if that write
  fails the run is held and asked again under the same key, and city-hall hands back the same job.
  Queued or running is pending; done is the runner's result; failed is its result or an `error`
  result; unreachable, a timeout, a 5xx, a 429, a redirect, a refused credential (logged once an
  hour, and the admins told once per Job) or an answer that is not a job holds the run and asks
  again. A queued job whose last claim ended in `usage_limit`, `auth_failed` or an expired lease
  (city-hall requeues those; read from `job.lastOutcome`, city-hall#18 at 2ba40d3, else the last of
  `runs`) holds the run too, never given up after six hours while the runner is paused: logged once
  an hour per Job, naming the outcome, and the admins told once per Job and outcome. Once a Job has
  been seen paused (`executor_jobs.paused_at`), every unfinished answer for it stays held, so a
  runner resuming after six hours is collected rather than given up and run again; the hold is
  capped at 48 hours from the first sight (a judgement), after which docket's give-up applies and
  the admins are told once. A record in `executor_jobs` goes once its run is gone, or once it was
  submitted over 30 days ago and its run is no longer queued or running. Never logs the source
  key, the prompt or the result.
- The execute lane (`src/execute-lane.ts`): a third host tick, `execute`, only when the Executor is
  configured. It starts docket's `tickExecute` in the background (one at a time, at most once a
  minute) over every task with a due execute-lane run, through one docket `Lanes` kept while the
  plugin is active (so docket's usage-limit pause holds across ticks), reserving those tasks and
  holding their locks in id order. The notify tick leaves a task it holds for the next tick, and a
  command, button or web action on one answers "That task is with the model runner right now; try
  again in a minute." at once, so neither a reminder nor anyone's command waits on city-hall. No
  execute tick starts while forget-me runs. Budgets are docket's defaults (2 USD and 20 calls a person a day, 10 USD and 100 in
  all), with one DM to the person and the admins at a ceiling.
- Settings `TRACKER_CITY_HALL_URL`, `TRACKER_CITY_HALL_KEY` (secret),
  `TRACKER_CITY_HALL_CAPABILITY` and the optional Cloudflare Access pair
  `TRACKER_CITY_HALL_ACCESS_CLIENT_ID` (secret) / `TRACKER_CITY_HALL_ACCESS_CLIENT_SECRET`
  (secret). The execute lane and `/research` stay off until the first three are all set; a partial
  set is logged, a malformed value refuses to load. There is no default capability. Research
  requests made while it was on stay queued (and count toward the 5 waiting) if it is turned off.
- Findings on a task's page (owner, accepted recipients, admins, through docket's
  `visibleFindings`): each claim with its source as a `rel="noopener noreferrer nofollow"` link and
  its date, all escaped; in `/task history`; and in the task API's `GET /tasks/<id>` as a new
  `findings` array (additive).

### Changed

- Adopts `@rackbops/docket-core` and `@rackbops/docket-types` 0.5.0 (their README's "Adopting
  0.5.0"). Schema 6, all additive: a `findings` table (indexed by task and by owner, `key` unique
  when set), a nullable `usage.key` unique when set (a charge keyed by its Job is stored once), and
  `executor_jobs` (with `paused_at`). The store implements `addFinding`, `listFindings` and `deleteFindings` and the
  keyed `addUsage`, and passes 0.5.0's `STORE_CONTRACT`. A database at 6 is refused by 0.10.0 and
  older.
- Forget-me also erases the findings of the person's tasks and the Executor's records of their
  runs' Jobs (no tombstone kept); city-hall's own copy of a Job (its spec and result) is under
  city-hall's retention and is not reached.
- A config error for `TRACKER_WEB_URL` or `TRACKER_CITY_HALL_URL` no longer echoes the value; one
  with credentials in it says "must not contain credentials".
- A schedule edit is refused with a plain answer when docket would refuse it (a `once` task whose
  run is with the runner), before anything is written; an edit that keeps a run in flight says
  so. No editable type has an execute-lane run today, so this is a guard.

## [0.10.0] - 2026-10-01

### Added

- The admin view's Deliveries page, `/admin/deliveries`, linked from every admin page: the DMs that
  settled `failed`, `unconfirmed` or `deferred` in the last 30 days, newest first, at most 200 rows
  (it says how many matched when the bound cuts the list). Each row shows the task (title linking
  to its page, id and owner), the run's due time, the recipient (linking to their admin page), the
  status, attempts and deferrals, the error text, and when it settled. Until now such a DM showed
  only in the bot log. Admins only, through the same gate as the other admin pages: anyone else
  gets the unknown page's 404. Read-only: no form, nothing changes on it. One SQL read over docket's
  `deliveries` table with each row's run and task (`Roster.undelivered`), since the Store port's
  `listDeliveries` takes neither a window nor a bound.

## [0.9.0] - 2026-09-30

### Changed

- Adopts `@rackbops/docket-core` and `@rackbops/docket-types` 0.4.0 (their README's "Adopting
  0.4.0"). Delivery moves into docket: it claims each (run, person) in the store's `deliveries`
  before the DM and settles it after, retries a DM that can be retried (three tries, a minute apart
  and doubling), and never resends one whose outcome is unknown (unconfirmed, logged as a warning).
  The tracker's own claim table and its claim logic (`src/claims.ts`) are gone.
- The notifier maps the host's answers to docket's errors: cannot be messaged (Discord 50007), an
  unknown user, or a person with no user row or Discord id is `DeliveryFailedError(msg, true)`
  (failed for good), replacing `RecipientUnreachableError`; a message the host refuses for its
  content is a plain `DeliveryFailedError` (retried); a person whose delivery is paused is
  `ExecutorUnavailableError` (deferred until the resume); anything else is left to docket, which
  settles it unconfirmed.
- A run whose DM failed is now `done`, not `failed`: a run fires once its record is written, and its
  other recipients still get their copies. A run missed while its task was paused for failed DMs
  now fires late on resume, as a run missed under a hand pause already did.
- Pause after three failed DMs counts once per run per person, a DM the host says cannot reach
  them (50007, as before) and now also Discord's unknown user (10013), so the owner of a task hears
  when a recipient's account is gone. A retried, deferred or unconfirmed DM does not count. A
  failure to record the count is logged and never replaces the send's own error.
- An invitation that cannot be delivered says why by cause: "their DMs are closed, or they
  blocked the bot" only for 50007, "I can't reach them on Discord" otherwise.
- Answering a run (`/task done`, `/task snooze`, `/task decide`, the buttons, Reply) finds the
  latest run that has fired, including one still owed to a recipient; a fired run still finishing
  answers docket's "still finishing" message. The editor's "next run", the API's `nextAt` and a
  zone or hour change skip a run that has already fired.
- One task at a time (`src/locks.ts`): a task's runs, its answers and its edits (the editor, pause,
  resume, delete, a zone or hour change) take that task's lock. The notify and poll ticks run one
  pass of docket's `tickNotify` per task with work, each under its lock, through a view of the store
  limited to that task.
- At start the plugin runs docket's `recover()`: a run left running is requeued (its start cleared),
  and a delivery claim left open is settled unconfirmed and logged, never resent.
- Delete drops the task's queued runs that have not fired, one at a time with the Store's
  `deleteOccurrence`. A run that fired and was put back to finish is kept for docket to finish, and
  docket ends what it still owed unsent, as for any archived task: nothing more is sent.
- Forget-me also erases, through docket's `deleteDeliveries` and on the person's own tasks, every
  delivery row, the charges (`usage`) made for them or on their tasks, and the budget notices kept
  for them.
- `/register`'s reply is docket's `registrationText`.

### Removed

- The Store's `findUserBySubject`, `usrSubject` and `deleteQueuedOccurrences` (docket 0.4.0 took
  them out of the port).

### Migration

- Schema 5. `occurrences.record` (a run's record once fired) and `series.key` (unique when set)
  are added; `deliveries`, `usage` and `notices` are created; `delivery_claims` is copied into
  `deliveries` and dropped -- sent stays sent, failed stays failed (one attempt), a reported
  unconfirmed stays unconfirmed; a claim never settled, and an unconfirmed one 0.8.0 never
  reported, stay claimed, so the first start's `recover()` settles each unconfirmed and logs it
  once; none is owed, so no DM of before the upgrade is sent again;
  `users.usr_subject` and its index are dropped. A rollback to 0.8.0 needs a backup from before the
  upgrade: 0.8.0 does not open a schema 5 database.

## [0.8.0] - 2026-09-30

### Added

- `TRACKER_GUILD_ID` takes a comma-separated list of Discord server ids as well as one
  (rackbops-bot-plugins#106), so one tracker can serve more than one server: a member of any listed
  server passes the membership gate. Every place that checks membership follows -- commands and
  buttons, `/web`'s link, `/allow` (Discord and the admin page), the web session's re-check and the
  API token's. The servers are asked at once (one single-member lookup each, `force: true` as
  before), and the first yes answers at once, so a slow server cannot hold up a member of another. A yes from any server is a member; a no
  from every server is not, and only that signs a person out and revokes their API tokens; a no
  from one server and a failed lookup on another is unknown, which refuses without revoking, so an
  outage on one server cannot sign out its members. Inside a listed server, the person running a
  command needs no lookup, as before. Spaces around commas are allowed and a repeated id counts
  once; a malformed or empty entry anywhere in the list (a trailing comma included) refuses to load,
  naming it. A single id loads and behaves exactly as before, so an existing setting needs no change.
  One store and one admission list serve every listed server; there are no per-server admins.
  No schema change: a rollback to 0.7.0 is safe, as long as the setting is set back to one id first
  (0.7.0 refuses to load a list).

## [0.7.0] - 2026-09-30

### Added

- The JSON task API (rackbops-bot-plugins#80, slice 4; plan 5.10, E5): "the tracker's task API that
  a later intake agent (E10, deferred) would use", under `/tracker/api/v1/` when `TRACKER_WEB_URL` is
  set. `GET /me`, `GET /types` (each type's create and edit fields -- the tracker's editor fields,
  not docket-core's `IntakeSpec`), `GET /tasks`, `POST /tasks`, `GET /tasks/<id>` (with its
  history), `PATCH /tasks/<id>`, `POST /tasks/<id>/pause` and `/resume`, and `DELETE /tasks/<id>`,
  over the token owner's own
  reminders, renewals and price trackers. Every write runs through the web editor's own calls, fed
  the same fields read the same way (`src/web/form-input.ts`), in the same write queue: the same
  defaults, limits, caps (200 live tasks, 20 price trackers, counted wherever made) and messages.
  JSON bodies only (`415` otherwise), at most 16 KiB, one object, only the type's fields; errors are
  `{"error": {"code", "message"}}`. Anyone else's task -- one shared with the owner, or any task to
  an admin's token -- answers exactly as an unknown id (`404`). No CORS header ever, and a request
  carrying an `Origin` header is refused (`403`): the API is for programs, not browser pages. The
  README documents every endpoint, the errors and examples.
- Personal API tokens, the API's only authentication (`Authorization: Bearer trk_...`); the session
  cookie is never read by the API, since every plugin shares one browser origin. Made and revoked on
  the web area's new `/tokens` page (linked from Settings): named, expiring in 30, 90 (the default)
  or 365 days (always), stored only as a SHA-256, with made, last-used (written at most once a
  minute) and expiry times; at most 10 live per person, and at most 10 made per person per rolling
  hour, revoked ones counted (in memory), so making and revoking cannot flood anyone's DMs.
  The secret is sent once by Discord DM and
  never appears in a web response, so another plugin's script on the shared origin cannot read one
  off the page; a token whose DM fails is deleted at once and the page says so. An admin sees a
  person's tokens on their admin page and revokes any of them. A token acts as its owner, on the
  owner's own tasks only; every request re-reads the owner
  (gone or no longer registered: `401`, and their tokens are deleted) and, with `TRACKER_GUILD_ID`,
  re-checks membership on the web's schedule. A per-token rate limit: 60 at once, then one a second
  (`429` with `Retry-After`); requests with a token that does not look up share one global bucket of
  30, then one every two seconds. The log names a token by its id (`k1`), never its secret.

### Changed

- **Schema 4** (migration 4 adds the `api_tokens` table). **This blocks a rollback to 0.6.0 or
  older**: their `migrate` refuses a database at a schema newer than they know, so the plugin would
  not activate. To roll back, stop the bot first, then restore a backup taken before 0.7.0 --
  `tracker.sqlite` together with its `tracker.sqlite-wal` and `tracker.sqlite-shm` from the same
  backup (a main file with another moment's write-ahead log is corrupt or silently wrong). Or,
  knowing that it drops every API token, with the bot stopped delete the `api_tokens` table and set
  `PRAGMA user_version = 3`.
- Forget-me also erases the person's API tokens (the schema-coverage test includes the new table).
- One who has left the `TRACKER_GUILD_ID` server loses every API token as well as every session,
  whether the web or the API found it; a membership lookup that keeps failing ends the web session
  after 24 hours as before, but only refuses the API (`503`) and keeps the tokens.
- One new price tracker's page read in flight per person is now shared by the web editor and the API.
- Internal: the editor's form readers moved to `src/web/form-input.ts`, and its writes
  (`makeTask`, `saveEdit`, `actOn`) are exported for the API; behaviour unchanged.

## [0.6.0] - 2026-09-30

### Added

- The web area's admin view (rackbops-bot-plugins#80, slice 3; plan 5.8, 5.10), for tracker admins
  only -- the admin flag in the tracker's store, the one admin definition `/allow` already checks:
  - `/tracker/admin`: everyone on the list (registered or only admitted, zone and hour, delivery on
    or paused, tasks owned by status and received), who admitted each, the decline blocks in force,
    and a form to allow a person by Discord id. `/tracker/admin/tasks`: every task with its owner,
    status and recipients. `/tracker/admin/people/<id>`: one person and their tasks. Any task's page
    and history is readable by an admin (it already was, through `/tracker/tasks/<id>`), now with who
    owns it; an admin still cannot edit, pause or delete someone else's task.
  - Admin acts, each through the function the command path runs: allow (`/allow`'s `allowPerson`,
    with its membership check), make or revoke an admin (never the last one), resume a person's
    delivery paused after failed DMs (`DeliveryHealth.resume`, what their own next command does), lift
    a decline block (docket's `liftBlock`), and remove a person (forget-me, below).
  - The admin flag is read from the store on every request and again in the write queue before every
    act: an admin whose flag is revoked is refused on their next request. To a signed-in non-admin
    every `/tracker/admin` path, any method, answers the unknown page's 404, byte for byte; a visitor
    who is not signed in is redirected to sign in, as on every signed-in path.
  - An admin named in `TRACKER_ADMIN_DISCORD_IDS` (made admin again at every start) cannot be revoked
    or removed from the web: their page says to take them out of the configuration first. Forgetting
    themselves is allowed, with a note that the next start makes them again unless the configuration
    no longer names them.
- Forget-me (plan 5.8): `/tracker/forget`, linked from Settings -- a page, then a post that asks,
  then a post with `confirm=yes` and the typed word `forget`. In one transaction it deletes (not
  archives) the person's tasks, archived ones included, and everything under them; their recipient
  rows, replies, history rows and delivery records on everyone else's tasks; the decline blocks they
  are either side of; their admission, delivery health, sessions and sign-in links; and their person
  row. Another owner's task paused only for them goes back on. Other people's audit columns that
  named them (`admitted_by`, `lifted_by`) become `forgotten`. Text is matched only in the forms the
  code writes ids into, never as any id-like word; their id in another owner's run error is redacted,
  not the row deleted. A pause row from before 0.6.0 (it names the display name) is deleted only on a
  task they received where no other recipient has the same name; one under an older name is kept. They are signed out everywhere and the cookie is cleared; they can come back
  only when an admin allows them again, as a new person with a new id. An admin can remove a person
  the same way, with the same confirmation. Web only: the plan asks for no Discord command.
- The nav shows Admin to admins.

### Changed

- The database now runs with `PRAGMA secure_delete = ON`, so a deleted row's bytes are overwritten.
  The first start on an existing database runs one `VACUUM`, so pages freed before `secure_delete`
  was on are rewritten too. It is recorded in a `tracker_meta` table, not a schema bump -- the schema
  stays at 3, so a rollback to 0.5.0 still opens the database. A VACUUM that fails (a reader holds
  the file) is logged as a warning without failing activation, and retried at the next start. The write-ahead log is checkpointed after an
  erasure without waiting on readers; a busy checkpoint is logged.
- A pause for a recipient is recorded by their id (`delivery to {u5} paused: ...`) and shown with the
  name they have when the history is read, instead of the name they had when it was written.
- Forget-me waits, outside the write queue, until no notify or poll tick is running (at most 20 s,
  then 503 and nothing deleted), so a DM already in flight to the person is not recorded after they
  are gone and nobody else's command waits behind it. A failed DM to a person no longer in the store
  (an invitation's, sent outside any tick) no longer counts toward a pause or writes a row; an
  invitation whose DM comes back after its task or invitee was erased writes nothing; a `/price`
  whose page read finishes after its person was forgotten makes nothing.
- Internal: `DeliveryHealth` exposes its lock (`exclusive`) and `release` for the erasure; docket's
  Store port has no delete, so listing people and blocks and erasing a person are plain SQL in the
  plugin (`src/roster.ts`); docket is unchanged.

## [0.5.0] - 2026-09-29

### Added

- The web area's task editor (rackbops-bot-plugins#80, slice 2, plan 5.10): a signed-in person makes,
  edits, pauses, resumes and deletes their own reminders, renewals and price trackers from the web
  pages, under the rules the commands enforce -- the same functions run both.
  - New: `/tracker/new/reminder`, `/new/renewal` and `/new/price`, linked from My tasks, with the
    options of `/remind`, `/renewal` and `/price` and their defaults, limits and messages (a price's
    page is read once before anything is made; at most 20 price trackers per person, counting the
    ones made in Discord; `near` becomes the same bounded pattern). One new price tracker's page
    read at a time per person on the web, which has no Discord rate limit in front of it.
  - Edit: `/tracker/tasks/<id>/edit`. A reminder's text, time and repeat (an empty time keeps the
    one it has, unless the repeat changes); a renewal's name, amount, currency, date, unit, every,
    lead and note (a new amount replaces the one the next ask quotes; a new date gets `/renewal`'s
    first-ask rule, but a date a run already asked about is not asked about again); a price's name, interval, drop and
    baseline -- not its page, since another page is another tracker. A schedule change cancels and
    replaces what is queued, keeping snoozes, as a zone or hour move does; a changed title or config
    is one `edited` event; nothing changed writes nothing. A field left empty (or not sent) keeps
    what the task has -- an empty note clears it, and an empty price name goes back to the page's
    address. A renewal date that is one of the schedule's own period dates (as the form offers once
    the first date has passed) keeps the stored schedule and its anchor, so a monthly renewal on the
    31st stays on the 31st; only a different date re-anchors. A finished task cannot be edited.
  - Pause and Resume on a task's page. A task the owner paused sends nothing until resumed, and a
    person's delivery resuming does not un-pause it; resuming gives it its next run (a run missed
    while paused fires once, late). A zone or preferred-hour change re-times a paused task's held run
    -- the same occurrence (period date, or local day) at the new zone or hour, still one run, snoozes
    kept -- so resume fires it once, late, never at the old time and never lost. Resume on a task paused for failed DMs goes on without the
    recipients who could not be DMed, as `/task resume` does.
  - Delete takes two posts: the first shows what will happen, the second (with `confirm=yes`)
    archives the task. It leaves every list, its queued runs are dropped and nothing more is sent;
    its history stays on record (an admin can see every task) and its page stays for the owner. The
    store has no way to erase a task; that is forget-me's, later.
  - Every editor post goes through the same gates as settings: the session (re-checked, with the
    membership re-check), the per-session CSRF token and the `Origin` check. The task is loaded by
    its id and must be the viewer's own, checked again in the write queue; anyone else's task, an
    admin's view of one included, answers the same 404 as an unknown id. A refused form comes back
    with what was typed, escaped, and the reason. Only fixed notices are shown after an action;
    nothing from the address is echoed. No GET changes anything.
- `/task resume` also resumes a task its owner paused on the web (before, it answered that the task
  was not paused by failed DMs).

### Changed

- A form body may now be up to 32 KiB (was 8 KiB), so the longest reminder fits in any script; a
  declared `Content-Length` over it is refused unread, and a body is read only up to the cap.
- The price cap's message says a tracker can also be deleted on the web, when the web area is set up.
- At most 200 active or paused tasks per person, of every type together (`MAX_LIVE_TASKS`), checked
  when a reminder, renewal or price tracker is made, in Discord and on the web alike.
- One set of length limits (`src/limits.ts`) for the slash options, the web forms' `maxlength` and
  the server's own checks: a price's page (1000), a `when` or `until` (100), a name (100), a note
  (300), `near` (100), a reminder's text (1500), a currency (3), a zone (64). The server now checks
  the page's length and the `when`/`until` length itself, not only Discord.
- A `/settings` or `/register` zone or hour change also moves the recurring tasks the person has
  paused (by hand or for failed DMs), not only the active ones: the run each was holding is kept,
  re-timed for the same occurrence (`src/retime.ts`), so a renewal's due ask or a missed reminder
  still goes out once, late, on resume.
- Internal: `/remind`, `/renewal` and `/price` now run shared plan functions (`reminderPlan`,
  `renewalPlan`, `priceSettingsPlan`, `startPrice`/`previewPrice`/`finishPrice`) that the web
  editor runs too; the price tracker moved to `src/price.ts` and reminders to `src/reminders.ts`.
  A renewal's `unit` and a reminder's `repeat` are now checked against their choices there (Discord
  already offered only those). No schema change.

## [0.4.0] - 2026-09-29

### Added

- Renewals and the price tracker (rackbops-bot-plugins#81, plan E6): two more task types on the
  notify side, no model, nothing sent to city-hall.
- `/renewal name amount currency renews [unit] [every] [lead] [note]`: docket's `renewal` on a
  `period` schedule from the next renewal date, asking `lead` days before each (default 7) at the
  preferred hour, with Keep, Cancel, Renewed and Snooze. When that ask is already past but the date
  is not, the first ask comes within a minute. Keep and Renewed record what was paid; Cancel ends it.
- `/task decide task choice [amount]`: answers a renewal's latest ask with the amount actually paid,
  instead of a button.
- `/price url [name] [hours] [drop] [baseline] [near]`: docket's `price` on a `poll` schedule every
  `hours` (default 12, at most 168). The page is read once before anything is created, and nothing is
  created without a price in it; a drop of `drop`% (default 10) from the last, first or highest price
  seen DMs the owner once per crossing. `near` (the words before the price) stands in for a
  free-form pattern. At most 20 per person.
- `/task history` shows a renewal's paid periods and total, and a price's last check, readings, low
  and high.
- Page reads (`fetch.ts`) go only to the public internet: http or https on the default port, no
  credentials, every resolved address public, redirects re-checked (at most 5), 15 s, 3 MB. The body
  is rebuilt in linear time to what price extraction reads (`page.ts`), since docket's extraction
  patterns take quadratic time on a page of unclosed tags.
- A second host tick, `poll`, runs the page readers after `notify`, so a slow page never holds up a
  reminder due now. A read the tick's abort cuts short requeues its run instead of counting a miss.
  No schema change.

## [0.3.0] - 2026-09-29

### Added

- The web area's first slice (rackbops-bot-plugins#80, plan 5.10), served under `/tracker/` on
  the bot's HTTP through the instance's tunnel: my tasks (the same list as `/tasks`, each linking to
  its history), a task's history (the same data and the same rule as `/task history`: the owner, an
  accepted recipient or an admin; anyone else gets the same 404 as an unknown id), and settings
  (preferred hour and time zone, checked as `/register` checks them, recurring reminders moved
  with them). Server-rendered HTML, forms only, no script, styled with `@rackbops/styles`'
  rackbops-noir theme bundled into the plugin and served at a hashed path.
- `/web`: an ephemeral one-time sign-in link, through the usual gates, good for 10 minutes and one
  use. Opening the link never uses it up (a link preview cannot burn it); its page's Sign in button
  does, then sets a 7-day session cookie (`HttpOnly; Secure; SameSite=Lax; Path=/tracker/`) and
  redirects so the token leaves the address bar. Only SHA-256 hashes of link tokens and session
  ids are stored. Every request re-checks that the person is still on the tracker and registered,
  and signs them out everywhere when not. Every form post carries a per-session CSRF token, and a
  post whose `Origin` is not `TRACKER_WEB_URL` (or is `null`) is refused; the sign-in post carries
  its own double-submit token, so another site cannot sign a person in as someone else. Pages send
  `Referrer-Policy: same-origin` (under `no-referrer` a browser sends a form's `Origin` as `null`).
- With `TRACKER_GUILD_ID` set, the web area re-checks membership: a session last confirmed 15
  minutes ago or more is checked with one member lookup (at most about 3 seconds), through the
  discord.js Client of an interaction the plugin has handled since start. Someone who left the
  server is signed out of every session; a lookup that fails, or no interaction yet, is allowed
  while the last confirmation is under 24 hours old, and signs them out after that. Concurrent
  requests share one lookup per person, and a person whose lookup failed is not looked up again
  for a minute.
- The README says to keep the web origin on a domain whose sibling subdomains are all yours: a
  sibling can set a `__Secure-` cookie on the parent domain, and `__Host-` cannot be used with
  `Path=/tracker/`.
- The new optional `TRACKER_WEB_URL` (not secret): the https origin the bot is reached at, e.g.
  `https://clerk.example.com`. Links and the allowed `Origin` come from it, never from the
  request's `Host` header. Unset = no web area: `/web` says so and the pages answer 404; a value
  that is not a bare https origin refuses to load.
- Schema 3: `web_login_tokens` and `web_sessions`. A 0.2.0 database migrates in place on first
  start. **Rolling back** to 0.2.0 afterwards does not work (0.2.0 refuses a newer database); keep
  a copy of `tracker.sqlite` from before the upgrade to roll back.

### Fixed

- The membership gate (`TRACKER_GUILD_ID`) asked discord.js's member cache rather than Discord:
  the member lookup now passes `force: true`. With only the Guilds intent the bot never hears that
  a member left, so someone who had once used the tracker in the server stayed a member forever
  when they used it from DMs (0.2.0's gate) -- and would have on the web.

## [0.2.0] - 2026-09-29

### Added

- The Discord surface (rackbops-bot-plugins#79, the first slice of plan E2): `/allow @user`
  (admins), `/register [hour] [zone]` with the disclosure that an admin can see every task,
  `/remind text [when] [repeat]` (a one-off, or daily, weekly or monthly), `/tasks`,
  `/task done|snooze|history|share|resume`, and `/settings hour`. Every answer is ephemeral, and the
  commands work in the bot's DMs as well as in a server.
- The admission gate (only people an admin has `/allow`ed, or the configured admins, can
  `/register`; everything else needs a registered person) and the membership gate: the new
  optional `TRACKER_GUILD_ID` names the one server whose members may use the tracker, checked on
  every command and button, DMs included. Unset = no membership gate.
- Buttons on every DM: done and snooze for the owner, accept and decline on the one consent DM a
  shared task sends, an opt-out on every copy a recipient gets, and a Reply button that opens a
  modal, so the tracker never reads a typed DM and never needs the Message Content intent. A
  pressed DM is edited to say what happened. A host from before rackbops-discord-bot#323 gets the
  DM again without buttons.
- Pausing delivery after three DMs in a row that the host says cannot be delivered (plan 5.5):
  every task that would DM the person pauses, on record in its history, and their other runs due
  in the same tick are held for the resume rather than failed. The owner of a task paused for a
  recipient is DMed once and sees why in `/tasks`; the task resumes when the recipient next uses
  the tracker, or `/task resume` goes on without them. A person paused for their own DMs is told,
  and resumed, the next time they use a command.
- Declining an invitation and opting out always work: those two buttons skip the membership and
  registration gates.
- Schema 2: `admissions` (who admitted each person, when they registered; the people 0.1.0 made
  from `TRACKER_ADMIN_DISCORD_IDS` are backfilled as admitted by the configuration),
  `delivery_health` and `delivery_pauses`. A 0.1.0 database migrates in place on first start.
  **Rolling back** to 0.1.0 afterwards does not work: 0.1.0 refuses a database newer than it knows
  and does not load. Keep a copy of `tracker.sqlite` from before the upgrade to roll back.

### Fixed

- A due run of a task that is not active (paused) is no longer run: docket 0.3.0's notify lane
  runs every queued occurrence whatever its task's status, so the tracker's lane now skips them.

## [0.1.0] - 2026-09-29

### Added

- The task tracker's core (rackbops-bot-plugins#78), the host of
  [`Rackbops/docket`](https://github.com/Rackbops/docket) (`@rackbops/docket-core` and
  `@rackbops/docket-types` 0.3.0, bundled): docket's Store port on `bun:sqlite` in
  `<dataDir>/tracker/tracker.sqlite`, passing docket's `STORE_CONTRACT`; the notify lane on the host's
  60-second tick, delivering by `host.dm`, with each delivery claimed before it is sent so a
  restart or an abandoned tick never sends one twice (a refusal before anything reaches Discord
  releases the claim); people (Discord id, time zone, preferred
  hour, admin flag) in the tracker's own store, the first admin from `TRACKER_ADMIN_DISCORD_IDS`;
  and `GET /tracker/healthz`, `503` once the last tick is more than three minutes old. Runs the
  `reminder` and `renewal` types only (`price` waits on the Fetch port). No commands yet (#79)
  and no buttons (they wait on rackbops-discord-bot#323).
