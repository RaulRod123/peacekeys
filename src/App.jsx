import { useState, useRef, useEffect, useMemo, useCallback, memo } from 'react'
import './App.css'
import { loadHistory, saveHistoryRecord } from './utils/historyStorage'
import ResultsSummary from './components/ResultsSummary'
import WORD_POOL from './data/wordPool'
import QUOTE_POOL from './data/quotePool'
import TYPING_LESSONS from './data/typingLessons'
import { Analytics } from '@vercel/analytics/react'



//=========================
// CONSTANTS
// ========================//

const WORDS_PER_LINE = 15
const COLOR_PENDING = '#109cb1'
const COLOR_CORRECT = '#1d1f1f'
const COLOR_ERROR = '#c03636'

//=========================
// HELPER FUNCTIONS
// ========================//

function generateText(length = 200) {
  const words = []
  for (let i = 0; i < length; i++) {
    const prev = i === 0 ? null : words[i - 1]
    const prev2 = i <= 1 ? null : words[i - 2]

    let next
    do {
      next = WORD_POOL[Math.floor(Math.random() * WORD_POOL.length)]
    } while (next === prev || next === prev2)

    words.push(next)
  }
  return words.join(' ')
}
  function generateQuoteIndex(recentQuoteIndexes = []) {
    const maxRecent = 6
    const recentSet = new Set(recentQuoteIndexes.slice(-maxRecent))

    if (recentSet.size >= QUOTE_POOL.length) {
    return Math.floor(Math.random() * QUOTE_POOL.length)
    } 

  let nextIndex

  do {
    nextIndex = Math.floor(Math.random() * QUOTE_POOL.length)
  } while (recentSet.has(nextIndex))
  
  return nextIndex  
}

function generateOpeningQuoteIndex(recentQuoteIndexes = []) {
  const openingIndexes = QUOTE_POOL
    .map((quote, index) => (quote.opening ? index : null))
    .filter((index) => index !== null)

  const recentSet = new Set(recentQuoteIndexes)
  const unusedIndexes = openingIndexes.filter((index) => !recentSet.has(index))
  const choices = unusedIndexes.length > 0 ? unusedIndexes : openingIndexes

  return choices[Math.floor(Math.random() * choices.length)]
}


function isTypingKey(key) {
  return key.length === 1 || key === 'Backspace'
}

function deriveVisibleLines(text, currentWordIndex) {
  const words = text.split(' ')

  const charsBeforeLine1 =
    words.slice(0, currentWordIndex).join(' ').length +
    (currentWordIndex > 0 ? 1 : 0)

  const line1 = words
    .slice(currentWordIndex, currentWordIndex + WORDS_PER_LINE)
    .join(' ')

  const line2 = words
    .slice(
      currentWordIndex + WORDS_PER_LINE,
      currentWordIndex + WORDS_PER_LINE * 2
    )
    .join(' ')

  const line0 = words
    .slice(currentWordIndex - WORDS_PER_LINE, currentWordIndex)
    .join(' ')

  const line1EndIndex = charsBeforeLine1 + line1.length
  const charsBeforeLine0 =
    charsBeforeLine1 - (line0.length > 0 ? line0.length + 1 : 0)

  return {
    line1EndIndex,
    charsBeforeLine0,
    lineToRender: [
      { text: line0, start: charsBeforeLine0 },
      { text: line1, start: charsBeforeLine1 },
      { text: line2, start: line1EndIndex + 1 },
    ],
  }
}

