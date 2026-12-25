/*
 * React 19 server-action form state shared by admin ActionForm wrappers.
 */
export type ActionState = { ok: boolean; message: string };

export const IDLE_ACTION_STATE: ActionState = { ok: false, message: "" };
