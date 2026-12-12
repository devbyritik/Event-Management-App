import { collection, doc, getCountFromServer, getDoc, query, where } from 'firebase/firestore';
import { db } from '../firebaseConfig';

// A user's rank = 1 + number of people with MORE points (ties share a rank).
// Users who haven't earned any points yet are NOT ranked (rank = null) — otherwise,
// with an empty leaderboard, everybody would show up as #1.
export async function getMyRank(uid) {
  const mine = await getDoc(doc(db, 'leaderboard', uid));
  const data = mine.exists() ? mine.data() : null;
  const points = data?.points || 0;
  const col = collection(db, 'leaderboard');
  const [ahead, total] = await Promise.all([
    getCountFromServer(query(col, where('points', '>', points))),
    getCountFromServer(query(col, where('points', '>', 0))),
  ]);
  const ranked = points > 0;
  return {
    points,
    rank: ranked ? ahead.data().count + 1 : null,
    total: total.data().count,
    eventsParticipated: data?.eventsParticipated || 0,
    gold: data?.gold || 0,
    silver: data?.silver || 0,
    bronze: data?.bronze || 0,
    ranked,
  };
}

// Competition ranking for a list already sorted by points (desc): 100, 90, 90, 80 → 1, 2, 2, 4
export const withRanks = (rows) => {
  let lastPoints = null;
  let lastRank = 0;
  return rows.map((r, i) => {
    const rank = r.points === lastPoints ? lastRank : i + 1;
    lastPoints = r.points;
    lastRank = rank;
    return { ...r, rank };
  });
};
