// Game Client Controller
class GameClient {
  constructor() {
    this.ws = null;
    this.playerId = null;
    this.playerName = null;
    this.gameState = null;
    this.timerInterval = null;
    this.hasAnswered = false;

    this.init();
  }

  init() {
    // Check for stored name from guestbook
    const storedName = localStorage.getItem('guestName');
    if (storedName) {
      document.getElementById('player-name').value = storedName;
    }

    this.setupEventListeners();
  }

  setupEventListeners() {
    // Join button
    document.getElementById('join-btn').addEventListener('click', () => {
      this.joinGame();
    });

    // Enter key in name input
    document.getElementById('player-name').addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        this.joinGame();
      }
    });

    // Start button
    document.getElementById('start-btn').addEventListener('click', () => {
      this.sendMessage({ type: 'startGame' });
    });

    // Choice buttons
    document.querySelectorAll('.btn-choice').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.hasAnswered) return;

        const index = parseInt(btn.dataset.index);
        this.sendMessage({ type: 'answer', index });
        this.hasAnswered = true;

        // Visual feedback
        document.querySelectorAll('.btn-choice').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
      });
    });

    // Play again button
    document.getElementById('play-again-btn').addEventListener('click', () => {
      this.sendMessage({ type: 'resetGame' });
    });
  }

  joinGame() {
    const nameInput = document.getElementById('player-name');
    const name = nameInput.value.trim();

    if (!name) {
      nameInput.focus();
      return;
    }

    this.playerName = name;
    localStorage.setItem('guestName', name);

    this.connectWebSocket();
  }

  connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.ws = new WebSocket(`${protocol}//${window.location.host}/ws?type=game`);

    this.ws.onopen = () => {
      // Send join message
      this.sendMessage({
        type: 'join',
        name: this.playerName,
        playerId: this.playerId, // Will be null on first join
      });
    };

    this.ws.onmessage = (event) => {
      const data = JSON.parse(event.data);

      if (data.type === 'joined') {
        this.playerId = data.playerId;
        localStorage.setItem('playerId', this.playerId);
      }

      if (data.type === 'gameState') {
        this.handleGameState(data.state);
      }
    };

    this.ws.onclose = () => {
      // Reconnect after 2 seconds
      setTimeout(() => {
        if (this.playerName) {
          this.connectWebSocket();
        }
      }, 2000);
    };
  }

  sendMessage(message) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  handleGameState(state) {
    this.gameState = state;

    // Update round info
    if (state.phase !== 'lobby' && state.phase !== 'finished') {
      document.getElementById('round-info').textContent =
        `Round ${state.currentRound} of ${state.totalRounds}`;
    } else {
      document.getElementById('round-info').textContent = '';
    }

    // Find current player
    const me = state.players.find((p) => p.id === this.playerId);

    // Hide all views
    this.hideAllViews();

    // Show appropriate view based on phase
    switch (state.phase) {
      case 'lobby':
        this.showLobby(state);
        break;

      case 'question':
        if (me?.hasAnswered) {
          this.showWaitingAnswerView(state);
        } else {
          this.showAnswerView(state);
        }
        break;

      case 'reveal':
        this.showRevealView(state, me);
        break;

      case 'finished':
        this.showFinishedView(state);
        break;
    }

    // Update leaderboard
    this.updateLeaderboard(state);
  }

  hideAllViews() {
    const views = [
      'join-view',
      'lobby-view',
      'answer-view',
      'waiting-answer-view',
      'reveal-view',
      'finished-view',
    ];
    views.forEach((id) => document.getElementById(id).classList.add('hidden'));
  }

  showLobby(state) {
    document.getElementById('lobby-view').classList.remove('hidden');
    document.getElementById('leaderboard-card').classList.add('hidden');

    const playersList = document.getElementById('lobby-players');
    playersList.innerHTML = state.players
      .map((p) => `
        <div class="player-row">
          <span class="player-name">${p.name}</span>
          ${p.id === this.playerId ? '<span class="player-status">(You)</span>' : ''}
        </div>
      `)
      .join('');

    // Reset answer state for new game
    this.hasAnswered = false;
  }

  showAnswerView(state) {
    document.getElementById('answer-view').classList.remove('hidden');
    document.getElementById('leaderboard-card').classList.remove('hidden');

    document.getElementById('answer-question').textContent = state.currentQuestion?.text || '';

    // Reset answer state for new question
    this.hasAnswered = false;

    // Update choice buttons with options
    const buttons = document.querySelectorAll('.btn-choice');
    const options = state.currentQuestion?.options || [];

    buttons.forEach((btn, i) => {
      btn.textContent = options[i] !== undefined ? `${options[i]}%` : '';
      btn.classList.remove('selected', 'correct', 'incorrect');
    });

    this.startTimer('answer-timer', state.phaseEndTime);
  }

  showWaitingAnswerView(state) {
    document.getElementById('waiting-answer-view').classList.remove('hidden');
    document.getElementById('leaderboard-card').classList.remove('hidden');

    document.getElementById('waiting-answer-question').textContent = state.currentQuestion?.text || '';

    this.startTimer('waiting-answer-timer', state.phaseEndTime);
  }

  showRevealView(state, me) {
    document.getElementById('reveal-view').classList.remove('hidden');
    document.getElementById('leaderboard-card').classList.remove('hidden');

    const answer = state.currentQuestion?.answer || 0;
    document.getElementById('reveal-question').textContent = state.currentQuestion?.text || '';
    document.getElementById('reveal-answer').textContent = answer;

    // Show result for current player
    const resultEl = document.getElementById('reveal-result');
    if (me) {
      if (me.isCorrect) {
        resultEl.innerHTML = '<span class="correct-text">Correct!</span>';
      } else if (me.hasAnswered) {
        resultEl.innerHTML = '<span class="incorrect-text">Oops! Better luck next time</span>';
      } else {
        resultEl.innerHTML = '<span class="no-answer-text">No answer</span>';
      }
    }

    // Reset answer state for next round
    this.hasAnswered = false;

    this.clearTimer();
  }

  showFinishedView(state) {
    document.getElementById('finished-view').classList.remove('hidden');
    document.getElementById('leaderboard-card').classList.add('hidden'); // Hide sidebar leaderboard, show inline results

    const sorted = [...state.players].sort((a, b) => b.score - a.score);
    const resultsEl = document.getElementById('final-results');
    const winner = sorted[0];
    const me = state.players.find((p) => p.id === this.playerId);
    const myRank = sorted.findIndex((p) => p.id === this.playerId) + 1;

    // Show winner prominently
    let winnerHtml = '';
    if (winner) {
      const isMe = winner.id === this.playerId;
      winnerHtml = `
        <div style="margin-bottom: 24px;">
          <div style="font-size: 48px;">👑</div>
          <div style="font-size: 24px; color: var(--accent); font-weight: bold;">${winner.name}${isMe ? ' (You!)' : ''}</div>
          <div style="font-size: 18px; color: var(--success);">${winner.score} points</div>
        </div>
      `;
    }

    // Show your result if not winner
    let yourResultHtml = '';
    if (me && myRank > 1) {
      yourResultHtml = `
        <div style="margin-bottom: 20px; padding: 12px; background: var(--bg-dark); border-radius: 8px;">
          <div style="color: var(--text-muted); font-size: 12px;">Your Result</div>
          <div style="font-size: 20px; font-weight: bold;">${myRank}${myRank === 2 ? 'nd' : myRank === 3 ? 'rd' : 'th'} Place - ${me.score} points</div>
        </div>
      `;
    }

    // Show all standings
    const standingsHtml = sorted
      .map((p, i) => {
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
        const isMe = p.id === this.playerId;
        const rowStyle = isMe ? 'border: 2px solid var(--primary);' : '';
        return `
          <div class="player-row" style="margin-bottom: 8px; ${rowStyle}">
            <span>${medal} ${p.name}${isMe ? ' (You)' : ''}</span>
            <span style="color: var(--accent); font-weight: bold;">${p.score}</span>
          </div>
        `;
      })
      .join('');

    resultsEl.innerHTML = winnerHtml + yourResultHtml + '<div style="margin-top: 16px;"><strong>Final Standings</strong></div>' + standingsHtml;

    this.clearTimer();
  }

  updateLeaderboard(state) {
    if (state.phase === 'lobby') return;

    const list = document.getElementById('leaderboard-list');
    const sorted = [...state.players].sort((a, b) => b.score - a.score);

    // Count how many have answered
    const answeredCount = state.players.filter((p) => p.hasAnswered).length;
    const totalCount = state.players.length;

    list.innerHTML = sorted
      .map((p) => {
        const isMe = p.id === this.playerId;
        const status = p.hasAnswered ? 'Answered' : '';

        return `
          <div class="player-row">
            <span class="player-name">
              ${p.name}
              ${isMe ? '(You)' : ''}
              ${status ? `<span class="player-status">${status}</span>` : ''}
            </span>
            <span class="player-score">${p.score}</span>
          </div>
        `;
      })
      .join('');

    // Add answer count if in question phase
    if (state.phase === 'question') {
      list.innerHTML = `<div class="answer-count">${answeredCount}/${totalCount} answered</div>` + list.innerHTML;
    }
  }

  startTimer(elementId, endTime) {
    this.clearTimer();

    if (!endTime) return;

    const timerEl = document.getElementById(elementId);

    const updateTimer = () => {
      const remaining = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
      timerEl.textContent = remaining;
      timerEl.classList.toggle('warning', remaining <= 5);
    };

    updateTimer();
    this.timerInterval = setInterval(updateTimer, 100);
  }

  clearTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }
}

// Initialize
const gameClient = new GameClient();
