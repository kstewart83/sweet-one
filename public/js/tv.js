// TV Display Controller - Compatible with older WebViews (no async/await)
function TVDisplay() {
  this.backgrounds = [];
  this.photos = [];
  this.messages = [];
  this.currentBackgroundIndex = 0;
  this.currentPhotoIndex = 0;
  this.currentMessageIndex = 0;
  this.musicFiles = [];
  this.musicIndex = 0;
  this.ws = null;
  this.gameState = null;
  this.slideInterval = null;
  this.messageInterval = null;
  this.photoTransitionCount = 0;
  this.floatingPhotos = []; // Track active floating photos
  this.maxFloatingPhotos = 5; // Max photos visible at once
  this.photoDisplayTime = 8000; // How long each photo stays visible

  this.init();
}

TVDisplay.prototype.init = function() {
  var self = this;

  this.loadQRCode(function() {
    self.loadBackgrounds(function() {
      self.loadPhotos(function() {
        self.loadMessages(function() {
          self.loadMusic(function() {
            self.connectSSE();
            self.startSlideshow();
            self.startMessageRotation();
          });
        });
      });
    });
  });
};

TVDisplay.prototype.loadQRCode = function(callback) {
  fetch('/api/qrcode')
    .then(function(res) { return res.json(); })
    .then(function(data) {
      document.getElementById('qr-code').src = data.qrcode;
      if (callback) callback();
    })
    .catch(function(err) {
      console.error('Failed to load QR code:', err);
      if (callback) callback();
    });
};

TVDisplay.prototype.loadBackgrounds = function(callback) {
  var self = this;
  fetch('/api/backgrounds')
    .then(function(res) { return res.json(); })
    .then(function(data) {
      self.backgrounds = data;
      if (self.backgrounds.length > 0) {
        self.showBackground(0);
      } else {
        document.getElementById('media-container').innerHTML =
          '<p style="color: #666; font-size: 24px;">Add images to the backgrounds/ folder</p>';
      }
      if (callback) callback();
    })
    .catch(function(err) {
      console.error('Failed to load backgrounds:', err);
      if (callback) callback();
    });
};

TVDisplay.prototype.loadPhotos = function(callback) {
  var self = this;
  fetch('/api/photos')
    .then(function(res) { return res.json(); })
    .then(function(data) {
      self.photos = data;
      if (self.photos.length > 0) {
        self.startFloatingPhotos();
      }
      if (callback) callback();
    })
    .catch(function(err) {
      console.error('Failed to load photos:', err);
      if (callback) callback();
    });
};

TVDisplay.prototype.loadMessages = function(callback) {
  var self = this;
  fetch('/api/messages')
    .then(function(res) { return res.json(); })
    .then(function(data) {
      self.messages = data;
      if (callback) callback();
    })
    .catch(function(err) {
      console.error('Failed to load messages:', err);
      if (callback) callback();
    });
};

TVDisplay.prototype.loadMusic = function(callback) {
  var self = this;
  fetch('/api/music')
    .then(function(res) { return res.json(); })
    .then(function(data) {
      self.musicFiles = data;
      if (self.musicFiles.length > 0) {
        self.playMusic();
      }
      if (callback) callback();
    })
    .catch(function(err) {
      console.error('Failed to load music:', err);
      if (callback) callback();
    });
};

TVDisplay.prototype.playMusic = function() {
  var self = this;
  if (this.musicFiles.length === 0) return;

  var audio = document.getElementById('background-music');
  audio.src = this.musicFiles[this.musicIndex];
  audio.volume = 0.3;

  audio.onended = function() {
    self.musicIndex = (self.musicIndex + 1) % self.musicFiles.length;
    audio.src = self.musicFiles[self.musicIndex];
    audio.play();
  };

  audio.play().catch(function() {
    console.log('Autoplay blocked - click anywhere to start music');
    document.body.addEventListener('click', function() {
      audio.play();
    }, { once: true });
  });
};

TVDisplay.prototype.handleBackgroundUpdate = function(backgrounds) {
  var hadNoBackgrounds = this.backgrounds.length === 0;
  this.backgrounds = backgrounds;

  if (this.backgrounds.length > 0) {
    if (hadNoBackgrounds) {
      this.currentBackgroundIndex = 0;
      this.showBackground(0);
    }
    if (this.currentBackgroundIndex >= this.backgrounds.length) {
      this.currentBackgroundIndex = 0;
      this.showBackground(0);
    }
  } else {
    document.getElementById('media-container').innerHTML =
      '<p style="color: #666; font-size: 24px;">Add images to the backgrounds/ folder</p>';
  }
};

