    // 1. Song Library (Includes real playable royalty-free audio streams + distinct artwork)
    const tracks = [
      {
        title: "Amelia",
        artist: "Efemero — Amelia - Single",
        duration: 194, // 3:14 in seconds
        cover: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=1000&auto=format&fit=crop",
        audio: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3"
      },
      {
        title: "Midnight Crimson",
        artist: "Velvet Echo — Nocturne EP",
        duration: 225, // 3:45
        cover: "https://images.unsplash.com/photo-1557672172-298e090bd0f1?q=80&w=1000&auto=format&fit=crop",
        audio: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3"
      },
      {
        title: "Oceanic Drift",
        artist: "Kairo — Deep Horizon",
        duration: 168, // 2:48
        cover: "https://images.unsplash.com/photo-1579546929518-9e396f3cc809?q=80&w=1000&auto=format&fit=crop",
        audio: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3"
      }
    ];

    // 2. DOM Elements
    const audio = new Audio();
    let currentTrackIndex = 0;
    let isPlaying = false;
    let isDragging = false;

    const bgWave1 = document.getElementById("bgWave1");
    const bgWave2 = document.getElementById("bgWave2");
    const albumCover = document.getElementById("albumCover");
    const trackTitle = document.getElementById("trackTitle");
    const trackArtist = document.getElementById("trackArtist");

    const playPauseBtn = document.getElementById("playPauseBtn");
    const playPauseIcon = document.getElementById("playPauseIcon");
    const prevBtn = document.getElementById("prevBtn");
    const nextBtn = document.getElementById("nextBtn");

    const progressSlider = document.getElementById("progressSlider");
    const progressFill = document.getElementById("progressFill");
    const progressThumb = document.getElementById("progressThumb");
    const scrubberWrapper = document.getElementById("scrubberWrapper");
    const elapsedTimeEl = document.getElementById("elapsedTime");
    const remainingTimeEl = document.getElementById("remainingTime");

    const volumeSlider = document.getElementById("volumeSlider");
    const volumeBtn = document.getElementById("volumeBtn");
    const volumeIcon = document.getElementById("volumeIcon");

    const queueBtn = document.getElementById("queueBtn");
    const closeQueueBtn = document.getElementById("closeQueueBtn");
    const queueDrawer = document.getElementById("queueDrawer");
    const playlistContainer = document.getElementById("playlistContainer");
    const fullscreenBtn = document.getElementById("fullscreenBtn");

    // 3. Time Formatting Helper (e.g. 65 -> "1:05")
    function formatTime(seconds) {
      if (isNaN(seconds) || seconds < 0) seconds = 0;
      const mins = Math.floor(seconds / 60);
      const secs = Math.floor(seconds % 60);
      return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
    }

    // 4. Load Track & Sync Dynamic Wave Background
    function loadTrack(index) {
      currentTrackIndex = (index + tracks.length) % tracks.length;
      const track = tracks[currentTrackIndex];

      trackTitle.textContent = track.title;
      trackArtist.textContent = track.artist;

      // Update main cover AND both moving background wave layers
      albumCover.src = track.cover;
      bgWave1.src = track.cover;
      bgWave2.src = track.cover;

      audio.src = track.audio;
      audio.load();

      // Set initial fallback duration before audio metadata finishes loading
      updateTimelineUI(0, track.duration);
      renderPlaylist();

      if (isPlaying) {
        audio.play().catch(() => {});
      }
    }

    // 5. Update Timestamp & Scrubber Bar UI
    function updateTimelineUI(currentSec, totalSec) {
      const duration = totalSec || tracks[currentTrackIndex].duration;
      const percent = duration > 0 ? Math.min(100, Math.max(0, (currentSec / duration) * 100)) : 0;

      progressSlider.value = percent;
      progressFill.style.width = `${percent}%`;
      progressThumb.style.left = `${percent}%`;

      elapsedTimeEl.textContent = formatTime(currentSec);
      remainingTimeEl.textContent = `-${formatTime(Math.max(0, duration - currentSec))}`;
    }

    // 6. Play / Pause Toggle
    function togglePlay() {
      if (isPlaying) {
        audio.pause();
        isPlaying = false;
        playPauseIcon.className = "ri-play-fill text-2xl ml-0.5";
        albumCover.classList.remove("scale-[1.03]");
      } else {
        audio.play().then(() => {
          isPlaying = true;
          playPauseIcon.className = "ri-pause-fill text-2xl";
          albumCover.classList.add("scale-[1.03]");
        }).catch((err) => console.warn("Audio playback blocked:", err));
      }
    }

    // 7. Audio Events
    audio.addEventListener("loadedmetadata", () => {
      if (!isNaN(audio.duration) && isFinite(audio.duration)) {
        updateTimelineUI(audio.currentTime, audio.duration);
      }
    });

    audio.addEventListener("timeupdate", () => {
      if (!isDragging) {
        const total = isFinite(audio.duration) ? audio.duration : tracks[currentTrackIndex].duration;
        updateTimelineUI(audio.currentTime, total);
      }
    });

    audio.addEventListener("ended", () => {
      loadTrack(currentTrackIndex + 1);
      audio.play();
    });

    // 8. Interactive Scrubber: Dragging + Mouse Wheel Scrolling
    progressSlider.addEventListener("input", (e) => {
      isDragging = true;
      const total = isFinite(audio.duration) ? audio.duration : tracks[currentTrackIndex].duration;
      const seekTime = (parseFloat(e.target.value) / 100) * total;
      updateTimelineUI(seekTime, total);
    });

    progressSlider.addEventListener("change", (e) => {
      const total = isFinite(audio.duration) ? audio.duration : tracks[currentTrackIndex].duration;
      const seekTime = (parseFloat(e.target.value) / 100) * total;
      if (isFinite(audio.duration)) {
        audio.currentTime = seekTime;
      }
      isDragging = false;
    });

    // Scroll mouse wheel over the timestamp bar to scrub forward/backward smoothly
    scrubberWrapper.addEventListener("wheel", (e) => {
      e.preventDefault();
      const total = isFinite(audio.duration) ? audio.duration : tracks[currentTrackIndex].duration;
      const step = e.deltaY < 0 ? 5 : -5; // Scroll up = +5s, Scroll down = -5s
      const current = isFinite(audio.duration) ? audio.currentTime : (parseFloat(progressSlider.value) / 100) * total;
      const nextTime = Math.min(total, Math.max(0, current + step));

      if (isFinite(audio.duration)) {
        audio.currentTime = nextTime;
      }
      updateTimelineUI(nextTime, total);
    }, { passive: false });

    // 9. Volume Control
    volumeSlider.addEventListener("input", (e) => {
      audio.volume = parseFloat(e.target.value);
      updateVolumeIcon(audio.volume);
    });

    volumeBtn.addEventListener("click", () => {
      if (audio.volume > 0) {
        audio.dataset.prevVol = audio.volume;
        audio.volume = 0;
        volumeSlider.value = 0;
      } else {
        const restore = parseFloat(audio.dataset.prevVol) || 0.8;
        audio.volume = restore;
        volumeSlider.value = restore;
      }
      updateVolumeIcon(audio.volume);
    });

    function updateVolumeIcon(vol) {
      if (vol === 0) volumeIcon.className = "ri-volume-mute-fill text-base";
      else if (vol < 0.5) volumeIcon.className = "ri-volume-down-fill text-base";
      else volumeIcon.className = "ri-volume-up-fill text-base";
    }

    // 10. Button Listeners & Keyboard Shortcuts
    playPauseBtn.addEventListener("click", togglePlay);
    prevBtn.addEventListener("click", () => loadTrack(currentTrackIndex - 1));
    nextBtn.addEventListener("click", () => loadTrack(currentTrackIndex + 1));

    document.addEventListener("keydown", (e) => {
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.code === "ArrowRight") {
        audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
      } else if (e.code === "ArrowLeft") {
        audio.currentTime = Math.max(0, audio.currentTime - 5);
      }
    });

    // Queue Drawer Toggle
    queueBtn.addEventListener("click", () => {
      queueDrawer.classList.toggle("opacity-0");
      queueDrawer.classList.toggle("translate-y-4");
      queueDrawer.classList.toggle("pointer-events-none");
    });

    closeQueueBtn.addEventListener("click", () => {
      queueDrawer.classList.add("opacity-0", "translate-y-4", "pointer-events-none");
    });

    // Fullscreen Toggle
    fullscreenBtn.addEventListener("click", () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    });

    // Render Playlist inside Queue Drawer
    function renderPlaylist() {
      playlistContainer.innerHTML = tracks
        .map(
          (t, idx) => `
          <button
            onclick="selectTrack(${idx})"
            class="w-full flex items-center gap-3 p-2 rounded-xl text-left transition ${
              idx === currentTrackIndex ? "bg-white/15 text-white" : "hover:bg-white/10 text-white/70"
            }"
          >
            <img src="${t.cover}" alt="${t.title}" class="w-10 h-10 rounded-lg object-cover shrink-0" />
            <div class="overflow-hidden flex-1">
              <div class="text-xs font-semibold truncate">${t.title}</div>
              <div class="text-[11px] text-white/50 truncate">${t.artist}</div>
            </div>
            <span class="text-[10px] text-white/40 tabular-nums">${formatTime(t.duration)}</span>
          </button>
        `
        )
        .join("");
    }

    window.selectTrack = function (idx) {
      isPlaying = true;
      playPauseIcon.className = "ri-pause-fill text-2xl";
      loadTrack(idx);
      audio.play().catch(() => {});
    };

    // Initialize Player
    audio.volume = 0.8;
    loadTrack(0);
  