// =========================================================
// CONFIGURATION: PASTE YOUR YOUTUBE DATA API V3 KEY HERE
// =========================================================
const YOUTUBE_API_KEY = "AIzaSyBw2Ovubm_ZVrcLBbi9feIOqRBnlignxd0"; // <-- Apni Google Cloud YouTube Data API v3 key yahan paste karo (blank chhodne par YouTube URLs paste karke ya iTunes fallback chalega)

// =========================================================
// DEFAULT PLAYLIST DATA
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

const SAVED_TRACKS_KEY = "apple_music_saved_tracks_v1";

function loadSavedOnlineTracks() {
  try {
    const raw = localStorage.getItem(SAVED_TRACKS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (Array.isArray(list)) {
      list.forEach((track) => {
        if (track && track.title && (track.audio || track.ytVideoId)) {
          songs.push({ ...track, isSavedOnline: true });
        }
      });
    }
  } catch {
    // Ignore storage errors
  }
}

function persistOnlineTracks() {
  try {
    const customTracks = songs.filter((s) => s.isSavedOnline).slice(-100); // Max 100 saved online songs
    localStorage.setItem(SAVED_TRACKS_KEY, JSON.stringify(customTracks));
  } catch {
    // Ignore storage quota errors
  }
}

loadSavedOnlineTracks();

// =========================================================
// CORE STATE & DUAL-ENGINE REFERENCES (HTML5 + YOUTUBE)
// =========================================================
const STORAGE_KEY = "apple_music_player_state_v2";
const audio = new Audio();
audio.preload = "metadata";

audio.crossOrigin = "anonymous";

audio.addEventListener("error", () => {
  if (audio.crossOrigin) {
    const currentSrc = audio.src;
    audio.removeAttribute("crossOrigin");
    audio.src = currentSrc;
    audio.play().catch(() => {});
  }
});
let ytPlayer = null;
let isYtReady = false;
let activeEngine = "html5"; // "html5" | "youtube"
let ytProgressTimer = null;

let currentIdx = 0;
let isPlaying = false;
let isLyricsOpen = false;
let isScrubbing = false;
let isQueueOpen = false;
let isShuffle = false;
let repeatMode = "all"; // "off" | "all" | "one"
let queueFilterMode = "all"; // "all" | "favorites" | "online"
let lastActiveLyricIdx = -1;
let toastTimer = null;

let onlineSearchResults = [];
let activeOnlineResultIdx = -1;
let ytErrorRetries = 0;
let onlineSearchDebounce = null;
let latestSearchId = 0;
const CACHE_STORAGE_KEY = "yt_search_cache_v1";
const searchCache = new Map(
  JSON.parse(localStorage.getItem(CACHE_STORAGE_KEY) || "[]"),
);

function saveSearchCache() {
  try {
    const entries = Array.from(searchCache.entries()).slice(-50);
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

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
const audioBadge = document.getElementById("audioBadge");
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
const queueFilterOnline = document.getElementById("queueFilterOnline");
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
// YOUTUBE IFRAME API INITIALIZATION & TIMELINE LOOP
// =========================================================
window.onYouTubeIframeAPIReady = function () {
  ytPlayer = new YT.Player("ytPlayerContainer", {
    height: "40",
    width: "40",
    host: "https://www.youtube-nocookie.com",
    playerVars: {
      autoplay: 1,
      controls: 0,
      disablekb: 1,
      fs: 0,
      rel: 0,
      playsinline: 1,
      origin: window.location.origin,
    },
    events: {
      onReady: () => {
        isYtReady = true;
        ytPlayer.setVolume(Math.round(audio.volume * 100));
        const currentSong = songs[currentIdx];
        if (currentSong?.ytVideoId) {
          ytPlayer.cueVideoById(currentSong.ytVideoId);
        }
      },
      onStateChange: (event) => {
        if (activeEngine !== "youtube") return;

        if (event.data === YT.PlayerState.PLAYING) {
          ytErrorRetries = 0;
          setPlayPauseUI(true);
          startYtProgressLoop();
        } else if (event.data === YT.PlayerState.PAUSED) {
          setPlayPauseUI(false);
          stopYtProgressLoop();
        } else if (event.data === YT.PlayerState.ENDED) {
          stopYtProgressLoop();
          playNextSong(true);
        }
      },
      onError: (e) => {
        if (activeEngine === "youtube") {
          stopYtProgressLoop();
          setPlayPauseUI(false);

          if (
            (e.data === 101 || e.data === 150) &&
            activeOnlineResultIdx !== -1
          ) {
            if (
              ytErrorRetries < 4 &&
              activeOnlineResultIdx + 1 < onlineSearchResults.length
            ) {
              ytErrorRetries++;
              showToast(
                `Restricted track — next version try kar rahe hain (${ytErrorRetries}/4)...`,
              );
              setTimeout(() => {
                playOnlineTrack(activeOnlineResultIdx + 1, true, true);
              }, 500);
              return;
            }
          }

          ytErrorRetries = 0;
          showToast("Is track ke sabhi YouTube embeds restricted hain");
        }
      },
    },
  });
};

function startYtProgressLoop() {
  stopYtProgressLoop();
  ytProgressTimer = setInterval(() => {
    if (
      activeEngine === "youtube" &&
      isYtReady &&
      !isScrubbing &&
      typeof ytPlayer.getCurrentTime === "function"
    ) {
      const cur = ytPlayer.getCurrentTime() || 0;
      const dur = ytPlayer.getDuration() || songs[currentIdx]?.duration || 180;
      if (dur > 0) songs[currentIdx].duration = Math.round(dur);
      updateTimeline(cur, dur);
    }
  }, 500);
}

function stopYtProgressLoop() {
  if (ytProgressTimer) {
    clearInterval(ytProgressTimer);
    ytProgressTimer = null;
  }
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
  if (playing) {
    startAmbientVisualizer();
    startSpectrumLoop();
  } else {
    resetVisualizerTransforms();
  }
}

function syncVolumeUI(normalizedVol) {
  const clamped = Math.min(1, Math.max(0, normalizedVol));
  const pct = Math.round(clamped * 100);
  audio.volume = clamped;
  audio.muted = clamped === 0;

  if (isYtReady && typeof ytPlayer.setVolume === "function") {
    if (pct === 0) ytPlayer.mute();
    else {
      ytPlayer.unMute();
      ytPlayer.setVolume(pct);
    }
  }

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

// =========================================================
// REAL-TIME BEAT-REACTIVE AMBIENT VISUALIZER
// =========================================================
let audioCtx = null;
let analyserNode = null;
let freqDataArray = null;
let isWebAudioConnected = false;
let visualizerRafId = null;
let smoothBass = 0;

let bassFilter = null;
let midFilter = null;
let trebleFilter = null;

function initWebAudioAnalyser() {
  if (isWebAudioConnected) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    audioCtx = new AudioContextClass();
    const source = audioCtx.createMediaElementSource(audio);

    // 3-Band Equalizer Filters
    bassFilter = audioCtx.createBiquadFilter();
    bassFilter.type = "lowshelf";
    bassFilter.frequency.value = 100;

    midFilter = audioCtx.createBiquadFilter();
    midFilter.type = "peaking";
    midFilter.frequency.value = 1800;
    midFilter.Q.value = 1.0;

    trebleFilter = audioCtx.createBiquadFilter();
    trebleFilter.type = "highshelf";
    trebleFilter.frequency.value = 6500;

    analyserNode = audioCtx.createAnalyser();
    analyserNode.fftSize = 128;
    analyserNode.smoothingTimeConstant = 0.82;

    // Chain: source -> bass -> mid -> treble -> analyser -> destination
    source.connect(bassFilter);
    bassFilter.connect(midFilter);
    midFilter.connect(trebleFilter);
    trebleFilter.connect(analyserNode);
    analyserNode.connect(audioCtx.destination);

    freqDataArray = new Uint8Array(analyserNode.frequencyBinCount);
    isWebAudioConnected = true;
    applyEqPreset(EQ_PRESETS[currentEqIdx]);
  } catch {
    // Fallback if browser restricts Web Audio
  }
}

function resetVisualizerTransforms() {
  smoothBass = 0;
  if (waveLayer1) {
    waveLayer1.style.transform = "scale(1)";
    waveLayer1.style.opacity = "0.85";
  }
  if (waveLayer2) {
    waveLayer2.style.transform = "scale(1)";
    waveLayer2.style.opacity = "0.8";
  }
  if (albumCover) {
    albumCover.style.transform = "scale(1)";
  }
}

function startAmbientVisualizer() {
  if (visualizerRafId) return;

  const renderFrame = (timestamp) => {
    if (!isPlaying) {
      visualizerRafId = null;
      resetVisualizerTransforms();
      return;
    }

    let rawEnergy = 0;
const isBlobAudio =
  activeEngine === "html5" && Boolean(audio.crossOrigin);

    if (isBlobAudio && isWebAudioConnected && analyserNode && freqDataArray) {
      analyserNode.getByteFrequencyData(freqDataArray);
      // Sample low-end bass bins (0..5)
      let sum = 0;
      for (let i = 0; i < 6; i++) sum += freqDataArray[i];
      rawEnergy = sum / (6 * 255);
    } else {
      // Smooth rhythmic pulse for external JioSaavn / YouTube streams
      const t = timestamp * 0.0045;
      rawEnergy = 0.25 + 0.22 * Math.sin(t) + 0.12 * Math.sin(t * 2.1);
    }

    smoothBass += (rawEnergy - smoothBass) * 0.18;

    const scale1 = (1 + smoothBass * 0.22).toFixed(3);
    const scale2 = (1 + smoothBass * 0.28).toFixed(3);
    const coverScale = (1 + smoothBass * 0.025).toFixed(3);
    const opacity1 = Math.min(1, 0.72 + smoothBass * 0.35).toFixed(2);

    if (waveLayer1) {
      waveLayer1.style.transform = `scale(${scale1})`;
      waveLayer1.style.opacity = opacity1;
    }
    if (waveLayer2) {
      waveLayer2.style.transform = `scale(${scale2})`;
    }
    if (albumCover) {
      albumCover.style.transform = `scale(${coverScale})`;
    }

    visualizerRafId = requestAnimationFrame(renderFrame);
  };

  visualizerRafId = requestAnimationFrame(renderFrame);
}

function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}

function getCurrentTimeSec() {
  if (activeEngine === "youtube" && isYtReady && ytPlayer.getCurrentTime) {
    return ytPlayer.getCurrentTime() || 0;
  }
  return isFinite(audio.currentTime) ? audio.currentTime : 0;
}

function getCurrentDurationSec() {
  if (activeEngine === "youtube" && isYtReady && ytPlayer.getDuration) {
    const d = ytPlayer.getDuration();
    if (d > 0) return d;
  }
  if (isFinite(audio.duration) && audio.duration > 0) return audio.duration;
  return songs[currentIdx]?.duration || 180;
}

function seekToSecond(sec) {
  const dur = getCurrentDurationSec();
  const target = Math.min(dur, Math.max(0, sec));
  if (activeEngine === "youtube" && isYtReady && ytPlayer.seekTo) {
    ytPlayer.seekTo(target, true);
  } else if (isFinite(audio.duration)) {
    audio.currentTime = target;
  }
  updateTimeline(target, dur);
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
  navigator.mediaSession.setActionHandler("pause", () => pausePlayback());
  navigator.mediaSession.setActionHandler("previoustrack", () =>
    prevBtn.click(),
  );
  navigator.mediaSession.setActionHandler("nexttrack", () =>
    playNextSong(false),
  );
  navigator.mediaSession.setActionHandler("seekto", (details) => {
    if (details.seekTime != null) seekToSecond(details.seekTime);
  });
}

// =========================================================
// DUAL-ENGINE PLAYBACK & TRACK LOADER
// =========================================================
function startPlayback() {
  if (activeEngine === "youtube") {
    if (isYtReady && typeof ytPlayer.playVideo === "function") {
      ytPlayer.playVideo();
      setPlayPauseUI(true);
    } else {
      showToast("YouTube player ready ho raha hai, 1 sec mein try karo");
    }
    return;
  }

  if (activeEngine === "html5" && audio.crossOrigin) {
    initWebAudioAnalyser();
    if (audioCtx?.state === "suspended") audioCtx.resume().catch(() => {});
  }

  audio
    .play()
    .then(() => {
      setPlayPauseUI(true);
      fadeAudioIn(900);
    })
    .catch((err) => {
      setPlayPauseUI(false);
      if (err?.name !== "AbortError") {
        showToast(
          "Stream blocked — Online tab se YouTube ya Local MP3 try karo",
        );
      }
    });
}

function pausePlayback() {
  if (activeEngine === "youtube" && isYtReady && ytPlayer.pauseVideo) {
    ytPlayer.pauseVideo();
  } else {
    audio.pause();
  }
  setPlayPauseUI(false);
}

// =========================================================
// LRCLIB API: REAL TIME-SYNCED LYRICS FETCHER & CACHE
// =========================================================
const LYRICS_CACHE_KEY = "apple_music_lyrics_cache_v1";
const lyricsCache = new Map(
  JSON.parse(localStorage.getItem(LYRICS_CACHE_KEY) || "[]"),
);
let latestLyricsRequestId = 0;

function saveLyricsCache() {
  try {
    const entries = Array.from(lyricsCache.entries()).slice(-60);
    localStorage.setItem(LYRICS_CACHE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

function cleanMetadataForLyrics(text = "") {
  return String(text)
    .replace(/\(.*?\)|\[.*?\]/g, "") // Remove (Official Video), [Lyrics], etc.
    .replace(/feat\..*|ft\..*/gi, "") // Remove feat./ft. credits
    .replace(/\|.*|- Topic/gi, "")
    .split(",")[0] // Use primary artist if multiple
    .trim();
}

function parseLrcLyrics(lrcString) {
  if (!lrcString || typeof lrcString !== "string") return [];
  const lines = lrcString.split("\n");
  const parsed = [];
  const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lines) {
    const matches = [...rawLine.matchAll(timeRegex)];
    if (matches.length === 0) continue;

    const lyricText = rawLine.replace(timeRegex, "").trim();
    if (!lyricText) continue;

    for (const match of matches) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const msPart = match[3] ? match[3].padEnd(3, "0") : "000";
      const milliseconds = parseInt(msPart, 10);
      const totalSeconds = minutes * 60 + seconds + milliseconds / 1000;

      parsed.push({
        time: Number(totalSeconds.toFixed(2)),
        text: lyricText,
      });
    }
  }

  return parsed.sort((a, b) => a.time - b.time);
}

function renderLyricsLines(lyricsArray, isSynced = true) {
  if (!Array.isArray(lyricsArray) || lyricsArray.length === 0) {
    lyricsContainer.innerHTML = `<p class="text-xl font-semibold text-white/40">Is track ke lyrics available nahi hain</p>`;
    return;
  }

  lyricsContainer.innerHTML = lyricsArray
    .map((l) =>
      isSynced
        ? `<p data-time="${l.time}" onclick="seekToLyric(${l.time})" class="lyric-line text-2xl sm:text-[26px] font-bold leading-snug text-white/40 hover:text-white cursor-pointer transition-colors duration-300">${l.text}</p>`
        : `<p class="text-xl sm:text-[22px] font-semibold leading-relaxed text-white/75">${l.text}</p>`,
    )
    .join("");
}

async function fetchAndRenderLyrics(song, songIndex) {
  const requestId = ++latestLyricsRequestId;
  const cleanTitle = cleanMetadataForLyrics(song.title);
  const cleanArtist = cleanMetadataForLyrics(song.artist);
  const cacheKey = `${cleanTitle.toLowerCase()}::${cleanArtist.toLowerCase()}`;

  // 1. Check LocalStorage Cache First
  if (lyricsCache.has(cacheKey)) {
    const cached = lyricsCache.get(cacheKey);
    songs[songIndex].lyrics = cached.lines;
    songs[songIndex].isSyncedLyrics = cached.isSynced;
    lastActiveLyricIdx = -1;
    renderLyricsLines(cached.lines, cached.isSynced);
    return;
  }

  // Show loading state only for streamed/online tracks without pre-written lyrics
  const isPlaceholderLyric =
    !song.lyrics ||
    song.lyrics.length <= 2 ||
    song.lyrics[0]?.text?.includes("Shadows fading softly");

  if (!isPlaceholderLyric) {
    renderLyricsLines(song.lyrics, true);
    return;
  }

  lyricsContainer.innerHTML = `<p class="text-lg font-medium text-white/45 animate-pulse">Fetching synced lyrics...</p>`;

  try {
    // 2. Try Exact Match Endpoint First
    let record = null;
    const getUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(
      cleanTitle,
    )}&artist_name=${encodeURIComponent(cleanArtist)}`;

    const getRes = await fetch(getUrl);
    if (getRes.ok) {
      record = await getRes.json();
    } else {
      // 3. Fallback to Broad Search Endpoint
      const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(
        `${cleanTitle} ${cleanArtist}`,
      )}`;
      const searchRes = await fetch(searchUrl);
      if (searchRes.ok) {
        const results = await searchRes.json();
        if (Array.isArray(results) && results.length > 0) {
          record =
            results.find((r) => r.syncedLyrics) ||
            results.find((r) => r.plainLyrics) ||
            results[0];
        }
      }
    }

    if (requestId !== latestLyricsRequestId) return;

    if (record?.syncedLyrics) {
      const syncedLines = parseLrcLyrics(record.syncedLyrics);
      if (syncedLines.length > 0) {
        songs[songIndex].lyrics = syncedLines;
        songs[songIndex].isSyncedLyrics = true;
        lyricsCache.set(cacheKey, { lines: syncedLines, isSynced: true });
        saveLyricsCache();
        lastActiveLyricIdx = -1;
        renderLyricsLines(syncedLines, true);
        return;
      }
    }

    if (record?.plainLyrics) {
      const plainLines = record.plainLyrics
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((text) => ({ time: 0, text }));

      songs[songIndex].lyrics = plainLines;
      songs[songIndex].isSyncedLyrics = false;
      lyricsCache.set(cacheKey, { lines: plainLines, isSynced: false });
      saveLyricsCache();
      renderLyricsLines(plainLines, false);
      return;
    }

    // Fallback if no lyrics found on LRCLIB
    renderLyricsLines([], false);
  } catch {
    if (requestId === latestLyricsRequestId) {
      renderLyricsLines(song.lyrics || [], true);
    }
  }
}

function loadSong(index, autoPlay = false) {
  currentIdx = (index + songs.length) % songs.length;
  const song = songs[currentIdx];
  lastActiveLyricIdx = -1;

  trackTitle.textContent = song.title;
  trackArtist.textContent = song.artist;
  writtenByText.textContent = song.writtenBy || "";

  if (audioBadge) {
    audioBadge.innerHTML = song.ytVideoId
      ? `<i class="ri-youtube-fill text-[12px] text-rose-400"></i><span>YouTube Stream</span>`
      : `<i class="ri-sound-module-line text-[11px]"></i><span>Lossless</span>`;
  }

  albumCover.onload = () =>
    updateAmbientWaveFromImage(albumCover, song.fallbackColors);
  albumCover.onerror = () => {
    waveLayer1.style.background = `radial-gradient(circle at 30% 35%, ${song.fallbackColors[0]}, transparent 60%)`;
    waveLayer2.style.background = `radial-gradient(circle at 72% 68%, ${song.fallbackColors[1]}, transparent 62%)`;
  };
  albumCover.src = song.cover;

  // Stop both engines cleanly before switching
  audio.pause();
  stopYtProgressLoop();
  if (isYtReady && typeof ytPlayer.stopVideo === "function") {
    ytPlayer.stopVideo();
  }

  if (song.ytVideoId) {
    activeEngine = "youtube";
    if (isYtReady) {
      if (autoPlay) {
        ytPlayer.loadVideoById({
          videoId: song.ytVideoId,
          suggestedQuality: "small",
        });
        setPlayPauseUI(true);
      } else {
        ytPlayer.cueVideoById({
          videoId: song.ytVideoId,
          suggestedQuality: "small",
        });
        setPlayPauseUI(false);
      }
    } else {
      setPlayPauseUI(false);
    }
  } else {
    activeEngine = "html5";
    audio.crossOrigin = "anonymous";
    audio.src = song.audio;
    audio.currentTime = 0;
    audio.load();
    if (autoPlay) {
      startPlayback();
    } else {
      setPlayPauseUI(false);
    }
  }

  fetchAndRenderLyrics(song, currentIdx);

  updateTimeline(0, song.duration);
  updateFavoriteUI();
  updateMediaSession(song);
  savePlayerState();
  applyPlaybackRate(SPEED_OPTIONS[currentSpeedIdx]);
  if (queueFilterMode !== "online") {
    renderQueue(queueSearchInput?.value || "");
  }
}

audio.addEventListener("loadedmetadata", () => {
  if (
    activeEngine === "html5" &&
    isFinite(audio.duration) &&
    audio.duration > 0
  ) {
    songs[currentIdx].duration = Math.round(audio.duration);
    updateTimeline(audio.currentTime, audio.duration);
    if (isQueueOpen && queueFilterMode !== "online") {
      renderQueue(queueSearchInput.value);
    }
  }
});

audio.addEventListener("error", () => {
  if (activeEngine === "html5") {
    setPlayPauseUI(false);
    showToast(
      `"${songs[currentIdx]?.title}" link blocked — Online ya Local MP3 try karo`,
    );
  }
});

function updateTimeline(currentSec, totalSec) {
  const duration =
    isFinite(totalSec) && totalSec > 0 ? totalSec : songs[currentIdx].duration;
  const pct =
    duration > 0
      ? Math.min(100, Math.max(0, (currentSec / duration) * 100))
      : 0;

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
      lines[activeIndex].scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }
}

