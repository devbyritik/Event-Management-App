// lib/announcementFeed.js — the announcements feed shown on the dashboard and the
// Announcements screen: posted announcements + AUTOMATIC personal ones.
//
// Automatic items are built on the phone from the user's own data, so they need no
// server and no extra Firestore writes:
//   ⏰ Starting soon   — an event you joined starts within 24 hours
//   🔴 Happening now   — an event you joined is live
//   🏆 Results are out — your certificate for an event was issued (last 7 days)
//   👥 Team invite     — someone invited you to their team (until you accept / decline)
// Plus the "Results are out" announcement that is posted automatically (to the event's
// audience) when an organiser publishes results — see lib/results.js.
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { POSITION_META, toDate } from '../constants/rewards';
import { db } from '../firebaseConfig';
import { useAnnouncements } from './announcements';
import { useMyRegistrations } from './registrations';
import { useTeamInvites } from './teams';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const durationText = (ms) => {
  const mins = Math.max(1, Math.floor(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0) return m ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
};
const formatTime = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

// Live list of the user's documents in `col` (registrations / certificates).
function useMine(col, uid) {
  const [state, setState] = useState({ uid: null, docs: [] });
  useEffect(() => {
    if (!uid) return undefined;
    return onSnapshot(
      query(collection(db, col), where('userId', '==', uid)),
      (snap) => setState({ uid, docs: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }),
      (error) => {
        console.error(`Feed ${col} error:`, error);
        setState({ uid, docs: [] });
      },
    );
  }, [col, uid]);
  return { docs: state.uid === uid ? state.docs : [], loaded: !uid || state.uid === uid };
}

export function useAnnouncementFeed(user, now) {
  const uid = user?.uid || null;
  const { items: posted, loading, error } = useAnnouncements(user);
  const { items: regItems } = useMyRegistrations(uid);
  const regs = { docs: regItems };
  const certs = useMine('certificates', uid);
  const { invites, loaded: invitesLoaded } = useTeamInvites(uid);

  const feed = useMemo(() => {
    // Pinned at the top: what is live / starting soon for ME.
    const pinned = [];
    regs.docs.forEach((r) => {
      const start = toDate(r.eventStartDate);
      const end = toDate(r.eventEndDate);
      if (!r.eventId || !start) return;
      const s = start.getTime();
      if (now < s && s - now <= DAY) {
        pinned.push({
          id: `auto-start-${r.eventId}`,
          auto: true,
          kind: 'starting',
          title: `Starting soon: ${r.eventName}`,
          message: `Starts in ${durationText(s - now)} · ${formatTime(start)}${r.location ? ` at ${r.location}` : ''}`,
          eventId: r.eventId,
          sortTime: s,
        });
      } else if (now >= s && end && now < end.getTime()) {
        pinned.push({
          id: `auto-live-${r.eventId}`,
          auto: true,
          kind: 'live',
          title: `Happening now: ${r.eventName}`,
          message: `Ends in ${durationText(end.getTime() - now)}${r.location ? ` · ${r.location}` : ''}`,
          eventId: r.eventId,
          sortTime: s - 1e12, // live events above upcoming ones
        });
      }
    });
    pinned.sort((a, b) => a.sortTime - b.sortTime);

    // Team invitations waiting for my answer — always on top.
    const inviteItems = invites.map((inv) => {
      const names = inv.members.map((m) => m.name).filter(Boolean);
      return {
        id: `auto-invite-${inv.teamId}`,
        auto: true,
        kind: 'invite',
        title: `Team invite: ${inv.teamName}`,
        message: `${inv.leaderName} invited you to join "${inv.teamName}"`
          + (names.length ? ` (${names.length} member${names.length !== 1 ? 's' : ''}: ${names.slice(0, 5).join(', ')}${names.length > 5 ? ` +${names.length - 5}` : ''})` : '')
          + '. Accept to be part of the team — you will share its QR ticket and get your own certificate and points for the events it joins.',
        teamId: inv.teamId,
        teamName: inv.teamName,
        leaderName: inv.leaderName,
        createdAt: inv.invitedAt,
      };
    });

    // My results (personal) — replace the general results announcement for that event.
    const mine = certs.docs
      .filter((c) => {
        const t = toDate(c.issuedAt)?.getTime();
        return !t || now - t < 7 * DAY;
      })
      .map((c) => {
        const pos = c.position ? POSITION_META[c.position] : null;
        return {
          id: `auto-result-${c.id}`,
          auto: true,
          kind: 'results',
          title: `Results are out: ${c.eventName || 'Event'}`,
          message: pos
            ? `${pos.medal} You won ${pos.label}! +${c.points} points. Your certificate is ready.`
            : `Your participation certificate is ready. +${c.points || 10} points.`,
          eventId: c.eventId,
          openCertificates: true,
          createdAt: c.issuedAt || null,
        };
      });
    const myResultEvents = new Set(mine.map((m) => m.eventId));

    const timeOf = (a) => toDate(a.createdAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const rest = [
      ...posted.filter((a) => !(a.type === 'results' && myResultEvents.has(a.eventId))),
      ...mine,
    ].sort((a, b) => timeOf(b) - timeOf(a));

    return [...inviteItems, ...pinned, ...rest];
  }, [posted, regs.docs, certs.docs, invites, now]);

  return { items: feed, loading: loading || !regs.loaded || !certs.loaded || !invitesLoaded, error };
}
