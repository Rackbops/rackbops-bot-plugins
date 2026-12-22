import { DeliveryFailedError, ExecutorUnavailableError, type Clock, type Notifier, type OutgoingMessage, type Store } from "@rackbops/docket-core";
import type { HostApi, HostDelivery, HostMessage, PluginLog } from "../../../packages/api/contract.js";
import { hostButtons, MAX_BUTTONS } from "./buttons.js";
import { findingButtons } from "./gift-scout.js";
import { stopTargetOf, withStop } from "./stop.js";
import type { DeliveryHealth } from "./delivery-health.js";

/**
 * docket's Notifier port over `host.dm` (plan 5.5). docket addresses a tracker user; this looks up
 * their Discord id and DMs them as the bot. It keeps no claim of its own (docket 0.4.0): docket's
 * `deliver` claims each (run, person) in the Store's `deliveries` before it calls `sendDm` and
 * settles the claim from how `sendDm` ends -- so how a failure is thrown decides what comes next:
 *
 * - `DeliveryFailedError(message, true)`: the person cannot be messaged at all -- the host's
 *   "recipient cannot be messaged" (Discord 50007: DMs closed, the bot blocked), Discord's unknown
 *   user (10013), or no tracker user or Discord id to send to. Failed for good at once.
 * - `DeliveryFailedError(message)`: the host refused this message before sending anything (its own
 *   checks of the id, the content, the buttons). docket tries twice more, then gives up.
 * - `ExecutorUnavailableError`: the person's delivery is paused (delivery-health.ts). Nothing went
 *   out and no attempt is counted; every task that would still DM them is paused first
 *   (`DeliveryHealth.holdFor`), so docket defers the send and then holds it while its task is
 *   paused, until the resume (all but a send for a task already finished: delivery-health.ts).
 * - anything else (a Discord API error, a timeout): it may have gone out. docket settles it
 *   `unconfirmed` and never resends it; this logs it once, as the admin's notice (plan 5.5).
 *
 * Buttons (rackbops-bot-plugins#79): `message.actions` (done, snooze, opt-out, ...) go out as
 * `HostMessage.buttons` (buttons.ts), with a Reply button on a message about one run. A host from
 * before rackbops-discord-bot#323 refuses buttons before sending anything; the DM is then sent again
 * without them, as the contract asks, under docket's same claim.
 *
 * A text longer than one Discord message (docket's want DMs, docket#152) goes as several messages in
 * a row, split between lines (`toHostMessages`), the buttons on the last, whose id is returned. A
 * failure of the first part is read as above; once a part has gone out, any later failure is a plain
 * error, so docket settles the send unconfirmed and never resends the parts already sent.
 *
 * A scout or news run's DM to its owner also carries "Save as gift idea" buttons, one per finding
 * (gift-scout.ts, docket#101). Reading them is best effort: a failure is logged and the DM goes
 * without them.
 *
 * A recurring task's DM to its owner, and a digest's, also carries Stop (stop.ts, #420), placed before
 * the gift idea buttons so they never crowd it out. Best effort too: a failed read is logged and the
 * DM goes without it.
 *
 * Each "cannot be messaged" and each unknown user counts toward pausing the person's delivery (so
 * the owner of a task hears when a recipient's account is gone), and each DM that goes through
 * clears the count (delivery-health.ts). Nothing else counts: not a refused message, not a
 * deferral, not an unconfirmed send. Counting and clearing are both best effort: a failure of
 * either is logged, never in place of the send's own result -- its error, or the delivered DM's
 * message id.
 */

/** What the host rejects `dm` with when Discord says the user cannot be messaged (its code 50007). */
export const HOST_CANNOT_MESSAGE = "recipient cannot be messaged";

/** Discord's own cap on a message's content, as the host checks it: after wrapping bare links. */
export const MAX_CONTENT = 2000;

/** The host's own id check (rackbops-discord-bot src/routing/model.ts SNOWFLAKE_RE). */
const HOST_SNOWFLAKE = /^[0-9]{5,25}$/;

