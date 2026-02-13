import { doc, getDoc } from 'firebase/firestore';

import { auth, db } from '@/lib/firebase';

const parseAllowedUids = (): string[] => {
  const raw = import.meta.env.VITE_SUPER_ADMIN_UIDS as string | undefined;
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
};

export const isCurrentUserSuperAdmin = async (): Promise<boolean> => {
  const user = auth.currentUser;
  if (!user) return false;

  const allowList = parseAllowedUids();
  if (allowList.includes(user.uid)) {
    return true;
  }

  const userSnap = await getDoc(doc(db, 'users', user.uid));
  if (!userSnap.exists()) {
    return false;
  }

  const role = userSnap.data()?.role;
  return role === 'super_admin';
};
