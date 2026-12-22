import { deleteIdleRun, dropOwed, materialize, RUN_NOW_PREFIX, type Task, type User } from "@rackbops/docket-core";
import { NO_SUCH_TASK, ownTask, type TrackerDeps } from "./actions.js";
import { TASK_BUSY } from "./locks.js";

/**
 * Pausing, resuming and deleting a task (rackbops-bot-plugins#80, plan 5.10's task editor): the
 * owner's own acts on their own task, with no discord.js, for the web editor and `/task resume`
 * alike. Every write here runs in the surface's one queue, under the task's lock (locks.ts); a pause,
 * and a resume's dealings with a pause for failed DMs, also take DeliveryHealth's lock after it.
 *
 * - A pause by the owner sets the task `paused`; its queued run stays, and docket runs no paused
 *   task's due runs and holds its owed sends, so nothing is sent. It is told apart from a pause for
 *   failed DMs by having no `delivery_pauses` row, so a person's delivery resuming never un-pauses it.
 * - A resume sets it `active` again and gives it its next run (docket's catch-up: a run missed while
 *   paused fires once, late). A task paused for failed DMs resumes as `/task resume` always did,
 *   without the recipients who could not be DMed.
 * - Done (the web's Done) ends the task as finished, as docket ends one whose type says it is
 *   complete (dispatch.ts `complete`): status `done`, a `completed` event, its queued runs that have
 *   not fired dropped. It is for the owner who is through with a task: a watch whose thing they
 *   found, or one they paused and no longer want. A DM's Done or `/task done` answers a fired run,
 *   is refused on a paused task, and ends the task only where its type says so (a watch, a price
 *   tracker, a one-off reminder); this needs no fired run, works on a paused task and ends any type.
 *   The sends the task still owed end unsent: the owner is done with it, so a held or retried DM
 *   about it is not sent later. A run already under way is kept, as deleteIdleRun keeps it: a Job
 *   out is collected and charged but docket drops its outcome on a done task (dispatch.ts
 *   `runOne`); a fired run put back after an error finishes, and may still send once.
 * - A delete archives: the task leaves every list and nothing more is sent, its queued runs that
 *   have not fired are dropped (one fired and put back to finish is kept: docket finishes it, and
 *   ends what it still owed unsent, as for any archived task), and its history stays on record (an admin can see every task, plan 1.1). The store has
 *   no way to erase a task; only forget-me erases, and it erases the whole person (admin.ts).
 */

export type Done = { ok: true; text: string } | { ok: false; error: string };

/** The owner's task as long as it has not been deleted; null for anything else, one answer. */
export async function ownLiveTask(d: Pick<TrackerDeps, "store">, user: User, taskId: string): Promise<Task | null> {
  const task = await ownTask(d, user, taskId);
  return task && task.status !== "archived" ? task : null;
}

/** Whether an edit may change the task: not once it has finished. */
export function editable(task: Task): boolean {
  return task.status === "active" || task.status === "paused";
}

export const FINISHED = "That task has finished, so it cannot be changed. Set a new one instead.";

/** `act` on the owner's task under the task's lock, the id as the person typed it. */
function locked(d: TrackerDeps, taskId: string, act: () => Promise<Done>): Promise<Done> {
  return d.locks.turn(taskId.trim(), act, () => ({ ok: false, error: TASK_BUSY }));
}

export function pauseTask(d: TrackerDeps, user: User, taskId: string): Promise<Done> {
  // On DeliveryHealth's lock too, taken after the task's as a resume takes it: a pause for failed
  // DMs (delivery-health.ts) pauses tasks without their lock, and landing between this check and
  // this write it would make the owner's pause one for failed DMs, which the person's resume undoes.
  return locked(d, taskId, () => d.health.exclusive(() => pauseLocked(d, user, taskId)));
}

/**
 * The Stop button's pause (stop.ts, #420): `pauseTask`, but a task held for failed DMs becomes the
 * owner's own pause too, or it would go on by itself once that hold lifts. `/task resume` then keeps
 * its recipients; one still unreachable is held for again at the next DM.
 */
export function stopTask(d: TrackerDeps, user: User, taskId: string): Promise<Done> {
  return locked(d, taskId, () => d.health.exclusive(() => pauseLocked(d, user, taskId, true)));
}