TVDisplay.prototype.handlePhotoUpdate = function(photos) {
  var hadNoPhotos = this.photos.length === 0;
  this.photos = photos;

  if (this.photos.length > 0) {
    if (hadNoPhotos) {
      this.currentPhotoIndex = 0;
      this.startFloatingPhotos();
    }
    if (this.currentPhotoIndex >= this.photos.length) {
      this.currentPhotoIndex = 0;
    }
  }
};

TVDisplay.prototype.showBackground = function(index, fade) {
  var self = this;
  var container = document.getElementById('media-container');
  var file = this.backgrounds[index];

  if (!file) return;

  var isVideo = file.indexOf('.mp4') !== -1 || file.indexOf('.webm') !== -1;

  var createNewMedia = function() {
    if (isVideo) {
      container.innerHTML = '<video autoplay muted playsinline onended="tvDisplay.nextSlide()">' +
        '<source src="' + file + '" type="video/' + file.split('.').pop() + '">' +
        '</video>';
    } else {
      container.innerHTML = '<img src="' + file + '" alt="Background">';
    }
  };

  if (fade && container) {
    var currentMedia = container.querySelector('img, video');
    if (currentMedia) {
      currentMedia.className = currentMedia.className + ' fade-out';
      setTimeout(createNewMedia, 1000);
    } else {
      createNewMedia();
    }
  } else {
    createNewMedia();
  }
};

TVDisplay.prototype.startFloatingPhotos = function() {
  var self = this;

  // Don't start if already running or no photos
  if (this.floatingPhotoInterval || this.photos.length === 0) return;

  // Spawn initial photo
  this.spawnFloatingPhoto();

  // Spawn new photos at intervals
  this.floatingPhotoInterval = setInterval(function() {
    if (self.photos.length > 0 && !self.gameState) {
      self.spawnFloatingPhoto();
    }
  }, 3000); // New photo every 3 seconds
};

TVDisplay.prototype.spawnFloatingPhoto = function() {
  var self = this;

  // Limit max visible photos
  if (this.floatingPhotos.length >= this.maxFloatingPhotos) return;

  // Get next photo
  var file = this.photos[this.currentPhotoIndex];
  this.currentPhotoIndex = (this.currentPhotoIndex + 1) % this.photos.length;

  if (!file) return;

  // Create floating photo element
  var container = document.getElementById('slideshow-mode');
  var photoDiv = document.createElement('div');
  photoDiv.className = 'floating-photo';

  // Random position (keep away from edges and overlays)
  var maxX = window.innerWidth - 650; // Leave room for photo width (600px)
  var maxY = window.innerHeight - 650; // Leave room for photo height (600px)
  var minX = 30;
  var minY = 30;

  // Avoid top-right corner (QR code) and bottom-left (messages)
  var x, y;
  do {
    x = minX + Math.random() * (maxX - minX);
    y = minY + Math.random() * (maxY - minY);
  } while (
    (x > window.innerWidth - 450 && y < 250) || // QR area (top-right)
    (x < 500 && y > window.innerHeight - 450) // Message area (bottom-left)
  );

  photoDiv.style.left = x + 'px';
  photoDiv.style.top = y + 'px';

  // Slight random rotation for visual interest
  var rotation = (Math.random() - 0.5) * 10; // -5 to +5 degrees
  photoDiv.style.transform = 'rotate(' + rotation + 'deg)';

  // Create image
  var img = document.createElement('img');
  img.alt = 'Photo';

  // Track this photo
  var photoId = Date.now() + Math.random();
  this.floatingPhotos.push(photoId);

  img.onload = function() {
    photoDiv.appendChild(img);
    container.appendChild(photoDiv);

    // Fade in after a brief delay
    setTimeout(function() {
      photoDiv.className = 'floating-photo visible';
    }, 50);

    // Schedule fade out and removal
    setTimeout(function() {
      photoDiv.className = 'floating-photo';

      // Remove after fade out completes
      setTimeout(function() {
        if (photoDiv.parentNode) {
          photoDiv.parentNode.removeChild(photoDiv);
        }
        // Remove from tracking array
        var idx = self.floatingPhotos.indexOf(photoId);
        if (idx > -1) {
          self.floatingPhotos.splice(idx, 1);
        }
      }, 1500); // Match CSS transition duration
    }, self.photoDisplayTime);
  };

  img.src = file;
};

TVDisplay.prototype.nextSlide = function() {
  // Background transitions are now on their own timer
  if (this.backgrounds.length > 0) {
    this.currentBackgroundIndex = (this.currentBackgroundIndex + 1) % this.backgrounds.length;
    this.showBackground(this.currentBackgroundIndex, true);
  }
};

