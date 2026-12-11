import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '@/lib/firebase';

const oldName = /\b(?:mand[o]{1,2}bak|NAD AuditX)\b/gi;
const oldLink = /mand[o]{1,2}bak/i;

export function brandText(value: string) {
  return value.split(/(<[^>]*>|https?:\/\/[^\s<>]+|[^\s<>]+@[^\s<>]+)/gi)
    .map((part, index) => index % 2 ? part : part.replace(oldName, 'NAD AuditX')).join('');
}

export function brandContact(value: string, fallback = '') {
  return oldLink.test(value) ? fallback : value;
}

export async function updateStoredBranding() {
  const refs = ['about', 'contactus', 'privacypolicy', 'termsconditions'].map((id) => doc(db, 'settings', id));
  refs.push(doc(db, 'CRM_Settings', 'firm-profile'));
  return runTransaction(db, async (transaction) => {
    const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
    let changed = 0;
    for (const snapshot of snapshots) {
      if (!snapshot.exists()) continue;
      const data = snapshot.data();
      const updates: Record<string, unknown> = {};
      for (const field of snapshot.id === 'firm-profile' ? ['firmName'] : ['heading', 'title', 'description', 'content']) {
        if (typeof data[field] !== 'string') continue;
        const branded = brandText(data[field]);
        if (branded !== data[field]) updates[field] = branded;
      }
      if (snapshot.id === 'contactus') {
        for (const field of ['email', 'facebook', 'twitter', 'instagram']) {
          if (typeof data[field] !== 'string') continue;
          const branded = brandContact(data[field], field === 'email' ? 'contact@example.com' : '');
          if (branded !== data[field]) updates[field] = branded;
        }
      }
      if (Object.keys(updates).length) {
        transaction.update(snapshot.ref, { ...updates, updatedAt: serverTimestamp() });
        changed++;
      }
    }
    return changed;
  });
}
