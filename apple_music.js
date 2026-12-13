// =========================================================
// PLAYLIST DATA
// =========================================================
const songs = [
  {
    title: "Casa Tupka Anthemo",
    artist: "Yo Yo Honey Singh",
    writtenBy: "Written By: Yo Yo Honey Singh",
    duration: 264,
    cover: "./Casa-Tupka-Anthemo.webp",
    fallbackColors: ["rgba(180, 60, 90, 0.45)", "rgba(85, 45, 110, 0.4)"],
    audio:
      "https://cdnsongs.com/music/data/Single_Track/202609/Casa_Tupka_Anthemo/128/Casa_Tupka_Anthemo_1.mp3",
    lyrics: [
      { time: 10, text: "Shadows fading softly into amber light" },
      { time: 28, text: "Every quiet signal pulls us through the night" },
      { time: 48, text: "Drifting past the static on an open frequency" },
      {
        time: 72,
        text: "Nothing left to question when the rhythm sets us free",
      },
      { time: 95, text: "Keep the tempo steady as the city slows" },
      { time: 118, text: "Waves of silver echo where the current flows" },
      { time: 142, text: "No need to rush tomorrow, let the moment stay" },
      { time: 168, text: "Underneath the neon till the break of day" },
    ],
  },
  {
    title: "Crimson Horizon",
    artist: "Velvet Echo — Nocturne EP",
    writtenBy: "Written By: Nocturne EP",
    duration: 215,
    cover:
      "https://images.unsplash.com/photo-1557672172-298e090bd0f1?q=80&w=600&auto=format&fit=crop",
    fallbackColors: ["rgba(210, 55, 70, 0.45)", "rgba(45, 80, 130, 0.4)"],
    audio: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3",
    lyrics: [
      { time: 12, text: "Walking through the embers of a fading dream" },
      { time: 36, text: "Reflections on the water in a crimson stream" },
      { time: 64, text: "Every single heartbeat finding its own sound" },
      { time: 98, text: "Floating above the gravity that held us down" },
    ],
  },
  {
    title: "Love Dose",
    artist: "Yo Yo Honey Singh",
    writtenBy: "Written By: Yo Yo Honey Singh",
    duration: 293,
    cover: "./love_dose.webp",
    fallbackColors: ["rgba(210, 55, 70, 0.45)", "rgba(45, 80, 130, 0.4)"],
    audio:
      "https://cdnsongs.com/mrisky/data3/Punjabi_Single/201511/Love_Dose_Extended/128/Love_Dose_Extended.mp3",
    lyrics: [
      { time: 12, text: "Walking through the embers of a fading dream" },
      { time: 36, text: "Reflections on the water in a crimson stream" },
      { time: 64, text: "Every single heartbeat finding its own sound" },
      { time: 98, text: "Floating above the gravity that held us down" },
    ],
  },
  {
    title: "Party With The Bhoothnath",
    artist: "Yo Yo Honey Singh",
    writtenBy: "Written By: Yo Yo Honey Singh",
    duration: 276,
    cover: "./party_with_bhoothnath.jpg",
    fallbackColors: ["rgba(210, 55, 70, 0.45)", "rgba(45, 80, 130, 0.4)"],
    audio:
      "https://cdnsongs.com/mrisky/data3/Punjabi_Single/201511/Party_With_The_Bhoothnath/128/Party_With_The_Bhoothnath.mp3",
    lyrics: [
      { time: 12, text: "Walking through the embers of a fading dream" },
      { time: 36, text: "Reflections on the water in a crimson stream" },
      { time: 64, text: "Every single heartbeat finding its own sound" },
      { time: 98, text: "Floating above the gravity that held us down" },
    ],
  },
  {
    title: "Paris Ka Trip",
    artist: "Yo Yo Honey Singh",
    writtenBy: "Written By: Yo Yo Honey Singh",
    duration: 196,
    cover: "./Paris-Ka-Trip.webp",
    fallbackColors: ["rgba(210, 55, 70, 0.45)", "rgba(45, 80, 130, 0.4)"],
    audio:
      "https://cdnsongs.com/music/data/Single_Track/202210/Paris_Ka_Trip/128/Paris_Ka_Trip_1.mp3",
    lyrics: [
      { time: 12, text: "Walking through the embers of a fading dream" },
      { time: 36, text: "Reflections on the water in a crimson stream" },
      { time: 64, text: "Every single heartbeat finding its own sound" },
      { time: 98, text: "Floating above the gravity that held us down" },
    ],
  },
];