TVDisplay.prototype.startSlideshow = function() {
  var self = this;
  this.slideInterval = setInterval(function() {
    var container = document.getElementById('media-container');
    var video = container.querySelector('video');
    // Only auto-advance if not a video (videos advance on their onended event)
    if (!video) {
      self.nextSlide();
    }
  }, 60000); // 60 seconds for images
};

TVDisplay.prototype.showMessage = function(message) {
  var overlay = document.getElementById('message-overlay');
  var nameEl = document.getElementById('message-name');
  var textEl = document.getElementById('message-text');

  if (!overlay || !nameEl || !textEl) return;

  nameEl.textContent = message.name;
  textEl.textContent = message.message;

  setTimeout(function() {
    overlay.className = 'message-overlay visible';
  }, 10);

  setTimeout(function() {
    overlay.className = 'message-overlay';
  }, 6000);
};

TVDisplay.prototype.startMessageRotation = function() {
  var self = this;
  this.messageInterval = setInterval(function() {
    if (self.messages.length > 0 && !self.gameState) {
      self.showMessage(self.messages[self.currentMessageIndex]);
      self.currentMessageIndex = (self.currentMessageIndex + 1) % self.messages.length;
    }
  }, 15000);

  setTimeout(function() {
    if (self.messages.length > 0 && !self.gameState) {
      self.showMessage(self.messages[0]);
    }
  }, 3000);
};

TVDisplay.prototype.connectSSE = function() {
  var self = this;

  // Track SSE errors for fallback
  if (!this.sseErrorCount) this.sseErrorCount = 0;

  // If SSE keeps failing, use polling instead
  if (this.sseErrorCount > 5) {
    this.startPolling();
    return;
  }

  // Use EventSource (SSE) instead of WebSocket for better compatibility
  var eventSource = new EventSource('/sse');

  eventSource.onmessage = function(event) {
    // Reset error count on successful message
    self.sseErrorCount = 0;

    try {
      var data = JSON.parse(event.data);

      if (data.type === 'newMessage') {
        self.messages.unshift(data.message);
        self.showMessage(data.message);
      }

      if (data.type === 'backgroundUpdate') {
        self.handleBackgroundUpdate(data.backgrounds);
      }

      if (data.type === 'photoUpdate') {
        self.handlePhotoUpdate(data.photos);
      }

      if (data.type === 'gameState') {
        self.handleGameState(data.state);
      }
    } catch (e) {
      // Ignore parse errors for heartbeats
    }
  };

  eventSource.onerror = function() {
    self.sseErrorCount++;
    eventSource.close();
    setTimeout(function() { self.connectSSE(); }, 2000);
  };
};

TVDisplay.prototype.startPolling = function() {
  var self = this;

  // Poll for updates every 10 seconds
  setInterval(function() {
    // Poll backgrounds
    fetch('/api/backgrounds')
      .then(function(res) { return res.json(); })
      .then(function(data) {
        if (data.length !== self.backgrounds.length) {
          self.handleBackgroundUpdate(data);
        }
      })
      .catch(function() {});

    // Poll photos
    fetch('/api/photos')
      .then(function(res) { return res.json(); })
      .then(function(data) {
        if (data.length !== self.photos.length) {
          self.handlePhotoUpdate(data);
        }
      })
      .catch(function() {});

    // Poll messages
    fetch('/api/messages')
      .then(function(res) { return res.json(); })
      .then(function(data) {
        if (data.length !== self.messages.length) {
          self.messages = data;
        }
      })
      .catch(function() {});
  }, 10000);
};

TVDisplay.prototype.handleGameState = function(state) {
  var slideshowMode = document.getElementById('slideshow-mode');
  var gameMode = document.getElementById('game-mode');

  if (!slideshowMode || !gameMode) return;

  // When in lobby with no players, clear gameState so messages can display
  if (state.phase === 'lobby' && state.players.length === 0) {
    this.gameState = null;
    slideshowMode.className = 'tv-container';
    gameMode.className = 'tv-game-container hidden';
    return;
  }

  // Set gameState when game is active
  this.gameState = state;

  if (state.phase !== 'lobby') {
    slideshowMode.className = 'tv-container hidden';
    gameMode.className = 'tv-game-container';
    this.renderGameState(state);
  } else {
    slideshowMode.className = 'tv-container hidden';
    gameMode.className = 'tv-game-container';
    this.renderLobby(state);
  }
};

