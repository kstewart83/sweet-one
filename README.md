# Birthday Celebration App

A real-time birthday celebration app featuring a TV slideshow display, guestbook, and interactive trivia game. Built with Bun, TypeScript, and SQLite.

## Features

### TV Display (`/tv`)
- **Rotating Backgrounds**: Full-screen slideshow of images/videos from the `backgrounds/` folder
- **Floating Photos**: Polaroid-style photos that fade in and out from the `photos/` folder
- **Message Overlay**: Displays guestbook messages in rotation
- **QR Code**: Guests can scan to access the guestbook
- **Background Music**: Plays MP3 files from the `music/` folder
- **Game Mode**: Automatically switches to trivia game display when players join

### Guestbook (`/`)
- Mobile-friendly form for guests to leave messages
- Messages appear on the TV display in real-time
- Links to slideshow view and trivia game

### Trivia Game (`/game`)
- Baby-themed multiple choice trivia questions
- Real-time multiplayer with live leaderboard
- 60-second timer per question with speed bonus points
- Questions stored in database and manageable via admin panel
- TV display shows questions, answer counts, and leaderboard

### Admin Panel (`/admin`)
- **Messages Tab**: View, edit, and delete guestbook messages
- **Questions Tab**: Add, edit, enable/disable, and delete trivia questions
- Protected by simple authentication

## Architecture

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Mobile    │     │     TV      │     │   Admin     │
│  (Guest)    │     │  Display    │     │   Panel     │
└──────┬──────┘     └──────┬──────┘     └──────┬──────┘
       │                   │                   │
       │    WebSocket/SSE  │    WebSocket/SSE  │   HTTP
       └───────────┬───────┴───────────────────┘
                   │
           ┌───────┴───────┐
           │  Bun Server   │
           │  (server.ts)  │
           └───────┬───────┘
                   │
       ┌───────────┼───────────┐
       │           │           │
  ┌────┴────┐ ┌────┴────┐ ┌────┴────┐
  │ SQLite  │ │  Game   │ │ Static  │
  │  (db)   │ │ Engine  │ │ Files   │
  └─────────┘ └─────────┘ └─────────┘
```

### Real-time Communication
- **SSE (Server-Sent Events)**: Used for TV display updates (messages, backgrounds, photos)
- **WebSocket**: Used for trivia game state synchronization between players and TV

### Database
SQLite database (`birthday.db`) with three tables:
- `messages`: Guestbook entries (name, message, timestamp)
- `players`: Game players (id, name, score)
- `questions`: Trivia questions (text, answer, active status)

## Directory Structure

```
sweet-one/
├── src/
│   ├── server.ts      # Main Bun server - routes, WebSocket, SSE
│   ├── db.ts          # SQLite database setup and queries
│   └── game.ts        # Trivia game engine and state management
├── public/
│   ├── index.html     # Guestbook page (mobile)
│   ├── tv.html        # TV display page
│   ├── game.html      # Trivia game page (mobile)
│   ├── admin.html     # Admin panel
│   ├── css/
│   │   └── styles.css # All styles
│   └── js/
│       ├── guestbook.js  # Guestbook form logic
│       ├── tv.js         # TV display controller
│       └── game.js       # Trivia game client
├── backgrounds/       # Background images/videos for TV slideshow
├── photos/            # Floating photos for TV display
├── music/             # Background music MP3 files
├── birthday.db        # SQLite database (created on first run)
└── CLAUDE.md          # AI assistant instructions
```

## Getting Started

### Prerequisites
- [Bun](https://bun.sh) v1.0 or later

### Installation

```bash
# Clone the repository
git clone https://github.com/kstewart83/sweet-one.git
cd sweet-one

# Install dependencies
bun install
```

### Add Media Files

Add your media to the appropriate folders:
- `backgrounds/` - Images (.jpg, .png, .gif) or videos (.mp4, .webm) for the slideshow
- `photos/` - Images for floating photo display
- `music/` - MP3 files for background music

### Run the Server

```bash
bun run src/server.ts
```

The server starts on port 10000:
- Local: http://localhost:10000
- TV Display: http://localhost:10000/tv
- Trivia Game: http://localhost:10000/game
- Admin Panel: http://localhost:10000/admin

## API Endpoints

### Messages
- `GET /api/messages` - List all messages
- `POST /api/messages` - Create message `{name, message}`
- `PUT /api/messages/:id` - Update message
- `DELETE /api/messages/:id` - Delete message

### Questions
- `GET /api/questions` - List all questions
- `POST /api/questions` - Create question `{text, answer}`
- `PUT /api/questions/:id` - Update question `{text, answer, active}`
- `DELETE /api/questions/:id` - Delete question

### Media
- `GET /api/backgrounds` - List background files
- `GET /api/photos` - List photo files
- `GET /api/music` - List music files
- `GET /api/qrcode` - Get QR code data URL

### Real-time
- `GET /sse` - Server-Sent Events stream for TV updates
- `WebSocket /ws?type=tv` - TV display connection
- `WebSocket /ws?type=game` - Game player connection

## Game Flow

1. Players join at `/game` and enter their name
2. Players appear in the lobby (visible on TV)
3. Any player can start the game
4. 5 rounds of multiple choice questions (60 seconds each)
5. Points: 1000 for correct answer + 500 speed bonus (first 30 seconds)
6. Final standings shown, then "Play Again" returns to lobby

## Configuration

Edit `src/server.ts` to change:
- `PORT` - Server port (default: 10000)
- `PUBLIC_URL` - Public URL for QR code

Edit `src/game.ts` to change:
- `totalRounds` - Number of questions per game (default: 5)
- Timer duration in `setPhaseTimer()` calls

## License

MIT
