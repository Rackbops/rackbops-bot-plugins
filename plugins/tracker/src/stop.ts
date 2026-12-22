import type { OutgoingMessage, Store, Task, User } from "@rackbops/docket-core";
import type { HostButton } from "../../../packages/api/contract.js";
import { ownTask, type TrackerDeps } from "./actions.js";
import { MAX_BUTTONS, stopButtonId, type StopTarget } from "./buttons.js";
import { DAILY } from "./digest-stops.js";
import { pauseTask } from "./manage.js";

/**
 * The Stop button on every recurring DM (rackbops-bot-plugins#420). On a run of a task that repeats
 * it pauses the task (manage.ts `pauseTask`, the web's Pause), never ends it: one tap in a DM is easy
 * to do by accident, and `/task resume` puts it back. On a digest, which is no task, it stops that
 * digest (digest-stops.ts) until `/settings digest`. Only the owner's copy carries it; a recipient's
 * has docket's opt-out.
 *
 * Whether a task repeats is read from its schedule, not from a list of types, so a new recurring type
 * gets the button with no change here.
 */

/** A digest's DM: docket's message, and which digest its Stop stops. */
export interface DigestMessage extends OutgoingMessage {
  stop: Extract<StopTarget, { kind: "digest" }>;
}

/** Whether more runs of the task are to come that a Stop would hold back. */
export function stoppable(task: Task): boolean {
  return task.status === "active" && task.schedule !== null && task.schedule.kind !== "once";
}

/** What a Stop on `message` to `userId` would stop, or null when it gets no such button. */
export async function stopTargetOf(store: Store, userId: string, message: OutgoingMessage | DigestMessage): Promise<StopTarget | null> {
  if ("stop" in message) return message.stop;
  if (!message.ref?.occurrenceId) return null;
  const task = await store.getTask(message.ref.taskId);
  return task && task.ownerId === userId && stoppable(task) ? { kind: "task", taskId: task.id } : null;
}

/** `buttons` with Stop after them, giving up the one before the last (Reply) when all 25 are taken. */
export function withStop(buttons: readonly HostButton[], target: StopTarget | null): HostButton[] {
  if (target === null) return [...buttons];
  const kept = buttons.length < MAX_BUTTONS ? buttons : [...buttons.slice(0, MAX_BUTTONS - 2), buttons[buttons.length - 1] as HostButton];
  return [...kept, { customId: stopButtonId(target), label: "Stop", style: "secondary" }];
}

export const NOT_YOURS_TO_STOP = "That is not yours to stop.";

/**
 * A press of Stop by the holder of a Discord id: the answer to show, whatever it did. It skips the
 * membership and registration gates, as declining and opting out do (press.ts `reducesContact`): it
 * only reduces contact, so someone who left the server can still stop the messages. The presser must
 * be the task's owner or the digest's own person. Nor does it lift a delivery pause, as a gated press would (`enter`).
 */
export async function pressStop(d: TrackerDeps, discordId: string, target: StopTarget): Promise<string> {
  const person = await d.store.findUserByDiscordId(discordId);
  if (!person) return NOT_YOURS_TO_STOP;
  return target.kind === "task" ? stopTask(d, person, target.taskId) : stopDigest(d, person, target);
}

async function stopTask(d: TrackerDeps, user: User, taskId: string): Promise<string> {
  const task = await ownTask(d, user, taskId);
  if (!task) return NOT_YOURS_TO_STOP;
  if (task.status === "archived") return "That task was deleted; it sends nothing more.";
  if (task.status === "done") return "That task has finished; it sends nothing more.";
  if (task.status === "paused") {
    // Held for failed DMs, not by its owner: it goes on by itself, so "already stopped" would be false.
    if (d.health.pausesFor(task.id).length > 0) {
      return `\`${task.id}\` is on hold because a DM could not be delivered, and goes on by itself once DMs work again.${d.webEditor ? " To stop it for good, open it from `/web` and press Done." : ""}`;
    }
    return `\`${task.id}\` is stopped already. \`/task resume ${task.id}\` starts it again.`;
  }
  const paused = await pauseTask(d, user, task.id);
  if (!paused.ok) return paused.error;
  return `Stopped \`${task.id}\` ${task.title}. Nothing more is sent until you resume it: \`/task resume ${task.id}\``;
}

function stopDigest(d: TrackerDeps, user: User, target: Extract<StopTarget, { kind: "digest" }>): string {
  if (target.userId !== user.id) return NOT_YOURS_TO_STOP;
  const what = target.which === DAILY ? "daily digest" : "gift digest";
  const again = "`/settings digest on:True` starts your digests again.";
  const stopped = d.digestStops.stop(user.id, target.which, d.clock.now().toISOString());
  const rest = target.which === DAILY ? " Your reminders and renewals still arrive." : "";
  return stopped ? `Stopped your ${what}.${rest} ${again}` : `Your ${what} is stopped already. ${again}`;
}

/** `/settings digest`: off stops the daily digest; on starts it again, and every gift digest stopped by its button. */
export function setDigest(d: TrackerDeps, user: User, on: boolean): string {
  if (!on) {
    const stopped = d.digestStops.stop(user.id, DAILY, d.clock.now().toISOString());
    return `Your daily digest is ${stopped ? "now" : "already"} off. Your reminders and renewals still arrive.`;
  }
  return d.digestStops.liftAll(user.id) > 0 ? "Your digests are on again." : "Your digests are already on.";
}
