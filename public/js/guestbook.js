// Guestbook Form Handler
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('guestbook-form');
  const formView = document.getElementById('form-view');
  const thankYouView = document.getElementById('thank-you-view');
  const submitBtn = document.getElementById('submit-btn');
  const slideshowBtn = document.getElementById('slideshow-btn');
  const slideshowBtnMain = document.getElementById('slideshow-btn-main');
  const slideshowView = document.getElementById('slideshow-view');
  const slideshowClose = document.getElementById('slideshow-close');
  const slideshowMusic = document.getElementById('slideshow-music');

  // Slideshow state
  let photos = [];
  let messages = [];
  let musicFiles = [];
  let currentMusicIndex = 0;
  let currentPhotoIndex = 0;
  let currentMessageIndex = 0;
  let floatingPhotos = [];
  let photoInterval = null;
  let messageInterval = null;
  const maxFloatingPhotos = 3;
  const photoDisplayTime = 6000;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const name = document.getElementById('name').value.trim();
    const message = document.getElementById('message').value.trim();

    if (!name || !message) {
      return;
    }

    // Disable button during submission
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending...';

    try {
      const response = await fetch('/api/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name, message }),
      });

      if (response.ok) {
        // Store name for game
        localStorage.setItem('guestName', name);

        // Show thank you view
        formView.classList.add('hidden');
        thankYouView.classList.remove('hidden');
      } else {
        throw new Error('Failed to submit message');
      }
    } catch (error) {
      console.error('Error submitting message:', error);
      alert('Failed to send message. Please try again.');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Send Message';
    }
  });

  // Slideshow button handler (shared function)
  async function openSlideshow() {
    // Load photos, messages, and music
    try {
      const [photosRes, messagesRes, musicRes] = await Promise.all([
        fetch('/api/photos'),
        fetch('/api/messages'),
        fetch('/api/music')
      ]);

      photos = await photosRes.json();
      messages = await messagesRes.json();
      musicFiles = await musicRes.json();

      if (photos.length === 0) {
        alert('No photos available yet!');
        return;
      }

      // Show slideshow
      slideshowView.classList.remove('hidden');
      document.body.style.overflow = 'hidden';

      // Start slideshow and music
      startSlideshow();
      startMusic();
    } catch (error) {
      console.error('Error loading slideshow:', error);
      alert('Failed to load slideshow. Please try again.');
    }
  }

  // Attach slideshow handlers to both buttons
  slideshowBtn.addEventListener('click', openSlideshow);
  slideshowBtnMain.addEventListener('click', openSlideshow);

  // Close slideshow
  slideshowClose.addEventListener('click', () => {
    stopSlideshow();
    stopMusic();
    slideshowView.classList.add('hidden');
    document.body.style.overflow = '';
  });

  function startSlideshow() {
    // Reset state
    currentPhotoIndex = 0;
    currentMessageIndex = 0;
    floatingPhotos = [];

    // Clear any existing content
    document.getElementById('slideshow-photos').innerHTML = '';

    // Spawn initial photo
    spawnFloatingPhoto();

    // Spawn new photos at intervals
    photoInterval = setInterval(() => {
      if (photos.length > 0) {
        spawnFloatingPhoto();
      }
    }, 2500);

    // Show first message
    if (messages.length > 0) {
      showMessage(messages[0]);
      currentMessageIndex = 1;

      // Rotate messages
      messageInterval = setInterval(() => {
        if (messages.length > 0) {
          showMessage(messages[currentMessageIndex]);
          currentMessageIndex = (currentMessageIndex + 1) % messages.length;
        }
      }, 8000);
    }
  }

  function stopSlideshow() {
    if (photoInterval) {
      clearInterval(photoInterval);
      photoInterval = null;
    }
    if (messageInterval) {
      clearInterval(messageInterval);
      messageInterval = null;
    }

    // Clear photos
    document.getElementById('slideshow-photos').innerHTML = '';
    floatingPhotos = [];
  }

  function startMusic() {
    if (musicFiles.length === 0) return;

    // Pick a random track to start
    currentMusicIndex = Math.floor(Math.random() * musicFiles.length);
    slideshowMusic.src = musicFiles[currentMusicIndex];
    slideshowMusic.volume = 0.4;

    // Play random track when current ends
    slideshowMusic.onended = () => {
      currentMusicIndex = Math.floor(Math.random() * musicFiles.length);
      slideshowMusic.src = musicFiles[currentMusicIndex];
      slideshowMusic.play().catch(() => {});
    };

    // Start playing (may be blocked by browser until user interaction)
    slideshowMusic.play().catch(() => {
      console.log('Music autoplay blocked - will play on next interaction');
    });
  }

  function stopMusic() {
    slideshowMusic.pause();
    slideshowMusic.currentTime = 0;
    slideshowMusic.onended = null;
  }

  function spawnFloatingPhoto() {
    // Limit max visible photos
    if (floatingPhotos.length >= maxFloatingPhotos) return;

    // Get next photo
    const file = photos[currentPhotoIndex];
    currentPhotoIndex = (currentPhotoIndex + 1) % photos.length;

    if (!file) return;

    const container = document.getElementById('slideshow-photos');
    const photoDiv = document.createElement('div');
    photoDiv.className = 'slideshow-floating-photo';

    // Get viewport dimensions
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Photo will be max 70% of viewport width, up to 300px
    const maxPhotoSize = Math.min(vw * 0.7, 300);

    // Random position (keep away from edges and message area at bottom)
    const padding = 20;
    const bottomReserved = 220; // Space for message (increased for longer messages)
    const maxX = vw - maxPhotoSize - padding;
    const maxY = vh - maxPhotoSize - bottomReserved - padding;

    const x = padding + Math.random() * Math.max(0, maxX - padding);
    const y = padding + Math.random() * Math.max(0, maxY - padding);

    photoDiv.style.left = x + 'px';
    photoDiv.style.top = y + 'px';

    // Random rotation (-8 to +8 degrees)
    const rotation = (Math.random() - 0.5) * 16;
    photoDiv.style.transform = 'rotate(' + rotation + 'deg)';

    // Create image
    const img = document.createElement('img');
    img.alt = 'Photo';

    // Track this photo
    const photoId = Date.now() + Math.random();
    floatingPhotos.push(photoId);

    img.onload = () => {
      photoDiv.appendChild(img);
      container.appendChild(photoDiv);

      // Fade in
      setTimeout(() => {
        photoDiv.classList.add('visible');
      }, 50);

      // Schedule fade out
      setTimeout(() => {
        photoDiv.classList.remove('visible');

        // Remove after fade
        setTimeout(() => {
          if (photoDiv.parentNode) {
            photoDiv.parentNode.removeChild(photoDiv);
          }
          const idx = floatingPhotos.indexOf(photoId);
          if (idx > -1) {
            floatingPhotos.splice(idx, 1);
          }
        }, 1000);
      }, photoDisplayTime);
    };

    img.src = file;
  }

  function showMessage(message) {
    const nameEl = document.getElementById('slideshow-message-name');
    const textEl = document.getElementById('slideshow-message-text');
    const container = document.getElementById('slideshow-message');

    // Fade out
    container.classList.remove('visible');

    setTimeout(() => {
      nameEl.textContent = message.name;
      textEl.textContent = message.message;

      // Fade in
      container.classList.add('visible');
    }, 500);
  }
});
