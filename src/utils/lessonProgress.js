export const LESSON_PROGRESS_KEY = 'peacekeys-lesson-progress-v2'

export function getLessonChallenge(sectionIndex) {
  const stages = [
    { accuracy: 80, wpm: null, corrections: null, duration: null },
    { accuracy: 85, wpm: null, corrections: null, duration: null },
    { accuracy: 90, wpm: null, corrections: 0, duration: null },
    { accuracy: 92, wpm: null, corrections: 0, duration: null },
    { accuracy: 92, wpm: 15, corrections: null, duration: null },
    { accuracy: 93, wpm: 20, corrections: 0, duration: null },
    { accuracy: 94, wpm: 25, corrections: 0, duration: 5 },
    { accuracy: 90, wpm: 70, corrections: 0, duration: 5 },
    { accuracy: 95, wpm: 80, corrections: 0, duration: 5 },
    { accuracy: 96, wpm: 90, corrections: 0, duration: 5 },
  ]

  return stages[Math.min(sectionIndex, stages.length - 1)]
}

export function evaluateLessonRun(challenge, run) {
  const passed =
    run.accuracy >= challenge.accuracy &&
    (challenge.wpm === null || run.wpm >= challenge.wpm) &&
    (challenge.corrections === null || run.corrections <= challenge.corrections) &&
    (challenge.duration === null || run.duration >= challenge.duration)

  const perfect =
    passed && run.accuracy === 100 && run.corrections === 0

  const mastery =
    passed &&
    run.accuracy >= challenge.accuracy &&
    run.corrections === 0 &&
    (challenge.wpm === null || run.wpm >= challenge.wpm + 10) &&
    (challenge.duration === null || run.duration >= challenge.duration)

  return { passed, perfect, mastery }
}

export function loadLessonProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem(LESSON_PROGRESS_KEY))
    return saved && typeof saved === 'object'
      ? { runs: saved.runs || {}, badges: saved.badges || {} }
      : { runs: {}, badges: {} }
  } catch {
    return { runs: {}, badges: {} }
  }
}
