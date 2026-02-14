import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Calendar,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Flame,
  GraduationCap,
  LineChart,
  ListChecks,
  Lock,
  Plus,
  RefreshCcw,
  Settings,
  Star,
  Target,
  Timer,
  Trash2,
  Trophy,
} from "lucide-react";

/**
 * SAT Prep App — single-file React app
 * - Two sections: EBRW + Math
 * - Structured plan to test day (defaults to Mar 14, 2026)
 * - Daily tasks + reviews + levels + streak
 * - Diagnostics, weak-areas, spaced review, timed sets
 */

// ------------------------- helpers -------------------------
const pad2 = (n) => String(n).padStart(2, "0");
const isoDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function parseISO(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDays(date, n) {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
}

function daysBetween(a, b) {
  const ms = 24 * 60 * 60 * 1000;
  const aa = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const bb = new Date(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((bb - aa) / ms);
}

function uid() {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
}

function scoreToLevel(score) {
  if (score >= 1550) return 9;
  if (score >= 1500) return 8;
  if (score >= 1450) return 7;
  if (score >= 1400) return 6;
  if (score >= 1350) return 5;
  if (score >= 1300) return 4;
  if (score >= 1200) return 3;
  if (score >= 1100) return 2;
  return 1;
}

function computeXPFromTask(t) {
  const base = t.points ?? 10;
  const mult = t.timed ? 1.4 : 1;
  const reviewMult = t.type === "review" ? 0.9 : 1;
  return Math.round(base * mult * reviewMult);
}

function xpToLevel(xp) {
  let level = 1;
  let need = 200;
  let remaining = xp;
  while (remaining >= need) {
    remaining -= need;
    level += 1;
    need = Math.round(need * 1.2 + 30);
    if (level >= 50) break;
  }
  return { level, progress: remaining, next: need };
}

function todayISO() {
  const d = new Date();
  return isoDate(d);
}

const REVIEW_STEPS = [1, 3, 7, 14];

// ------------------------- templates -------------------------
const TOPIC_BANK = {
  EBRW: {
    Reading: [
      "Main idea & purpose",
      "Evidence (textual support)",
      "Inference",
      "Function of a sentence",
      "Words in context",
      "Rhetoric: claims & support",
      "Graphs + passages (data)"
    ],
    Writing: [
      "Sentence boundaries",
      "Verb tense & agreement",
      "Pronouns & modifiers",
      "Punctuation (commas, dashes, colons)",
      "Transitions",
      "Conciseness & style",
      "Organization & logic"
    ]
  },
  Math: {
    Algebra: [
      "Linear equations",
      "Systems of equations",
      "Inequalities",
      "Functions basics",
      "Word problems (rates/percent)"
    ],
    Advanced: [
      "Quadratics",
      "Exponent rules",
      "Radicals",
      "Polynomial operations",
      "Rational expressions"
    ],
    ProblemSolving: [
      "Ratios & proportions",
      "Statistics (mean/median/SD)",
      "Probability",
      "Data interpretation",
      "Unit conversions"
    ],
    GeometryTrig: [
      "Triangles & similarity",
      "Circles",
      "Area/volume",
      "Angles",
      "Basic trig"
    ]
  }
};

const DEFAULT_EXAMS = [
  { id: "bluebook1", name: "Full Practice Test #1", dateOffset: 7 },
  { id: "bluebook2", name: "Full Practice Test #2", dateOffset: 21 },
  { id: "bluebook3", name: "Full Practice Test #3", dateOffset: 35 },
];

// ------------------------- local storage -------------------------
const STORAGE_KEY = "sat_prep_app_v2";

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

// ------------------------- UI primitives -------------------------
function Pill({ children, icon: Icon, tone = "neutral" }) {
  const tones = {
    neutral: "bg-zinc-100 text-zinc-700",
    good: "bg-emerald-100 text-emerald-700",
    warn: "bg-amber-100 text-amber-700",
    bad: "bg-rose-100 text-rose-700",
    info: "bg-sky-100 text-sky-700",
    purple: "bg-violet-100 text-violet-700",
  };
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium ${tones[tone] || tones.neutral}`}>
      {Icon ? <Icon size={14} /> : null}
      {children}
    </span>
  );
}

function Card({ title, subtitle, icon: Icon, right, children }) {
  return (
    <div className="rounded-2xl bg-white shadow-sm ring-1 ring-zinc-200 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 rounded-2xl bg-zinc-100 p-2">
            {Icon ? <Icon size={18} className="text-zinc-700" /> : null}
          </div>
          <div>
            <div className="text-sm font-semibold text-zinc-900">{title}</div>
            {subtitle ? <div className="text-xs text-zinc-500 mt-1">{subtitle}</div> : null}
          </div>
        </div>
        {right}
      </div>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function Button({ children, onClick, variant = "primary", size = "md", disabled }) {
  const base = "inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition active:scale-[0.99]";
  const sizes = {
    sm: "text-xs px-3 py-2",
    md: "text-sm px-4 py-2.5",
    lg: "text-sm px-5 py-3",
  };
  const variants = {
    primary: "bg-zinc-900 text-white hover:bg-zinc-800 disabled:bg-zinc-300",
    ghost: "bg-transparent text-zinc-700 hover:bg-zinc-100 disabled:text-zinc-300",
    soft: "bg-zinc-100 text-zinc-800 hover:bg-zinc-200 disabled:bg-zinc-50 disabled:text-zinc-300",
    danger: "bg-rose-600 text-white hover:bg-rose-500 disabled:bg-rose-300",
  };
  return (
    <button disabled={disabled} onClick={onClick} className={`${base} ${sizes[size]} ${variants[variant]}`}>
      {children}
    </button>
  );
}

function ProgressBar({ value, max }) {
  const pct = max <= 0 ? 0 : clamp((value / max) * 100, 0, 100);
  return (
    <div className="w-full">
      <div className="h-2 w-full rounded-full bg-zinc-100">
        <div className="h-2 rounded-full bg-zinc-900" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1 text-[11px] text-zinc-500">{value} / {max}</div>
    </div>
  );
}

function Select({ value, onChange, options }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-zinc-900"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

function Input({ value, onChange, placeholder, type = "text" }) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-zinc-900"
    />
  );
}

function TextArea({ value, onChange, placeholder }) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={4}
      className="w-full resize-none rounded-2xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:ring-2 focus:ring-zinc-900"
    />
  );
}

function SectionBadge({ section }) {
  const map = {
    EBRW: { tone: "info", label: "EBRW" },
    Math: { tone: "purple", label: "Math" },
    Both: { tone: "neutral", label: "Both" },
  };
  const s = map[section] || map.Both;
  return <Pill tone={s.tone}>{s.label}</Pill>;
}

// ------------------------- main app -------------------------
const DEFAULT_TARGET_DATE = "2026-03-14";

const DEFAULT_STATE = {
  meta: {
    studentName: "",
    testDate: DEFAULT_TARGET_DATE,
  },
  goals: {
    // Updated for your situation: EBRW 600, Math unknown/low, target 1500.
    totalTarget: 1500,
    ebrwTarget: 750,
    mathTarget: 750,
    baselineTotal: 1160,
    baselineEBRW: 600,
    baselineMath: 560,
  },
  habits: {
    // More ambitious default: ~90 min weekdays, ~180 min weekends
    minutesWeekday: 90,
    minutesWeekend: 180,
    restDay: "Sunday",
  },
  weaknesses: {
    EBRW: { Reading: ["Evidence (textual support)", "Inference"], Writing: ["Transitions", "Punctuation (commas, dashes, colons)"] },
    Math: { Algebra: ["Systems of equations"], Advanced: ["Quadratics"], ProblemSolving: ["Data interpretation"], GeometryTrig: ["Triangles & similarity"] },
  },
  tasks: [],
  xp: { total: 0, ebrw: 0, math: 0, streak: 0, lastDoneDate: null },
  sessions: [],
  settings: { strictMode: true, autoSpacedReview: true },
  rulebook: "",
};

function isWeekend(d) {
  const day = d.getDay();
  return day === 0 || day === 6;
}

function dayName(d) {
  return ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][d.getDay()];
}

function scoreDeltaPlan(baseline, target, daysLeft) {
  const delta = target - baseline;
  const perWeek = daysLeft <= 0 ? delta : (delta / Math.max(1, daysLeft / 7));
  return { delta, perWeek: Math.round(perWeek) };
}

function makeTask({ title, section = "Both", type = "practice", minutes = 25, points = 12, dueISO, topic = "", timed = false, notes = "", parentId = null }) {
  return { id: uid(), title, section, type, minutes, points, topic, timed, notes, parentId, createdAt: Date.now(), dueISO, done: false, doneAt: null };
}

function buildAutoPlan(state) {
  const start = new Date();
  const testDate = parseISO(state.meta.testDate);
  const daysLeft = Math.max(0, daysBetween(start, testDate));
  const tasks = [];

  const totalDays = Math.max(1, daysLeft);
  const foundationEnd = Math.floor(totalDays * 0.35);
  const masteryEnd = Math.floor(totalDays * 0.8);

  const eTopics = [
    ...state.weaknesses.EBRW.Reading.map((t) => ({ area: "Reading", t })),
    ...state.weaknesses.EBRW.Writing.map((t) => ({ area: "Writing", t })),
  ];
  const mTopics = [
    ...state.weaknesses.Math.Algebra.map((t) => ({ area: "Algebra", t })),
    ...state.weaknesses.Math.Advanced.map((t) => ({ area: "Advanced", t })),
    ...state.weaknesses.Math.ProblemSolving.map((t) => ({ area: "Problem Solving", t })),
    ...state.weaknesses.Math.GeometryTrig.map((t) => ({ area: "Geometry/Trig", t })),
  ];

  const pick = (arr, i) => (arr.length ? arr[i % arr.length] : null);

  const weekdayMin = state.habits.minutesWeekday;
  const weekendMin = state.habits.minutesWeekend;

  const testAnchors = DEFAULT_EXAMS.map((x) => {
    const dt = addDays(start, clamp(x.dateOffset, 5, totalDays - 1));
    return { ...x, dueISO: isoDate(dt) };
  });

  for (let i = 0; i <= totalDays; i++) {
    const d = addDays(start, i);
    const dueISO = isoDate(d);

    const rest = dayName(d) === state.habits.restDay;
    const dailyBudget = isWeekend(d) ? weekendMin : weekdayMin;

    const phase = i <= foundationEnd ? "Foundation" : i <= masteryEnd ? "Timed Mastery" : "Finalization";

    tasks.push(
      makeTask({
        title: "Error Log Review (10 min): redo yesterday's hardest 3",
        section: "Both",
        type: "review",
        minutes: 10,
        points: 8,
        dueISO,
        timed: false,
        topic: "Metacognition",
        notes: "For each miss: cause + rule. This prevents repeating mistakes.",
      })
    );

    if (rest) {
      tasks.push(
        makeTask({
          title: "Light Skills (20 min): grammar drills OR vocab-in-context",
          section: "EBRW",
          type: "practice",
          minutes: 20,
          points: 10,
          dueISO,
          topic: "Light day",
          timed: false,
          notes: "Light day. Keep the streak.",
        })
      );
      continue;
    }

    const anchor = testAnchors.find((a) => a.dueISO === dueISO);
    if (anchor && i < totalDays - 2) {
      tasks.push(
        makeTask({
          title: `${anchor.name} (Timed) — simulate test conditions`,
          section: "Both",
          type: "test",
          minutes: 180,
          points: 60,
          dueISO,
          timed: true,
          topic: "Full Test",
          notes: "No pauses. Deep review tomorrow.",
        })
      );
      const reviewISO = isoDate(addDays(d, 1));
      tasks.push(
        makeTask({
          title: `Deep Review of ${anchor.name}: classify every mistake + create 8 drill questions`,
          section: "Both",
          type: "review",
          minutes: 90,
          points: 45,
          dueISO: reviewISO,
          timed: false,
          topic: "Review",
          notes: "Cause → correct method → trap → 1 rule → redo cold.",
        })
      );
      continue;
    }

    const blocks = isWeekend(d) ? 3 : 2;
    const baseBlock = Math.max(20, Math.floor((dailyBudget - 10) / blocks));

    for (let b = 0; b < blocks; b++) {
      // Slightly bias toward Math because it's "low/unknown"
      const preferMath = (i + b) % 3 !== 0;
      const topicPick = preferMath ? pick(mTopics, i + b) : pick(eTopics, i + b);
      const section = preferMath ? "Math" : "EBRW";

      const timed = phase !== "Foundation";
      const type = timed ? "timed" : "practice";

      const title = topicPick
        ? `${section} — ${topicPick.area}: ${topicPick.t} (${timed ? "timed" : "untimed"})`
        : `${section} Mixed Drill Set (${timed ? "timed" : "untimed"})`;

      tasks.push(
        makeTask({
          title,
          section,
          type,
          minutes: baseBlock,
          points: timed ? 18 : 14,
          dueISO,
          timed,
          topic: topicPick ? `${topicPick.area}: ${topicPick.t}` : phase,
          notes: section === "Math" ? "Write steps. Check units/sign." : "Prove answers with evidence; eliminate first.",
        })
      );

      if (timed && (phase === "Timed Mastery" || phase === "Finalization") && b === blocks - 1) {
        tasks.push(
          makeTask({
            title: "Mini-Review (15 min): re-solve 5 misses + write 5 trap labels",
            section: "Both",
            type: "review",
            minutes: 15,
            points: 12,
            dueISO,
            timed: false,
            topic: "Timing + traps",
            notes: "Trap labels: extreme word, sign error, graph misread, comma splice, variable switch.",
          })
        );
      }
    }

    if (phase === "Finalization") {
      tasks.push(
        makeTask({
          title: "Finalization: 10 hardest errors (redo cold) + write 10 rules",
          section: "Both",
          type: "review",
          minutes: 25,
          points: 20,
          dueISO,
          timed: false,
          topic: "Last-mile",
          notes: "Your rulebook = score insurance. Short rules only.",
        })
      );
    }
  }

  const testISO = isoDate(testDate);
  return tasks
    .filter((t) => t.dueISO <= testISO)
    .sort((a, b) => (a.dueISO === b.dueISO ? a.createdAt - b.createdAt : a.dueISO.localeCompare(b.dueISO)));
}

function computeStreak(xpState, completedTodayISO) {
  const last = xpState.lastDoneDate;
  if (!last) return { streak: 1, lastDoneDate: completedTodayISO };
  const diff = daysBetween(parseISO(last), parseISO(completedTodayISO));
  if (diff === 0) return { streak: xpState.streak, lastDoneDate: last };
  if (diff === 1) return { streak: xpState.streak + 1, lastDoneDate: completedTodayISO };
  return { streak: 1, lastDoneDate: completedTodayISO };
}

function computeSectionXP(task, xp) {
  const add = computeXPFromTask(task);
  const next = { ...xp, total: (xp.total || 0) + add };
  if (task.section === "EBRW") next.ebrw = (xp.ebrw || 0) + add;
  if (task.section === "Math") next.math = (xp.math || 0) + add;
  if (task.section === "Both") {
    next.ebrw = (xp.ebrw || 0) + Math.round(add * 0.5);
    next.math = (xp.math || 0) + Math.round(add * 0.5);
  }
  return next;
}

function buildReviewTasksFromCompletion(doneTask, doneISO) {
  const reviews = [];
  if (!doneTask.topic || doneTask.type === "review" || doneTask.type === "test") return reviews;
  for (const step of REVIEW_STEPS) {
    reviews.push(
      makeTask({
        title: `Spaced Review (${step}d): ${doneTask.topic} — redo 8 questions + 2 notes`,
        section: doneTask.section,
        type: "review",
        minutes: 20,
        points: 14,
        dueISO: isoDate(addDays(parseISO(doneISO), step)),
        timed: false,
        topic: doneTask.topic,
        notes: "Goal: perfect accuracy. Miss = add 1 rule to rulebook.",
        parentId: doneTask.id,
      })
    );
  }
  return reviews;
}

// ------------------------- App component -------------------------
export default function SATPrepApp() {
  const [state, setState] = useState(() => {
    const loaded = loadState();
    if (loaded) return loaded;
    const s = { ...DEFAULT_STATE };
    s.tasks = buildAutoPlan(s);
    return s;
  });

  useEffect(() => saveState(state), [state]);

  const now = new Date();
  const today = isoDate(now);
  const testDate = useMemo(() => parseISO(state.meta.testDate), [state.meta.testDate]);
  const daysLeft = useMemo(() => Math.max(0, daysBetween(new Date(now.getFullYear(), now.getMonth(), now.getDate()), testDate)), [now, testDate]);

  const [tab, setTab] = useState("Dashboard");
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const showToast = (msg) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2400);
  };

  const tasksToday = useMemo(() => state.tasks.filter((t) => t.dueISO === today), [state.tasks, today]);
  const overdue = useMemo(() => state.tasks.filter((t) => !t.done && t.dueISO < today).slice(0, 20), [state.tasks, today]);

  const completionToday = useMemo(() => tasksToday.filter((t) => t.done).length, [tasksToday]);
  const plannedToday = tasksToday.length;

  const xpLevel = useMemo(() => xpToLevel(state.xp.total || 0), [state.xp.total]);
  const planDelta = useMemo(() => {
    const total = scoreDeltaPlan(state.goals.baselineTotal, state.goals.totalTarget, daysLeft);
    const e = scoreDeltaPlan(state.goals.baselineEBRW, state.goals.ebrwTarget, daysLeft);
    const m = scoreDeltaPlan(state.goals.baselineMath, state.goals.mathTarget, daysLeft);
    return { total, e, m };
  }, [state.goals, daysLeft]);

  const accuracy = useMemo(() => {
    const last14 = state.sessions.filter((s) => {
      const diff = daysBetween(parseISO(s.dateISO), parseISO(today));
      return diff >= 0 && diff <= 13;
    });
    const sum = (sec) => {
      const ss = last14.filter((x) => x.section === sec);
      const attempted = ss.reduce((a, x) => a + (x.attempted || 0), 0);
      const correct = ss.reduce((a, x) => a + (x.correct || 0), 0);
      const pct = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
      return { attempted, correct, pct };
    };
    return { EBRW: sum("EBRW"), Math: sum("Math"), Both: sum("Both") };
  }, [state.sessions, today]);

  const regeneratePlan = () => {
    setState((prev) => {
      const next = { ...prev };
      const keepDone = new Map(prev.tasks.filter((t) => t.done).map((t) => [t.title + "|" + t.dueISO, t]));
      const newTasks = buildAutoPlan(next);
      const merged = newTasks.map((t) => {
        const k = t.title + "|" + t.dueISO;
        const old = keepDone.get(k);
        return old ? { ...t, done: true, doneAt: old.doneAt } : t;
      });
      next.tasks = merged;
      return next;
    });
    showToast("Plan regenerated.");
  };

  const toggleDone = (taskId) => {
    setState((prev) => {
      const next = { ...prev };
      const idx = next.tasks.findIndex((t) => t.id === taskId);
      if (idx === -1) return prev;
      const t = next.tasks[idx];
      const doneISO = today;

      if (!t.done) {
        const updatedTask = { ...t, done: true, doneAt: Date.now() };
        next.tasks[idx] = updatedTask;

        let xpNext = computeSectionXP(updatedTask, next.xp);
        xpNext = { ...xpNext, ...computeStreak(xpNext, doneISO) };
        next.xp = xpNext;

        if (next.settings.autoSpacedReview) {
          const reviews = buildReviewTasksFromCompletion(updatedTask, doneISO);
          const key = new Set(next.tasks.map((x) => x.title + "|" + x.dueISO));
          for (const r of reviews) {
            const k = r.title + "|" + r.dueISO;
            if (!key.has(k)) next.tasks.push(r);
          }
        }

        if (updatedTask.type === "timed" || updatedTask.type === "practice") {
          next.sessions.push({ id: uid(), dateISO: doneISO, section: updatedTask.section, attempted: 0, correct: 0, minutes: updatedTask.minutes, topic: updatedTask.topic });
        }
      } else {
        next.tasks[idx] = { ...t, done: false, doneAt: null };
      }

      next.tasks.sort((a, b) => (a.dueISO === b.dueISO ? a.createdAt - b.createdAt : a.dueISO.localeCompare(b.dueISO)));
      return next;
    });
  };

  const addCustomTask = (task) => {
    setState((prev) => ({ ...prev, tasks: [...prev.tasks, task].sort((a, b) => (a.dueISO === b.dueISO ? a.createdAt - b.createdAt : a.dueISO.localeCompare(b.dueISO)))}));
    showToast("Task added.");
  };

  const deleteTask = (taskId) => {
    setState((prev) => ({ ...prev, tasks: prev.tasks.filter((t) => t.id !== taskId) }));
    showToast("Task deleted.");
  };

  const updateSession = (id, patch) => {
    setState((prev) => ({ ...prev, sessions: prev.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  };

  const removeSession = (id) => {
    setState((prev) => ({ ...prev, sessions: prev.sessions.filter((s) => s.id !== id) }));
  };

  const updateMeta = (patch) => setState((prev) => ({ ...prev, meta: { ...prev.meta, ...patch } }));
  const updateGoals = (patch) => setState((prev) => ({ ...prev, goals: { ...prev.goals, ...patch } }));
  const updateHabits = (patch) => setState((prev) => ({ ...prev, habits: { ...prev.habits, ...patch } }));
  const updateWeakness = (section, group, list) =>
    setState((prev) => ({ ...prev, weaknesses: { ...prev.weaknesses, [section]: { ...prev.weaknesses[section], [group]: list } } }));

  const nav = [
    { name: "Dashboard", icon: LineChart },
    { name: "Planner", icon: Calendar },
    { name: "Analytics", icon: ClipboardList },
    { name: "Settings", icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-zinc-50">
      <div className="mx-auto max-w-6xl px-4 py-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-2">
              <div className="rounded-2xl bg-zinc-900 p-2 text-white shadow-sm"><GraduationCap size={18} /></div>
              <div className="text-xl font-extrabold text-zinc-900">SAT Plan App</div>
              <Pill icon={Calendar} tone={daysLeft <= 14 ? "warn" : "info"}>{daysLeft} days left</Pill>
            </motion.div>
            <div className="mt-1 text-sm text-zinc-600">EBRW + Math • Target 1500</div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Pill icon={Flame} tone={(state.xp.streak || 0) >= 5 ? "good" : "warn"}>Streak {state.xp.streak || 0}</Pill>
            <Pill icon={Star} tone="purple">Lvl {xpLevel.level}</Pill>
            <Button variant="soft" onClick={regeneratePlan}><RefreshCcw size={16} /> Regenerate</Button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-1">
            <div className="rounded-2xl bg-white shadow-sm ring-1 ring-zinc-200 p-2">
              {nav.map((n) => (
                <button
                  key={n.name}
                  onClick={() => setTab(n.name)}
                  className={`w-full flex items-center gap-2 rounded-2xl px-3 py-2 text-sm font-semibold transition ${tab === n.name ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
                >
                  <n.icon size={16} /> {n.name}
                </button>
              ))}
            </div>

            <div className="mt-3 rounded-2xl bg-white shadow-sm ring-1 ring-zinc-200 p-4">
              <div className="text-xs text-zinc-500">Weekly score gap (rough)</div>
              <div className="mt-1 text-sm font-semibold text-zinc-900">+{planDelta.total.delta} total</div>
              <div className="text-xs text-zinc-600 mt-1">~{planDelta.total.perWeek}/week until test.</div>
              <div className="mt-3">
                <div className="text-xs text-zinc-500">XP total</div>
                <div className="text-lg font-extrabold text-zinc-900">{state.xp.total || 0}</div>
                <div className="mt-2"><ProgressBar value={xpLevel.progress} max={xpLevel.next} /></div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-4">
            <AnimatePresence mode="wait">
              <motion.div key={tab} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.18 }}>
                {tab === "Dashboard" ? (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <Card title="Today" subtitle={`${today} • ${tasksToday.length} task(s)`} icon={Target}
                      right={<Pill icon={ListChecks} tone={completionToday === tasksToday.length && tasksToday.length > 0 ? "good" : "neutral"}>{completionToday}/{tasksToday.length} done</Pill>}
                    >
                      <TaskList tasks={tasksToday} onToggle={toggleDone} onDelete={deleteTask} emptyLabel="No tasks today (regenerate in Settings)." />
                      {overdue.length ? (
                        <div className="mt-4">
                          <div className="text-xs font-semibold text-zinc-700 mb-2">Overdue</div>
                          <TaskList tasks={overdue} onToggle={toggleDone} onDelete={deleteTask} compact />
                        </div>
                      ) : null}
                    </Card>

                    <Card title="Last 14 days accuracy" subtitle="Update in Analytics." icon={LineChart}
                      right={<Pill icon={Timer} tone={(accuracy.Both.pct || 0) >= 80 ? "good" : "warn"}>{accuracy.Both.pct || 0}% overall</Pill>}
                    >
                      <div className="grid grid-cols-2 gap-3">
                        <MiniStat label="EBRW" value={`${accuracy.EBRW.pct}%`} sub={`${accuracy.EBRW.correct}/${accuracy.EBRW.attempted}`} tone={(accuracy.EBRW.pct || 0) >= 80 ? "good" : "warn"} />
                        <MiniStat label="Math" value={`${accuracy.Math.pct}%`} sub={`${accuracy.Math.correct}/${accuracy.Math.attempted}`} tone={(accuracy.Math.pct || 0) >= 80 ? "good" : "warn"} />
                      </div>
                      <div className="mt-4 rounded-2xl bg-zinc-50 p-3 ring-1 ring-zinc-200 text-xs text-zinc-600">
                        If accuracy is low: go untimed for 2 days. Then re-add timing.
                      </div>
                    </Card>

                    <Card title="Quick actions" subtitle="Use these to stay consistent." icon={ClipboardList}>
                      <div className="space-y-2">
                        <Button variant="primary" onClick={regeneratePlan}><RefreshCcw size={16} /> Regenerate plan</Button>
                        <Button variant="soft" onClick={() => setTab("Planner")}>Open Planner <ChevronRight size={16} /></Button>
                        <Button variant="soft" onClick={() => setTab("Analytics")}>Update accuracy <ChevronRight size={16} /></Button>
                      </div>
                    </Card>
                  </div>
                ) : null}

                {tab === "Planner" ? (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <Card title="Next 28 days" subtitle="Tap a date to focus." icon={Calendar}>
                      <CalendarMini testISO={state.meta.testDate} tasks={state.tasks} onSelectDate={() => {}} />
                    </Card>
                    <Card title="Tasks" subtitle="Manage tasks + quick adds." icon={ListChecks}>
                      <PlannerDay state={state} onToggle={toggleDone} onDelete={deleteTask} onAdd={addCustomTask} />
                    </Card>
                    <Card title="Add custom task" subtitle="Extra drills or special assignments." icon={Plus}>
                      <AddTaskForm defaultDueISO={today} onAdd={addCustomTask} />
                    </Card>
                  </div>
                ) : null}

                {tab === "Analytics" ? (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <Card title="Session log" subtitle="Record attempted/correct after each drill." icon={LineChart}>
                      <SessionLog sessions={state.sessions} onUpdate={updateSession} onRemove={removeSession} />
                    </Card>
                    <Card title="Weakness map" subtitle="Pick your hardest topics." icon={Target}>
                      <WeaknessPicker weaknesses={state.weaknesses} onChange={updateWeakness} />
                      <div className="mt-3"><Button variant="primary" onClick={regeneratePlan}><RefreshCcw size={16} /> Regenerate</Button></div>
                    </Card>
                    <Card title="Rulebook" subtitle="Short rules = fewer repeated mistakes." icon={ClipboardList}>
                      <Rulebook state={state} setState={setState} />
                    </Card>
                  </div>
                ) : null}

                {tab === "Settings" ? (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <Card title="Test date & goals" subtitle="Update when you learn your Math baseline." icon={Settings}>
                      <div className="space-y-3">
                        <div>
                          <div className="text-xs font-semibold text-zinc-700 mb-1">Test date</div>
                          <Input type="date" value={state.meta.testDate} onChange={(v) => updateMeta({ testDate: v })} />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <GoalBox label="Baseline Total" value={state.goals.baselineTotal} onChange={(x) => updateGoals({ baselineTotal: x })} />
                          <GoalBox label="Baseline EBRW" value={state.goals.baselineEBRW} onChange={(x) => updateGoals({ baselineEBRW: x })} />
                          <GoalBox label="Baseline Math" value={state.goals.baselineMath} onChange={(x) => updateGoals({ baselineMath: x })} />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <GoalBox label="Target Total" value={state.goals.totalTarget} onChange={(x) => updateGoals({ totalTarget: x })} />
                          <GoalBox label="Target EBRW" value={state.goals.ebrwTarget} onChange={(x) => updateGoals({ ebrwTarget: x })} />
                          <GoalBox label="Target Math" value={state.goals.mathTarget} onChange={(x) => updateGoals({ mathTarget: x })} />
                        </div>
                        <div className="rounded-2xl bg-zinc-50 p-3 ring-1 ring-zinc-200 text-xs text-zinc-600">
                          Tip: Once you know Math baseline, set it here and regenerate.
                        </div>
                      </div>
                    </Card>

                    <Card title="Study time" subtitle="Adjust workload." icon={Timer}>
                      <div className="space-y-3">
                        <div>
                          <div className="text-xs font-semibold text-zinc-700 mb-1">Weekday minutes</div>
                          <Input type="number" value={String(state.habits.minutesWeekday)} onChange={(v) => updateHabits({ minutesWeekday: clamp(Number(v || 0), 20, 240) })} />
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-zinc-700 mb-1">Weekend minutes</div>
                          <Input type="number" value={String(state.habits.minutesWeekend)} onChange={(v) => updateHabits({ minutesWeekend: clamp(Number(v || 0), 40, 360) })} />
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-zinc-700 mb-1">Rest day</div>
                          <Select value={state.habits.restDay} onChange={(v) => updateHabits({ restDay: v })} options={["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((d) => ({ value: d, label: d }))} />
                        </div>
                        <Button variant="primary" onClick={regeneratePlan}><RefreshCcw size={16} /> Regenerate</Button>
                      </div>
                    </Card>

                    <Card title="Controls" subtitle="Strict + spaced reviews." icon={Settings}>
                      <ToggleRow label="Auto spaced review" desc="Schedules reviews at 1/3/7/14 days after a topic set." value={state.settings.autoSpacedReview} onChange={(v) => setState((p) => ({ ...p, settings: { ...p.settings, autoSpacedReview: v } }))} />
                    </Card>
                  </div>
                ) : null}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {toast ? (
          <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} className="fixed bottom-6 left-1/2 -translate-x-1/2 rounded-2xl bg-zinc-900 text-white px-4 py-2 text-sm font-semibold shadow-lg">
            {toast}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

// ------------------------- subcomponents -------------------------

function MiniStat({ label, value, sub, tone }) {
  return (
    <div className="rounded-2xl bg-zinc-50 p-3 ring-1 ring-zinc-200">
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold text-zinc-700">{label}</div>
        <Pill tone={tone}>{value}</Pill>
      </div>
      <div className="mt-2 text-xs text-zinc-600">{sub}</div>
    </div>
  );
}

function TaskList({ tasks, onToggle, onDelete, compact = false, emptyLabel }) {
  if (!tasks || tasks.length === 0) return <div className="text-sm text-zinc-500">{emptyLabel || "No tasks."}</div>;
  return (
    <div className="space-y-2">
      {tasks.map((t) => (
        <div key={t.id} className={`rounded-2xl ring-1 ring-zinc-200 bg-white p-3 ${t.done ? "opacity-80" : ""}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <button onClick={() => onToggle(t.id)} className={`mt-0.5 rounded-xl p-1 transition ${t.done ? "text-emerald-600" : "text-zinc-400 hover:text-zinc-700"}`}>
                <CheckCircle2 size={18} />
              </button>
              <div>
                <div className="text-sm font-semibold text-zinc-900">{t.title}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <SectionBadge section={t.section} />
                  <Pill icon={Timer} tone={t.timed ? "warn" : "neutral"}>{t.minutes} min</Pill>
                  <Pill tone={t.type === "review" ? "info" : t.type === "test" ? "purple" : "neutral"}>{t.type}</Pill>
                </div>
                {t.notes ? <div className="mt-2 text-xs text-zinc-600">{t.notes}</div> : null}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Pill icon={Star} tone="purple">+{computeXPFromTask(t)} XP</Pill>
              <Button variant="ghost" size="sm" onClick={() => onDelete(t.id)}><Trash2 size={16} /></Button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function AddTaskForm({ defaultDueISO, onAdd }) {
  const [title, setTitle] = useState("");
  const [section, setSection] = useState("Math");
  const [type, setType] = useState("practice");
  const [minutes, setMinutes] = useState(25);
  const [dueISO, setDueISO] = useState(defaultDueISO);
  const [timed, setTimed] = useState(false);
  const [topic, setTopic] = useState("");
  const [notes, setNotes] = useState("");

  return (
    <div className="space-y-3">
      <div>
        <div className="text-xs font-semibold text-zinc-700 mb-1">Title</div>
        <Input value={title} onChange={setTitle} placeholder="e.g., Math timed set: Quadratics" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="text-xs font-semibold text-zinc-700 mb-1">Section</div>
          <Select value={section} onChange={setSection} options={[{ value: "EBRW", label: "EBRW" }, { value: "Math", label: "Math" }, { value: "Both", label: "Both" }]} />
        </div>
        <div>
          <div className="text-xs font-semibold text-zinc-700 mb-1">Type</div>
          <Select value={type} onChange={setType} options={[{ value: "practice", label: "practice" }, { value: "timed", label: "timed" }, { value: "review", label: "review" }, { value: "test", label: "test" }]} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <div className="text-xs font-semibold text-zinc-700 mb-1">Minutes</div>
          <Input type="number" value={String(minutes)} onChange={(v) => setMinutes(clamp(Number(v || 0), 5, 300))} />
        </div>
        <div>
          <div className="text-xs font-semibold text-zinc-700 mb-1">Due date</div>
          <Input type="date" value={dueISO} onChange={setDueISO} />
        </div>
      </div>
      <div>
        <div className="text-xs font-semibold text-zinc-700 mb-1">Topic (optional)</div>
        <Input value={topic} onChange={setTopic} placeholder="e.g., Systems of equations" />
      </div>
      <div className="flex items-center gap-2">
        <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} className="h-4 w-4" />
        <div className="text-sm text-zinc-700">Timed</div>
      </div>
      <div>
        <div className="text-xs font-semibold text-zinc-700 mb-1">Notes</div>
        <TextArea value={notes} onChange={setNotes} placeholder="What exactly will you do?" />
      </div>
      <Button
        onClick={() => {
          if (!title.trim()) return;
          onAdd(makeTask({ title: title.trim(), section, type, minutes, points: 12, dueISO, timed, topic, notes }));
          setTitle("");
          setNotes("");
        }}
      >
        <Plus size={16} /> Add task
      </Button>
    </div>
  );
}

function PlannerDay({ state, onToggle, onDelete, onAdd }) {
  const [selectedISO, setSelectedISO] = useState(todayISO());
  const selectedTasks = useMemo(() => state.tasks.filter((t) => t.dueISO === selectedISO), [state.tasks, selectedISO]);

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <div className="text-xs font-semibold text-zinc-700 mb-1">Selected date</div>
          <Input type="date" value={selectedISO} onChange={setSelectedISO} />
        </div>
      </div>
      <TaskList tasks={selectedTasks} onToggle={onToggle} onDelete={onDelete} emptyLabel="No tasks on this day." />

      <div className="rounded-2xl bg-zinc-50 p-3 ring-1 ring-zinc-200">
        <div className="text-xs font-semibold text-zinc-700">Quick add</div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            variant="soft"
            size="sm"
            onClick={() =>
              onAdd(makeTask({ title: "Math: 15-question timed set (mixed)", section: "Math", type: "timed", minutes: 25, points: 18, dueISO: selectedISO, timed: true, topic: "Mixed timed", notes: "Goal: pace + accuracy." }))
            }
          >
            <Target size={16} /> Timed Math
          </Button>
          <Button
            variant="soft"
            size="sm"
            onClick={() =>
              onAdd(makeTask({ title: "EBRW: 1 passage + questions (timed)", section: "EBRW", type: "timed", minutes: 20, points: 16, dueISO: selectedISO, timed: true, topic: "Passage practice", notes: "Evidence-based elimination." }))
            }
          >
            <Target size={16} /> Timed EBRW
          </Button>
          <Button
            variant="soft"
            size="sm"
            onClick={() =>
              onAdd(makeTask({ title: "Deep Review: redo 10 misses (cold)", section: "Both", type: "review", minutes: 30, points: 22, dueISO: selectedISO, timed: false, topic: "Review", notes: "Re-solve from scratch, then compare." }))
            }
          >
            <ClipboardList size={16} /> Deep Review
          </Button>
        </div>
      </div>
    </div>
  );
}

function CalendarMini({ testISO, tasks }) {
  const today = todayISO();
  const start = parseISO(today);
  const days = Array.from({ length: 28 }).map((_, i) => addDays(start, i));
  const byDate = useMemo(() => {
    const map = new Map();
    for (const t of tasks) {
      const k = t.dueISO;
      const row = map.get(k) || { total: 0, done: 0, review: 0, test: 0 };
      row.total += 1;
      if (t.done) row.done += 1;
      if (t.type === "review") row.review += 1;
      if (t.type === "test") row.test += 1;
      map.set(k, row);
    }
    return map;
  }, [tasks]);

  return (
    <div>
      <div className="grid grid-cols-7 gap-2">
        {["S","M","T","W","T","F","S"].map((d) => (
          <div key={d} className="text-[11px] text-zinc-500 font-semibold text-center">{d}</div>
        ))}
        {days.map((d) => {
          const dISO = isoDate(d);
          const meta = byDate.get(dISO);
          const isToday = dISO === today;
          const isTest = dISO === testISO;
          const doneAll = meta && meta.total > 0 && meta.done === meta.total;
          return (
            <div
              key={dISO}
              className={`rounded-2xl p-2 text-center ring-1 ${
                isTest
                  ? "bg-violet-600 text-white ring-violet-300"
                  : isToday
                  ? "bg-zinc-900 text-white ring-zinc-900"
                  : "bg-white text-zinc-800 ring-zinc-200"
              }`}
              title={dISO}
            >
              <div className="text-sm font-extrabold">{d.getDate()}</div>
              <div className="mt-1 flex items-center justify-center gap-1">
                {meta?.test ? <Dot tone="purple" /> : null}
                {meta?.review ? <Dot tone="info" /> : null}
                {doneAll ? <Dot tone="good" /> : meta?.total ? <Dot tone="warn" /> : <Dot tone="neutral" />}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Pill tone="neutral">no tasks</Pill>
        <Pill tone="warn">tasks planned</Pill>
        <Pill tone="good">all done</Pill>
        <Pill tone="info">review</Pill>
        <Pill tone="purple">test</Pill>
      </div>
    </div>
  );
}

function Dot({ tone }) {
  const map = { neutral: "bg-zinc-300", warn: "bg-amber-400", good: "bg-emerald-500", info: "bg-sky-500", purple: "bg-violet-500" };
  return <span className={`inline-block h-2 w-2 rounded-full ${map[tone] || map.neutral}`} />;
}

function WeaknessPicker({ weaknesses, onChange }) {
  return (
    <div className="space-y-4">
      <SectionGroup title="EBRW — Reading" items={TOPIC_BANK.EBRW.Reading} selected={weaknesses.EBRW.Reading} onChange={(list) => onChange("EBRW","Reading", list)} />
      <SectionGroup title="EBRW — Writing" items={TOPIC_BANK.EBRW.Writing} selected={weaknesses.EBRW.Writing} onChange={(list) => onChange("EBRW","Writing", list)} />
      <SectionGroup title="Math — Algebra" items={TOPIC_BANK.Math.Algebra} selected={weaknesses.Math.Algebra} onChange={(list) => onChange("Math","Algebra", list)} />
      <SectionGroup title="Math — Advanced" items={TOPIC_BANK.Math.Advanced} selected={weaknesses.Math.Advanced} onChange={(list) => onChange("Math","Advanced", list)} />
      <SectionGroup title="Math — Problem Solving" items={TOPIC_BANK.Math.ProblemSolving} selected={weaknesses.Math.ProblemSolving} onChange={(list) => onChange("Math","ProblemSolving", list)} />
      <SectionGroup title="Math — Geometry/Trig" items={TOPIC_BANK.Math.GeometryTrig} selected={weaknesses.Math.GeometryTrig} onChange={(list) => onChange("Math","GeometryTrig", list)} />
      <div className="rounded-2xl bg-zinc-50 p-3 ring-1 ring-zinc-200 text-xs text-zinc-600">Pick what you struggle with most. Then regenerate.</div>
    </div>
  );
}

function SectionGroup({ title, items, selected, onChange }) {
  const set = new Set(selected || []);
  const toggle = (x) => {
    const next = new Set(set);
    if (next.has(x)) next.delete(x);
    else next.add(x);
    onChange(Array.from(next));
  };
  return (
    <div>
      <div className="text-xs font-semibold text-zinc-700 mb-2">{title}</div>
      <div className="flex flex-wrap gap-2">
        {items.map((x) => {
          const on = set.has(x);
          return (
            <button key={x} onClick={() => toggle(x)} className={`rounded-2xl px-3 py-2 text-xs font-semibold ring-1 transition ${on ? "bg-zinc-900 text-white ring-zinc-900" : "bg-white text-zinc-700 ring-zinc-200 hover:bg-zinc-50"}`}>
              {x}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SessionLog({ sessions, onUpdate, onRemove }) {
  if (!sessions || sessions.length === 0) return <div className="text-sm text-zinc-500">No sessions yet. Complete tasks and they’ll appear here.</div>;
  const sorted = [...sessions].sort((a, b) => b.dateISO.localeCompare(a.dateISO));
  return (
    <div className="space-y-2">
      {sorted.slice(0, 40).map((s) => {
        const attempted = Number(s.attempted || 0);
        const correct = Number(s.correct || 0);
        const pct = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
        return (
          <div key={s.id} className="rounded-2xl bg-white ring-1 ring-zinc-200 p-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Pill tone="neutral">{s.dateISO}</Pill>
                  <SectionBadge section={s.section} />
                  <Pill icon={Timer} tone="neutral">{s.minutes || 0} min</Pill>
                  <Pill tone={pct >= 80 ? "good" : "warn"}>{attempted ? `${pct}%` : "add score"}</Pill>
                </div>
                <div className="mt-2 text-sm font-semibold text-zinc-900">{s.topic || "Session"}</div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onRemove(s.id)}><Trash2 size={16} /></Button>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <div>
                <div className="text-[11px] text-zinc-500 mb-1">Attempted</div>
                <Input type="number" value={String(s.attempted ?? 0)} onChange={(v) => onUpdate(s.id, { attempted: clamp(Number(v || 0), 0, 500) })} />
              </div>
              <div>
                <div className="text-[11px] text-zinc-500 mb-1">Correct</div>
                <Input type="number" value={String(s.correct ?? 0)} onChange={(v) => onUpdate(s.id, { correct: clamp(Number(v || 0), 0, 500) })} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Rulebook({ state, setState }) {
  const [text, setText] = useState(() => state.rulebook || "");
  useEffect(() => setText(state.rulebook || ""), [state.rulebook]);
  return (
    <div className="space-y-3">
      <TextArea value={text} onChange={setText} placeholder={`Example rules:\n- If the answer isn’t supported by a line, eliminate it.\n- part = percent × whole.\n- Two sentences: use ; or . (not a comma).`} />
      <Button variant="primary" onClick={() => setState((prev) => ({ ...prev, rulebook: text }))}><CheckCircle2 size={16} /> Save</Button>
    </div>
  );
}

function GoalBox({ label, value, onChange }) {
  return (
    <div className="rounded-2xl bg-zinc-50 p-3 ring-1 ring-zinc-200">
      <div className="text-[11px] text-zinc-500 mb-1">{label}</div>
      <Input type="number" value={String(value)} onChange={(v) => onChange(clamp(Number(v || 0), 200, 1600))} />
    </div>
  );
}

function ToggleRow({ label, desc, value, onChange }) {
  return (
    <div className="rounded-2xl bg-white ring-1 ring-zinc-200 p-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-zinc-900">{label}</div>
          <div className="text-xs text-zinc-600 mt-1">{desc}</div>
        </div>
        <button onClick={() => onChange(!value)} className={`h-7 w-12 rounded-full ring-1 transition ${value ? "bg-zinc-900 ring-zinc-900" : "bg-zinc-100 ring-zinc-200"}`}>
          <span className={`block h-6 w-6 rounded-full bg-white shadow-sm transition ${value ? "translate-x-5" : "translate-x-1"}`} />
        </button>
      </div>
    </div>
  );
}