window.seekToLyric = function (timeSec) {
  seekToSecond(timeSec);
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
  if (isAutoEnded && sleepMode === "end_of_track") {
    pausePlayback();
    updateTimeline(0, songs[currentIdx].duration);
    sleepMode = "off";
    updateSleepMenuLabel();
    showToast("Sleep Timer: Track complete — playback stopped");
    return;
  }

  const nextIndex = getNextSongIndex(isAutoEnded);
  if (nextIndex === -1) {
    pausePlayback();
    updateTimeline(0, songs[currentIdx].duration);
    return;
  }
  loadSong(nextIndex, true);
}

playPauseBtn.addEventListener("click", () => {
  if (isPlaying) {
    pausePlayback();
  } else {
    startPlayback();
  }
});

nextBtn.addEventListener("click", () => playNextSong(false));

prevBtn.addEventListener("click", () => {
  if (getCurrentTimeSec() > 3) {
    seekToSecond(0);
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

audio.addEventListener("ended", () => {
  if (activeEngine === "html5") playNextSong(true);
});

// =========================================================
// SCRUBBER & VOLUME CONTROLS
// =========================================================
audio.addEventListener("timeupdate", () => {
  if (activeEngine === "html5" && !isScrubbing) {
    updateTimeline(audio.currentTime, getCurrentDurationSec());
  }
});

progressSlider.addEventListener("input", (e) => {
  isScrubbing = true;
  const total = getCurrentDurationSec();
  updateTimeline((parseFloat(e.target.value) / 100) * total, total);
});

progressSlider.addEventListener("change", (e) => {
  const total = getCurrentDurationSec();
  const newTime = (parseFloat(e.target.value) / 100) * total;
  seekToSecond(newTime);
  isScrubbing = false;
});

scrubberWrapper.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const current = getCurrentTimeSec();
    seekToSecond(current + (e.deltaY < 0 ? 5 : -5));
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
// LOCAL MP3 LOADER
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
// ONLINE SEARCH (YouTube Link Paste + YouTube API v3 + iTunes Fallback)
// =========================================================
function extractYouTubeId(input) {
  const regex =
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
  const match = input.match(regex);
  return match ? match[1] : null;
}

const JIOSAAVN_MIRRORS = [
  "https://saavn.dev/api/search/songs",
  "https://jiosaavn-api-privatecvc2.vercel.app/search/songs",
  "https://saavn.sumit.co/api/search/songs",
];

function decodeHtmlEntities(str = "") {
  return String(str)
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

async function fetchJioSaavnSongs(query) {
  for (const baseUrl of JIOSAAVN_MIRRORS) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const res = await fetch(
        `${baseUrl}?query=${encodeURIComponent(query)}&limit=15`,
        { signal: controller.signal },
      );
      clearTimeout(timeoutId);

      if (!res.ok) continue;
      const json = await res.json();

      // Different mirrors return results in slightly different shapes
      const rawList = json?.data?.results || json?.results || json?.data || [];
      if (!Array.isArray(rawList) || rawList.length === 0) continue;

      const mapped = rawList
        .map((item) => {
          const downloads = item.downloadUrl || item.media_url || [];
          let streamUrl = "";

          if (Array.isArray(downloads) && downloads.length > 0) {
            const best =
              downloads.find((d) => d.quality === "320kbps") ||
              downloads.find((d) => d.quality === "160kbps") ||
              downloads[downloads.length - 1];
            streamUrl = best?.url || best?.link || "";
          } else if (typeof downloads === "string") {
            streamUrl = downloads;
          }

          if (!streamUrl) return null;

          const images = item.image || [];
          const coverUrl = Array.isArray(images)
            ? images[images.length - 1]?.url ||
              images[images.length - 1]?.link ||
              "./Apple_music_logo.webp"
            : typeof images === "string"
              ? images.replace("150x150", "500x500")
              : "./Apple_music_logo.webp";

          const title = decodeHtmlEntities(
            item.name || item.title || "Unknown",
          );
          const artist = decodeHtmlEntities(
            item.artists?.primary?.map((a) => a.name).join(", ") ||
              item.primaryArtists ||
              item.subtitle ||
              "JioSaavn Stream",
          );
          const album = decodeHtmlEntities(
            item.album?.name || item.album || "Single",
          );

          return {
            title,
            artist,
            writtenBy: `Album: ${album} (JioSaavn Full Stream)`,
            duration: Number(item.duration) || 210,
            cover: coverUrl,
            fallbackColors: [
              "rgba(244, 63, 94, 0.45)",
              "rgba(56, 189, 248, 0.4)",
            ],
            audio: streamUrl,
            isFullStream: true,
            lyrics: [
              { time: 0, text: `${title} — ${artist}` },
              { time: 5, text: "Streaming full-length audio..." },
            ],
          };
        })
        .filter(Boolean);

      if (mapped.length > 0) return mapped;
    } catch {
      // Try next mirror if timeout/CORS/down
    }
  }
  return [];
}

async function fetchYouTubeVideos(query) {
  const ytUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=12&q=${encodeURIComponent(
    query,
  )}&key=${YOUTUBE_API_KEY}`;

  const res = await fetch(ytUrl);
  const data = await res.json();

  if (!res.ok) {
    const reason = data?.error?.errors?.[0]?.reason || res.status;
    throw new Error(reason);
  }
  return Array.isArray(data.items) ? data.items : [];
}

async function searchOnlineTracks(term) {
  const cleanTerm = term.trim();
  const currentSearchId = ++latestSearchId;

  if (!cleanTerm) {
    queueList.innerHTML = `<p class="text-xs text-white/40 text-center py-6">Song ka naam type karo ya YouTube link paste karo...</p>`;
    return;
  }

  // 1. Direct YouTube URL Paste (0 API quota used)
  const pastedId = extractYouTubeId(cleanTerm);
  if (pastedId) {
    onlineSearchResults = [
      {
        title: `YouTube Track (${pastedId})`,
        artist: "YouTube Full Stream",
        writtenBy: "Source: YouTube Full Stream",
        duration: 240,
        cover: `https://i.ytimg.com/vi/${pastedId}/hqdefault.jpg`,
        fallbackColors: ["rgba(239, 68, 68, 0.45)", "rgba(30, 41, 59, 0.5)"],
        ytVideoId: pastedId,
        isFullStream: true,
        lyrics: [{ time: 0, text: "Streaming full-length YouTube audio..." }],
      },
    ];
    renderOnlineResultsList(onlineSearchResults);
    return;
  }

  // 2. Persistent Cache Check
  const cacheKey = `saavn_${cleanTerm.toLowerCase()}`;
  if (searchCache.has(cacheKey)) {
    onlineSearchResults = searchCache.get(cacheKey);
    renderOnlineResultsList(onlineSearchResults);
    return;
  }

  queueList.innerHTML = `<p class="text-xs text-white/50 text-center py-6 animate-pulse">Searching "${cleanTerm}"...</p>`;

  // 3. Primary Engine: Multi-Mirror JioSaavn Full-Length Search (No Quota Limit)
  const saavnTracks = await fetchJioSaavnSongs(cleanTerm);
  if (currentSearchId !== latestSearchId) return;

  if (saavnTracks.length > 0) {
    onlineSearchResults = saavnTracks;
    searchCache.set(cacheKey, onlineSearchResults);
    saveSearchCache();
    renderOnlineResultsList(onlineSearchResults);
    return;
  }

  // 4. Secondary Engine: YouTube Data API v3
  if (YOUTUBE_API_KEY) {
    try {
      const items = await fetchYouTubeVideos(`${cleanTerm} song`);
      if (currentSearchId !== latestSearchId) return;

      if (items.length > 0) {
        onlineSearchResults = items.map((item) => {
          const decodedTitle = decodeHtmlEntities(item.snippet.title);
          return {
            title: decodedTitle,
            artist: item.snippet.channelTitle.replace(" - Topic", ""),
            writtenBy: "YouTube Full-Length Stream",
            duration: 210,
            cover:
              item.snippet.thumbnails?.high?.url ||
              item.snippet.thumbnails?.medium?.url ||
              "./Apple_music_logo.webp",
            fallbackColors: [
              "rgba(244, 63, 94, 0.45)",
              "rgba(56, 189, 248, 0.4)",
            ],
            ytVideoId: item.id.videoId,
            isFullStream: true,
            lyrics: [
              { time: 0, text: decodedTitle },
              { time: 5, text: "Streaming full-length audio via YouTube..." },
            ],
          };
        });

        searchCache.set(cacheKey, onlineSearchResults);
        saveSearchCache();
        renderOnlineResultsList(onlineSearchResults);
        return;
      }
    } catch {
      // Silently move to iTunes fallback
    }
  }

  // 5. Final Fallback: iTunes 30s Previews
  if (currentSearchId === latestSearchId) {
    await searchItunesFallback(cleanTerm);
  }
}