// =========================================================
// CORE STATE & DOM REFERENCES
// =========================================================
const STORAGE_KEY = "apple_music_player_state_v2";
const audio = new Audio();
audio.preload = "metadata";

let currentIdx = 0;
let isPlaying = false;
let isLyricsOpen = false;
let isScrubbing = false;
let isQueueOpen = false;
let isShuffle = false;
let repeatMode = "all"; // "off" | "all" | "one"
let queueFilterMode = "all"; // "all" | "favorites"
let lastActiveLyricIdx = -1;
let toastTimer = null;

// DOM Elements
const waveLayer1 = document.getElementById("waveLayer1");
const waveLayer2 = document.getElementById("waveLayer2");
const albumCover = document.getElementById("albumCover");
const trackTitle = document.getElementById("trackTitle");
const trackArtist = document.getElementById("trackArtist");
const progressSlider = document.getElementById("progressSlider");
const progressFill = document.getElementById("progressFill");
const progressThumb = document.getElementById("progressThumb");
const scrubberWrapper = document.getElementById("scrubberWrapper");
const elapsedTimeEl = document.getElementById("elapsedTime");
const remainingTimeEl = document.getElementById("remainingTime");
const playPauseBtn = document.getElementById("playPauseBtn");
const playPauseIcon = document.getElementById("playPauseIcon");
const prevBtn = document.getElementById("prevBtn");
const nextBtn = document.getElementById("nextBtn");
const shuffleBtn = document.getElementById("shuffleBtn");
const repeatBtn = document.getElementById("repeatBtn");
const repeatIcon = document.getElementById("repeatIcon");
const volumeSlider = document.getElementById("volumeSlider");
const volumeFill = document.getElementById("volumeFill");
const volumeBtn = document.getElementById("volumeBtn");
const volumeIcon = document.getElementById("volumeIcon");
const favoriteBtn = document.getElementById("favoriteBtn");
const favoriteIcon = document.getElementById("favoriteIcon");
const moreBtn = document.getElementById("moreBtn");
const contextMenu = document.getElementById("contextMenu");
const copyTrackBtn = document.getElementById("copyTrackBtn");
const uploadLocalMenuBtn = document.getElementById("uploadLocalMenuBtn");
const localFilesBtn = document.getElementById("localFilesBtn");
const localAudioInput = document.getElementById("localAudioInput");
const lyricsToggleBtn = document.getElementById("lyricsToggleBtn");
const closeLyricsMobileBtn = document.getElementById("closeLyricsMobileBtn");
const lyricsPanel = document.getElementById("lyricsPanel");
const lyricsContainer = document.getElementById("lyricsContainer");
const writtenByText = document.getElementById("writtenByText");
const fullscreenBtn = document.getElementById("fullscreenBtn");
const queueToggleBtn = document.getElementById("queueToggleBtn");
const closeQueueBtn = document.getElementById("closeQueueBtn");
const queueDrawer = document.getElementById("queueDrawer");
const queueSearchInput = document.getElementById("queueSearchInput");
const queueList = document.getElementById("queueList");
const queueFilterAll = document.getElementById("queueFilterAll");
const queueFilterFav = document.getElementById("queueFilterFav");
const playerToast = document.getElementById("playerToast");

function showToast(msg) {
  if (!playerToast) return;
  playerToast.textContent = msg;
  playerToast.classList.remove("opacity-0");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    playerToast.classList.add("opacity-0");
  }, 3000);
}

// =========================================================
// PERSISTENT STATE
// =========================================================
function loadSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const savedState = loadSavedState();
const favoriteTitles = new Set(
  Array.isArray(savedState.favorites) ? savedState.favorites : [],
);

