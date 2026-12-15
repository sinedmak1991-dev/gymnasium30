import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Award,
  Check,
  Coffee,
  Flame,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { GENTLE_EASE } from './Reveal';

type FocusModeId =
  | 'focus25'
  | 'focus35'
  | 'lesson45'
  | 'marathon60'
  | 'shortBreak5'
  | 'longBreak15'
  | 'custom';

interface FocusModeConfig {
  id: FocusModeId;
  label: string;
  shortLabel: string;
  minutes: number;
  description: string;
  isFocus: boolean;
}

interface CompletionNotice {
  kind: 'focus' | 'break';
  headline: string;
  detail: string;
}

interface PersistedFocusState {
  modeId: FocusModeId;
  lastFocusModeId: FocusModeId;
  customMinutes: number;
  remainingSeconds: number;
  isRunning: boolean;
  endTimestamp: number | null;
  taskText: string;
  taskCompleted: boolean;
  keepScreenAwake: boolean;
  statsDate: string;
  completedSessions: number;
  completedFocusMinutes: number;
}

const STORAGE_KEY = 'gym30-focus-mode-v1';
const DEFAULT_CUSTOM_MINUTES = 20;
const MIN_CUSTOM_MINUTES = 1;
const MAX_CUSTOM_MINUTES = 180;

const FOCUS_MODES: FocusModeConfig[] = [
  {
    id: 'focus25',
    label: 'Фокус',
    shortLabel: 'Фокус',
    minutes: 25,
    description: 'Класичний інтервал для виконання завдань',
    isFocus: true,
  },
  {
    id: 'focus35',
    label: 'Поглиблений фокус',
    shortLabel: 'Поглиблений',
    minutes: 35,
    description: 'Для складніших предметів',
    isFocus: true,
  },
  {
    id: 'lesson45',
    label: 'Урок',
    shortLabel: 'Урок',
    minutes: 45,
    description: 'Формат шкільного уроку або контрольної',
    isFocus: true,
  },
  {
    id: 'marathon60',
    label: 'Марафон',
    shortLabel: 'Марафон',
    minutes: 60,
    description: 'Година безперервної роботи',
    isFocus: true,
  },
  {
    id: 'shortBreak5',
    label: 'Коротка перерва',
    shortLabel: 'Коротка перерва',
    minutes: 5,
    description: 'Відпочинок для очей',
    isFocus: false,
  },
  {
    id: 'longBreak15',
    label: 'Велика перерва',
    shortLabel: 'Велика перерва',
    minutes: 15,
    description: 'Відновлення сил',
    isFocus: false,
  },
  {
    id: 'custom',
    label: 'Свій час',
    shortLabel: 'Свій час',
    minutes: DEFAULT_CUSTOM_MINUTES,
    description: 'Власна тривалість сесії (1–180 хв)',
    isFocus: true,
  },
];

const MODE_BY_ID: Record<FocusModeId, FocusModeConfig> = FOCUS_MODES.reduce(
  (acc, mode) => {
    acc[mode.id] = mode;
    return acc;
  },
  {} as Record<FocusModeId, FocusModeConfig>
);

function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function pluralizeSessions(count: number): string {
  const mod100 = count % 100;
  const mod10 = count % 10;
  if (mod100 >= 11 && mod100 <= 14) return 'сесій';
  if (mod10 === 1) return 'сесія';
  if (mod10 >= 2 && mod10 <= 4) return 'сесії';
  return 'сесій';
}

function isValidModeId(value: unknown): value is FocusModeId {
  return typeof value === 'string' && value in MODE_BY_ID;
}

function clampCustomMinutes(value: number): number {
  if (!Number.isFinite(value) || value < MIN_CUSTOM_MINUTES) return MIN_CUSTOM_MINUTES;
  if (value > MAX_CUSTOM_MINUTES) return MAX_CUSTOM_MINUTES;
  return Math.floor(value);
}

function sanitizePersistedCustomMinutes(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return clampCustomMinutes(value);
  }
  return DEFAULT_CUSTOM_MINUTES;
}

function getModeMinutes(modeId: FocusModeId, customMinutes: number): number {
  return modeId === 'custom' ? clampCustomMinutes(customMinutes) : MODE_BY_ID[modeId].minutes;
}

function triggerGentleVibration(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([200, 100, 200]);
    }
  } catch {
    // Безпечний фолбек для браузерів без підтримки вібрації
  }
}