//=========================
// UI SUBCOMPONENTS
// ========================//
const TypingLines = memo(function TypingLines({ lineToRender, cursor, typed, isFinished }) {
  return (
    <div className={`typing-box ${isFinished ? 'typing-finished' : ''}`}>
      {lineToRender.map((lineObj, lineIdx) => {
        const lineStart = lineObj.start
        const line = lineObj.text

        return (
          <div
            key={lineIdx}
            className={`line ${
              cursor >= lineStart && cursor <= lineStart + line.length
                ? 'line-active'
                : lineIdx === 0
                ? 'line-prev'
                : 'line-next'
            }`}
          >
            {line.split('').map((char, i) => {
              const index = lineStart + i

              let color = COLOR_PENDING
              if (index < typed.length) {
                color = typed[index] === char ? COLOR_CORRECT : COLOR_ERROR
              }

              const textDecoration = index === cursor ? 'underline' : 'none'

              return (
                <span key={i} style={{ color, textDecoration }}>
                  {char}
                </span>
              )
            })}
          </div>
        )
      })}
    </div>
  )
})
//=========================
// MAIN COMPONENT
// ========================//
function App() {
  // ===========================
  // STATE
  // ===========================
  const initialQuoteIndex = useMemo(() => generateOpeningQuoteIndex([]), [])

  const [time, setTime] = useState(0)
  const [feedbackType, setFeedbackType] = useState('general')
  const [feedbackMessage, setFeedbackMessage] = useState('')  
  const [feedbackStatus, setFeedbackStatus] = useState('idle')
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const [duration, setDuration] = useState(60)
  const [isFinished, setIsFinished] = useState(false)
  const [mode, setMode] = useState('quotes')
  const [lessonSectionIndex, setLessonSectionIndex] = useState(0)
  const [lessonIndex, setLessonIndex] = useState(0)
  const [highestUnlockedSection, setHighestUnlockedSection] = useState(() => {
    const saved = Number(localStorage.getItem('peacekeys-lesson-progress') || 0)
    return Number.isFinite(saved) ? Math.min(saved, TYPING_LESSONS.length - 1) : 0
  })
  const [renderWordIndex, setRenderWordIndex] = useState(WORDS_PER_LINE)
  const [text, setText] = useState(() => QUOTE_POOL[initialQuoteIndex].text)
  const [cursor, setCursor] = useState(0)
  const [typed, setTyped] = useState([])
  const [mistakes, setMistakes] = useState(0)
  const [history, setHistory] = useState([])

  const [currentQuote, setCurrentQuote] = useState(() => QUOTE_POOL[initialQuoteIndex])
  const [recentQuoteIndexes, setRecentQuoteIndexes] = useState([initialQuoteIndex])
  const [resultSaved, setResultSaved] = useState(false)
  
  const inputRef = useRef(null)
  
   

// ===========================
// DERIVED VALUES (useMemo)
// ===========================  
  const { accuracy, wpm } = useMemo(() => {    
    const correctChars = typed.reduce(
      (count, char, i) => count + (char === text[i] ? 1 : 0),
      0
    )
    const totalAttempts = correctChars + mistakes    
    const accuracyLocal =
      totalAttempts > 0 ? Math.round((correctChars / totalAttempts) * 100) : 100

    const minutes = time / 60
    const wpmLocal =
      minutes > 0 ? Math.round((correctChars / 5) / minutes) : 0

    return {      
      accuracy: accuracyLocal,
      wpm: wpmLocal,
    }
  }, [typed, text, time, mistakes])

  const { line1EndIndex, charsBeforeLine0, lineToRender } = useMemo(
    () => deriveVisibleLines(text, renderWordIndex),
    [text, renderWordIndex]
  )

  const recentRuns = history.slice(0, 15)

  const bestRun = history.reduce((best, run) => {
    if (!best || run.wpm > best.wpm) return run
    return best
  }, null)

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000

  const sevenDayRuns = history.filter((run) => {
    return new Date(run.date).getTime() >= sevenDaysAgo
  })
  
  const sevenDayAverage =
    sevenDayRuns.length > 0
      ? {
          wpm: Math.round(
            sevenDayRuns.reduce((sum, run) => sum + run.wpm, 0) / sevenDayRuns.length
          ),
          accuracy: Math.round (
            sevenDayRuns.reduce((sum, run) => sum + run.accuracy, 0) / sevenDayRuns.length
          ),
          
      }
    : null 
// ===========================
// EFFECTS
// ===========================
  useEffect(() => {
    if (cursor > line1EndIndex) {
      setRenderWordIndex((prev) => prev + WORDS_PER_LINE)
    }
  }, [cursor, line1EndIndex])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    let isMounted = true

    loadHistory()
    .then((savedHistory) => {
      if (isMounted) {
        setHistory(savedHistory)
      }
    })
    .catch(() => {
      if (isMounted) {
        setHistory([])
      }
    })
  
    return () => {
      isMounted = false
    }
  }, [])

  useEffect(() => {
    if (!isRunning || mode === 'lessons') return

    const interval = setInterval(() => {
      setTime((t) => t + 1)
    }, 1000)

    return () => clearInterval(interval)
  }, [isRunning, mode])

  useEffect(() => {
    if (mode !== 'lessons' && time >= duration && isRunning) {
      setIsRunning(false)
      setIsFinished(true)
    }
  }, [time, duration, isRunning, mode])

  useEffect(() => {
    if (!isRunning || mode === 'lessons') return
    if (accuracy < 15 && wpm > 150) {
      setIsRunning(false)
      setIsFinished(true)
    }
  }, [accuracy, wpm, isRunning, mode])

  useEffect(() => {
    if (!isFinished || resultSaved) return

    if (mode === 'lessons') {
      setResultSaved(true)
      return
    }

    const newRecord = {
      id: crypto.randomUUID(),
      date: new Date().toISOString(),
      mode,
      duration,
      wpm,
      accuracy,
    }

    saveHistoryRecord(newRecord)
      .then((savedHistory) => {
        setHistory(savedHistory)
      })
      .catch(() => {
        setHistory((prev) => [newRecord, ...prev].slice(0,100))
      })

    setResultSaved(true)
  }, [isFinished, resultSaved, mode, duration, time, wpm, accuracy])

  useEffect(() => {
    if (!feedbackOpen) return

    const handleEscape = (event) => {
      if (event.key === 'Escape') setFeedbackOpen(false)
    }

    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [feedbackOpen])

  // ===========================
  // HANDLERS / ACTIONS
  // ===========================
  const handleFeedbackSubmit = useCallback(async (e) => {
    e.preventDefault()

    if (!feedbackMessage.trim()) {
      setFeedbackStatus('error')
      return
    }

    setFeedbackStatus('sending')

    try { 
      const response = await fetch('https://formspree.io/f/xkoqpkpk', {
        method: 'POST',
        headers: { 
          'Content-Type' : 'application/json',
          Accept: 'application/json',        
        },
        body: JSON.stringify({
          type: feedbackType.trim(),
          message:feedbackMessage.trim(),          
        }),
      })
    if (!response.ok) {
      throw new Error('Feedback submission failed')
    }
    
    setFeedbackMessage('')    
    setFeedbackType('general')
    setFeedbackStatus('success')
    } catch (_error) {
      setFeedbackStatus('submit-error')
    }
 }, [feedbackType, feedbackMessage])

  const handleKeyDown = useCallback(
    (e) => {
      if (isFinished) return
      if (!isTypingKey(e.key)) return

      if (!isRunning) setIsRunning(true)

      if (e.key === 'Backspace') {
        e.preventDefault()

        setCursor((c) => {
          const next = Math.max(charsBeforeLine0, c - 1)
          setTyped((prev) => prev.slice(0, next))
          return next
        })

        return
      }
      e.preventDefault()
      
      if (e.key !== text[cursor]) {
        setMistakes((m) => m + 1)
      }

      
      setTyped((prev) => [...prev, e.key])
      setCursor((c) => {
        const next = c +1
        if (next >= text.length) {
          setIsRunning(false)
          setIsFinished(true)
        }
        return next
      })
    },
    [isFinished, isRunning, charsBeforeLine0, text, cursor]
  )

  const restartTest = useCallback((nextMode = mode, _options = {}) => {
    setTime(0)
    setResultSaved(false)
    setIsRunning(false)
    setIsFinished(false)
    setFeedbackOpen(false)
    setCursor(0)
    setTyped([])
    setMistakes(0)
    setRenderWordIndex(WORDS_PER_LINE)
    
    if (nextMode === 'quotes') {
      const nextQuoteIndex = generateOpeningQuoteIndex(recentQuoteIndexes)
      const nextQuote = QUOTE_POOL[nextQuoteIndex]

      setCurrentQuote(nextQuote)
      setText(nextQuote.text)
      setRecentQuoteIndexes((prev) => [...prev, nextQuoteIndex].slice(-6))
    } else if (nextMode === 'lessons') {
      setText(TYPING_LESSONS[lessonSectionIndex].lessons[lessonIndex].text)
    } else {
      setText(generateText())
    }
  }, [mode, recentQuoteIndexes, lessonSectionIndex, lessonIndex])
  

  const handleModeChange = useCallback((nextMode) => {
    setMode(nextMode)
    restartTest(nextMode)
  }, [restartTest])

  const chooseLesson = useCallback((sectionIndex, nextLessonIndex = 0) => {
    setLessonSectionIndex(sectionIndex)
    setLessonIndex(nextLessonIndex)
    setMode('lessons')
    setTime(0)
    setResultSaved(false)
    setIsRunning(false)
    setIsFinished(false)
    setCursor(0)
    setTyped([])
    setMistakes(0)
    setRenderWordIndex(WORDS_PER_LINE)
    setText(TYPING_LESSONS[sectionIndex].lessons[nextLessonIndex].text)
  }, [])

  const advanceLesson = useCallback(() => {
    const section = TYPING_LESSONS[lessonSectionIndex]
    if (lessonIndex + 1 < section.lessons.length) {
      chooseLesson(lessonSectionIndex, lessonIndex + 1)
      return
    }

    if (lessonSectionIndex < TYPING_LESSONS.length - 1) {
      const nextUnlocked = lessonSectionIndex + 1
      setHighestUnlockedSection((previous) => {
        const next = Math.max(previous, nextUnlocked)
        localStorage.setItem('peacekeys-lesson-progress', String(next))
        return next
      })
      chooseLesson(nextUnlocked, 0)
    }
  }, [lessonSectionIndex, lessonIndex, chooseLesson])
// ===========================
// RENDER
// ===========================
  return (
    <div className="app" onClick={() => inputRef.current?.focus()}>
      <div className="container">
      <header className="top-header">
        <div className="brand-block">
          <h1 className="title">PeaceKeys</h1>
          <p className="motto">Type Better, Be Better</p>
        </div>
      </header>

        <div className="controls">
          {!isRunning && (
            <>
              <button
                className={mode === 'words' ? 'is-active' : ''}
                onClick={() => handleModeChange('words')}
              >
                Word Mode
              </button>

              <button
                className={mode === 'quotes' ? 'is-active' : ''}
                onClick={() => handleModeChange('quotes')}
              >
                Daily Clarity
              </button>

              <button
                className={mode === 'lessons' ? 'is-active' : ''}
                onClick={() => handleModeChange('lessons')}
              >
                Typing Lessons
              </button>

              {mode !== 'lessons' && (
                <>
                  <button
                    className={duration === 30 ? 'is-active' : ''}
                    onClick={() => {
                      setDuration(30)
                      restartTest()
                    }}
                  >
                    30s
                  </button>

                  <button
                    className={duration === 60 ? 'is-active' : ''}
                    onClick={() => {
                      setDuration(60)
                      restartTest()
                    }}
                  >
                    60s
                  </button>
                </>
              )}
            </>
          )}

          <button onClick={() => restartTest()}>
            Restart
          </button>
        </div>

        <input
          ref={inputRef}
          onKeyDown={handleKeyDown}
          className="hidden-input"
        />

      
        <TypingLines
          lineToRender={lineToRender}
          cursor={cursor}
          typed={typed}
          isFinished={isFinished}
        />

        {mode === 'lessons' && (
          <section className="lesson-panel" onClick={(e) => e.stopPropagation()}>
            <div className="lesson-heading">
              <div>
                <span className="lesson-eyebrow">
                  Section {lessonSectionIndex + 1} of {TYPING_LESSONS.length}
                </span>
                <h2>{TYPING_LESSONS[lessonSectionIndex].title}</h2>
              </div>
              {isFinished && (
                <button type="button" className="lesson-next" onClick={advanceLesson}>
                  {lessonSectionIndex === TYPING_LESSONS.length - 1 &&
                  lessonIndex === TYPING_LESSONS[lessonSectionIndex].lessons.length - 1
                    ? 'Finish'
                    : 'Continue'}
                </button>
              )}
            </div>
            <p className="lesson-description">
              {TYPING_LESSONS[lessonSectionIndex].description}
            </p>
            <div className="lesson-map" aria-label="Typing lesson sections">
              {TYPING_LESSONS.map((section, index) => (
                <button
                  type="button"
                  key={section.title}
                  className={`${index === lessonSectionIndex ? 'is-current' : ''} ${
                    index > highestUnlockedSection ? 'is-locked' : ''
                  }`}
                  disabled={index > highestUnlockedSection}
                  onClick={() => chooseLesson(index, 0)}
                  title={index > highestUnlockedSection ? 'Complete the previous sections to unlock' : section.title}
                >
                  <span>{index + 1}</span>
                  {section.title}
                </button>
              ))}
            </div>
          </section>
        )}

        {mode === 'quotes' && currentQuote && isFinished && (
          <div className="quote-meta">
            <span className="quote-source">
              Source: {currentQuote.source || ''}
            </span>

            <span className="quote-author">
              Author: {currentQuote.author|| ''}
            </span> 
          </div>
        )}    
    
        {isRunning && (
          <div className="test-timer">
            {mode === 'lessons' ? `Lesson in progress · ${time}s` : `Time: ${duration -time}s`}
          </div>
        )}
      
        <section className={`history-panel ${isRunning || mode === 'lessons' ? 'history-hidden' : ''}`}>
          <h2>Stats</h2>

          <div className="top-stats-row">
            <div className="current-results-card">
              <ResultsSummary
                isFinished={isFinished}
                isRunning={isRunning}
                time={time}
                wpm={wpm}
                accuracy={accuracy}
                />
            </div>
          

            <div className="history-stats">
             <div className="history-stat-card">
               <span className="history-stat-label">Best WPM</span>
               <strong className="history-stat-value">
                  {bestRun ? bestRun.wpm : '--'}                
                </strong>
              </div>       

             <div className="history-stat-card">
               <span className="history-stat-label">7-Day Avg</span>
                <strong className="history-stat-value">
                  {sevenDayAverage
                   ? `${sevenDayAverage.wpm} WPM / ${sevenDayAverage.accuracy}%`
                    : '--'}
                </strong>
              </div>
            </div>
          </div>
         

          { recentRuns.length === 0 ? (
              <p className="history-empty">No runs saved yet.</p>
          ) : (
            <ul className="history-list">
              {recentRuns.map((run) => (
                <li key={run.id} className="history-item">
                  <span className="history-mode">
                    {run.mode === 'quotes' ? 'Quote' : 'Word'}
                  </span>
                  <span>{run.duration}s</span>
                  <span>{run.wpm} WPM</span>
                  <span>{run.accuracy}%</span>
                  <span>{new Date(run.date).toLocaleDateString()}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      
        {isFinished && mode !== 'lessons' && (
          <>
            <button
              type="button"
              className="feedback-launcher"
              aria-expanded={feedbackOpen}
              aria-controls="feedback-panel"
              onClick={() => setFeedbackOpen((open) => !open)}
            >
              {feedbackOpen ? 'Close feedback' : 'Express Yourself'}
            </button>

            {feedbackOpen && (
              <section
                id="feedback-panel"
                className="feedback-panel"
                role="dialog"
                aria-label="Express Yourself feedback"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="feedback-panel-heading">
                  <h2>Express Yourself!</h2>
                  <button
                    type="button"
                    className="feedback-close"
                    aria-label="Close feedback"
                    onClick={() => setFeedbackOpen(false)}
                  >
                    ×
                  </button>
                </div>
                <p className="feedback-copy">
                  Be a contributor and help us grow. Share your thoughts or suggest a quote from someone who inspires you!
                </p>

                <form className="feedback-form" onSubmit={handleFeedbackSubmit}>
                  <label>
                    <span>Type</span>
                    <select
                      value={feedbackType}
                      onChange={(e) => setFeedbackType(e.target.value)}
                    >
                      <option value="general">General Feedback</option>
                      <option value="bug">Bug Report</option>
                      <option value="idea">Idea</option>
                    </select>
                  </label>

                  <label>
                    <span>Message</span>
                    <textarea
                      value={feedbackMessage}
                      onChange={(e) => setFeedbackMessage(e.target.value)}
                      placeholder="What could improve? Suggest a quote to add."
                      rows={3}
                    />
                  </label>

                  <button type="submit">Send Feedback</button>

                  {feedbackStatus === 'sending' && (
                    <p className="feedback-sending">Sending feedback</p>
                  )}

                  {feedbackStatus === 'success' && (
                    <p className="feedback-success">Thanks for sharing your feedback.</p>
                  )}

                  {feedbackStatus === 'error' && (
                    <p className="feedback-error">Please enter a message.</p>
                  )}

                  {feedbackStatus === 'submit-error' && (
                    <p className="feedback-error">Feedback was not sent. Please try again.</p>
                  )}
                </form>
              </section>
            )}
          </>
        )}
        
        <Analytics />
      </div>
    </div>
  )
}

export default App