function savePlayerState() {
  try {
    const payload = {
      favorites: Array.from(favoriteTitles),
      lastSongIndex: currentIdx,
      volume: audio.volume,
      isShuffle,
      repeatMode,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

// =========================================================
// UI HELPERS
// =========================================================
function setPlayPauseUI(playing) {
  isPlaying = playing;
  playPauseIcon.className = playing
    ? "ri-pause-fill text-[42px]"
    : "ri-play-fill text-[42px] ml-0.5";
  if ("mediaSession" in navigator) {
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }
}

function syncVolumeUI(normalizedVol) {
  const clamped = Math.min(1, Math.max(0, normalizedVol));
  const pct = Math.round(clamped * 100);
  audio.volume = clamped;
  audio.muted = clamped === 0;
  volumeSlider.value = pct;
  volumeFill.style.width = `${pct}%`;
  volumeIcon.className =
    pct === 0 ? "ri-volume-mute-fill text-sm" : "ri-volume-down-fill text-sm";
}

function updateAmbientWaveFromImage(imgEl, fallbacks) {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 4;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(imgEl, 0, 0, 4, 4);
    const data = ctx.getImageData(0, 0, 4, 4).data;
    const c1 = `rgba(${data[0]}, ${data[1]}, ${data[2]}, 0.5)`;
    const c2 = `rgba(${data[40]}, ${data[41]}, ${data[42]}, 0.45)`;
    waveLayer1.style.background = `radial-gradient(circle at 30% 35%, ${c1}, transparent 60%)`;
    waveLayer2.style.background = `radial-gradient(circle at 72% 68%, ${c2}, transparent 62%)`;
  } catch {
    waveLayer1.style.background = `radial-gradient(circle at 30% 35%, ${fallbacks[0]}, transparent 60%)`;
    waveLayer2.style.background = `radial-gradient(circle at 72% 68%, ${fallbacks[1]}, transparent 62%)`;
  }
}

function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function updateFavoriteUI() {
  const currentTitle = songs[currentIdx]?.title;
  const isFav = favoriteTitles.has(currentTitle);

  favoriteIcon.className = isFav
    ? "ri-heart-fill text-[15px] text-rose-400"
    : "ri-heart-line text-[15px]";
  favoriteBtn.classList.toggle("bg-rose-500/20", isFav);
  favoriteBtn.classList.toggle("ring-1", isFav);
  favoriteBtn.classList.toggle("ring-rose-400/40", isFav);
  favoriteBtn.title = isFav ? "Remove from Favorites" : "Add to Favorites";
}

function updateRepeatUI() {
  repeatBtn.classList.remove("text-rose-400", "bg-white/10", "text-white/45");
  if (repeatMode === "off") {
    repeatIcon.className = "ri-repeat-line text-lg";
    repeatBtn.classList.add("text-white/45");
    repeatBtn.title = "Repeat: Off";
  } else if (repeatMode === "all") {
    repeatIcon.className = "ri-repeat-line text-lg";
    repeatBtn.classList.add("text-rose-400", "bg-white/10");
    repeatBtn.title = "Repeat: All";
  } else {
    repeatIcon.className = "ri-repeat-one-line text-lg";
    repeatBtn.classList.add("text-rose-400", "bg-white/10");
    repeatBtn.title = "Repeat: One";
  }
}

function updateMediaSession(song) {
  if (!("mediaSession" in navigator) || !song) return;

  const absoluteArtworkUrl = new URL(song.cover, window.location.href).href;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: song.title,
    artist: song.artist,
    album: "Apple Music Web Player",
    artwork: [{ src: absoluteArtworkUrl, sizes: "512x512" }],
  });

  navigator.mediaSession.setActionHandler("play", () => startPlayback());
  navigator.mediaSession.setActionHandler("pause", () => {
    audio.pause();
    setPlayPauseUI(false);
  });
  navigator.mediaSession.setActionHandler("previoustrack", () =>
    prevBtn.click(),
  );
  navigator.mediaSession.setActionHandler("nexttrack", () =>
    playNextSong(false),
  );
  navigator.mediaSession.setActionHandler("seekto", (details) => {
    if (details.seekTime != null && isFinite(audio.duration)) {
      audio.currentTime = details.seekTime;
    }
  });
}

// =========================================================
// PLAYBACK & TRACK LOADER
// =========================================================
function startPlayback() {
  audio
    .play()
    .then(() => {
      setPlayPauseUI(true);
    })
    .catch((err) => {
      setPlayPauseUI(false);
      if (err?.name !== "AbortError") {
        showToast("Stream blocked or unavailable — try next track or load MP3");
      }
    });
}