function createDefaultState(): PersistedFocusState {
  return {
    modeId: 'focus25',
    lastFocusModeId: 'focus25',
    customMinutes: DEFAULT_CUSTOM_MINUTES,
    remainingSeconds: MODE_BY_ID.focus25.minutes * 60,
    isRunning: false,
    endTimestamp: null,
    taskText: '',
    taskCompleted: false,
    keepScreenAwake: true,
    statsDate: getLocalDateKey(),
    completedSessions: 0,
    completedFocusMinutes: 0,
  };
}

function loadInitialState(): {
  state: PersistedFocusState;
  finishedOfflineNotice: CompletionNotice | null;
} {
  const today = getLocalDateKey();
  const fallback = createDefaultState();

  if (typeof window === 'undefined') {
    return { state: fallback, finishedOfflineNotice: null };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: fallback, finishedOfflineNotice: null };

    const parsed = JSON.parse(raw) as Partial<PersistedFocusState>;
    const customMinutes = sanitizePersistedCustomMinutes(parsed.customMinutes);
    const modeId: FocusModeId = isValidModeId(parsed.modeId) ? parsed.modeId : 'focus25';
    const lastFocusModeId: FocusModeId =
      isValidModeId(parsed.lastFocusModeId) && MODE_BY_ID[parsed.lastFocusModeId].isFocus
        ? parsed.lastFocusModeId
        : MODE_BY_ID[modeId].isFocus
          ? modeId
          : 'focus25';

    const mode = MODE_BY_ID[modeId];
    const modeMinutes = getModeMinutes(modeId, customMinutes);
    const modeTotalSeconds = modeMinutes * 60;
    const isSameDay = parsed.statsDate === today;

    let completedSessions =
      isSameDay && typeof parsed.completedSessions === 'number' && parsed.completedSessions >= 0
        ? Math.floor(parsed.completedSessions)
        : 0;
    let completedFocusMinutes =
      isSameDay &&
      typeof parsed.completedFocusMinutes === 'number' &&
      parsed.completedFocusMinutes >= 0
        ? Math.floor(parsed.completedFocusMinutes)
        : 0;

    let remainingSeconds =
      typeof parsed.remainingSeconds === 'number' &&
      parsed.remainingSeconds >= 0 &&
      parsed.remainingSeconds <= modeTotalSeconds
        ? Math.floor(parsed.remainingSeconds)
        : modeTotalSeconds;
    let isRunning = Boolean(parsed.isRunning);
    let endTimestamp =
      typeof parsed.endTimestamp === 'number' && Number.isFinite(parsed.endTimestamp)
        ? parsed.endTimestamp
        : null;
    let finishedOfflineNotice: CompletionNotice | null = null;

    if (isRunning && endTimestamp !== null) {
      const diffSeconds = Math.ceil((endTimestamp - Date.now()) / 1000);
      if (diffSeconds > 0) {
        remainingSeconds = Math.min(modeTotalSeconds, diffSeconds);
      } else {
        // Етап завершився, поки сторінка була закрита або оновлювалася
        isRunning = false;
        endTimestamp = null;
        remainingSeconds = modeTotalSeconds;
        if (mode.isFocus) {
          const endDateKey = getLocalDateKey(new Date(parsed.endTimestamp ?? Date.now()));
          if (endDateKey === today) {
            completedSessions += 1;
            completedFocusMinutes += modeMinutes;
          }
          finishedOfflineNotice = {
            kind: 'focus',
            headline: 'Сесію завершено! Час зробити перерву',
            detail: `Завершено «${mode.label} • ${modeMinutes} хв».`,
          };
        } else {
          finishedOfflineNotice = {
            kind: 'break',
            headline: 'Перерва закінчилася — готові до роботи',
            detail: `Етап «${mode.label}» завершено.`,
          };
        }
      }
    } else if (isRunning && endTimestamp === null) {
      isRunning = false;
    }

    return {
      state: {
        modeId,
        lastFocusModeId,
        customMinutes,
        remainingSeconds,
        isRunning,
        endTimestamp,
        taskText: typeof parsed.taskText === 'string' ? parsed.taskText : '',
        taskCompleted: Boolean(parsed.taskCompleted),
        keepScreenAwake:
          typeof parsed.keepScreenAwake === 'boolean' ? parsed.keepScreenAwake : true,
        statsDate: today,
        completedSessions,
        completedFocusMinutes,
      },
      finishedOfflineNotice,
    };
  } catch {
    return { state: fallback, finishedOfflineNotice: null };
  }
}