async function searchItunesFallback(cleanTerm) {
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanTerm)}&media=music&entity=song&limit=15`;
    const res = await fetch(url);
    const data = await res.json();

    onlineSearchResults = (data.results || [])
      .filter((item) => item.previewUrl)
      .map((item) => ({
        title: item.trackName,
        artist: `${item.artistName} — ${item.collectionName}`,
        writtenBy: `Album: ${item.collectionName} (30s Preview)`,
        duration: 30,
        cover: item.artworkUrl100.replace("100x100bb", "600x600bb"),
        fallbackColors: ["rgba(244, 63, 94, 0.45)", "rgba(56, 189, 248, 0.4)"],
        audio: item.previewUrl,
        isFullStream: false,
        lyrics: [
          { time: 0, text: `${item.trackName} — ${item.artistName}` },
          { time: 5, text: "Streaming 30s official preview..." },
        ],
      }));

    if (onlineSearchResults.length === 0) {
      queueList.innerHTML = `<p class="text-xs text-white/40 text-center py-6">"${cleanTerm}" ke liye koi track nahi mila</p>`;
      return;
    }

    renderOnlineResultsList(onlineSearchResults);
  } catch {
    queueList.innerHTML = `<p class="text-xs text-rose-400/80 text-center py-6">Search karte waqt network error aaya</p>`;
  }
}

function renderOnlineResultsList(results) {
  queueList.innerHTML = results
    .map(
      (song, idx) => `
      <div class="w-full flex items-center gap-2 p-2 rounded-xl hover:bg-white/[0.08] text-white/80 transition">
        <button
          onclick="playOnlineTrack(${idx}, 'now')"
          class="flex items-center gap-3 min-w-0 flex-1 text-left"
        >
          <img
            src="${song.cover}"
            alt="${song.title}"
            class="w-10 h-10 rounded-lg object-cover shrink-0"
          />
          <div class="min-w-0 flex-1">
            <div class="text-xs font-semibold truncate text-white flex items-center gap-1.5">
              <span class="truncate">${song.title}</span>
              <span class="text-[9px] px-1.5 py-0.5 rounded ${
                song.isFullStream
                  ? "bg-rose-500/20 text-rose-300"
                  : "bg-white/10 text-white/60"
              } shrink-0">
                ${song.isFullStream ? "FULL" : "30s"}
              </span>
            </div>
            <div class="text-[11px] text-white/50 truncate">${song.artist}</div>
          </div>
        </button>
        <button
          onclick="playOnlineTrack(${idx}, 'next')"
          class="px-2 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] font-medium text-white/80 hover:text-white shrink-0 transition"
          title="Play Next"
        >
          Next
        </button>
        <button
          onclick="playOnlineTrack(${idx}, 'queue')"
          class="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white/75 hover:text-white flex items-center justify-center shrink-0 transition"
          title="Add to Queue"
        >
          <i class="ri-add-line text-sm"></i>
        </button>
      </div>
    `,
    )
    .join("");
}

window.playOnlineTrack = function (resultIndex, mode = "now", isRetry = false) {
  const selected = onlineSearchResults[resultIndex];
  if (!selected) return;

  if (!isRetry) {
    ytErrorRetries = 0;
  }
  activeOnlineResultIdx = resultIndex;

  let existingIndex = songs.findIndex((s) =>
    selected.ytVideoId
      ? s.ytVideoId === selected.ytVideoId
      : s.title === selected.title && s.audio === selected.audio,
  );

  const trackObj = { ...selected, isSavedOnline: true };

  if (mode === "next") {
    const insertAt = Math.min(songs.length, currentIdx + 1);
    if (existingIndex !== -1 && existingIndex !== currentIdx) {
      const [moved] = songs.splice(existingIndex, 1);
      const adjustedInsert = existingIndex < insertAt ? insertAt - 1 : insertAt;
      songs.splice(adjustedInsert, 0, moved);
    } else if (existingIndex === -1) {
      songs.splice(insertAt, 0, trackObj);
    }
    persistOnlineTracks();
    showToast(`"${selected.title}" agla play hoga`);
    return;
  }

  if (existingIndex === -1) {
    songs.push(trackObj);
    existingIndex = songs.length - 1;
    persistOnlineTracks();
  }

  if (mode === "now") {
    loadSong(existingIndex, true);
  } else {
    showToast(`"${selected.title}" queue mein add ho gaya`);
  }
};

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
  if (isQueueOpen && queueFilterMode !== "online") {
    renderQueue(queueSearchInput.value);
  }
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

// =========================================================
// PLAYBACK SPEED & SLEEP TIMER (DYNAMIC CONTEXT MENU ITEMS)
// =========================================================
const SPEED_OPTIONS = [1, 1.25, 1.5, 0.75];
let currentSpeedIdx = 0;

let sleepTimerId = null;
let sleepMode = "off"; // "off" | "15" | "30" | "end_of_track"
let speedMenuBtn = null;
let sleepMenuBtn = null;

function applyPlaybackRate(rate) {
  audio.playbackRate = rate;
  if (isYtReady && typeof ytPlayer?.setPlaybackRate === "function") {
    try {
      ytPlayer.setPlaybackRate(rate);
    } catch {
      // Ignore if current video doesn't support custom rate
    }
  }
}

function updateSleepMenuLabel() {
  if (!sleepMenuBtn) return;
  const labels = {
    off: "Sleep Timer: Off",
    15: "Sleep Timer: 15 min",
    30: "Sleep Timer: 30 min",
    end_of_track: "Sleep Timer: End of Track",
  };
  sleepMenuBtn.innerHTML = `<i class="ri-moon-line text-sm text-indigo-300"></i><span>${labels[sleepMode]}</span>`;
}

function cycleSleepTimer() {
  clearTimeout(sleepTimerId);
  sleepTimerId = null;

  if (sleepMode === "off") {
    sleepMode = "15";
    sleepTimerId = setTimeout(
      () => {
        pausePlayback();
        sleepMode = "off";
        updateSleepMenuLabel();
        showToast("Sleep Timer: Playback paused (15 min)");
      },
      15 * 60 * 1000,
    );
    showToast("Sleep Timer set: 15 minutes");
  } else if (sleepMode === "15") {
    sleepMode = "30";
    sleepTimerId = setTimeout(
      () => {
        pausePlayback();
        sleepMode = "off";
        updateSleepMenuLabel();
        showToast("Sleep Timer: Playback paused (30 min)");
      },
      30 * 60 * 1000,
    );
    showToast("Sleep Timer set: 30 minutes");
  } else if (sleepMode === "30") {
    sleepMode = "end_of_track";
    showToast("Sleep Timer: Current song ke baad ruk jayega");
  } else {
    sleepMode = "off";
    showToast("Sleep Timer: Off");
  }

  updateSleepMenuLabel();
}

const EQ_PRESETS = [
  { name: "Flat", bass: 0, mid: 0, treble: 0 },
  { name: "Bass Boost", bass: 8, mid: -1, treble: 1 },
  { name: "Vocal Clear", bass: -2, mid: 5, treble: 2 },
  { name: "Treble Boost", bass: 0, mid: 1, treble: 6 },
];
let currentEqIdx = 0;
let eqMenuBtn = null;

function applyEqPreset(preset) {
  if (!bassFilter || !midFilter || !trebleFilter || !audioCtx) return;
  const now = audioCtx.currentTime;
  bassFilter.gain.setTargetAtTime(preset.bass, now, 0.05);
  midFilter.gain.setTargetAtTime(preset.mid, now, 0.05);
  trebleFilter.gain.setTargetAtTime(preset.treble, now, 0.05);
}

function initExtraContextMenuControls() {
  if (!contextMenu) return;

  const divider = document.createElement("div");
  divider.className = "h-px bg-white/10 my-1";
  contextMenu.appendChild(divider);

  speedMenuBtn = document.createElement("button");
  speedMenuBtn.type = "button";
  speedMenuBtn.className =
    "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-white/80 hover:text-white hover:bg-white/10 transition text-left";
  speedMenuBtn.innerHTML = `<i class="ri-speed-up-line text-sm text-rose-400"></i><span>Speed: 1.0x</span>`;
  speedMenuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    currentSpeedIdx = (currentSpeedIdx + 1) % SPEED_OPTIONS.length;
    const rate = SPEED_OPTIONS[currentSpeedIdx];
    applyPlaybackRate(rate);
    speedMenuBtn.innerHTML = `<i class="ri-speed-up-line text-sm text-rose-400"></i><span>Speed: ${rate}x</span>`;
    showToast(`Playback Speed: ${rate}x`);
  });
  contextMenu.appendChild(speedMenuBtn);

  eqMenuBtn = document.createElement("button");
  eqMenuBtn.type = "button";
  eqMenuBtn.className =
    "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-white/80 hover:text-white hover:bg-white/10 transition text-left";
  eqMenuBtn.innerHTML = `<i class="ri-equalizer-line text-sm text-emerald-400"></i><span>EQ: Flat</span>`;
  eqMenuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    currentEqIdx = (currentEqIdx + 1) % EQ_PRESETS.length;
    const preset = EQ_PRESETS[currentEqIdx];
    applyEqPreset(preset);
    eqMenuBtn.innerHTML = `<i class="ri-equalizer-line text-sm text-emerald-400"></i><span>EQ: ${preset.name}</span>`;
    if (audio.src?.startsWith("blob:")) {
      showToast(`Equalizer: ${preset.name}`);
    } else {
      showToast(`EQ: ${preset.name} (Active on Local MP3s)`);
    }
  });
  contextMenu.appendChild(eqMenuBtn);

  sleepMenuBtn = document.createElement("button");
  sleepMenuBtn.type = "button";
  sleepMenuBtn.className =
    "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-white/80 hover:text-white hover:bg-white/10 transition text-left";
  updateSleepMenuLabel();
  sleepMenuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    cycleSleepTimer();
  });
  contextMenu.appendChild(sleepMenuBtn);
}

initExtraContextMenuControls();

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
// UP NEXT QUEUE & TABS (ALL / FAVORITES / ONLINE)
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
        <div
          class="w-full flex items-center gap-2 p-2 rounded-xl transition ${
            isCurrent
              ? "bg-white/15 text-white ring-1 ring-white/15"
              : "hover:bg-white/[0.08] text-white/75"
          }"
        >
          <button
            onclick="playFromQueue(${song.originalIndex})"
            class="flex items-center gap-3 min-w-0 flex-1 text-left"
          >
            <img
              src="${song.cover}"
              alt="${song.title}"
              class="w-10 h-10 rounded-lg object-cover shrink-0"
            />
            <div class="min-w-0 flex-1">
              <div class="text-xs font-semibold truncate flex items-center gap-1.5">
                <span class="truncate">${song.title}</span>
                ${isCurrent ? '<i class="ri-volume-up-fill text-[11px] text-rose-400 shrink-0"></i>' : ""}
              </div>
              <div class="text-[11px] text-white/50 truncate">${song.artist}</div>
            </div>
          </button>
          <span class="text-[10px] text-white/40 tabular-nums shrink-0">
            ${formatTime(song.duration)}
          </span>
          ${
            song.isSavedOnline && !isCurrent
              ? `<button
                  onclick="removeFromQueue(${song.originalIndex})"
                  class="w-6 h-6 rounded-full hover:bg-rose-500/20 text-white/40 hover:text-rose-400 flex items-center justify-center shrink-0 transition"
                  title="Remove from Queue"
                >
                  <i class="ri-close-line text-sm"></i>
                </button>`
              : ""
          }
        </div>
      `;
    })
    .join("");
}