function loadSong(index, autoPlay = false) {
  currentIdx = (index + songs.length) % songs.length;
  const song = songs[currentIdx];
  lastActiveLyricIdx = -1;

  trackTitle.textContent = song.title;
  trackArtist.textContent = song.artist;
  writtenByText.textContent = song.writtenBy || "";

  albumCover.onload = () =>
    updateAmbientWaveFromImage(albumCover, song.fallbackColors);
  albumCover.onerror = () => {
    waveLayer1.style.background = `radial-gradient(circle at 30% 35%, ${song.fallbackColors[0]}, transparent 60%)`;
    waveLayer2.style.background = `radial-gradient(circle at 72% 68%, ${song.fallbackColors[1]}, transparent 62%)`;
  };
  albumCover.src = song.cover;

  audio.pause();
  audio.src = song.audio;
  audio.currentTime = 0;
  audio.load();

  lyricsContainer.innerHTML = song.lyrics
    .map(
      (l) =>
        `<p data-time="${l.time}" onclick="seekToLyric(${l.time})" class="lyric-line text-2xl sm:text-[26px] font-bold leading-snug text-white/40 hover:text-white cursor-pointer transition-colors duration-300">${l.text}</p>`,
    )
    .join("");

  updateTimeline(0, song.duration);
  updateFavoriteUI();
  updateMediaSession(song);
  savePlayerState();
  renderQueue(queueSearchInput?.value || "");

  if (autoPlay) {
    startPlayback();
  } else {
    setPlayPauseUI(false);
  }
}

// Update real duration once browser loads audio metadata
audio.addEventListener("loadedmetadata", () => {
  if (isFinite(audio.duration) && audio.duration > 0) {
    songs[currentIdx].duration = Math.round(audio.duration);
    updateTimeline(audio.currentTime, audio.duration);
    if (isQueueOpen) renderQueue(queueSearchInput.value);
  }
});

// Handle broken/blocked external audio links gracefully
audio.addEventListener("error", () => {
  setPlayPauseUI(false);
  showToast(`Could not load "${songs[currentIdx]?.title}" — stream blocked`);
});