function getNextStageModeId(
  currentModeId: FocusModeId,
  lastFocusModeId: FocusModeId,
  completedSessionsAfter: number
): FocusModeId {
  const currentMode = MODE_BY_ID[currentModeId];
  if (currentMode.isFocus) {
    return completedSessionsAfter > 0 && completedSessionsAfter % 4 === 0
      ? 'longBreak15'
      : 'shortBreak5';
  }
  return MODE_BY_ID[lastFocusModeId]?.isFocus ? lastFocusModeId : 'focus25';
}

export const FocusModePanel: React.FC = () => {
  const initialLoadedRef = useRef<ReturnType<typeof loadInitialState> | null>(null);
  if (initialLoadedRef.current === null) {
    initialLoadedRef.current = loadInitialState();
  }

  const [state, setState] = useState<PersistedFocusState>(() => initialLoadedRef.current!.state);
  const [customMinutesInput, setCustomMinutesInput] = useState<string>(() =>
    String(initialLoadedRef.current!.state.customMinutes)
  );
  const [completionNotice, setCompletionNotice] = useState<CompletionNotice | null>(
    () => initialLoadedRef.current!.finishedOfflineNotice
  );
  const prefersReducedMotion = useReducedMotion();

  const originalTitleRef = useRef<string | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const activeMode = MODE_BY_ID[state.modeId];
  const activeModeMinutes = getModeMinutes(state.modeId, state.customMinutes);
  const totalSeconds = activeModeMinutes * 60;
  const elapsedSeconds = Math.max(0, totalSeconds - state.remainingSeconds);
  const progressRatio = totalSeconds > 0 ? Math.min(1, elapsedSeconds / totalSeconds) : 0;

  // Зберігаємо стан у localStorage при кожній зміні
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ігноруємо помилки квоти або приватного режиму браузера
    }
  }, [state]);

  // Автоматичне скидання денної статистики при зміні календарної доби
  const ensureCurrentDateStats = useCallback(() => {
    const today = getLocalDateKey();
    setState((prev) => {
      if (prev.statsDate === today) return prev;
      return {
        ...prev,
        statsDate: today,
        completedSessions: 0,
        completedFocusMinutes: 0,
      };
    });
  }, []);

  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      ensureCurrentDateStats();
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    const midnightCheckId = window.setInterval(ensureCurrentDateStats, 60_000);

    return () => {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(midnightCheckId);
    };
  }, [ensureCurrentDateStats]);

  // Точний відлік на основі мітки часу endTimestamp (не відстає у фонових вкладках)
  useEffect(() => {
    if (!state.isRunning || state.endTimestamp === null) return;

    let completedThisRun = false;

    const tick = () => {
      const current = stateRef.current;
      if (!current.isRunning || current.endTimestamp === null || completedThisRun) return;

      const now = Date.now();
      const today = getLocalDateKey(new Date(now));
      const diffSec = Math.ceil((current.endTimestamp - now) / 1000);

      if (diffSec > 0) {
        if (diffSec !== current.remainingSeconds || current.statsDate !== today) {
          setState((prev) => {
            if (!prev.isRunning || prev.endTimestamp === null) return prev;
            return {
              ...prev,
              remainingSeconds: diffSec,
              ...(prev.statsDate !== today
                ? { statsDate: today, completedSessions: 0, completedFocusMinutes: 0 }
                : {}),
            };
          });
        }
        return;
      }

      // Таймер досяг 00:00 — завершуємо поточний етап рівно один раз
      completedThisRun = true;
      const finishedMode = MODE_BY_ID[current.modeId];
      const finishedMinutes = getModeMinutes(current.modeId, current.customMinutes);
      const baseSessions = current.statsDate === today ? current.completedSessions : 0;
      const baseMinutes = current.statsDate === today ? current.completedFocusMinutes : 0;
      const nextSessions = finishedMode.isFocus ? baseSessions + 1 : baseSessions;
      const nextMinutes = finishedMode.isFocus ? baseMinutes + finishedMinutes : baseMinutes;

      const nextModeId = getNextStageModeId(current.modeId, current.lastFocusModeId, nextSessions);
      const nextMode = MODE_BY_ID[nextModeId];
      const nextModeMinutes = getModeMinutes(nextModeId, current.customMinutes);

      triggerGentleVibration();

      setCompletionNotice(
        finishedMode.isFocus
          ? {
              kind: 'focus',
              headline: 'Сесію завершено! Час зробити перерву',
              detail: `Завершено «${finishedMode.label} • ${finishedMinutes} хв». Наступний етап: ${nextMode.label} (${nextModeMinutes} хв).`,
            }
          : {
              kind: 'break',
              headline: 'Перерва закінчилася — готові до роботи',
              detail: `Наступний етап: ${nextMode.label} (${nextModeMinutes} хв).`,
            }
      );

      setState((prev) => ({
        ...prev,
        modeId: nextModeId,
        remainingSeconds: nextModeMinutes * 60,
        isRunning: false,
        endTimestamp: null,
        statsDate: today,
        completedSessions: nextSessions,
        completedFocusMinutes: nextMinutes,
      }));
    };

    tick();
    const intervalId = window.setInterval(tick, 250);
    return () => window.clearInterval(intervalId);
  }, [state.isRunning, state.endTimestamp]);

  // Динамічне оновлення заголовка вкладки браузера під час активного відліку
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (originalTitleRef.current === null) {
      originalTitleRef.current = document.title;
    }

    if (state.isRunning) {
      document.title = `${formatTimer(state.remainingSeconds)} | Режим концентрації — Гімназія № 30`;
    } else if (originalTitleRef.current) {
      document.title = originalTitleRef.current;
    }
  }, [state.isRunning, state.remainingSeconds]);

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined' && originalTitleRef.current) {
        document.title = originalTitleRef.current;
      }
    };
  }, []);

  // Утримання екрана активним (Screen Wake Lock API) під час активного відліку
  useEffect(() => {
    let cancelled = false;

    const releaseWakeLock = async () => {
      const currentSentinel = wakeLockRef.current;
      wakeLockRef.current = null;
      if (!currentSentinel) return;
      try {
        if (!currentSentinel.released) {
          await currentSentinel.release();
        }
      } catch {
        // Безпечно ігноруємо помилки звільнення Wake Lock
      }
    };

    const requestWakeLock = async () => {
      if (cancelled) return;
      if (typeof navigator === 'undefined' || typeof document === 'undefined') return;
      if (document.visibilityState !== 'visible') return;

      const wakeLockApi = navigator.wakeLock;
      if (!wakeLockApi || typeof wakeLockApi.request !== 'function') return;

      try {
        if (wakeLockRef.current && !wakeLockRef.current.released) {
          return;
        }
        const sentinel = await wakeLockApi.request('screen');
        if (cancelled) {
          try {
            await sentinel.release();
          } catch {
            // Ігноруємо
          }
          return;
        }
        wakeLockRef.current = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (wakeLockRef.current === sentinel) {
            wakeLockRef.current = null;
          }
        });
      } catch {
        // Режим економії заряду батареї або обмеження браузера — таймер продовжує працювати без помилок
      }
    };

    if (state.isRunning && state.keepScreenAwake) {
      void requestWakeLock();

      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          void requestWakeLock();
        }
      };

      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () => {
        cancelled = true;
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        void releaseWakeLock();
      };
    }

    void releaseWakeLock();
    return () => {
      cancelled = true;
    };
  }, [state.isRunning, state.keepScreenAwake]);

  const handleSelectMode = (modeId: FocusModeId) => {
    const nextMode = MODE_BY_ID[modeId];
    setCompletionNotice(null);
    if (modeId === 'custom') {
      setCustomMinutesInput(String(state.customMinutes));
    }
    setState((prev) => {
      const nextMinutes = getModeMinutes(modeId, prev.customMinutes);
      return {
        ...prev,
        modeId,
        lastFocusModeId: nextMode.isFocus ? modeId : prev.lastFocusModeId,
        remainingSeconds: nextMinutes * 60,
        isRunning: false,
        endTimestamp: null,
      };
    });
  };

  const applyCustomMinutes = (rawValue: string) => {
    const parsed = Number.parseInt(rawValue.trim(), 10);
    const clamped = clampCustomMinutes(Number.isNaN(parsed) ? MIN_CUSTOM_MINUTES : parsed);
    setCustomMinutesInput(String(clamped));
    setCompletionNotice(null);
    setState((prev) => ({
      ...prev,
      customMinutes: clamped,
      ...(prev.modeId === 'custom'
        ? {
            remainingSeconds: clamped * 60,
            isRunning: false,
            endTimestamp: null,
          }
        : {}),
    }));
  };

  const handleCustomMinutesInputChange = (rawValue: string) => {
    setCustomMinutesInput(rawValue);
    const trimmed = rawValue.trim();
    if (trimmed === '') return;

    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isNaN(parsed)) return;

    if (parsed >= MIN_CUSTOM_MINUTES && parsed <= MAX_CUSTOM_MINUTES) {
      setState((prev) => {
        if (prev.isRunning) {
          return {
            ...prev,
            customMinutes: parsed,
          };
        }
        return {
          ...prev,
          customMinutes: parsed,
          ...(prev.modeId === 'custom'
            ? {
                remainingSeconds: parsed * 60,
                endTimestamp: null,
              }
            : {}),
        };
      });
    }
  };

  const handleStart = () => {
    setCompletionNotice(null);
    setState((prev) => {
      if (prev.isRunning) return prev;
      const modeDuration = getModeMinutes(prev.modeId, prev.customMinutes) * 60;
      const secondsToRun = prev.remainingSeconds > 0 ? prev.remainingSeconds : modeDuration;
      return {
        ...prev,
        remainingSeconds: secondsToRun,
        isRunning: true,
        endTimestamp: Date.now() + secondsToRun * 1000,
      };
    });
  };

  const handlePause = () => {
    setState((prev) => {
      if (!prev.isRunning) return prev;
      const remaining =
        prev.endTimestamp !== null
          ? Math.max(1, Math.ceil((prev.endTimestamp - Date.now()) / 1000))
          : prev.remainingSeconds;
      return {
        ...prev,
        remainingSeconds: remaining,
        isRunning: false,
        endTimestamp: null,
      };
    });
  };

  const handleReset = () => {
    setCompletionNotice(null);
    setState((prev) => ({
      ...prev,
      remainingSeconds: getModeMinutes(prev.modeId, prev.customMinutes) * 60,
      isRunning: false,
      endTimestamp: null,
    }));
  };

  const handleNextStage = () => {
    setCompletionNotice(null);
    setState((prev) => {
      const nextModeId = getNextStageModeId(
        prev.modeId,
        prev.lastFocusModeId,
        prev.completedSessions
      );
      const nextMinutes = getModeMinutes(nextModeId, prev.customMinutes);
      return {
        ...prev,
        modeId: nextModeId,
        remainingSeconds: nextMinutes * 60,
        isRunning: false,
        endTimestamp: null,
      };
    });
  };


  const handleToggleKeepScreenAwake = () => {
    setState((prev) => ({
      ...prev,
      keepScreenAwake: !prev.keepScreenAwake,
    }));
  };

  const handleClearTask = () => {
    setState((prev) => ({
      ...prev,
      taskText: '',
      taskCompleted: false,
    }));
  };

  // Параметри кругового SVG-індикатора
  const dialSize = 236;
  const strokeWidth = 10;
  const radius = (dialSize - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progressRatio);

  const isBreakMode = !activeMode.isFocus;

  return (
    <div className="space-y-6">
      {/* Верхній рядок: заголовок і налаштування активного екрана */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-heading font-bold text-xl text-forest">
            Режим концентрації • Таймер для навчання
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            Оберіть комфортний інтервал фокусу, запишіть поточне завдання та працюйте без
            відволікань.
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleKeepScreenAwake}
          aria-pressed={state.keepScreenAwake}
          title="Утримувати екран увімкненим під час відліку таймера"
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold border transition-all duration-200 active:scale-95 cursor-pointer shrink-0 ${
            state.keepScreenAwake
              ? 'bg-forest-50 text-forest border-forest/25 hover:border-forest/45'
              : 'bg-offwhite text-slate-500 border-slate-200 hover:border-slate-300'
          }`}
        >
          <Sun
            className={`w-3.5 h-3.5 shrink-0 ${
              state.keepScreenAwake ? 'text-gold-dark' : 'text-slate-400'
            }`}
          />
          <span>Не вимикати екран</span>
        </button>
      </div>

      {/* Адаптивна сітка перемикачів режимів (2 кнопки в ряд на смартфонах, 3 на планшетах/десктопі) */}
      <div className="space-y-3">
        <div
          className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5 items-stretch"
          role="group"
          aria-label="Режими таймера концентрації"
        >
          {FOCUS_MODES.map((mode) => {
            const isSelected = state.modeId === mode.id;
            const isCustom = mode.id === 'custom';
            const displayMinutes = getModeMinutes(mode.id, state.customMinutes);

            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleSelectMode(mode.id)}
                className={`h-full w-full rounded-xl px-3 py-2.5 text-left border transition-all duration-200 active:scale-[0.98] cursor-pointer flex flex-col justify-between gap-1.5 ${
                  isCustom ? 'col-span-2 sm:col-span-3' : ''
                } ${
                  isSelected
                    ? mode.isFocus
                      ? 'bg-forest text-white border-forest shadow-sm'
                      : 'bg-gold-50 text-forest border-gold shadow-sm ring-1 ring-gold/40'
                    : 'bg-offwhite text-slate-700 border-slate-200/90 hover:border-forest/35 hover:bg-white'
                }`}
              >
                <span className="flex items-start justify-between gap-1.5 w-full">
                  <span className="inline-flex items-center gap-1.5 font-heading font-bold text-xs sm:text-sm leading-snug break-words">
                    {isCustom && (
                      <SlidersHorizontal
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-gold' : 'text-gold-dark'
                        }`}
                      />
                    )}
                    <span>{mode.label}</span>
                  </span>
                  <span
                    className={`text-[11px] sm:text-xs font-bold tabular-nums px-2 py-0.5 rounded-full shrink-0 whitespace-nowrap ${
                      isSelected
                        ? mode.isFocus
                          ? 'bg-gold/20 text-gold'
                          : 'bg-forest text-gold'
                        : 'bg-white text-forest border border-slate-200/80'
                    }`}
                  >
                    {displayMinutes} хв
                  </span>
                </span>

                <span
                  className={`block w-full text-xs leading-snug ${
                    isSelected
                      ? mode.isFocus
                        ? 'text-white/80'
                        : 'text-slate-600'
                      : 'text-slate-500'
                  }`}
                >
                  {mode.description}
                </span>
              </button>
            );
          })}
        </div>

        {/* Рядок налаштування власного часу (плавно з'являється, коли обрано «Свій час») */}
        <AnimatePresence initial={false}>
          {state.modeId === 'custom' && (
            <motion.div
              key="custom-duration-row"
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: GENTLE_EASE }}
              className="overflow-hidden"
            >
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  applyCustomMinutes(customMinutesInput);
                }}
                className="rounded-xl border border-forest/20 bg-forest-50/75 px-3.5 py-3 sm:px-4 flex flex-wrap items-center justify-between gap-3"
              >
                <label
                  htmlFor="focus-custom-minutes"
                  className="text-xs sm:text-sm font-semibold text-forest flex items-center gap-2"
                >
                  <SlidersHorizontal className="w-4 h-4 text-gold-dark shrink-0" />
                  <span>Власний інтервал (1–180 хв):</span>
                </label>

                <div className="flex items-center gap-2 ml-auto">
                  <div className="relative flex items-center">
                    <input
                      id="focus-custom-minutes"
                      type="number"
                      min={MIN_CUSTOM_MINUTES}
                      max={MAX_CUSTOM_MINUTES}
                      inputMode="numeric"
                      value={customMinutesInput}
                      onChange={(e) => handleCustomMinutesInputChange(e.target.value)}
                      onBlur={() => applyCustomMinutes(customMinutesInput)}
                      className="w-24 bg-white border border-slate-300 focus:border-forest focus:ring-2 focus:ring-forest/15 rounded-lg pl-3 pr-8 py-1.5 text-sm font-bold text-forest tabular-nums outline-none transition"
                    />
                    <span className="pointer-events-none absolute right-2.5 text-xs font-medium text-slate-400">
                      хв
                    </span>
                  </div>

                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg bg-forest hover:bg-forest-light text-white text-xs sm:text-sm font-heading font-bold shadow-xs transition-all duration-200 active:scale-95 cursor-pointer whitespace-nowrap"
                  >
                    Встановити
                  </button>
                </div>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Основна картка циферблату та керування з виразним візуальним виділенням при завершенні */}
      <div
        className={`relative rounded-2xl border p-5 sm:p-7 transition-all duration-300 ${
          completionNotice
            ? completionNotice.kind === 'focus'
              ? 'bg-gradient-to-br from-gold-50 via-white to-amber-50/70 border-gold ring-2 ring-gold/30 shadow-md'
              : 'bg-gradient-to-br from-forest-50 via-white to-emerald-50/60 border-forest/60 ring-2 ring-forest/20 shadow-md'
            : isBreakMode
              ? 'bg-gradient-to-br from-gold-50/75 via-white to-amber-50/50 border-gold/45'
              : 'bg-gradient-to-br from-forest-50/70 via-white to-offwhite border-forest/15'
        }`}
      >
        {/* М'яка пульсуюча золота або смарагдова рамка при завершенні сесії */}
        {completionNotice && (
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-[2px] rounded-2xl border-2 ${
              prefersReducedMotion ? '' : 'animate-pulse'
            } ${
              completionNotice.kind === 'focus'
                ? 'border-gold shadow-[0_0_24px_rgba(197,155,59,0.38)]'
                : 'border-emerald-700 shadow-[0_0_24px_rgba(22,58,46,0.28)]'
            }`}
          />
        )}

        <div className="relative flex flex-col items-center text-center">
          {/* Чіткий бейдж та повідомлення про завершення сесії */}
          {completionNotice && (
            <div
              role="status"
              aria-live="polite"
              className={`w-full max-w-lg mb-5 rounded-xl border px-3.5 py-3 flex items-start justify-between gap-3 text-left shadow-xs ${
                completionNotice.kind === 'focus'
                  ? 'bg-gold-50/95 border-gold/70 text-forest'
                  : 'bg-forest-50/95 border-forest/30 text-forest'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span
                  className={`mt-0.5 w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                    completionNotice.kind === 'focus'
                      ? 'bg-gold/25 text-gold-dark'
                      : 'bg-forest text-gold'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-heading font-extrabold text-sm sm:text-base leading-snug text-forest">
                    {completionNotice.headline}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-snug">
                    {completionNotice.detail}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCompletionNotice(null)}
                aria-label="Закрити сповіщення"
                className="w-6 h-6 rounded-md text-slate-500 hover:text-forest hover:bg-white/80 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Бейдж поточного етапу */}
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full border mb-4 ${
              isBreakMode
                ? 'bg-gold-50 text-gold-dark border-gold/50'
                : 'bg-forest-50 text-forest border-forest/20'
            }`}
          >
            {isBreakMode ? (
              <Coffee className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Flame className="w-3.5 h-3.5 text-gold-dark shrink-0" />
            )}
            <span>
              {activeMode.label} • {activeModeMinutes} хв
            </span>
          </span>

          {/* Круговий циферблат */}
          <div className="relative flex items-center justify-center my-1">
            <svg
              width={dialSize}
              height={dialSize}
              viewBox={`0 0 ${dialSize} ${dialSize}`}
              className="-rotate-90"
              aria-hidden="true"
            >
              <circle
                cx={dialSize / 2}
                cy={dialSize / 2}
                r={radius}
                fill="none"
                stroke={isBreakMode ? '#F3E5BE' : '#D9E6E1'}
                strokeWidth={strokeWidth}
              />
              <circle
                cx={dialSize / 2}
                cy={dialSize / 2}
                r={radius}
                fill="none"
                stroke={isBreakMode ? '#C59B3B' : '#163A2E'}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-300 ease-out"
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center px-5">
              <div
                className="font-heading font-extrabold text-5xl sm:text-[3.35rem] text-forest tabular-nums tracking-tight leading-none"
                role="timer"
                aria-live="off"
                aria-label={`Залишилося ${formatTimer(state.remainingSeconds)}`}
              >
                {formatTimer(state.remainingSeconds)}
              </div>
              <div className="text-xs font-medium text-slate-500 mt-2 max-w-[165px] leading-snug">
                {state.isRunning
                  ? isBreakMode
                    ? 'Триває перерва'
                    : 'Зосередьтеся на завданні'
                  : elapsedSeconds > 0
                    ? 'На паузі'
                    : activeMode.description}
              </div>
            </div>
          </div>

          {/* Лінійний індикатор прогресу для швидкого зчитування */}
          <div className="w-full max-w-sm mt-4 space-y-1">
            <div
              className={`h-1.5 w-full rounded-full overflow-hidden ${
                isBreakMode ? 'bg-gold/25' : 'bg-forest/15'
              }`}
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isBreakMode ? 'bg-gold-dark' : 'bg-forest'
                }`}
                style={{ width: `${Math.round(progressRatio * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 tabular-nums">
              <span>Прогрес: {Math.round(progressRatio * 100)}%</span>
              <span>
                {activeMode.label} • {activeModeMinutes} хв
              </span>
            </div>
          </div>

          {/* Кнопки керування */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 mt-6 w-full">
            <button
              type="button"
              onClick={handleStart}
              disabled={state.isRunning}
              className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-heading font-bold text-sm transition-all duration-200 cursor-pointer ${
                state.isRunning
                  ? 'bg-forest/40 text-white/80 cursor-not-allowed'
                  : 'bg-forest hover:bg-forest-light text-white shadow-sm active:scale-95'
              }`}
            >
              <Play className="w-4 h-4 text-gold fill-gold/30 shrink-0" />
              <span>Запустити</span>
            </button>

            <button
              type="button"
              onClick={handlePause}
              disabled={!state.isRunning}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-heading font-bold text-sm border transition-all duration-200 cursor-pointer ${
                !state.isRunning
                  ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                  : 'bg-gold-50 hover:bg-gold/25 text-forest border-gold/65 active:scale-95'
              }`}
            >
              <Pause className="w-4 h-4 shrink-0" />
              <span>Пауза</span>
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm bg-white hover:bg-forest-50 text-slate-700 hover:text-forest border border-slate-200 hover:border-forest/35 transition-all duration-200 active:scale-95 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Скинути</span>
            </button>

            <button
              type="button"
              onClick={handleNextStage}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-semibold text-sm bg-white hover:bg-gold-50 text-forest border border-slate-200 hover:border-gold/60 transition-all duration-200 active:scale-95 cursor-pointer"
            >
              <SkipForward className="w-4 h-4 text-gold-dark shrink-0" />
              <span>Наступний етап</span>
            </button>
          </div>
        </div>
      </div>

      {/* Поле поточного завдання */}
      <div className="rounded-2xl border border-slate-200/85 bg-offwhite p-4 sm:p-5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="focus-current-task"
            className="block font-heading font-bold text-sm text-forest"
          >
            Над чим працюю зараз:
          </label>
          {state.taskText.trim() !== '' && (
            <span
              className={`text-[11px] font-semibold ${
                state.taskCompleted ? 'text-emerald-700' : 'text-slate-400'
              }`}
            >
              {state.taskCompleted ? 'Виконано' : 'Збережено автоматично'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 min-w-0">
            <input
              id="focus-current-task"
              type="text"
              value={state.taskText}
              onChange={(e) =>
                setState((prev) => ({
                  ...prev,
                  taskText: e.target.value,
                  taskCompleted: false,
                }))
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              placeholder="Наприклад: читання з української літератури (с. 42–45)"
              className={`w-full bg-white border border-slate-300 focus:border-forest focus:ring-2 focus:ring-forest/15 rounded-xl pl-3.5 pr-9 py-2.5 text-sm sm:text-base outline-none transition ${
                state.taskCompleted && state.taskText.trim() !== ''
                  ? 'line-through text-slate-400'
                  : 'text-slate-800 placeholder:text-slate-400'
              }`}
            />
            {state.taskText.length > 0 && (
              <button
                type="button"
                onClick={handleClearTask}
                aria-label="Очистити завдання"
                title="Очистити завдання"
                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-slate-400 hover:text-forest hover:bg-forest-50 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            role="checkbox"
            aria-checked={state.taskCompleted}
            aria-label={
              state.taskCompleted ? 'Зняти позначку виконання' : 'Позначити як виконане'
            }
            title={state.taskCompleted ? 'Зняти позначку виконання' : 'Позначити як виконане'}
            disabled={state.taskText.trim() === ''}
            onClick={() =>
              setState((prev) => ({
                ...prev,
                taskCompleted: !prev.taskCompleted,
              }))
            }
            className={`group w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-all duration-200 ${
              state.taskText.trim() === ''
                ? 'bg-slate-100 border-slate-200 text-slate-300 cursor-not-allowed'
                : state.taskCompleted
                  ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm cursor-pointer active:scale-95'
                  : 'bg-white border-slate-300 text-slate-300 hover:border-forest hover:bg-forest-50/50 cursor-pointer active:scale-95'
            }`}
          >
            {state.taskCompleted && state.taskText.trim() !== '' ? (
              <Check className="w-5 h-5 stroke-[2.5]" />
            ) : (
              <span
                aria-hidden="true"
                className={`w-4 h-4 rounded-[4px] border-2 transition-colors ${
                  state.taskText.trim() === ''
                    ? 'border-slate-300'
                    : 'border-slate-300 group-hover:border-forest'
                }`}
              />
            )}
          </button>
        </div>
      </div>

      {/* Компактний рядок статистики дня */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-forest/15 bg-forest-50/70 px-4 py-3 text-xs sm:text-sm">
        <div className="flex items-center gap-2 text-forest font-semibold">
          <Award className="w-4 h-4 text-gold-dark shrink-0" />
          <span>
            Сьогодні виконано:{' '}
            <strong className="font-heading font-extrabold tabular-nums">
              {state.completedSessions}
            </strong>{' '}
            {pluralizeSessions(state.completedSessions)} (
            <strong className="font-heading font-extrabold tabular-nums">
              {state.completedFocusMinutes}
            </strong>{' '}
            хв фокусу)
          </span>
        </div>
        <span className="text-[11px] text-slate-500">
          Дані зберігаються у вашому браузері
        </span>
      </div>
    </div>
  );
};