window.removeFromQueue = function (index) {
  if (index < 0 || index >= songs.length || index === currentIdx) return;
  const [removed] = songs.splice(index, 1);
  if (index < currentIdx) {
    currentIdx--;
  }
  persistOnlineTracks();
  savePlayerState();
  renderQueue(queueSearchInput?.value || "");
  showToast(`Removed "${removed.title}"`);
};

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
    if (queueFilterMode === "online") {
      searchOnlineTracks(queueSearchInput.value);
    } else {
      renderQueue(queueSearchInput.value);
    }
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

function setQueueFilter(mode) {
  queueFilterMode = mode;

  const tabs = [
    { el: queueFilterAll, active: mode === "all" },
    { el: queueFilterFav, active: mode === "favorites" },
    { el: queueFilterOnline, active: mode === "online" },
  ];

  tabs.forEach(({ el, active }) => {
    if (!el) return;
    el.classList.toggle("bg-white/15", active);
    el.classList.toggle("text-white", active);
    el.classList.toggle("text-white/55", !active);
  });

  if (mode === "online") {
    queueSearchInput.placeholder = YOUTUBE_API_KEY
      ? "Search YouTube songs or paste link..."
      : "Paste YouTube link or search preview...";
    searchOnlineTracks(queueSearchInput.value);
    queueSearchInput.focus();
  } else {
    queueSearchInput.placeholder = "Search song or artist...";
    renderQueue(queueSearchInput.value);
  }
}