function updateTimeline(currentSec, totalSec) {
  const duration =
    isFinite(totalSec) && totalSec > 0 ? totalSec : songs[currentIdx].duration;
  const pct =
    duration > 0 ? Math.min(100, Math.max(0, (currentSec / duration) * 100)) : 0;

  progressSlider.value = pct;
  progressFill.style.width = `${pct}%`;
  progressThumb.style.left = `${pct}%`;
  elapsedTimeEl.textContent = formatTime(currentSec);
  remainingTimeEl.textContent = `-${formatTime(Math.max(0, duration - currentSec))}`;

  const lines = document.querySelectorAll(".lyric-line");
  if (lines.length === 0) return;

  let activeIndex = 0;
  lines.forEach((el, idx) => {
    if (currentSec >= parseFloat(el.dataset.time)) activeIndex = idx;
  });

  if (activeIndex !== lastActiveLyricIdx) {
    lastActiveLyricIdx = activeIndex;
    lines.forEach((el, idx) => {
      el.classList.toggle("text-white", idx === activeIndex);
      el.classList.toggle("text-white/40", idx !== activeIndex);
    });
    if (isLyricsOpen && lines[activeIndex]) {
      lines[activeIndex].scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
}

window.seekToLyric = function (timeSec) {
  const total = isFinite(audio.duration)
    ? audio.duration
    : songs[currentIdx].duration;
  if (isFinite(audio.duration)) audio.currentTime = timeSec;
  updateTimeline(timeSec, total);
};

// =========================================================
// TRANSPORT, SHUFFLE, REPEAT & AUTO-NEXT
// =========================================================
function getNextSongIndex(isAutoEnded = false) {
  if (isAutoEnded && repeatMode === "one") return currentIdx;

  if (isShuffle && songs.length > 1) {
    let randomIdx;
    do {
      randomIdx = Math.floor(Math.random() * songs.length);
    } while (randomIdx === currentIdx);
    return randomIdx;
  }

  if (currentIdx + 1 < songs.length) return currentIdx + 1;
  return repeatMode === "all" ? 0 : -1;
}

function playNextSong(isAutoEnded = false) {
  const nextIndex = getNextSongIndex(isAutoEnded);
  if (nextIndex === -1) {
    audio.pause();
    setPlayPauseUI(false);
    updateTimeline(0, songs[currentIdx].duration);
    return;
  }
  loadSong(nextIndex, true);
}

playPauseBtn.addEventListener("click", () => {
  if (isPlaying) {
    audio.pause();
    setPlayPauseUI(false);
  } else {
    startPlayback();
  }
});

nextBtn.addEventListener("click", () => playNextSong(false));

prevBtn.addEventListener("click", () => {
  if (audio.currentTime > 3) {
    audio.currentTime = 0;
    updateTimeline(0, audio.duration || songs[currentIdx].duration);
    return;
  }
  const prevIndex = (currentIdx - 1 + songs.length) % songs.length;
  loadSong(prevIndex, true);
});

shuffleBtn.addEventListener("click", () => {
  isShuffle = !isShuffle;
  shuffleBtn.classList.toggle("text-rose-400", isShuffle);
  shuffleBtn.classList.toggle("bg-white/10", isShuffle);
  shuffleBtn.classList.toggle("text-white/45", !isShuffle);
  shuffleBtn.title = `Shuffle: ${isShuffle ? "On" : "Off"}`;
  savePlayerState();
});

repeatBtn.addEventListener("click", () => {
  if (repeatMode === "off") repeatMode = "all";
  else if (repeatMode === "all") repeatMode = "one";
  else repeatMode = "off";
  updateRepeatUI();
  savePlayerState();
});

audio.addEventListener("ended", () => playNextSong(true));

// =========================================================
// SCRUBBER & VOLUME CONTROLS
// =========================================================
audio.addEventListener("timeupdate", () => {
  if (!isScrubbing) {
    const total = isFinite(audio.duration)
      ? audio.duration
      : songs[currentIdx].duration;
    updateTimeline(audio.currentTime, total);
  }
});

progressSlider.addEventListener("input", (e) => {
  isScrubbing = true;
  const total = isFinite(audio.duration)
    ? audio.duration
    : songs[currentIdx].duration;
  updateTimeline((parseFloat(e.target.value) / 100) * total, total);
});

progressSlider.addEventListener("change", (e) => {
  const total = isFinite(audio.duration)
    ? audio.duration
    : songs[currentIdx].duration;
  const newTime = (parseFloat(e.target.value) / 100) * total;
  if (isFinite(audio.duration)) audio.currentTime = newTime;
  isScrubbing = false;
});

scrubberWrapper.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const total = isFinite(audio.duration)
      ? audio.duration
      : songs[currentIdx].duration;
    const current = isFinite(audio.duration)
      ? audio.currentTime
      : (parseFloat(progressSlider.value) / 100) * total;
    const next = Math.min(total, Math.max(0, current + (e.deltaY < 0 ? 5 : -5)));
    if (isFinite(audio.duration)) audio.currentTime = next;
    updateTimeline(next, total);
  },
  { passive: false },
);

volumeSlider.addEventListener("input", (e) => {
  const val = parseInt(e.target.value, 10);
  syncVolumeUI(val / 100);
  savePlayerState();
});

let previousVolume = 1;
volumeBtn.addEventListener("click", () => {
  if (audio.volume > 0 && !audio.muted) {
    previousVolume = audio.volume;
    syncVolumeUI(0);
  } else {
    syncVolumeUI(previousVolume || 1);
  }
  savePlayerState();
});

// =========================================================
// LOCAL MP3 LOADER (Play any MP3 from your device instantly)
// =========================================================
function triggerLocalFilePicker() {
  localAudioInput?.click();
}

localFilesBtn?.addEventListener("click", triggerLocalFilePicker);
uploadLocalMenuBtn?.addEventListener("click", triggerLocalFilePicker);

