import { api } from '../api';
import { useDrafts } from '../state/drafts';
import { useUi } from '../state/ui';
import { queryClient } from './queryClient';

/** Call once a login / signup / recovery call has established a session. */
export function sessionStarted() {
  queryClient.clear();
  useUi.getState().setAuth('in');
  useUi.getState().setHomeTab('tokens');
}

export async function endSession() {
  await api.auth.logout().catch(() => undefined);
  queryClient.clear();
  useDrafts.getState().resetForms();
  useDrafts.getState().set({ issued: null, challenge: null, resetToken: null });
  useUi.getState().setAuth('out');
}
