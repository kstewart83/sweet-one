import { updatePlayerScore, getPlayer, getActiveQuestions, seedDefaultQuestions } from "./db";

export interface Question {
  text: string;
  answer: number; // percentage 0-100
}

// Default questions for seeding the database
const defaultQuestions: Question[] = [
  // Original questions
  { text: "What % of babies are born with blue eyes?", answer: 79 },
  { text: "What % of parents sing to their baby daily?", answer: 67 },
  { text: "What % of babies say 'dada' before 'mama'?", answer: 52 },
  { text: "What % of babies sleep through the night by 6 months?", answer: 38 },
  { text: "What % of first-time parents take 100+ photos in the first month?", answer: 73 },
  { text: "What % of babies are born on their due date?", answer: 4 },
  { text: "What % of parents co-sleep with their baby at some point?", answer: 61 },
  { text: "What % of babies are named after a family member?", answer: 45 },
  { text: "What % of new parents feel confident changing diapers on day one?", answer: 34 },
  { text: "What % of babies recognize their name by 6 months?", answer: 50 },

  // New questions from research
  { text: "What % of babies are born with a birthmark?", answer: 80 },
  { text: "What % of a newborn's body weight is water?", answer: 75 },
  { text: "What % of babies are breastfed at birth?", answer: 83 },
  { text: "What % of babies are still breastfed at 6 months?", answer: 56 },
  { text: "What % of 1-year-olds sleep 6+ hours through the night?", answer: 72 },
  { text: "What % of babies speak their first word by 10 months?", answer: 75 },
  { text: "What % of a newborn's total weight is their head?", answer: 25 },
  { text: "What % of new parents lose 3+ hours of sleep per night?", answer: 70 },
  { text: "What % of 6-month-olds wake up more than twice per night?", answer: 21 },
  { text: "What % of babies are exclusively breastfed at 6 months?", answer: 25 },
  { text: "What % of babies smile socially by 3 months?", answer: 90 },
  { text: "What % of a newborn's body weight is their brain?", answer: 10 },
  { text: "What % of babies can laugh by 6 months?", answer: 95 },
  { text: "What % of babies are born premature (before 37 weeks)?", answer: 10 },
  { text: "What % of newborns lose weight in their first week?", answer: 95 },
];

// Seed questions on module load
seedDefaultQuestions(defaultQuestions);

export type GamePhase = "lobby" | "question" | "reveal" | "finished";

export interface PlayerState {
  id: string;
  name: string;
  score: number;
  answer?: number;      // Selected option index (0-3)
  answerTime?: number;  // When they answered (for speed bonus)
  isCorrect?: boolean;  // Set during reveal
}

export interface QuestionWithOptions {
  text: string;
  answer: number;
  options: number[];       // 4 percentage options
  correctIndex: number;    // Index of the correct answer in options array
}

export interface GameState {
  phase: GamePhase;
  currentRound: number;
  totalRounds: number;
  currentQuestion: QuestionWithOptions | null;
  players: Map<string, PlayerState>;
  phaseEndTime: number | null;
  phaseStartTime: number | null;
  usedQuestionIndices: number[];
}

// Generate 4 options spread around the correct answer
function generateOptions(correctAnswer: number): { options: number[]; correctIndex: number } {
  const options: number[] = [];

  // Add the correct answer
  options.push(correctAnswer);

  // Generate 3 wrong answers spread around the correct one
  const spreads = [
    [-15, -7, 8],
    [-12, 6, 14],
    [-20, -8, 12],
    [-10, 7, 18],
    [-18, -5, 10],
  ];

  const spread = spreads[Math.floor(Math.random() * spreads.length)]!;

  for (const delta of spread) {
    let wrongAnswer = correctAnswer + delta;
    // Clamp to 0-100 range
    wrongAnswer = Math.max(0, Math.min(100, wrongAnswer));
    // Avoid duplicates
    if (!options.includes(wrongAnswer)) {
      options.push(wrongAnswer);
    } else {
      // Find a unique value nearby
      for (let i = 1; i <= 5; i++) {
        const alt1 = Math.max(0, Math.min(100, wrongAnswer + i));
        const alt2 = Math.max(0, Math.min(100, wrongAnswer - i));
        if (!options.includes(alt1)) {
          options.push(alt1);
          break;
        } else if (!options.includes(alt2)) {
          options.push(alt2);
          break;
        }
      }
    }
  }

  // Ensure we have exactly 4 options
  while (options.length < 4) {
    const randomVal = Math.floor(Math.random() * 101);
    if (!options.includes(randomVal)) {
      options.push(randomVal);
    }
  }

  // Shuffle the options
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = options[i]!;
    options[i] = options[j]!;
    options[j] = temp;
  }

  // Find the correct index after shuffling
  const correctIndex = options.indexOf(correctAnswer);

  return { options, correctIndex };
}

export class TriviaGame {
  private state: GameState;
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private onStateChange: (state: GameState) => void;
  private questions: Question[] = [];

  constructor(onStateChange: (state: GameState) => void) {
    this.onStateChange = onStateChange;
    this.state = this.createInitialState();
    this.loadQuestions();
  }

  // Load questions from database
  loadQuestions(): void {
    const dbQuestions = getActiveQuestions();
    this.questions = dbQuestions.map(q => ({ text: q.text, answer: q.answer }));
  }

  private createInitialState(): GameState {
    return {
      phase: "lobby",
      currentRound: 0,
      totalRounds: 5,
      currentQuestion: null,
      players: new Map(),
      phaseEndTime: null,
      phaseStartTime: null,
      usedQuestionIndices: [],
    };
  }

  getState(): GameState {
    return this.state;
  }

