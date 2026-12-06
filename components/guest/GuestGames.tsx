"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Brain, Check, CircleHelp, Gamepad2, Lightbulb, RotateCcw, Sparkles, Timer, Trophy, X } from "lucide-react";

type Dish = { id: string; name: string };
type GameId = "memory" | "quiz" | "tap" | "discover" | "scramble";

const quiz = [
  { question: "Which herb is commonly used to make pesto?", choices: ["Basil", "Mint", "Coriander"], answer: 0, fact: "Classic pesto is made with fresh basil." },
  { question: "Which ingredient makes bread rise?", choices: ["Yeast", "Cocoa", "Vinegar"], answer: 0, fact: "Yeast releases carbon dioxide as dough rises." },
  { question: "Which one is a citrus fruit?", choices: ["Mango", "Orange", "Banana"], answer: 1, fact: "Oranges are citrus fruits, rich in vitamin C." },
];

const faces = ["🍕", "🍔", "🍜", "🍰", "🥗", "🍟"];

export default function GuestGames({ dishes }: { dishes: Dish[] }) {
  const [active, setActive] = useState<GameId>("memory");
  const [flipped, setFlipped] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [quizChoice, setQuizChoice] = useState<number | null>(null);
  const [tapActive, setTapActive] = useState(false);
  const [tapTime, setTapTime] = useState(10);
  const [tapScore, setTapScore] = useState(0);
  const [dishIndex, setDishIndex] = useState(0);
  const [scrambleIndex, setScrambleIndex] = useState(0);
  const [scrambleGuess, setScrambleGuess] = useState("");
  const [scrambleSolved, setScrambleSolved] = useState(false);
  const [scrambleScore, setScrambleScore] = useState(0);

  const cards = useMemo(() => [...faces, ...faces].map((face, index) => ({ face, index })), []);
  const currentDish = dishes.length ? dishes[dishIndex % dishes.length] : null;
  const scrambleDish = dishes.length ? dishes[scrambleIndex % dishes.length] : null;
  const scrambledName = useMemo(() => {
    const letters = (scrambleDish?.name ?? "TAPMENU").replace(/\s+/g, "").split("");
    if (letters.length < 2) return letters.join("");
    let seed = (scrambleIndex + 1) * 97 + letters.length * 13;
    for (let i = letters.length - 1; i > 0; i--) {
      seed = (seed * 9301 + 49297) % 233280;
      const j = Math.floor((seed / 233280) * (i + 1));
      [letters[i], letters[j]] = [letters[j], letters[i]];
    }
    if (letters.join("").toLowerCase() === (scrambleDish?.name ?? "").replace(/\s+/g, "").toLowerCase()) letters.reverse();
    return letters.join(" ");
  }, [scrambleDish, scrambleIndex]);
  const checkScramble = () => {
    if (!scrambleDish) return;
    const answer = scrambleDish.name.replace(/[^a-z0-9]/gi, "").toLowerCase();
    const guess = scrambleGuess.replace(/[^a-z0-9]/gi, "").toLowerCase();
    if (guess && guess === answer) { setScrambleSolved(true); setScrambleScore(score => score + 1); }
  };
  const nextScramble = () => {
    setScrambleIndex(index => (index + 1) % Math.max(1, dishes.length));
    setScrambleGuess("");
    setScrambleSolved(false);
  };

  useEffect(() => {
    if (flipped.length !== 2) return;
    const [a, b] = flipped;
    const timer = window.setTimeout(() => {
      if (cards[a]?.face === cards[b]?.face) setMatched((old) => [...old, a, b]);
      setFlipped([]);
    }, cards[a]?.face === cards[b]?.face ? 420 : 850);
    return () => window.clearTimeout(timer);
  }, [flipped, cards]);

  useEffect(() => {
    if (!tapActive) return;
    if (tapTime <= 0) {
      setTapActive(false);
      return;
    }
    const timer = window.setTimeout(() => setTapTime((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [tapActive, tapTime]);

  function resetMemory() {
    setFlipped([]);
    setMatched([]);
  }

  function chooseCard(index: number) {
    if (flipped.length === 2 || flipped.includes(index) || matched.includes(index)) return;
    setFlipped((old) => [...old, index]);
  }

  function startTap() {
    setTapScore(0);
    setTapTime(10);
    setTapActive(true);
  }

  return (
    <section className="guest-games" aria-labelledby="guest-games-title">
      <div className="guest-games-heading">
        <div>
          <span className="guest-kicker">PLAY WHILE YOU WAIT</span>
          <h2 id="guest-games-title">A little fun on the side</h2>
          <p>Quick, food-themed games. Your order keeps moving in the background.</p>
        </div>
        <span className="guest-games-mark"><Gamepad2 size={22} /></span>
      </div>

      <div className="guest-game-tabs" role="tablist" aria-label="Choose a mini game">
        <button type="button" role="tab" aria-selected={active === "memory"} className={active === "memory" ? "active" : ""} onClick={() => setActive("memory")}><Brain size={15} /> Memory</button>
        <button type="button" role="tab" aria-selected={active === "quiz"} className={active === "quiz" ? "active" : ""} onClick={() => setActive("quiz")}><CircleHelp size={15} /> Food quiz</button>
        <button type="button" role="tab" aria-selected={active === "tap"} className={active === "tap" ? "active" : ""} onClick={() => setActive("tap")}><Timer size={15} /> Quick tap</button>
        <button type="button" role="tab" aria-selected={active === "discover"} className={active === "discover" ? "active" : ""} onClick={() => setActive("discover")}><Lightbulb size={15} /> Discover</button>
        <button type="button" role="tab" aria-selected={active === "scramble"} className={active === "scramble" ? "active" : ""} onClick={() => setActive("scramble")}><Sparkles size={15} /> Dish scramble</button>
      </div>

      <div className="guest-game-stage">
        {active === "memory" && (
          <div className="guest-memory-game">
            <div className="guest-game-copy"><strong>Find all 6 matching pairs</strong><small>{matched.length / 2} of 6 pairs found</small></div>
            <div className="guest-memory-grid">
              {cards.map(({ face, index }) => {
                const shown = flipped.includes(index) || matched.includes(index);
                return <button type="button" key={index} className={`guest-memory-card ${shown ? "revealed" : ""} ${matched.includes(index) ? "matched" : ""}`} aria-label={shown ? face : "Reveal food card"} disabled={matched.includes(index)} onClick={() => chooseCard(index)}>{shown ? face : "?"}</button>;
              })}
            </div>
            {matched.length === 12 ? <div className="guest-game-success"><Trophy size={16} /> Great memory! You matched every pair. <button type="button" onClick={resetMemory}>Play again</button></div> : <button type="button" className="guest-game-reset" onClick={resetMemory}><RotateCcw size={14} /> Restart game</button>}
          </div>
        )}

        {active === "quiz" && (
          <div className="guest-quiz-game">
            {quizIndex >= quiz.length ? (
              <div className="guest-game-finish"><Trophy size={25} /><strong>Quiz complete</strong><span>You scored {quizScore} out of {quiz.length}.</span><button type="button" onClick={() => { setQuizIndex(0); setQuizScore(0); setQuizChoice(null); }}>Play again</button></div>
            ) : (
              <>
                <div className="guest-game-copy"><strong>Question {quizIndex + 1} of {quiz.length}</strong><small>One quick food fact</small></div>
                <h3>{quiz[quizIndex].question}</h3>
                <div className="guest-quiz-options">{quiz[quizIndex].choices.map((choice, index) => <button type="button" key={choice} disabled={quizChoice !== null} className={quizChoice === index ? (index === quiz[quizIndex].answer ? "correct" : "wrong") : ""} onClick={() => { setQuizChoice(index); if (index === quiz[quizIndex].answer) setQuizScore((score) => score + 1); }}><span>{choice}</span>{quizChoice === index && (index === quiz[quizIndex].answer ? <Check size={16} /> : <X size={16} />)}</button>)}</div>
                {quizChoice !== null && <div className="guest-quiz-feedback"><span>{quiz[quizIndex].fact}</span><button type="button" onClick={() => { setQuizIndex((index) => index + 1); setQuizChoice(null); }}>Next <ArrowRight size={14} /></button></div>}
              </>
            )}
          </div>
        )}

        {active === "tap" && (
          <div className="guest-tap-game">
            <div className="guest-game-copy"><strong>Tap as many times as you can</strong><small>10-second round · no rush</small></div>
            <div className="guest-tap-stats"><span><Timer size={15} /> {tapTime}s left</span><strong><Sparkles size={15} /> {tapScore} taps</strong></div>
            <button type="button" className={`guest-tap-target ${tapActive ? "running" : ""}`} disabled={!tapActive} onClick={() => setTapScore((score) => score + 1)}>{tapActive ? "TAP!" : tapTime === 0 ? "ROUND COMPLETE" : "READY?"}</button>
            {!tapActive && <button type="button" className="guest-game-reset" onClick={startTap}><RotateCcw size={14} /> {tapTime === 0 ? "Play again" : "Start 10-second round"}</button>}
          </div>
        )}

        {active === "discover" && (
          <div className="guest-discover-game">
            <span className="guest-discover-emoji">🍽️</span>
            <div><span className="guest-kicker">A DISH TO EXPLORE</span><h3>{currentDish?.name ?? "Explore the menu"}</h3><p>{currentDish ? "Curious? Find it in the menu and see its ingredients and customizations." : "Browse the menu to discover today's favourites."}</p></div>
            <button type="button" disabled={dishes.length < 2} onClick={() => setDishIndex((index) => (index + 1) % dishes.length)}>Show another <ArrowRight size={14} /></button>
          </div>
        )}

        {active === "scramble" && (
          <div className="guest-scramble-game">
            <div className="guest-game-copy"><strong>Unscramble a dish from this menu</strong><small>{scrambleScore} solved this visit</small></div>
            {scrambleDish ? <>
              <div className="guest-scramble-letters" aria-label={`Scrambled letters: ${scrambledName}`}>{scrambledName}</div>
              <label className="guest-scramble-input">Your answer<input value={scrambleGuess} onChange={event => setScrambleGuess(event.target.value)} onKeyDown={event => { if (event.key === "Enter") checkScramble(); }} placeholder="Type the dish name" disabled={scrambleSolved}/></label>
              {scrambleSolved ? <p className="guest-game-success"><Check size={16}/> Correct! It&apos;s {scrambleDish.name}. <button type="button" onClick={nextScramble}>Next dish</button></p> : <button type="button" className="guest-game-reset" onClick={checkScramble} disabled={!scrambleGuess.trim()}>Check answer</button>}
            </> : <p className="guest-game-copy">Add dishes to your menu to play this game.</p>}
          </div>
        )}
      </div>
      <p className="guest-games-footnote">Just for fun · No purchase or payment needed · You can return to your menu anytime</p>
    </section>
  );
}
