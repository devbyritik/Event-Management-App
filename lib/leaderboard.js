import { collection, doc, getCountFromServer, getDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebaseConfig';

// Ranking is per PERSON (team members each get their own points) and "dense": people with the
// same points share a rank, and the next score is the next rank —
//   300, 300, 250, 200, 200, 150  →  1, 1, 2, 3, 3, 4
// so ties for 1st / 2nd / 3rd all get that place's medal.
// Users who haven't earned any points yet are NOT ranked (rank = null) — otherwise, with an
// empty leaderboard, everybody would show up as #1.
export async function getMyRank(uid) {
  const mine = await getDoc(doc(db, 'leaderboard', uid));
  const data = mine.exists() ? mine.data() : null;
  const points = data?.points || 0;
  const col = collection(db, 'leaderboard');
  const [ahead, total] = await Promise.all([
    points > 0 ? getDocs(query(col, where('points', '>', points))) : null,
    getCountFromServer(query(col, where('points', '>', 0))),
  ]);
  const ranked = points > 0;
  const higherScores = ahead ? new Set(ahead.docs.map((d) => d.data().points)).size : 0;
  return {
    points,
    rank: ranked ? higherScores + 1 : null,
    total: total.data().count,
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
