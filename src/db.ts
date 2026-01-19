import { Database } from "bun:sqlite";

const db = new Database("birthday.db");

// Initialize tables
db.run(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    score INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

db.run(`
  CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    answer INTEGER NOT NULL,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`);

export interface Message {
  id: number;
  name: string;
  message: string;
  created_at: string;
}

export interface Player {
  id: string;
  name: string;
  score: number;
}

export interface Question {
  id: number;
  text: string;
  answer: number;
  active: number;
  created_at: string;
}

// Message functions
export function addMessage(name: string, message: string): Message {
  const stmt = db.prepare(
    "INSERT INTO messages (name, message) VALUES (?, ?) RETURNING *"
  );
  return stmt.get(name, message) as Message;
}

export function getMessages(): Message[] {
  const stmt = db.prepare("SELECT * FROM messages ORDER BY created_at DESC");
  return stmt.all() as Message[];
}

export function getRecentMessages(limit: number = 10): Message[] {
  const stmt = db.prepare(
    "SELECT * FROM messages ORDER BY created_at DESC LIMIT ?"
  );
  return stmt.all(limit) as Message[];
}

export function updateMessage(id: number, name: string, message: string): Message | null {
  const stmt = db.prepare(
    "UPDATE messages SET name = ?, message = ? WHERE id = ? RETURNING *"
  );
  return stmt.get(name, message, id) as Message | null;
}

export function deleteMessage(id: number): boolean {
  const stmt = db.prepare("DELETE FROM messages WHERE id = ?");
  const result = stmt.run(id);
  return result.changes > 0;
}

// Player functions
export function addPlayer(id: string, name: string): Player {
  const stmt = db.prepare(
    "INSERT OR REPLACE INTO players (id, name, score) VALUES (?, ?, 0) RETURNING *"
  );
  return stmt.get(id, name) as Player;
}

export function updatePlayerScore(id: string, score: number): void {
  const stmt = db.prepare("UPDATE players SET score = ? WHERE id = ?");
  stmt.run(score, id);
}

export function getPlayers(): Player[] {
  const stmt = db.prepare("SELECT * FROM players ORDER BY score DESC");
  return stmt.all() as Player[];
}

export function getPlayer(id: string): Player | null {
  const stmt = db.prepare("SELECT * FROM players WHERE id = ?");
  return stmt.get(id) as Player | null;
}

export function resetPlayerScores(): void {
  db.run("UPDATE players SET score = 0");
}

export function clearPlayers(): void {
  db.run("DELETE FROM players");
}

// Question functions
export function addQuestion(text: string, answer: number): Question {
  const stmt = db.prepare(
    "INSERT INTO questions (text, answer) VALUES (?, ?) RETURNING *"
  );
  return stmt.get(text, answer) as Question;
}

export function getQuestions(): Question[] {
  const stmt = db.prepare("SELECT * FROM questions ORDER BY created_at DESC");
  return stmt.all() as Question[];
}

export function getActiveQuestions(): Question[] {
  const stmt = db.prepare("SELECT * FROM questions WHERE active = 1 ORDER BY created_at DESC");
  return stmt.all() as Question[];
}

export function getQuestion(id: number): Question | null {
  const stmt = db.prepare("SELECT * FROM questions WHERE id = ?");
  return stmt.get(id) as Question | null;
}

export function updateQuestion(id: number, text: string, answer: number, active: number): Question | null {
  const stmt = db.prepare(
    "UPDATE questions SET text = ?, answer = ?, active = ? WHERE id = ? RETURNING *"
  );
  return stmt.get(text, answer, active, id) as Question | null;
}

export function deleteQuestion(id: number): boolean {
  const stmt = db.prepare("DELETE FROM questions WHERE id = ?");
  const result = stmt.run(id);
  return result.changes > 0;
}

export function getQuestionCount(): number {
  const stmt = db.prepare("SELECT COUNT(*) as count FROM questions WHERE active = 1");
  const result = stmt.get() as { count: number };
  return result.count;
}

// Seed default questions if none exist
export function seedDefaultQuestions(defaultQuestions: { text: string; answer: number }[]): void {
  const count = getQuestionCount();
  if (count === 0) {
    const stmt = db.prepare("INSERT INTO questions (text, answer) VALUES (?, ?)");
    for (const q of defaultQuestions) {
      stmt.run(q.text, q.answer);
    }
  }
}

export default db;