localAudioInput?.addEventListener("change", (e) => {
  const files = Array.from(e.target.files || []);
  if (files.length === 0) return;

  const firstNewIndex = songs.length;
  files.forEach((file) => {
    const cleanName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ");
    songs.push({
      title: cleanName,
      artist: "Local Audio File",
      writtenBy: "Local File",
      duration: 180,
      cover: "./Apple_music_logo.webp",
      fallbackColors: ["rgba(244, 63, 94, 0.45)", "rgba(59, 130, 246, 0.4)"],
      audio: URL.createObjectURL(file),
      lyrics: [{ time: 0, text: `Playing local file: ${cleanName}` }],
    });
  });

  showToast(`Added ${files.length} local track(s)`);
  loadSong(firstNewIndex, true);
  e.target.value = "";
});

// =========================================================
// FAVORITES, CONTEXT MENU, LYRICS & FULLSCREEN
// =========================================================
favoriteBtn.addEventListener("click", () => {
  const currentTitle = songs[currentIdx]?.title;
  if (!currentTitle) return;

  if (favoriteTitles.has(currentTitle)) {
    favoriteTitles.delete(currentTitle);
  } else {
    favoriteTitles.add(currentTitle);
  }

  updateFavoriteUI();
  savePlayerState();
  if (isQueueOpen) renderQueue(queueSearchInput.value);
});

moreBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  contextMenu.classList.toggle("hidden");
});

document.addEventListener("click", () => contextMenu.classList.add("hidden"));

copyTrackBtn?.addEventListener("click", () => {
  const song = songs[currentIdx];
  navigator.clipboard
    ?.writeText(`${song.title} — ${song.artist}`)
    .then(() => showToast("Copied track info"))
    .catch(() => {});
});

function toggleLyricsPanel(forceState) {
  isLyricsOpen = typeof forceState === "boolean" ? forceState : !isLyricsOpen;
  lyricsPanel.classList.toggle("hidden", !isLyricsOpen);
  lyricsToggleBtn.classList.toggle("bg-white/15", isLyricsOpen);
  lyricsToggleBtn.classList.toggle("text-white", isLyricsOpen);
}

lyricsToggleBtn.addEventListener("click", () => toggleLyricsPanel());
closeLyricsMobileBtn?.addEventListener("click", () => toggleLyricsPanel(false));

fullscreenBtn?.addEventListener("click", () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(() => {});
  } else {
    document.exitFullscreen().catch(() => {});
  }
});

// =========================================================
// UP NEXT QUEUE & LIVE SEARCH DRAWER
// =========================================================
function renderQueue(filterText = "") {
  const query = filterText.trim().toLowerCase();

  const filtered = songs
    .map((song, originalIndex) => ({ ...song, originalIndex }))
    .filter((song) => {
      const matchesFilter =
        queueFilterMode === "all" || favoriteTitles.has(song.title);
      const matchesQuery =
        song.title.toLowerCase().includes(query) ||
        song.artist.toLowerCase().includes(query);
      return matchesFilter && matchesQuery;
    });

  if (filtered.length === 0) {
    queueList.innerHTML = `<p class="text-xs text-white/40 text-center py-6">No matching tracks found</p>`;
    return;
  }

  queueList.innerHTML = filtered
    .map((song) => {
      const isCurrent = song.originalIndex === currentIdx;
      return `
        <button
          onclick="playFromQueue(${song.originalIndex})"
          class="w-full flex items-center gap-3 p-2 rounded-xl text-left transition ${
            isCurrent
              ? "bg-white/15 text-white ring-1 ring-white/15"
              : "hover:bg-white/[0.08] text-white/75"
          }"
        >
          <img
            src="${song.cover}"
            alt="${song.title}"
            class="w-10 h-10 rounded-lg object-cover shrink-0"
          />
          <div class="min-w-0 flex-1">
            <div class="text-xs font-semibold truncate flex items-center gap-1.5">
              <span>${song.title}</span>
              ${isCurrent ? '<i class="ri-volume-up-fill text-[11px] text-rose-400"></i>' : ""}
            </div>
            <div class="text-[11px] text-white/50 truncate">${song.artist}</div>
          </div>
          <span class="text-[10px] text-white/40 tabular-nums shrink-0">
            ${formatTime(song.duration)}
          </span>
        </button>
      `;
    })
    .join("");
}

window.playFromQueue = function (index) {
  loadSong(index, true);
};