/** The host's link wrapping (hostMessage.ts wrapBareUrls): its length is what the host bounds. */
const URL_OR_WRAPPED = /<(https?:\/\/[^\s<>]+)>|(https?:\/\/[^\s<>]+)/g;
export function wrapBareUrls(content: string): string {
  return content.replace(URL_OR_WRAPPED, (whole: string, wrapped: string | undefined, bare: string | undefined) =>
    wrapped !== undefined ? whole : `<${bare}>`,
  );
}

/** Discord's "unknown user": the account is gone, so no send can ever reach it. */
const UNKNOWN_USER = 10013;

export function isUnknownUser(err: unknown): boolean {
  if (typeof err === "object" && err !== null && (err as { code?: unknown }).code === UNKNOWN_USER) return true;
  return (err instanceof Error ? err.message : String(err)) === "Unknown User";
}

/**
 * The host's own checks, which refuse a DM before anything reaches Discord (rackbops-discord-bot
 * src/plugins/host.ts `dm`, hostMessage.ts `validateHostMessage`): nothing went out.
 */
export function isHostRefusal(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    message === "userId is not a valid id" ||
    message === "message must be an object" ||
    message === "content must be a string" ||
    message === "content is empty" ||
    message === "interactive buttons are not supported yet" ||
    message.startsWith("content is longer than") ||
    isButtonRefusal(err)
  );
}

/**
 * docket's error for a failed `host.dm`, from what the host said: `DeliveryFailedError` only when
 * nothing went out (`unreachable` when the person can never be messaged); otherwise the error
 * itself, unchanged -- the DM may have gone out, and docket settles it unconfirmed, never resent.
 */
export function deliveryError(err: unknown): unknown {
  const reason = err instanceof Error ? err.message : String(err);
  if (reason === HOST_CANNOT_MESSAGE || isUnknownUser(err)) return new DeliveryFailedError(reason, true);
  if (isHostRefusal(err)) return new DeliveryFailedError(reason);
  return err;
}

/** Whether `err` says the person cannot be messaged at all: what an invitation is withdrawn on. */
export function isUnreachable(err: unknown): boolean {
  return err instanceof DeliveryFailedError && err.unreachable;
}

export interface DmNotifierDeps {
  store: Store;
  dm: NonNullable<HostApi["dm"]>;
  clock: Clock;
  log: PluginLog;
  /** Counts refused DMs per person and pauses after three; absent, nothing is counted. */
  health?: DeliveryHealth;
}

/**
 * The host's own refusals of `buttons` (rackbops-discord-bot src/plugins/hostMessage.ts
 * `validateHostMessage`/`validateButtons`, and host.ts's check for an `interactions` handler), and
 * the pre-#323 host's "interactive buttons are not supported yet". The contract (contract.d.ts,
 * `HostMessage`) says a plugin that must work on either host "retries without `buttons` on any
 * refusal" -- and a refusal there is the host's validation, which runs before anything is sent.
 * So this matches only those texts, as plain host errors (no Discord `code`): a Discord API error,
 * a timeout, or anything else that may have come after a send is never retried, since the DM may
 * already have gone out and a retry would send it twice.
 */
const HOST_BUTTON_REFUSAL = /^(interactive buttons are not supported|buttons? (label|customId|customIds|style|must|is not valid|and links need|need this plugin))/;
export function isButtonRefusal(err: unknown): boolean {
  if (!(err instanceof Error) || (err as { code?: unknown }).code !== undefined) return false;
  return HOST_BUTTON_REFUSAL.test(err.message);
}

/** The host message for `message`, cut to fit the host's bound; null when it has no text to send. */
export function toHostMessage(message: OutgoingMessage): HostMessage | null {
  if (message.text.trim().length === 0) return null;
  let text = message.text;
  let keep = text.length;
  // Cut until the wrapped form fits: a cut can split a link, which the host then wraps again.
  while (wrapBareUrls(text).length > MAX_CONTENT) {
    keep -= Math.max(1, wrapBareUrls(text).length - MAX_CONTENT);
    text = `${message.text.slice(0, Math.max(0, keep - 3))}...`;
  }
  return { content: text };
}