async function pauseLocked(d: TrackerDeps, user: User, taskId: string, evenHeld = false): Promise<Done> {
  const task = await ownLiveTask(d, user, taskId);
  if (!task) return { ok: false, error: NO_SUCH_TASK };
  const held = evenHeld && task.status === "paused" && d.health.pausesFor(task.id).length > 0;
  if (!held && task.status !== "active") return { ok: false, error: `That task is ${task.status}, not active.` };
  const at = d.clock.now().toISOString();
  await d.store.updateTask(task.id, { status: "paused", at });
  await d.store.addTaskEvent({ taskId: task.id, actorId: user.id, kind: "paused", detail: "paused by the owner", at });
  // Last, so a press cut short before it can be pressed again.
  if (held) d.health.forgetPauses(task.id);
  // A run now not yet fired goes (run-now.ts): "now" is no longer now once the task resumes.
  for (const o of await d.store.listOccurrences({ taskId: task.id, status: "queued" })) {
    if (o.dedupeKey.startsWith(RUN_NOW_PREFIX)) await deleteIdleRun(d.store, o);
  }
  return { ok: true, text: `Paused \`${task.id}\`: nothing is sent until you resume it.` };
}

/**
 * `/task resume` and the web's Resume (plan 5.5): a task paused for failed DMs goes on without the
 * recipients who could not be DMed; one the owner paused simply goes on. The owner's own delivery
 * pause is lifted first, as using a command does (`enter`), since they are here asking.
 */
export function resumeTask(d: TrackerDeps, user: User, taskId: string): Promise<Done> {
  return locked(d, taskId, () => resumeLocked(d, user, taskId));
}

async function resumeLocked(d: TrackerDeps, user: User, taskId: string): Promise<Done> {
  const task = await ownLiveTask(d, user, taskId);
  if (!task) return { ok: false, error: NO_SUCH_TASK };
  if (task.status !== "paused") return { ok: false, error: `That task is ${task.status}, not paused.` };
  const now = d.clock.now();
  if (d.health.isPaused(user.id)) await d.health.resume(user.id, now);
  const removed = await d.health.resumeTask(task, user.id, now);
  if (removed === null) {
    const current = await d.store.getTask(task.id);
    if (current?.status === "paused") {
      const at = now.toISOString();
      const active = await d.store.updateTask(task.id, { status: "active", at });
      await d.store.addTaskEvent({ taskId: task.id, actorId: user.id, kind: "resumed", detail: "resumed by the owner", at });
      await materialize(d.store, active, user, now);
    }
    return { ok: true, text: `Resumed \`${task.id}\`.` };
  }
  const names = [];
  for (const id of removed) names.push((await d.store.getUser(id))?.displayName ?? id);
  const without = names.length > 0 ? `, without ${names.join(", ")}` : "";
  return { ok: true, text: `Resumed \`${task.id}\`${without}.` };
}

/** The web's Done: the owner's live task, active or paused, ends as finished. */
export function finishTask(d: TrackerDeps, user: User, taskId: string): Promise<Done> {
  // On DeliveryHealth's lock too, as a pause is: a resume for failed DMs never lands between the
  // read and the write here.
  return locked(d, taskId, () => d.health.exclusive(() => finishLocked(d, user, taskId)));
}

async function finishLocked(d: TrackerDeps, user: User, taskId: string): Promise<Done> {
  const task = await ownLiveTask(d, user, taskId);
  if (!task) return { ok: false, error: NO_SUCH_TASK };
  if (!editable(task)) return { ok: false, error: "That task is done already." };
  const now = d.clock.now();
  const at = now.toISOString();
  for (const o of await d.store.listOccurrences({ taskId: task.id })) {
    if (o.status === "queued") await deleteIdleRun(d.store, o);
    await dropOwed(d.store, await d.store.listDeliveries({ occurrenceId: o.id }), "the owner marked the task done", now);
  }
  await d.store.updateTask(task.id, { status: "done", at });
  await d.store.addTaskEvent({ taskId: task.id, actorId: user.id, kind: "completed", detail: "marked done by the owner", at });
  return { ok: true, text: `Marked \`${task.id}\` ${task.title} done.` };
}

export function deleteTask(d: TrackerDeps, user: User, taskId: string): Promise<Done> {
  return locked(d, taskId, () => deleteLocked(d, user, taskId));
}

async function deleteLocked(d: TrackerDeps, user: User, taskId: string): Promise<Done> {
  const task = await ownLiveTask(d, user, taskId);
  if (!task) return { ok: false, error: NO_SUCH_TASK };
  const at = d.clock.now().toISOString();
  for (const o of await d.store.listOccurrences({ taskId: task.id, status: "queued" })) {
    await deleteIdleRun(d.store, o);
  }
  await d.store.updateTask(task.id, { status: "archived", at });
  await d.store.addTaskEvent({ taskId: task.id, actorId: user.id, kind: "archived", detail: "deleted by the owner", at });
  return { ok: true, text: `Deleted \`${task.id}\` ${task.title}.` };
}
