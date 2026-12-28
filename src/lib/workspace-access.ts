import { supabase } from '@/integrations/supabase/client';
import { cloudError } from './cloud-documents';

export type MemberStatus = 'pending' | 'approved' | 'rejected' | 'revoked';
export type WorkspaceAccess = { status: MemberStatus; isOwner: boolean };
export type WorkspaceMember = { user_id: string; email: string; status: MemberStatus; requested_at: string; decided_at: string | null; is_owner: boolean };

const STATUSES: readonly MemberStatus[] = ['pending', 'approved', 'rejected', 'revoked'];
export const toStatus = (s: string | null | undefined): MemberStatus => (STATUSES as readonly string[]).includes(s ?? '') ? (s as MemberStatus) : 'pending';

/** Access is decided by the database; this only reads it for display. */
export async function myWorkspaceAccess(): Promise<WorkspaceAccess> {
  const { data, error } = await supabase.rpc('my_workspace_access');
  if (error) throw cloudError(error);
  const row = data[0];
  return { status: toStatus(row?.status), isOwner: row?.is_owner === true };
}
export async function ownerListMembers(): Promise<WorkspaceMember[]> {
  const { data, error } = await supabase.rpc('owner_list_members');
  if (error) throw cloudError(error);
  return data.map(r => ({ ...r, status: toStatus(r.status) }));
}
export async function ownerSetMemberStatus(userId: string, status: Exclude<MemberStatus, 'pending'>) {
  const { error } = await supabase.rpc('owner_set_member_status', { p_user_id: userId, p_status: status });
  if (error) throw cloudError(error);
}