/**
 * The most messages one DM is sent as: a cap, not a guarantee. Docket's want DMs reach 24,000
 * characters at most and a typical 20-listing one about 14,000 (8 to 11 parts); since a part breaks
 * only between lines, one of 24,000 in lines near 1,900 characters could need about 24. Past the cap,
 * the last part is cut.
 */
export const MAX_PARTS = 25;

/**
 * The host messages for `message`, in order: one when it fits, else several, split between lines
 * (docket#152). A break before a listing's line ("- ...") is taken over any other, so a listing and
 * its note stay together whenever a listing line falls inside the part. A line too long for a message on its own is cut, as `toHostMessage` cuts;
 * past `MAX_PARTS`, the last part is cut. Empty when it has no text to send.
 */
export function toHostMessages(message: OutgoingMessage): HostMessage[] {
  if (message.text.trim().length === 0) return [];
  if (wrapBareUrls(message.text).length <= MAX_CONTENT) return [{ content: message.text }];
  const fits = (t: string) => wrapBareUrls(t).length <= MAX_CONTENT;
  const lines = message.text.split("\n");
  const parts: string[] = [];
  let i = 0;
  while (i < lines.length) {
    if (parts.length === MAX_PARTS - 1) {
      parts.push(lines.slice(i).join("\n"));
      break;
    }
    // The most whole lines from i that fit, then back to the last listing start, if any after i.
    let end = i;
    while (end < lines.length && fits(lines.slice(i, end + 1).join("\n"))) end++;
    if (end === i) {
      parts.push(lines[i] as string);
      i++;
      continue;
    }
    if (end < lines.length) {
      let back = end;
      while (back > i + 1 && !(lines[back] as string).startsWith("- ")) back--;
      if ((lines[back] as string).startsWith("- ")) end = back;
    }
    parts.push(lines.slice(i, end).join("\n"));
    i = end;
  }
  return parts
    .filter((t) => t.trim().length > 0)
    .map((t) => toHostMessage({ text: t }))
    .filter((m): m is HostMessage => m !== null);
}

