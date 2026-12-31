import { collection, doc, getCountFromServer, getDoc, getDocs, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { db } from '../firebaseConfig';

// Ranking is per PERSON (team members each get their own points) and "dense": people with the
// same points share a rank, and the next score is the next rank —
//   300, 300, 250, 200, 200, 150  →  1, 1, 2, 3, 3, 4
// so ties for 1st / 2nd / 3rd all get that place's medal.
// Users who haven't earned any points yet are NOT ranked (rank = null) — otherwise, with an
// empty leaderboard, everybody would show up as #1.
//
// orgId = '' ranks everyone; otherwise only the people of that organisation. That needs a
// Firestore index (firestore.indexes.json). Until it exists, the organisation's people are read
// and sorted on the device instead, so the tab works either way.
const needsIndex = (error) => error?.code === 'failed-precondition';
const byPoints = (a, b) => (b.points || 0) - (a.points || 0);
const people = (orgId) => {
  const col = collection(db, 'leaderboard');
  return orgId ? query(col, where('orgId', '==', orgId)) : col;
};

// The best `n` people, live → unsubscribe.
export function watchTop({ orgId = '', n, onRows, onError }) {
  const listen = (q, fallback) => onSnapshot(
    q,
    (snap) => onRows(withRanks(snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort(byPoints).slice(0, n))),
    (error) => { if (fallback && needsIndex(error)) stop = listen(people(orgId), false); else onError(error); },
  );
  let stop = listen(query(people(orgId), orderBy('points', 'desc'), limit(n)), !!orgId);
  return () => stop();
}

async function standing(orgId, points) {
  const col = people(orgId);
  try {
    const [ahead, total] = await Promise.all([
      points > 0 ? getDocs(query(col, where('points', '>', points))) : null,
      getCountFromServer(query(col, where('points', '>', 0))),
    ]);
    return { higher: ahead ? ahead.docs.map((d) => d.data().points) : [], total: total.data().count };
  } catch (error) {
    if (!orgId || !needsIndex(error)) throw error;
    const all = (await getDocs(col)).docs.map((d) => d.data().points || 0);
    return { higher: all.filter((p) => p > points), total: all.filter((p) => p > 0).length };
  }
}

export async function getMyRank(uid, orgId = '') {
  const mine = await getDoc(doc(db, 'leaderboard', uid));
  const data = mine.exists() ? mine.data() : null;
  const points = data?.points || 0;
  const { higher, total } = await standing(orgId, points);
  const ranked = points > 0;
  const higherScores = new Set(higher).size;
  return {
    points,
    rank: ranked ? higherScores + 1 : null,
    total,
    eventsParticipated: data?.eventsParticipated || 0,
    gold: data?.gold || 0,
    silver: data?.silver || 0,
    bronze: data?.bronze || 0,
    ranked,
  };
}

// Dense ranking for a list already sorted by points (desc): 100, 90, 90, 80 → 1, 2, 2, 3
export const withRanks = (rows) => {
  let lastPoints = null;
  let rank = 0;
  return rows.map((r) => {
    if (r.points !== lastPoints) { rank += 1; lastPoints = r.points; }
    return { ...r, rank };
  });
};
