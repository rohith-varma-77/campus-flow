import { all, one, run, uuid } from './db';
import { emitToUsers } from './events';

export function getShopMemberIds(shopId: string): string[] {
  return all<{ profile_id: string }>('SELECT profile_id FROM shop_members WHERE shop_id = ?', shopId).map(
    (row) => row.profile_id,
  );
}

export function getAdminIds(collegeId: string | null): string[] {
  if (!collegeId) {
    return all<{ id: string }>("SELECT id FROM profiles WHERE role = 'admin'").map((row) => row.id);
  }
  return all<{ id: string }>("SELECT id FROM profiles WHERE role = 'admin' AND college_id = ?", collegeId).map(
    (row) => row.id,
  );
}

export interface NotificationInput {
  profileId: string;
  shopId?: string | null;
  orderId?: string | null;
  title: string;
  body: string;
  kind?: 'info' | 'success' | 'warning' | 'order' | 'system';
}

export function addNotification(input: NotificationInput) {
  const id = uuid();
  const createdAt = new Date().toISOString();
  run(
    `INSERT INTO notifications (id, profile_id, shop_id, order_id, title, body, kind, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    id,
    input.profileId,
    input.shopId ?? null,
    input.orderId ?? null,
    input.title,
    input.body,
    input.kind ?? 'info',
    createdAt,
  );
  emitToUsers([input.profileId], 'notification', { id, title: input.title, body: input.body });
  return { id, profileId: input.profileId, title: input.title, body: input.body, createdAt };
}

export function notifyShopMembers(
  shopId: string,
  input: Omit<NotificationInput, 'profileId' | 'shopId'>,
): void {
  for (const id of getShopMemberIds(shopId)) {
    addNotification({ ...input, profileId: id, shopId });
  }
}

export function notifyAdmins(
  collegeId: string | null,
  input: Omit<NotificationInput, 'profileId'>,
): void {
  for (const id of getAdminIds(collegeId)) {
    addNotification({ ...input, profileId: id });
  }
}

export function markNotificationsRead(profileId: string, ids?: string[]) {
  if (ids && ids.length > 0) {
    for (const id of ids) {
      run('UPDATE notifications SET is_read = 1 WHERE id = ? AND profile_id = ?', id, profileId);
    }
  } else {
    run('UPDATE notifications SET is_read = 1 WHERE profile_id = ?', profileId);
  }
  emitToUsers([profileId], 'notification', { read: true });
}

export function unreadCount(profileId: string): number {
  return (
    one<{ count: number }>(
      'SELECT COUNT(*) as count FROM notifications WHERE profile_id = ? AND is_read = 0',
      profileId,
    )?.count ?? 0
  );
}