TVDisplay.prototype.renderLobby = function(state) {
  var roundInfo = document.getElementById('tv-round-info');
  roundInfo.textContent = 'Trivia Time!';

  var phaseDisplay = document.getElementById('tv-phase-display');
  var qrImg = document.getElementById('qr-code');
  var qrSrc = qrImg ? qrImg.src : '';

  // Build player list HTML
  var playerListHtml = '';
  if (state.players.length > 0) {
    playerListHtml = '<div class="tv-lobby-players">' +
      '<h3>Players Ready:</h3>' +
      '<div class="tv-lobby-player-list">' +
      state.players.map(function(p, i) {
        return '<div class="tv-lobby-player-item">' + p.name + '</div>';
      }).join('') +
      '</div></div>';
  }

  phaseDisplay.innerHTML = '<div class="tv-lobby-container">' +
    '<div class="tv-lobby-join-section">' +
      '<h2 class="tv-lobby-title">Join the Game!</h2>' +
      (qrSrc ? '<div class="tv-lobby-qr"><img src="' + qrSrc + '" alt="Scan to join"></div>' : '') +
      '<p class="tv-lobby-url">Go to <strong>/game</strong> on your phone</p>' +
    '</div>' +
    '<div class="tv-lobby-status-section">' +
      '<div class="tv-lobby-player-count">' +
        '<span class="tv-lobby-count-number">' + state.players.length + '</span>' +
        '<span class="tv-lobby-count-label">Player' + (state.players.length !== 1 ? 's' : '') + ' Joined</span>' +
      '</div>' +
      playerListHtml +
      '<p class="tv-lobby-instructions">' +
        (state.players.length > 0 ? 'More players can still join! Anyone can start the game.' : 'Scan the QR code or go to /game to join!') +
      '</p>' +
    '</div>' +
  '</div>';

  // Hide the leaderboard in lobby since we're showing players differently
  var leaderboard = document.getElementById('tv-leaderboard');
  if (leaderboard) leaderboard.style.display = 'none';
};

TVDisplay.prototype.renderGameState = function(state) {
  var roundInfo = document.getElementById('tv-round-info');
  roundInfo.textContent = 'Round ' + state.currentRound + ' of ' + state.totalRounds;

  // Show leaderboard during game phases
  var leaderboard = document.getElementById('tv-leaderboard');
  if (leaderboard) leaderboard.style.display = 'block';

  var phaseDisplay = document.getElementById('tv-phase-display');
  var answer, winner, correctIndex;

  switch (state.phase) {
    case 'question':
      var answeredCount = state.players.filter(function(p) { return p.hasAnswered; }).length;
      var totalCount = state.players.length;
      var options = state.currentQuestion ? state.currentQuestion.options : [];

      phaseDisplay.innerHTML =
        '<div class="tv-game-question-container">' +
          this.renderTimer(state.phaseEndTime) +
          '<div class="tv-question-text">' + (state.currentQuestion ? state.currentQuestion.text : '') + '</div>' +
          '<div class="tv-options-grid">' +
          options.map(function(opt, i) {
            return '<div class="tv-option">' + opt + '%</div>';
          }).join('') +
          '</div>' +
          '<div class="tv-answered-status">' +
            '<span class="tv-answered-count">' + answeredCount + '</span>' +
            '<span class="tv-answered-separator">/</span>' +
            '<span class="tv-answered-total">' + totalCount + '</span>' +
            '<span class="tv-answered-label"> answered</span>' +
          '</div>' +
        '</div>';
      break;

    case 'reveal':
      answer = state.currentQuestion ? state.currentQuestion.answer : 0;
      correctIndex = state.currentQuestion ? state.currentQuestion.correctIndex : -1;
      var revealOptions = state.currentQuestion ? state.currentQuestion.options : [];
      var correctPlayers = state.players.filter(function(p) { return p.isCorrect; });

      phaseDisplay.innerHTML =
        '<div class="tv-reveal-container">' +
          '<div class="tv-question-text">' + (state.currentQuestion ? state.currentQuestion.text : '') + '</div>' +
          '<div class="tv-options-grid">' +
          revealOptions.map(function(opt, i) {
            var isCorrect = i === correctIndex;
            return '<div class="tv-option ' + (isCorrect ? 'correct' : 'incorrect') + '">' + opt + '%</div>';
          }).join('') +
          '</div>' +
          '<div class="tv-reveal-answer-section">' +
            '<span class="tv-reveal-label">The answer is</span>' +
            '<div class="tv-reveal-answer">' + answer + '%</div>' +
          '</div>' +
          '<div class="tv-correct-players">' +
          (correctPlayers.length > 0 ?
            '<span class="tv-correct-icon">&#10003;</span> ' + correctPlayers.map(function(p) { return p.name; }).join(', ') :
            'That was a tricky one!') +
          '</div>' +
        '</div>';
      break;

    case 'finished':
      var sorted = state.players.slice().sort(function(a, b) { return b.score - a.score; });
      winner = sorted[0];

      // Build final standings HTML
      var standingsHtml = '<div class="tv-final-standings">';
      sorted.forEach(function(p, i) {
        var medal = i === 0 ? '1st' : i === 1 ? '2nd' : i === 2 ? '3rd' : (i + 1) + 'th';
        var rowClass = i === 0 ? 'winner-row' : '';
        standingsHtml += '<div class="tv-standing-row ' + rowClass + '">' +
          '<span class="tv-standing-rank">' + medal + '</span>' +
          '<span class="tv-standing-name">' + p.name + '</span>' +
          '<span class="tv-standing-score">' + p.score + '</span>' +
        '</div>';
      });
      standingsHtml += '</div>';

      phaseDisplay.innerHTML = '<div class="tv-finished-container">' +
        '<h2 class="tv-finished-title">Game Over!</h2>' +
        (winner ?
          '<div class="tv-winner-section">' +
            '<div class="tv-winner-crown">&#128081;</div>' +
            '<div class="tv-winner-name">' + winner.name + '</div>' +
            '<div class="tv-winner-score">' + winner.score + ' points</div>' +
          '</div>' : '') +
        '<div class="tv-final-standings-section">' +
          '<h3>Final Standings</h3>' +
          standingsHtml +
        '</div>' +
        '<div class="tv-play-again-hint">Press "Play Again" on your phone to start a new game!</div>' +
      '</div>';
      this.spawnConfetti();
      break;
  }

  this.renderLeaderboard(state.players);
};