function toggleQueueDrawer(forceState) {
  isQueueOpen = typeof forceState === "boolean" ? forceState : !isQueueOpen;
  queueDrawer.classList.toggle("opacity-0", !isQueueOpen);
  queueDrawer.classList.toggle("translate-y-4", !isQueueOpen);
  queueDrawer.classList.toggle("pointer-events-none", !isQueueOpen);
  queueToggleBtn.classList.toggle("bg-white/15", isQueueOpen);
  queueToggleBtn.classList.toggle("text-white", isQueueOpen);

  if (isQueueOpen) {
    renderQueue(queueSearchInput.value);
    queueSearchInput.focus();
  }
}

queueToggleBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  toggleQueueDrawer();
});

closeQueueBtn.addEventListener("click", () => toggleQueueDrawer(false));
queueDrawer.addEventListener("click", (e) => e.stopPropagation());
document.addEventListener("click", () => {
  if (isQueueOpen) toggleQueueDrawer(false);
});

queueSearchInput.addEventListener("input", (e) => renderQueue(e.target.value));

function setQueueFilter(mode) {
  queueFilterMode = mode;
  const isAll = mode === "all";

  queueFilterAll.classList.toggle("bg-white/15", isAll);
  queueFilterAll.classList.toggle("text-white", isAll);
  queueFilterAll.classList.toggle("text-white/55", !isAll);

  queueFilterFav.classList.toggle("bg-white/15", !isAll);
  queueFilterFav.classList.toggle("text-white", !isAll);
  queueFilterFav.classList.toggle("text-white/55", isAll);

  renderQueue(queueSearchInput.value);
}

queueFilterAll.addEventListener("click", () => setQueueFilter("all"));
queueFilterFav.addEventListener("click", () => setQueueFilter("favorites"));

// =========================================================
// KEYBOARD SHORTCUTS
// =========================================================
document.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName.toLowerCase();
  if (tag === "input" || tag === "textarea") {
    if (e.key === "Escape" && isQueueOpen) {
      toggleQueueDrawer(false);
      document.activeElement.blur();
    }
    return;
  }

  switch (e.code) {
    case "Space":
      e.preventDefault();
      playPauseBtn.click();
      break;
    case "ArrowRight":
      e.preventDefault();
      if (isFinite(audio.duration)) {
        audio.currentTime = Math.min(audio.duration, audio.currentTime + 5);
      }
      break;
    case "ArrowLeft":
      e.preventDefault();
      audio.currentTime = Math.max(0, audio.currentTime - 5);
      break;
    case "ArrowUp":
      e.preventDefault();
      syncVolumeUI(audio.volume + 0.1);
      savePlayerState();
      break;
    case "ArrowDown":
      e.preventDefault();
      syncVolumeUI(audio.volume - 0.1);
      savePlayerState();
      break;
    case "KeyM":
      volumeBtn.click();
      break;
    case "KeyL":
      toggleLyricsPanel();
      break;
    case "KeyQ":
      toggleQueueDrawer();
      break;
    case "Escape":
      if (isQueueOpen) toggleQueueDrawer(false);
      if (isLyricsOpen) toggleLyricsPanel(false);
      break;
  }
});

// =========================================================
// INITIALIZE PLAYER STATE & FIRST TRACK
// =========================================================
if (typeof savedState.isShuffle === "boolean") {
  isShuffle = savedState.isShuffle;
  shuffleBtn.classList.toggle("text-rose-400", isShuffle);
  shuffleBtn.classList.toggle("bg-white/10", isShuffle);
  shuffleBtn.classList.toggle("text-white/45", !isShuffle);
}

if (["off", "all", "one"].includes(savedState.repeatMode)) {
  repeatMode = savedState.repeatMode;
}
updateRepeatUI();

const restoredVol =
  typeof savedState.volume === "number" && savedState.volume > 0.02
    ? savedState.volume
    : 1;
syncVolumeUI(restoredVol);

const initialIndex =
  typeof savedState.lastSongIndex === "number" &&
  savedState.lastSongIndex >= 0 &&
  savedState.lastSongIndex < songs.length
    ? savedState.lastSongIndex
    : 0;

loadSong(initialIndex, false);