export function createDmNotifier(d: DmNotifierDeps): Notifier {
  return {
    async sendDm(userId, message) {
      const user = await d.store.getUser(userId);
      if (!user) throw new DeliveryFailedError(`no user ${userId}`, true);
      const discordId = user.discordId;
      if (!discordId || !HOST_SNOWFLAKE.test(discordId)) throw new DeliveryFailedError(`user ${userId} has no valid Discord id`, true);
      const parts = toHostMessages(message);
      const hostMessage = parts[parts.length - 1];
      if (!hostMessage) throw new DeliveryFailedError("the message has no text");

      // A person whose delivery paused (earlier in this tick, or before) is held, not failed: every
      // task that would still DM them pauses first (`holdFor`: one made on the web since, one its
      // owner had paused and resumed, one the pause never reached), then docket defers the send and
      // its next tick holds it with its task until the resume (all but a send for a task already
      // finished). A failure of that pass is logged, never in place of the deferral.
      if (d.health?.isPaused(userId)) {
        try {
          await d.health.holdFor(userId, d.clock.now().toISOString());
        } catch (holdErr) {
          d.log.error(`could not pause the tasks that still DM ${userId}`, holdErr);
        }
        throw new ExecutorUnavailableError(`delivery to ${userId} is paused`);
      }

      let buttons = hostButtons(message);
      try {
        buttons = withStop(buttons, await stopTargetOf(d.store, userId, message));
      } catch (err) {
        d.log.warn(`DM sent without its Stop button: reading the task failed (${err instanceof Error ? err.message : String(err)})`);
      }
      try {
        buttons = [...buttons, ...(await findingButtons(d.store, userId, message, MAX_BUTTONS - buttons.length))];
      } catch (err) {
        d.log.warn(`DM sent without gift idea buttons: reading the run's findings failed (${err instanceof Error ? err.message : String(err)})`);
      }
      // A long message goes as several in a row (docket#152), the buttons on the last. Once one
      // has gone out, a failure is never a refusal: what went out stays, and docket settles the
      // send unconfirmed rather than resending the parts already sent.
      for (const [n, part] of parts.slice(0, -1).entries()) {
        try {
          await d.dm(discordId, part);
        } catch (err) {
          if (n === 0) {
            const mapped = deliveryError(err);
            const reason = err instanceof Error ? err.message : String(err);
            if (reason === HOST_CANNOT_MESSAGE || isUnknownUser(err)) {
              try {
                const counted = await d.health?.recordFailure(userId, reason, d.clock.now().toISOString());
                if (counted?.paused) d.log.warn(`paused delivery to ${userId}: ${counted.failures} DMs in a row could not be delivered`);
              } catch (countErr) {
                d.log.error(`could not count a failed DM to ${userId}`, countErr);
              }
            } else if (!(mapped instanceof DeliveryFailedError)) {
              const what = message.ref?.occurrenceId ? `delivery of ${message.ref.occurrenceId}` : "a DM";
              d.log.warn(`${what} to ${userId} is unconfirmed (${reason}); it will not be resent`);
            }
            throw mapped;
          }
          throw partSent(d, message, userId, n, parts.length, err);
        }
      }
      let delivery: HostDelivery;
      try {
        try {
          delivery = await d.dm(discordId, buttons.length > 0 ? { ...hostMessage, buttons } : hostMessage);
        } catch (err) {
          if (buttons.length === 0 || !isButtonRefusal(err)) throw err;
          d.log.warn(`DM sent without buttons: the host refused them (${err instanceof Error ? err.message : String(err)})`);
          delivery = await d.dm(discordId, hostMessage);
        }
      } catch (err) {
        if (parts.length > 1) throw partSent(d, message, userId, parts.length - 1, parts.length, err);
        const mapped = deliveryError(err);
        const reason = err instanceof Error ? err.message : String(err);
        if (reason === HOST_CANNOT_MESSAGE || isUnknownUser(err)) {
          try {
            const counted = await d.health?.recordFailure(userId, reason, d.clock.now().toISOString());
            if (counted?.paused) d.log.warn(`paused delivery to ${userId}: ${counted.failures} DMs in a row could not be delivered`);
          } catch (countErr) {
            d.log.error(`could not count a failed DM to ${userId}`, countErr);
          }
        } else if (!(mapped instanceof DeliveryFailedError)) {
          const what = message.ref?.occurrenceId ? `delivery of ${message.ref.occurrenceId}` : "a DM";
          d.log.warn(`${what} to ${userId} is unconfirmed (${reason}); it will not be resent`);
        }
        throw mapped;
      }
      // The DM went out: a failure to clear the count is logged, never in place of its message id.
      try {
        d.health?.recordSuccess(userId);
      } catch (err) {
        d.log.error(`could not clear the failure count of ${userId}`, err);
      }
      return { messageId: delivery.messageId };
    },
  };
}

/**
 * Part `n` (0-based) of a split DM failed after earlier parts went out: logged once as unconfirmed,
 * and returned as a plain error, so docket settles the send unconfirmed and never sends it again.
 */
function partSent(d: DmNotifierDeps, message: OutgoingMessage, userId: string, n: number, total: number, err: unknown): Error {
  const reason = err instanceof Error ? err.message : String(err);
  const what = message.ref?.occurrenceId ? `delivery of ${message.ref.occurrenceId}` : "a DM";
  d.log.warn(`${what} to ${userId} stopped after ${n} of ${total} parts (${reason}); it will not be resent`);
  return new Error(`part ${n + 1} of ${total} failed after ${n} went out: ${reason}`);
}