queueFilterAll.addEventListener("click", () => setQueueFilter("all"));
queueFilterFav.addEventListener("click", () => setQueueFilter("favorites"));
queueFilterOnline?.addEventListener("click", () => setQueueFilter("online"));

queueSearchInput.addEventListener("input", (e) => {
  const val = e.target.value;
  if (queueFilterMode === "online") {
    clearTimeout(onlineSearchDebounce);
    onlineSearchDebounce = setTimeout(() => searchOnlineTracks(val), 850);
  } else {
    renderQueue(val);
  }
});

queueSearchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && queueFilterMode === "online") {
    clearTimeout(onlineSearchDebounce);
    searchOnlineTracks(e.target.value);
  }
});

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
      seekToSecond(getCurrentTimeSec() + 5);
      break;
    case "ArrowLeft":
      e.preventDefault();
      seekToSecond(getCurrentTimeSec() - 5);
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

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
// =========================================================
// STEP 4.3: CURATED MOOD & TRENDING QUICK-CHIPS
// =========================================================
const MOOD_CHIPS = [
  { label: "Trending Hindi", query: "Trending Hindi songs" },
  { label: "Punjabi Hits", query: "Yo Yo Honey Singh" },
  { label: "Lo-Fi Chill", query: "Hindi Lofi chill" },
  { label: "90s Bollywood", query: "90s Bollywood hits" },
  { label: "Workout Bass", query: "Punjabi gym bass songs" },
];