  addPlayer(id: string, name: string): void {
    if (this.state.phase !== "lobby") return;

    this.state.players.set(id, {
      id,
      name,
      score: 0,
    });
    this.broadcastState();
  }

  removePlayer(id: string): void {
    this.state.players.delete(id);
    this.broadcastState();
  }

  startGame(): void {
    if (this.state.phase !== "lobby") return;
    if (this.state.players.size < 1) return;

    this.state.currentRound = 1;
    this.state.usedQuestionIndices = [];
    this.startQuestionPhase();
  }

  private startQuestionPhase(): void {
    // Reload questions from DB to pick up any changes
    this.loadQuestions();

    // Pick a random unused question
    const availableIndices = this.questions
      .map((_, i) => i)
      .filter((i) => !this.state.usedQuestionIndices.includes(i));

    if (availableIndices.length === 0) {
      // All questions used, reset
      this.state.usedQuestionIndices = [];
      availableIndices.push(...this.questions.map((_, i) => i));
    }

    const questionIndex = availableIndices[Math.floor(Math.random() * availableIndices.length)]!;
    this.state.usedQuestionIndices.push(questionIndex);

    const baseQuestion = this.questions[questionIndex]!;
    const { options, correctIndex } = generateOptions(baseQuestion.answer);

    this.state.currentQuestion = {
      text: baseQuestion.text,
      answer: baseQuestion.answer,
      options,
      correctIndex,
    };

    // Clear player answers from previous round
    for (const player of this.state.players.values()) {
      player.answer = undefined;
      player.answerTime = undefined;
      player.isCorrect = undefined;
    }

    this.state.phase = "question";
    this.state.phaseStartTime = Date.now();
    this.setPhaseTimer(60000, () => this.startRevealPhase());
    this.broadcastState();
  }

  submitAnswer(playerId: string, answerIndex: number): void {
    if (this.state.phase !== "question") return;
    if (answerIndex < 0 || answerIndex > 3) return;

    const player = this.state.players.get(playerId);
    if (!player) return;

    // Don't allow changing answer
    if (player.answer !== undefined) return;

    player.answer = answerIndex;
    player.answerTime = Date.now();

    // Check if all players have answered
    const allAnswered = Array.from(this.state.players.values()).every(
      (p) => p.answer !== undefined
    );

    if (allAnswered) {
      this.clearPhaseTimer();
      this.startRevealPhase();
    } else {
      this.broadcastState();
    }
  }

  private startRevealPhase(): void {
    this.state.phase = "reveal";
    this.calculateScores();
    this.setPhaseTimer(5000, () => this.nextRoundOrEnd());
    this.broadcastState();
  }

  private calculateScores(): void {
    if (!this.state.currentQuestion) return;

    const correctIndex = this.state.currentQuestion.correctIndex;
    const phaseStart = this.state.phaseStartTime || Date.now();
    const phaseDuration = 60000; // 60 seconds
    const halfTime = phaseStart + phaseDuration / 2;

    for (const player of this.state.players.values()) {
      if (player.answer === correctIndex) {
        player.isCorrect = true;
        // Base points for correct answer
        let points = 1000;

        // Speed bonus: +500 if answered in first half of time
        if (player.answerTime && player.answerTime <= halfTime) {
          points += 500;
        }

        player.score += points;
      } else {
        player.isCorrect = false;
      }

      // Update DB
      updatePlayerScore(player.id, player.score);
    }
  }

  private nextRoundOrEnd(): void {
    if (this.state.currentRound >= this.state.totalRounds) {
      this.state.phase = "finished";
      this.broadcastState();
    } else {
      this.state.currentRound++;
      this.startQuestionPhase();
    }
  }

  resetGame(): void {
    this.clearPhaseTimer();

    // Reset scores but keep players
    for (const player of this.state.players.values()) {
      player.score = 0;
      player.answer = undefined;
      player.answerTime = undefined;
      player.isCorrect = undefined;
    }

    this.state.phase = "lobby";
    this.state.currentRound = 0;
    this.state.currentQuestion = null;
    this.state.phaseEndTime = null;
    this.state.phaseStartTime = null;
    this.state.usedQuestionIndices = [];

    this.broadcastState();
  }

  private setPhaseTimer(duration: number, callback: () => void): void {
    this.clearPhaseTimer();
    this.state.phaseEndTime = Date.now() + duration;
    this.phaseTimer = setTimeout(callback, duration);
  }

  private clearPhaseTimer(): void {
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
    this.state.phaseEndTime = null;
  }

  private broadcastState(): void {
    this.onStateChange(this.state);
  }

  // Serialize state for sending over WebSocket
  serializeState(): object {
    const isRevealOrFinished = this.state.phase === "reveal" || this.state.phase === "finished";

    return {
      phase: this.state.phase,
      currentRound: this.state.currentRound,
      totalRounds: this.state.totalRounds,
      currentQuestion: this.state.currentQuestion
        ? {
            text: this.state.currentQuestion.text,
            options: this.state.currentQuestion.options,
            // Only reveal correct answer during reveal phase
            answer: isRevealOrFinished ? this.state.currentQuestion.answer : undefined,
            correctIndex: isRevealOrFinished ? this.state.currentQuestion.correctIndex : undefined,
          }
        : null,
      phaseEndTime: this.state.phaseEndTime,
      players: Array.from(this.state.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        score: p.score,
        hasAnswered: p.answer !== undefined,
        // Only reveal answer and correctness during reveal phase
        answer: isRevealOrFinished ? p.answer : undefined,
        isCorrect: isRevealOrFinished ? p.isCorrect : undefined,
      })),
    };
  }
}
