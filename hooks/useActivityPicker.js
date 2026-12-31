// Choosing activities on the event page (events with an activity plan): what I already joined, what
// I can still pick, and with which team. Drawn by components/ActivityPicker.jsx (phones) and
// web/Activities.jsx (website). Joining itself is in lib/activityJoin.js.
import { useFocusEffect, useRouter } from 'expo-router';
import { writeBatch } from 'firebase/firestore';
import { useCallback, useRef, useState } from 'react';
import { db } from '../firebaseConfig';
import { missingDetails } from '../lib/activityDetails';
import { eventPlan, isMultiDay } from '../lib/activityPlan';
import { activitySpots, blockReason, joinActivities, teamProblem } from '../lib/activityJoin';
import { appAlert } from '../lib/dialog';
import { useMyRegistrations } from '../lib/registrations';
import { addTicketsToBatch, personalTicket } from '../lib/tickets';

const ALONE = 'alone';

export default function useActivityPicker({ event, user, teams, closed }) {
  const router = useRouter();
  const plan = eventPlan(event).sort((a, b) => a.start - b.start);
  const planned = plan.length > 0;
  const { items, loaded } = useMyRegistrations(planned ? user?.uid : null);
  const joins = items.find((r) => r.eventId === event?.id)?.joins || [];
  const joinOf = (a) => joins.find((r) => r.activityId === a.id) || null;
  const joined = plan.filter(joinOf);

  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picks, setPicks] = useState({}); // { [activityId]: 'alone' | team id | '' (still to choose) }
  const [errors, setErrors] = useState({}); // { [activityId]: text }
  const [answers, setAnswers] = useState({}); // what they will perform: { [activity name]: { [question]: text } }
  const [missing, setMissing] = useState({}); // questions left empty: { [activity name]: { [question]: true } }
  // Back from "Create new team": the picker opens again with the same choices.
  const reopen = useRef(false);
  useFocusEffect(useCallback(() => {
    if (reopen.current) { reopen.current = false; setOpen(true); }
  }, [setOpen]));

  const picked = plan.filter((a) => a.id in picks && !joinOf(a));
  const several = event?.multipleActivities === true;

  const usualChoice = (a) => {
    if (a.mode !== 'team') return ALONE;
    return teams.find((t) => !teamProblem(t, a, event))?.id || '';
  };
  const toggle = (a) => {
    setErrors({});
    setPicks((cur) => {
      if (a.id in cur) { const { [a.id]: _gone, ...rest } = cur; return rest; }
      return { ...(several ? cur : {}), [a.id]: usualChoice(a) };
    });
  };
  const choose = (a, value) => {
    setErrors(({ [a.id]: _gone, ...rest }) => rest);
    setPicks((cur) => ({ ...cur, [a.id]: value }));
  };

  const answer = (name, label, text) => {
    setMissing((cur) => ({ ...cur, [name]: { ...cur[name], [label]: false } }));
    setAnswers((cur) => ({ ...cur, [name]: { ...cur[name], [label]: text } }));
  };

  // Everything one row of the picker (or of the event page's list) needs.
  const rows = plan.map((a, i) => {
    const on = picked.includes(a);
    return {
      a,
      join: joinOf(a),
      on,
      reason: on ? '' : blockReason(event, a, joined, several ? picked : []),
      left: activitySpots(event, a),
      choice: picks[a.id],
      error: errors[a.id] || '',
      answers: answers[a.name],
      missing: missing[a.name],
      // The day is written once above the first activity of that day.
      day: isMultiDay(event.startDate, event.endDate) && (!i || isMultiDay(plan[i - 1].start, a.start)) ? a.start : null,
      teams: on && a.mode !== 'solo' ? teams.map((t) => ({
        id: t.id, name: t.teamName, size: (t.memberIds || []).length, waiting: (t.invites || []).length, problem: teamProblem(t, a, event),
      })) : [],
    };
  });

  // Said next to the button too: the empty field may be scrolled out of view.
  const unfilled = picked.filter((a) => Object.values(missing[a.name] || {}).some(Boolean)).map((a) => a.name);
  const problem = unfilled.length ? `Fill in the details for ${unfilled.join(', ')}` : '';

  const start = () => { setErrors({}); setMissing({}); setOpen(true); };

  const createTeam = (a) => {
    reopen.current = true;
    setOpen(false);
    router.push({ pathname: '/createTeam', params: { minSize: String(a.min), maxSize: String(a.max), eventName: `${a.name}, ${event.title || ''}` } });
  };

  const confirm = async () => {
    const wrong = {};
    const list = picked.map((activity) => {
      const team = picks[activity.id] === ALONE ? null : teams.find((t) => t.id === picks[activity.id]);
      if (team === undefined) wrong[activity.id] = 'Choose a team';
      else if (team && teamProblem(team, activity, event)) wrong[activity.id] = teamProblem(team, activity, event);
      return { activity, team, answers: answers[activity.name] };
    });
    const empty = Object.fromEntries(picked.map((a) => [a.name, missingDetails(a.name, answers[a.name])]).filter(([, m]) => Object.keys(m).length));
    setErrors(wrong);
    setMissing(empty);
    if (!list.length || Object.keys(wrong).length || Object.keys(empty).length) return;

    setBusy(true);
    const first = !joined.length;
    const { joined: done, failed } = await joinActivities({ event, picks: list, user });
    if (done.length && first) {
      // My ticket for the whole event. If this fails, the ticket screen makes it.
      try {
        const batch = writeBatch(db);
        await addTicketsToBatch(batch, { event, registration: personalTicket(event, user.uid), user });
        await batch.commit();
      } catch { /* made by the ticket screen */ }
    }
    setBusy(false);
    setPicks(Object.fromEntries(list.filter((p) => failed.some((f) => f.name === p.activity.name)).map((p) => [p.activity.id, picks[p.activity.id]])));
    setOpen(false);

    const problems = failed.map((f) => `${f.name}: ${f.reason}`).join('\n');
    if (!done.length) {
      appAlert('Could not join', problems, undefined, { type: 'warning' });
      return;
    }
    const withTeam = list.some((p) => p.team && done.includes(p.activity.name));
    appAlert(
      failed.length ? 'Joined some activities' : 'You are in 🎉',
      [
        `Joined: ${done.join(', ')}.`,
        problems && `Not joined:\n${problems}`,
        `Your one ticket covers every activity of this event.${withTeam ? ' Each team member has their own ticket in My Events.' : ''}`,
      ].filter(Boolean).join('\n\n'),
      [{ text: 'Later', style: 'cancel' }, { text: 'View ticket', onPress: () => router.push(`/tickets/${event.id}_${user.uid}`) }],
      { type: failed.length ? 'warning' : 'success' },
    );
  };

  return {
    planned, loaded, rows, problem, joined, picked, several, open, busy,
    canAdd: !closed && loaded && joined.length < plan.length && (several || !joined.length),
    start, close: () => setOpen(false), toggle, choose, answer, createTeam, confirm,
  };
}