function initMoodQuickChips() {
  if (!queueSearchInput || !queueSearchInput.parentElement) return;
  if (document.getElementById("moodChipsContainer")) return;

  const chipsWrapper = document.createElement("div");
  chipsWrapper.id = "moodChipsContainer";
  chipsWrapper.className =
    "flex items-center gap-1.5 overflow-x-auto pb-2 mb-1 no-scrollbar";
  chipsWrapper.style.scrollbarWidth = "none";

  MOOD_CHIPS.forEach((chip) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = chip.label;
    btn.className =
      "px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-rose-500/25 border border-white/10 hover:border-rose-400/40 text-[11px] font-medium text-white/75 hover:text-white whitespace-nowrap shrink-0 transition";
    btn.addEventListener("click", () => {
      // Switch to Online tab if filter buttons exist
      const onlineTabBtn = document.querySelector('[data-filter="online"]');
      if (onlineTabBtn) onlineTabBtn.click();

      queueSearchInput.value = chip.query;
      queueSearchInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    chipsWrapper.appendChild(btn);
  });

  queueSearchInput.parentElement.insertAdjacentElement("afterend", chipsWrapper);
}

initMoodQuickChips();

// =========================================================
// STEP 4.4: KEYBOARD SHORTCUTS CHEAT-SHEET MODAL ('?' KEY)
// =========================================================
function initShortcutsModal() {
  if (document.getElementById("shortcutsModal")) return;

  const modal = document.createElement("div");
  modal.id = "shortcutsModal";
  modal.className =
    "fixed inset-0 z-50 hidden items-center justify-center bg-black/70 backdrop-blur-md p-4";

  modal.innerHTML = `
    <div class="w-full max-w-sm rounded-3xl bg-zinc-900/95 border border-white/15 p-5 shadow-2xl text-white">
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <i class="ri-keyboard-box-line text-rose-400 text-lg"></i>
          <h3 class="text-sm font-bold tracking-tight">Keyboard Shortcuts</h3>
        </div>
        <button id="closeShortcutsBtn" class="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/70 hover:text-white transition">
          <i class="ri-close-line text-base"></i>
        </button>
      </div>
      <div class="space-y-2.5 text-xs">
        <div class="flex justify-between items-center py-1 border-b border-white/5">
          <span class="text-white/65">Play / Pause</span>
          <kbd class="px-2 py-0.5 rounded bg-white/10 font-mono text-[11px]">Space</kbd>
        </div>
        <div class="flex justify-between items-center py-1 border-b border-white/5">
          <span class="text-white/65">Seek ±5 Seconds</span>
          <kbd class="px-2 py-0.5 rounded bg-white/10 font-mono text-[11px]">← / →</kbd>
        </div>
        <div class="flex justify-between items-center py-1 border-b border-white/5">
          <span class="text-white/65">Volume Up / Down</span>
          <kbd class="px-2 py-0.5 rounded bg-white/10 font-mono text-[11px]">↑ / ↓</kbd>
        </div>
        <div class="flex justify-between items-center py-1 border-b border-white/5">
          <span class="text-white/65">Mute / Unmute</span>
          <kbd class="px-2 py-0.5 rounded bg-white/10 font-mono text-[11px]">M</kbd>
        </div>
        <div class="flex justify-between items-center py-1 border-b border-white/5">
          <span class="text-white/65">Toggle Lyrics</span>
          <kbd class="px-2 py-0.5 rounded bg-white/10 font-mono text-[11px]">L</kbd>
        </div>
        <div class="flex justify-between items-center py-1 border-b border-white/5">
          <span class="text-white/65">Toggle Queue / Search</span>
          <kbd class="px-2 py-0.5 rounded bg-white/10 font-mono text-[11px]">Q</kbd>
        </div>
        <div class="flex justify-between items-center py-1">
          <span class="text-white/65">Show / Hide Shortcuts</span>
          <kbd class="px-2 py-0.5 rounded bg-white/10 font-mono text-[11px]">?</kbd>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const closeModal = () => {
    modal.classList.add("hidden");
    modal.classList.remove("flex");
  };

  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
  document
    .getElementById("closeShortcutsBtn")
    ?.addEventListener("click", closeModal);

  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (e.key === "?") {
      e.preventDefault();
      const isHidden = modal.classList.contains("hidden");
      modal.classList.toggle("hidden", !isHidden);
      modal.classList.toggle("flex", isHidden);
    } else if (e.key === "Escape" && !modal.classList.contains("hidden")) {
      closeModal();
    }
  });
}

initShortcutsModal();
// =========================================================
// STEP 5.1: LIVE FREQUENCY SPECTRUM BARS
// =========================================================
const SPECTRUM_BAR_COUNT = 20;
let spectrumBars = [];
let spectrumRafId = null;

function initSpectrumVisualizer() {
  if (!albumCover || !albumCover.parentElement) return;
  if (document.getElementById("liveSpectrumBarContainer")) return;

  const wrapper = document.createElement("div");
  wrapper.id = "liveSpectrumBarContainer";
  wrapper.className =
    "mt-3 flex items-end justify-center gap-1 h-6 px-4 opacity-85 pointer-events-none select-none";

  for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
    const bar = document.createElement("span");
    bar.className =
      "w-1 rounded-full bg-gradient-to-t from-rose-500/80 via-pink-400/90 to-white/90 transition-transform duration-75 origin-bottom";
    bar.style.height = "100%";
    bar.style.transform = "scaleY(0.15)";
    wrapper.appendChild(bar);
    spectrumBars.push(bar);
  }

  albumCover.parentElement.insertAdjacentElement("afterend", wrapper);
}

function startSpectrumLoop() {
  if (spectrumRafId || spectrumBars.length === 0) return;

  const tick = (ts) => {
    if (!isPlaying) {
      spectrumRafId = null;
      spectrumBars.forEach((bar) => {
        bar.style.transform = "scaleY(0.15)";
      });
      return;
    }

    let usedRealAudio = false;

    if (
      activeEngine === "html5" &&
      isWebAudioConnected &&
      analyserNode &&
      freqDataArray
    ) {
      analyserNode.getByteFrequencyData(freqDataArray);
      // Check if analyser actually has non-zero audio data
      let totalEnergy = 0;
      for (let j = 0; j < 12; j++) totalEnergy += freqDataArray[j];

      if (totalEnergy > 15) {
        usedRealAudio = true;
        const step = Math.max(
          1,
          Math.floor((freqDataArray.length * 0.65) / SPECTRUM_BAR_COUNT),
        );
        for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
          const val = freqDataArray[i * step] || 0;
          const norm = Math.max(0.16, Math.min(1, val / 210));
          spectrumBars[i].style.transform = `scaleY(${norm.toFixed(2)})`;
        }
      }
    }

    if (!usedRealAudio) {
      // Smooth dynamic wave when stream has no CORS frequency access
      const t = ts * 0.007;
      const mid = (SPECTRUM_BAR_COUNT - 1) / 2;
      for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
        const dist = Math.abs(i - mid) / mid;
        const wave =
          0.42 +
          0.36 * Math.sin(t + i * 0.6) +
          0.22 * Math.cos(t * 1.7 - i * 0.45);
        const norm = Math.max(0.16, Math.min(0.98, wave * (1 - dist * 0.4)));
        spectrumBars[i].style.transform = `scaleY(${norm.toFixed(2)})`;
      }
    }

    spectrumRafId = requestAnimationFrame(tick);
  };

  spectrumRafId = requestAnimationFrame(tick);
}

initSpectrumVisualizer();

// =========================================================
// STEP 5.2: SMOOTH AUDIO FADE-OUT / FADE-IN TRANSITIONS
// =========================================================
let isAutoFadeEnabled = true;
let fadeMenuBtn = null;
let isFadingOut = false;

function getTargetVolume() {
  if (!volumeSlider) return 1;
  const val = parseFloat(volumeSlider.value);
  return Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : 1;
}

function fadeAudioIn(durationMs = 900) {
  if (!isAutoFadeEnabled || activeEngine !== "html5") return;
  const targetVol = getTargetVolume();
  if (targetVol <= 0.02 || audio.muted) return;

  audio.volume = 0.05;
  const steps = 18;
  const stepTime = durationMs / steps;
  let count = 0;

  const timer = setInterval(() => {
    count++;
    if (!isPlaying || count >= steps) {
      audio.volume = targetVol;
      clearInterval(timer);
      return;
    }
    audio.volume = Math.min(targetVol, 0.05 + ((targetVol - 0.05) * count) / steps);
  }, stepTime);
}

audio.addEventListener("timeupdate", () => {
  if (!isAutoFadeEnabled || activeEngine !== "html5" || !isPlaying) return;
  if (!Number.isFinite(audio.duration) || audio.duration <= 8) return;

  const remaining = audio.duration - audio.currentTime;
  const targetVol = getTargetVolume();

  if (remaining <= 3.0 && remaining > 0.1 && targetVol > 0.02 && !audio.muted) {
    isFadingOut = true;
    const ratio = Math.max(0.05, remaining / 3.0);
    audio.volume = Math.max(0.02, targetVol * ratio);
  } else if (isFadingOut && remaining > 3.0) {
    isFadingOut = false;
    audio.volume = targetVol;
  }
});

audio.addEventListener("ended", () => {
  isFadingOut = false;
  audio.volume = getTargetVolume();
});

// =========================================================
// STEP 5.3: SHAREABLE APPLE MUSIC STORY CARD GENERATOR
// =========================================================
async function generateAndDownloadStoryCard() {
  const song = songs[currentIdx];
  if (!song) return;

  showToast("Story card ban raha hai...");

  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");

  // 1. Rich Dark Apple Music Gradient Background
  const bgGrad = ctx.createLinearGradient(0, 0, 1080, 1920);
  bgGrad.addColorStop(0, "#1f1024");
  bgGrad.addColorStop(0.5, "#111116");
  bgGrad.addColorStop(1, "#2a0e18");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1080, 1920);

  // Soft ambient glow behind artwork
  const glow = ctx.createRadialGradient(540, 740, 80, 540, 740, 520);
  glow.addColorStop(0, "rgba(244, 63, 94, 0.35)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1080, 1920);

  // 2. Glassmorphism Card Container
  const cardX = 120;
  const cardY = 300;
  const cardW = 840;
  const cardH = 1240;
  const radius = 56;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, radius);
  ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.stroke();
  ctx.restore();

  // 3. Load Album Cover (CORS-safe fallback to logo)
  const loadImg = (src) =>
    new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  let artImg = await loadImg(song.cover);
  if (!artImg) artImg = await loadImg("./Apple_music_logo.webp");

  const artSize = 660;
  const artX = (1080 - artSize) / 2;
  const artY = 390;

  if (artImg) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(artX, artY, artSize, artSize, 40);
    ctx.clip();
    ctx.drawImage(artImg, artX, artY, artSize, artSize);
    ctx.restore();
  }

  // 4. Song Title & Artist Typography
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 54px -apple-system, BlinkMacSystemFont, sans-serif";
  const cleanTitle =
    song.title.length > 26 ? song.title.slice(0, 25) + "…" : song.title;
  ctx.fillText(cleanTitle, 540, 1165);

  ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
  ctx.font = "500 38px -apple-system, BlinkMacSystemFont, sans-serif";
  const cleanArtist =
    song.artist.length > 32 ? song.artist.slice(0, 31) + "…" : song.artist;
  ctx.fillText(cleanArtist, 540, 1230);

  // Decorative static equalizer bar accent
  const barHeights = [22, 42, 64, 36, 78, 52, 86, 48, 70, 34, 56, 26];
  const barStartX = 540 - (barHeights.length * 24) / 2;
  barHeights.forEach((h, idx) => {
    ctx.fillStyle = idx % 2 === 0 ? "#fb7185" : "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.roundRect(barStartX + idx * 24, 1340 - h / 2, 10, h, 5);
    ctx.fill();
  });

  // 5. Footer Apple Music UI Badge
  ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
  ctx.font = "600 28px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("NOW PLAYING • APPLE MUSIC UI", 540, 1465);

  // Trigger Download
  const link = document.createElement("a");
  const safeName = song.title.replace(/[^a-z0-9]/gi, "_").toLowerCase();
  link.download = `${safeName || "track"}_story_card.png`;
  link.href = canvas.toDataURL("image/png");
  link.click();

  showToast("Story Card download ho gaya!");
}

function initPhase5ContextButtons() {
  if (!contextMenu) return;

  fadeMenuBtn = document.createElement("button");
  fadeMenuBtn.type = "button";
  fadeMenuBtn.className =
    "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-white/80 hover:text-white hover:bg-white/10 transition text-left";
  fadeMenuBtn.innerHTML = `<i class="ri-sound-module-line text-sm text-amber-400"></i><span>Audio Fade: On</span>`;
  fadeMenuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    isAutoFadeEnabled = !isAutoFadeEnabled;
    if (!isAutoFadeEnabled) audio.volume = getTargetVolume();
    fadeMenuBtn.innerHTML = `<i class="ri-sound-module-line text-sm text-amber-400"></i><span>Audio Fade: ${isAutoFadeEnabled ? "On" : "Off"}</span>`;
    showToast(`Smooth Audio Fade: ${isAutoFadeEnabled ? "On" : "Off"}`);
  });
  contextMenu.appendChild(fadeMenuBtn);

  const storyBtn = document.createElement("button");
  storyBtn.type = "button";
  storyBtn.className =
    "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-white/80 hover:text-white hover:bg-white/10 transition text-left";
  storyBtn.innerHTML = `<i class="ri-image-add-line text-sm text-pink-400"></i><span>Share Story Card</span>`;
  storyBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    contextMenu.classList.add("hidden");
    generateAndDownloadStoryCard();
  });
  contextMenu.appendChild(storyBtn);
}

initPhase5ContextButtons();