TVDisplay.prototype.renderTimer = function(endTime) {
  if (!endTime) return '';
  var remaining = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
  return '<div class="tv-timer-container">' +
    '<div class="tv-timer ' + (remaining <= 10 ? 'warning' : '') + '">' + remaining + '</div>' +
    '<div class="tv-timer-label">seconds</div>' +
  '</div>';
};

TVDisplay.prototype.renderLeaderboard = function(players) {
  var list = document.getElementById('tv-leaderboard-list');
  var sorted = players.slice().sort(function(a, b) { return b.score - a.score; });

  // Find the highest score to determine leader(s)
  var highestScore = sorted.length > 0 ? sorted[0].score : 0;

  list.innerHTML = sorted.map(function(p, i) {
    var isLeader = p.score > 0 && p.score === highestScore;
    var statusClass = p.hasAnswered ? 'answered' : '';
    var leaderClass = isLeader ? 'leader' : '';
    var rankDisplay = i === 0 ? '<span class="tv-rank-badge">1st</span>' : (i + 1) + '.';

    return '<div class="tv-player-row ' + statusClass + ' ' + leaderClass + '">' +
      '<span class="tv-player-info">' +
        rankDisplay + ' ' + p.name +
        (p.hasAnswered ? ' <span class="tv-answered-check">&#10003;</span>' : '') +
      '</span>' +
      '<span class="tv-player-score">' + p.score + '</span>' +
    '</div>';
  }).join('');
};

TVDisplay.prototype.spawnConfetti = function() {
  var colors = ['#ff6b9d', '#c44dff', '#ffde59', '#4ade80', '#60a5fa'];
  for (var i = 0; i < 100; i++) {
    (function(i) {
      setTimeout(function() {
        var confetti = document.createElement('div');
        confetti.className = 'confetti';
        confetti.style.left = Math.random() * 100 + 'vw';
        confetti.style.background = colors[Math.floor(Math.random() * colors.length)];
        confetti.style.animationDuration = (2 + Math.random() * 2) + 's';
        document.body.appendChild(confetti);
        setTimeout(function() { confetti.remove(); }, 4000);
      }, i * 30);
    })(i);
  }
};

// Update timers every second
setInterval(function() {
  if (tvDisplay && tvDisplay.gameState && tvDisplay.gameState.phaseEndTime) {
    var timerEl = document.querySelector('.tv-timer');
    if (timerEl) {
      var remaining = Math.max(0, Math.ceil((tvDisplay.gameState.phaseEndTime - Date.now()) / 1000));
      timerEl.textContent = remaining;
      timerEl.className = 'tv-timer' + (remaining <= 5 ? ' warning' : '');
    }
  }
}, 1000);

// Initialize
var tvDisplay = new TVDisplay();
