import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../firebaseConfig';

export const ORG_TYPES = ['College', 'University', 'School', 'Company', 'Community', 'Other'];

export const MAX_SHORT_NAME = 30; // 'DPGITM', also used to find the organisation on the map

export const EXTERNAL_ORG = { orgId: '', orgName: '' };

// Live list of all organisations (public — also used on the sign-up screen).
export function useOrganizations() {
  const [orgs, setOrgs] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'organizations'), orderBy('name')),
      (snap) => {
        setOrgs(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      (e) => {
        console.error('Organisations error:', e);
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);
  return { orgs, loading };
}

// Live single organisation (null while loading / when orgId is empty).
// The result is tied to the orgId it was loaded for, so switching organisation
// never shows the previous organisation's data (e.g. its departments).
export function useOrganization(orgId) {
  const [state, setState] = useState({ id: '', org: null });
  useEffect(() => {
    if (!orgId) return;
    const unsub = onSnapshot(doc(db, 'organizations', orgId), (snap) => {
      setState({ id: orgId, org: snap.exists() ? { id: snap.id, ...snap.data() } : null });
    }, (e) => console.error('Organisation error:', e));
    return () => unsub();
  }, [orgId]);
  return orgId && state.id === orgId ? state.org : null;
}
