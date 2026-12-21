window.__amIsIosNativeAudio = false;

(function enableIosNativeAudioPipeline() {
  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  if (isIOS && window.AudioContext) {
    window.__amIsIosNativeAudio = true;
    const OrigCreateMediaSource =
      AudioContext.prototype.createMediaElementSource;
    AudioContext.prototype.createMediaElementSource = function (mediaEl) {
      if (mediaEl && mediaEl.tagName === "AUDIO") {
        const silentGain = this.createGain();
        silentGain.gain.value = 0;
        return silentGain;
      }
      return OrigCreateMediaSource.call(this, mediaEl);
    };
  }
})();

function escapeHtml(str = "") {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
function escapeAttrUrl(rawUrl = "", fallback = "./Apple_music_logo.webp") {
  const url = String(rawUrl || "").trim();
  const safe =
    /^(https?:\/\/|\/|\.\/|blob:|data:image\/)/i.test(url) ? url : fallback;
  return escapeHtml(safe);
}

function loadStorageMap(key) {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Map(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Map();
  }
}

// Keep API key out of source code — set via localStorage.setItem("am_yt_api_key", "YOUR_KEY") if needed
const YOUTUBE_API_KEY = (() => {
  try {
    return localStorage.getItem("am_yt_api_key") || "";
  } catch {
    return "";
  }
})();

const AUDIO_CORS_PROXY =
  "https://am-audio-proxy.ayushtripathi1499.workers.dev/?url=";

function getProxiedAudioUrl(rawUrl = "") {
  const url = String(rawUrl || "");
  if (!AUDIO_CORS_PROXY || !/^https?:\/\//i.test(url)) return url;
  return `${AUDIO_CORS_PROXY}${encodeURIComponent(url)}`;
}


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
const audio = new Audio();
audio.preload = "metadata";
let audioLoadToken = 0;
const createdBlobUrls = new Set();
let fadeInTimer = null;

function stopFadeIn() {
  if (fadeInTimer) {
    clearInterval(fadeInTimer);
    fadeInTimer = null;
  }
}

window.addEventListener("beforeunload", () => {
  createdBlobUrls.forEach((u) => URL.revokeObjectURL(u));
  createdBlobUrls.clear();
});

loadSavedOnlineTracks();

// =========================================================
// CORE STATE & DUAL-ENGINE REFERENCES (HTML5 + YOUTUBE)
// =========================================================
const STORAGE_KEY = "apple_music_player_state_v2";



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
const searchCache = loadStorageMap(CACHE_STORAGE_KEY);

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
          playOnlineTrack(activeOnlineResultIdx + 1, "now", true);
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
    if (document.hidden) return;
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
    ? "ri-pause-fill text-[56px]"
    : "ri-play-fill text-[56px] ml-0.5";

  // Sync Floating Mini-Player Pill icon & track info
  const miniIcon = document.getElementById("miniPillPlayIcon");
  if (miniIcon) {
    miniIcon.className = playing
      ? "ri-pause-fill text-base"
      : "ri-play-fill text-base";
  }
  const song = songs[currentIdx];
  if (song && document.getElementById("miniPillTitle")) {
    document.getElementById("miniPillCover").src =
      song.cover || "./Apple_music_logo.webp";
    document.getElementById("miniPillTitle").textContent = song.title;
    document.getElementById("miniPillArtist").textContent = song.artist;
  }

  if ("mediaSession" in navigator) {
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }
  if (playing) {
    startAmbientVisualizer();
    startSpectrumLoop();
  } else {
    resetVisualizerTransforms();
  }
  window.__syncAlbumArtScale?.(playing);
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
    pct === 0 ? "ri-volume-mute-fill text-sm" : "ri-volume-down-fill text-xl";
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
let mudCutFilter = null;
let midFilter = null;
let trebleFilter = null;
let soundCheckCompressor = null;
let limiterNode = null;
let warmthNode = null;

// Subtle analog warmth curve (zero distortion)
function makeWarmthCurve(amount = 3) {
  const n = 44100;
  const curve = new Float32Array(n);
  const k = amount;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curve;
}

function initWebAudioAnalyser() {
if (isWebAudioConnected || window.__amIsIosNativeAudio) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    audioCtx = new AudioContextClass();
    const source = audioCtx.createMediaElementSource(audio);

    // 0. Headroom Gain (taaki EQ boost ke baad awaz phate nahi)
    const preGain = audioCtx.createGain();
    preGain.gain.value = 0.62;

    // 1. Tight Sub-Bass (Apple Sound Enhancer feel)
    bassFilter = audioCtx.createBiquadFilter();
    bassFilter.type = "lowshelf";
    bassFilter.frequency.value = 90;

    // 2. Mud Cut (MP3 boxiness hatane ke liye)
    mudCutFilter = audioCtx.createBiquadFilter();
    mudCutFilter.type = "peaking";
    mudCutFilter.frequency.value = 250;
    mudCutFilter.Q.value = 1.1;
    mudCutFilter.gain.value = -2.5;

    // 3. Vocal Clarity & Presence
    midFilter = audioCtx.createBiquadFilter();
    midFilter.type = "peaking";
    midFilter.frequency.value = 2800;
    midFilter.Q.value = 1.0;

    // 4. Crisp Air / Treble Sparkle
    trebleFilter = audioCtx.createBiquadFilter();
    trebleFilter.type = "highshelf";
    trebleFilter.frequency.value = 8500;

    // 5. Subtle Analog Warmth (thin MP3 sound ko rich banata hai)
    warmthNode = audioCtx.createWaveShaper();
    warmthNode.curve = makeWarmthCurve(2.2);
    warmthNode.oversample = "2x";

    // 6. Sound Check Compressor (Balanced loudness)
    soundCheckCompressor = audioCtx.createDynamicsCompressor();
    soundCheckCompressor.threshold.value = -16;
    soundCheckCompressor.knee.value = 20;
    soundCheckCompressor.ratio.value = 2.5;
    soundCheckCompressor.attack.value = 0.004;
    soundCheckCompressor.release.value = 0.14;

    // 7. Brickwall Limiter (Full volume par clipping rokne ke liye)
    limiterNode = audioCtx.createDynamicsCompressor();
    limiterNode.threshold.value = -3.5;
    limiterNode.knee.value = 2;
    limiterNode.ratio.value = 18;
    limiterNode.attack.value = 0.001;
    limiterNode.release.value = 0.08;



    analyserNode = audioCtx.createAnalyser();
    analyserNode.fftSize = 128;
    analyserNode.smoothingTimeConstant = 0.82;

    // Main Mastering Chain:
  source.connect(preGain);
preGain.connect(bassFilter);
bassFilter.connect(mudCutFilter);
mudCutFilter.connect(midFilter);
midFilter.connect(trebleFilter);
trebleFilter.connect(soundCheckCompressor);
soundCheckCompressor.connect(limiterNode);
limiterNode.connect(analyserNode);
analyserNode.connect(audioCtx.destination);



    freqDataArray = new Uint8Array(analyserNode.frequencyBinCount);
    isWebAudioConnected = true;
    applyEqPreset(EQ_PRESETS[currentEqIdx]);
        window.__syncSpatialAudio?.();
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
    const isBlobAudio = activeEngine === "html5" && Boolean(audio.crossOrigin);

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
    ? "ri-star-fill text-[22px] text-white"
    : "ri-star-line text-[22px] text-white/85";
  favoriteBtn.classList.toggle("bg-white/[0.22]", isFav);
  favoriteBtn.classList.toggle("bg-white/[0.12]", !isFav);
  favoriteBtn.classList.remove("bg-rose-500/20", "ring-1", "ring-rose-400/40");
  favoriteBtn.title = isFav ? "Undo Favorite" : "Favorite";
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
if (activeEngine === "html5" && audio.crossOrigin && !window.__amIsIosNativeAudio){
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
  stopFadeIn();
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
const lyricsCache = loadStorageMap(LYRICS_CACHE_KEY);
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
    .map((l) => {
      const t = Number(l.time);
      const safeTime = Number.isFinite(t) && t >= 0 ? t : 0;
      const safeText = escapeHtml(l.text);
      return isSynced
        ? `<p data-time="${safeTime}" onclick="seekToLyric(${safeTime})" class="lyric-line text-[30px] sm:text-[34px] font-bold leading-snug text-white/40 hover:text-white cursor-pointer transition-colors duration-300">${safeText}</p>`
        : `<p class="text-[28px] sm:text-[30px] font-semibold leading-relaxed text-white/75">${safeText}</p>`;
    })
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
  stopFadeIn();
  if (!Array.isArray(songs) || songs.length === 0) {
    currentIdx = 0;
    lastActiveLyricIdx = -1;
    trackTitle.textContent = "Search a song to play";
    trackArtist.textContent = "Online tab or Local MP3";
    writtenByText.textContent = "";
    setPlayPauseUI(false);
    return;
  }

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
  extractCoverThemeColor(song.cover);

  // Stop both engines cleanly before switching
  audio.pause();
  stopYtProgressLoop();
  if (isYtReady && typeof ytPlayer.stopVideo === "function") {
    ytPlayer.stopVideo();
  }

  if (song.ytVideoId) {
    activeEngine = "youtube";
    ++audioLoadToken;
    delete audio.dataset.retriedFallback;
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
    const rawUrl = String(song.audio || "");
    audio.dataset.rawSrc = rawUrl;

    const isBlob = rawUrl.startsWith("blob:");
    const isSameOrigin = rawUrl.startsWith("./") || rawUrl.startsWith("/");
    const canProxy = Boolean(AUDIO_CORS_PROXY) && /^https?:\/\//i.test(rawUrl);
const loadToken = ++audioLoadToken; audio.dataset.loadToken = String(loadToken); delete audio.dataset.retriedFallback;
    if (isBlob || isSameOrigin || canProxy) {
      audio.crossOrigin = "anonymous";
      audio.src = canProxy ? getProxiedAudioUrl(rawUrl) : rawUrl;
    } else {
      audio.removeAttribute("crossOrigin");
      audio.src = rawUrl;
    }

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
  window.amEngine?.onTrackStart(song);
  applyPlaybackRate(SPEED_OPTIONS[currentSpeedIdx]);
  window.__syncSpatialAudio?.();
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
  if (activeEngine !== "html5") return;
  if (Number(audio.dataset.loadToken) !== audioLoadToken) return;

  if (audio.crossOrigin && audio.dataset.retriedFallback !== "1") {
    const fallbackSrc = audio.dataset.rawSrc || audio.src;
    audio.dataset.retriedFallback = "1";
    audio.removeAttribute("crossOrigin");
    audio.src = fallbackSrc;
    audio.load();
    audio.play().catch(() => {});
    return;
  }

  setPlayPauseUI(false);
  showToast(
    `"${songs[currentIdx]?.title || "Track"}" link blocked — Online ya Local MP3 try karo`,
  );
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
  }
}


window.__amBlockSeekUntil = 0;

window.seekToLyric = function (timeSec) {
  if (Date.now() < window.__amBlockSeekUntil) return;
  seekToSecond(timeSec);
};



// =========================================================
// TRANSPORT, SHUFFLE, REPEAT & AUTO-NEXT
// =========================================================
let playbackContext = "all"; // "all" | "favorites"

function getFavoriteSongIndices() {
  const indices = [];
  const seen = new Set();
  songs.forEach((s, idx) => {
    if (!s || !favoriteTitles.has(s.title)) return;
    const key = normalizeSongKey(s.title, s.artist);
    if (seen.has(key)) return;
    seen.add(key);
    indices.push(idx);
  });
  return indices;
}

function getNextSongIndex(isAutoEnded = false) {
  if (isAutoEnded && repeatMode === "one") return currentIdx;

  if (playbackContext === "favorites" || playbackContext === "collection") {
    const scopeIndices =
      playbackContext === "favorites"
        ? getFavoriteSongIndices()
        : window.amEngine?.getActiveCollectionIndices() || [];

    if (scopeIndices.length > 0) {
      if (isShuffle && scopeIndices.length > 1) {
        let randomIdx;
        do {
          randomIdx = scopeIndices[Math.floor(Math.random() * scopeIndices.length)];
        } while (randomIdx === currentIdx);
        return randomIdx;
      }
      const pos = scopeIndices.indexOf(currentIdx);
      if (pos === -1) return scopeIndices[0];
      if (pos + 1 < scopeIndices.length) return scopeIndices[pos + 1];
      const allowLoop = repeatMode === "all" && !(playbackContext === "collection" && window.__amActiveCollection?.allowAutoplay);
      if (allowLoop) return scopeIndices[0];
      return -1;
    }
    playbackContext = "all";
  }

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


async function playNextSong(isAutoEnded = false) {
  if (isAutoEnded && sleepMode === "end_of_track") {
    pausePlayback();
    updateTimeline(0, songs[currentIdx].duration);
    sleepMode = "off";
    updateSleepMenuLabel();
    showToast("Sleep Timer: Track complete — playback stopped");
    return;
  }

  let nextIndex = getNextSongIndex(isAutoEnded);

  const allowAutoplayHere =
    playbackContext === "all" ||
    (playbackContext === "collection" && Boolean(window.__amActiveCollection?.allowAutoplay));

  const isAtEndOfQueue =
    allowAutoplayHere &&
    (nextIndex === -1 || (repeatMode === "all" && currentIdx === songs.length - 1));


  if (isAtEndOfQueue && amAutoplay.enabled && songs[currentIdx]) {
    showToast("Finding similar tracks...");
    const addedCount = await queueSimilarTracksForAutoplay(songs[currentIdx]);
    if (addedCount > 0) {
      nextIndex = currentIdx + 1;
    }
  }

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
  savePlayerState();
  if (playbackContext === "favorites" || playbackContext === "collection") {
    const scopeIndices =
      playbackContext === "favorites"
        ? getFavoriteSongIndices()
        : window.amEngine?.getActiveCollectionIndices() || [];
    if (scopeIndices.length > 0) {
      const pos = scopeIndices.indexOf(currentIdx);
      const prevPos = pos <= 0 ? scopeIndices.length - 1 : pos - 1;
      loadSong(scopeIndices[prevPos], true);
      return;
    }
    playbackContext = "all";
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
  stopFadeIn();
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
  stopFadeIn();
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
      audio: (() => {
        const blobUrl = URL.createObjectURL(file);
        createdBlobUrls.add(blobUrl);
        return blobUrl;
      })(),
      lyrics: [{ time: 0, text: `Playing local file: ${cleanName}` }],
    });
  });

  showToast(`Added ${files.length} local track(s)`);
  playbackContext = "all";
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
  "https://jiosaavn-api-privatecvc2.vercel.app/search/songs",
  "https://saavn.sumit.co/api/search/songs",
];

function decodeHtmlEntities(str = "") {
  return String(str)
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

async function fetchJioSaavnSongs(query, page = 1) {
  for (const baseUrl of JIOSAAVN_MIRRORS) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const res = await fetch(
        `${baseUrl}?query=${encodeURIComponent(query)}&page=${page}&limit=15`,
        { signal: controller.signal },
      );
      clearTimeout(timeoutId);

      if (!res.ok) continue;
      const json = await res.json();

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
          const primaryList = Array.isArray(item.artists?.primary)
            ? item.artists.primary.map((a) => decodeHtmlEntities(a.name))
            : String(item.primaryArtists || item.subtitle || "")
                .split(",")
                .map((a) => decodeHtmlEntities(a).trim())
                .filter(Boolean);
          const featuredList = Array.isArray(item.artists?.featured)
            ? item.artists.featured.map((a) => decodeHtmlEntities(a.name))
            : [];
          const allArtists = Array.from(
            new Set([...primaryList, ...featuredList].filter(Boolean)),
          );

          const artist = allArtists.join(", ") || "JioSaavn Stream";
          const album = decodeHtmlEntities(
            item.album?.name || item.album || "Single",
          );
          const playCount =
            Number(
              String(item.playCount || item.play_count || 0).replace(/,/g, ""),
            ) || 0;
          const year = Number(item.year) || 0;
          const label = decodeHtmlEntities(item.label || "").trim();

          return {
            id: item.id || "",
            title,
            artist,
            allArtists,
            album,
            label,
            year,
            playCount,
            language: String(item.language || "").toLowerCase().trim(),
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

  queueList.innerHTML = `<p class="text-xs text-white/50 text-center py-6 animate-pulse">Searching "${escapeHtml(cleanTerm)}"...</p>`;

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
      queueList.innerHTML = `<p class="text-xs text-white/40 text-center py-6">"${escapeHtml(cleanTerm)}" ke liye koi track nahi mila</p>`;
      return;
    }

    renderOnlineResultsList(onlineSearchResults);
  } catch {
    queueList.innerHTML = `<p class="text-xs text-rose-400/80 text-center py-6">Search karte waqt network error aaya</p>`;
  }
}

function renderOnlineResultsList(results) {
  const seenSearchKeys = new Set();
  const dedupedResults = (results || []).filter((song) => {
    const key =
      typeof normalizeSongKey === "function"
        ? normalizeSongKey(song.title, song.artist)
        : `${(song.title || "").toLowerCase().trim()}__${(song.artist || "").toLowerCase().trim()}`;
    if (!key || seenSearchKeys.has(key)) return false;
    seenSearchKeys.add(key);
    return true;
  });

  // Filtered list ko global array se sync karo taaki idx hamesha exact track ko point kare
  onlineSearchResults = dedupedResults;

  if (onlineSearchResults.length === 0) {
    queueList.innerHTML = `<p class="text-xs text-white/40 text-center py-6">No matching tracks found</p>`;
    return;
  }

  queueList.innerHTML = onlineSearchResults
    .map(
      (song, idx) => `
      <div class="w-full flex items-center gap-2 p-2 rounded-xl hover:bg-white/[0.08] text-white/80 transition">
        <button
          onclick="playOnlineTrack(${idx}, 'now')"
          class="flex items-center gap-3 min-w-0 flex-1 text-left"
        >
          <img
            src="${escapeAttrUrl(song.cover)}"
            alt="${escapeHtml(song.title)}"
            class="w-10 h-10 rounded-lg object-cover shrink-0"
          />
          <div class="min-w-0 flex-1">
            <div class="text-xs font-semibold truncate text-white flex items-center gap-1.5">
              <span class="truncate">${escapeHtml(song.title)}</span>
              <span class="text-[9px] px-1.5 py-0.5 rounded ${
                song.isFullStream
                  ? "bg-rose-500/20 text-rose-300"
                  : "bg-white/10 text-white/60"
              } shrink-0">
                ${song.isFullStream ? "FULL" : "30s"}
              </span>
            </div>
            <div class="text-[11px] text-white/50 truncate">${escapeHtml(song.artist)}</div>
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

const selectedKey =
  typeof normalizeSongKey === "function"
    ? normalizeSongKey(selected.title, selected.artist)
    : `${(selected.title || "").toLowerCase().trim()}__${(selected.artist || "").toLowerCase().trim()}`;

let existingIndex = songs.findIndex((s) => {
  if (selected.ytVideoId) return s.ytVideoId === selected.ytVideoId;
  const sKey =
    typeof normalizeSongKey === "function"
      ? normalizeSongKey(s.title, s.artist)
      : `${(s.title || "").toLowerCase().trim()}__${(s.artist || "").toLowerCase().trim()}`;
  return sKey === selectedKey || (s.title === selected.title && s.audio === selected.audio);
});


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
    playbackContext = "all";
    resetStationIfArtistChanged(selected);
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
  window.amEngine?.onFavoriteChange(songs[currentIdx], favoriteTitles.has(currentTitle));
  savePlayerState();
  if (isQueueOpen && queueFilterMode !== "online") {
    renderQueue(queueSearchInput.value);
  }
});

moreBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  if (isQueueOpen) toggleQueueDrawer(false);
  contextMenu.classList.toggle("hidden");
});

document.addEventListener("click", () => contextMenu.classList.add("hidden"));

// =========================================================
// PLAYBACK SPEED & SLEEP TIMER (DYNAMIC CONTEXT MENU ITEMS)
// =========================================================
const SPEED_OPTIONS = [1, 1.25, 1.5, 0.75];
let currentSpeedIdx = 0;

let sleepTimerId = null;
let sleepMode = "off"; // "off" | "15" | "30" | "end_of_track"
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
  { name: "T310 Apple Tune", bass: 3.0, mid: -1.8, treble: -1.5 },
  { name: "T310 Bass Punch", bass: 5.0, mid: -1.2, treble: 0.0 },
  { name: "T310 Vocal Clear", bass: -1.5, mid: 2.5, treble: 0.5 },
  { name: "Flat", bass: 0, mid: 0, treble: 0 },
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

  eqMenuBtn = document.createElement("button");
  eqMenuBtn.type = "button";
  eqMenuBtn.className =
    "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-white/80 hover:text-white hover:bg-white/10 transition text-left";
  eqMenuBtn.innerHTML = `<i class="ri-equalizer-line text-sm text-emerald-400"></i><span>EQ: ${EQ_PRESETS[currentEqIdx].name}</span>`;
  eqMenuBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (window.__amIsIosNativeAudio) {
      showToast("iOS native audio mode active — EQ Desktop/Android par work karta hai");
      return;
    }
    currentEqIdx = (currentEqIdx + 1) % EQ_PRESETS.length;
    const preset = EQ_PRESETS[currentEqIdx];
    applyEqPreset(preset);
    eqMenuBtn.innerHTML = `<i class="ri-equalizer-line text-sm text-emerald-400"></i><span>EQ: ${escapeHtml(preset.name)}</span>`;
    if (activeEngine === "html5" && audio.crossOrigin) {
      showToast(`Equalizer: ${preset.name}`);
    } else {
      showToast(`EQ: ${preset.name} (Active on Local MP3s / proxied streams)`);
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
  lyricsToggleBtn.classList.toggle("bg-white/20", isLyricsOpen);
  lyricsToggleBtn.classList.toggle("text-white", isLyricsOpen);
  lyricsToggleBtn.classList.toggle("text-white/60", !isLyricsOpen);
}


lyricsToggleBtn.addEventListener("click", () => {
  if (Date.now() < (window.__amSuppressLyricsClickUntil || 0)) return;
  toggleLyricsPanel();
});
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
              src="${escapeAttrUrl(song.cover)}"
              alt="${escapeHtml(song.title)}"
              loading="eager"
              decoding="sync"
              class="w-10 h-10 rounded-lg object-cover shrink-0"
            />
            <div class="min-w-0 flex-1">
              <div class="text-xs font-semibold truncate flex items-center gap-1.5">
                <span class="truncate">${escapeHtml(song.title)}</span>
                ${isCurrent ? '<i class="ri-volume-up-fill text-[11px] text-rose-400 shrink-0"></i>' : ""}
              </div>
              <div class="text-[11px] text-white/50 truncate">${escapeHtml(song.artist)}</div>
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
  if (removed?.audio && String(removed.audio).startsWith("blob:")) {
    URL.revokeObjectURL(removed.audio);
    createdBlobUrls.delete(removed.audio);
  }
  if (index < currentIdx) {
    currentIdx--;
  }
  persistOnlineTracks();
  savePlayerState();
  renderQueue(queueSearchInput?.value || "");
  showToast(`Removed "${removed.title}"`);
};

window.playFromQueue = function (index, keepScope = false) {
  if (!keepScope) playbackContext = "all";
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
    contextMenu?.classList.add("hidden");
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
  contextMenu?.classList.add("hidden");
  toggleQueueDrawer();
});

closeQueueBtn.addEventListener("click", () => toggleQueueDrawer(false));
queueDrawer.addEventListener("click", (e) => e.stopPropagation());
document.addEventListener("click", (e) => {
  if (!isQueueOpen) return;
  if (queueDrawer.contains(e.target) || queueToggleBtn.contains(e.target)) return;
  toggleQueueDrawer(false);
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
  songs.length > 0 &&
  typeof savedState.lastSongIndex === "number" &&
  savedState.lastSongIndex >= 0 &&
  savedState.lastSongIndex < songs.length
    ? savedState.lastSongIndex
    : 0;


loadSong(initialIndex, false);

// if ("serviceWorker" in navigator) {
//   window.addEventListener("load", () => {
//     navigator.serviceWorker.register("./sw.js").catch(() => {});
//   });
// }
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
      // Switch to Online tab using canonical helper
      if (typeof setQueueFilter === "function") setQueueFilter("online");

      queueSearchInput.value = chip.query;
      queueSearchInput.dispatchEvent(new Event("input", { bubbles: true }));
    });
    chipsWrapper.appendChild(btn);
  });

  queueSearchInput.parentElement.insertAdjacentElement(
    "afterend",
    chipsWrapper,
  );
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
  return Number.isFinite(val) ? Math.max(0, Math.min(1, val / 100)) : 1;
}


function fadeAudioIn(durationMs = 900) {
  stopFadeIn();
  if (!isAutoFadeEnabled || activeEngine !== "html5" || window.__amIsIosNativeAudio) return;
  const targetVol = getTargetVolume();
  if (targetVol <= 0.02 || audio.muted) return;

  audio.volume = 0.05;
  const steps = 18;
  const stepTime = durationMs / steps;
  let count = 0;

  fadeInTimer = setInterval(() => {
    count++;
    if (!isPlaying || count >= steps) {
      audio.volume = targetVol;
      stopFadeIn();
      return;
    }
    audio.volume = Math.min(
      targetVol,
      0.05 + ((targetVol - 0.05) * count) / steps,
    );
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
// =========================================================
// STEP 6.1: DYNAMIC ALBUM ART ADAPTIVE COLOR THEME
// =========================================================
let activeThemeRgb = { r: 244, g: 63, b: 94 }; // Default Apple Music Rose

function applyAdaptiveThemeColor(r, g, b) {
  activeThemeRgb = { r, g, b };
  const rgbStr = `${r}, ${g}, ${b}`;

  // Update album cover ambient glow
  if (albumCover) {
    albumCover.style.boxShadow = `0 24px 60px -12px rgba(${rgbStr}, 0.55)`;
  }

  // Update ambient background waves if present
  const ambientBg =
    document.getElementById("ambientBg") ||
    document.querySelector(".ambient-glow");
  if (ambientBg) {
    ambientBg.style.background = `radial-gradient(circle at 50% 30%, rgba(${rgbStr}, 0.32), rgba(9, 9, 11, 0.96) 72%)`;
  }

  // Update live spectrum bar tint
  spectrumBars.forEach((bar) => {
    bar.style.backgroundImage = `linear-gradient(to top, rgba(${rgbStr}, 0.85), rgba(255, 255, 255, 0.92))`;
  });
}

function extractCoverThemeColor(coverUrl) {
  if (!coverUrl) {
    applyAdaptiveThemeColor(244, 63, 94);
    return;
  }

  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 24;
      canvas.height = 24;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, 24, 24);
      const data = ctx.getImageData(0, 0, 24, 24).data;

      let rSum = 0,
        gSum = 0,
        bSum = 0,
        count = 0;

      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        // Skip near-black and near-white pixels for vibrant color
        if (max > 45 && min < 220 && max - min > 25) {
          rSum += r;
          gSum += g;
          bSum += b;
          count++;
        }
      }

      if (count > 0) {
        applyAdaptiveThemeColor(
          Math.round(rSum / count),
          Math.round(gSum / count),
          Math.round(bSum / count),
        );
      } else {
        applyAdaptiveThemeColor(244, 63, 94);
      }
    } catch {
      applyAdaptiveThemeColor(244, 63, 94);
    }
  };
  img.onerror = () => applyAdaptiveThemeColor(244, 63, 94);
  img.src = coverUrl;
}

// =========================================================
// STEP 6.2: MOBILE SWIPE GESTURES & MICRO-HAPTICS
// =========================================================
function triggerHaptic(ms = 10) {
  if ("vibrate" in navigator) {
    try {
      navigator.vibrate(ms);
    } catch {}
  }
}

function initSwipeAndHaptics() {
  if (!albumCover) return;

  let touchStartX = 0;
  let touchStartY = 0;

  albumCover.addEventListener(
    "touchstart",
    (e) => {
      if (!e.touches || e.touches.length === 0) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
    },
    { passive: true },
  );

  albumCover.addEventListener(
    "touchend",
    (e) => {
      if (!e.changedTouches || e.changedTouches.length === 0) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;

      // Horizontal swipe threshold (50px) and ensure not vertical scroll
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        triggerHaptic(12);
        if (dx < 0) {
          nextBtn?.click();
          showToast("Next Track");
        } else {
          prevBtn?.click();
          showToast("Previous Track");
        }
      }
    },
    { passive: true },
  );

  // Subtle haptic on main transport buttons
  ["playPauseBtn", "nextBtn", "prevBtn", "favoriteBtn"].forEach((id) => {
    document
      .getElementById(id)
      ?.addEventListener("click", () => triggerHaptic(8), { passive: true });
  });
}

initSwipeAndHaptics();

// =========================================================
// STEP 7 (FIXED): CUSTOM PLAYLISTS, DRAG-DROP QUEUE & MINI-PLAYER
// =========================================================
(function initPhase7Features() {
  const CUSTOM_PLAYLISTS_KEY = "apple_music_custom_playlists_v1";
  let customPlaylists = {};
  let activePlaylistFilter = null;

  try {
    customPlaylists =
      JSON.parse(localStorage.getItem(CUSTOM_PLAYLISTS_KEY) || "{}") || {};
  } catch {
    customPlaylists = {};
  }

  const savePlaylists = () => {
    try {
      localStorage.setItem(
        CUSTOM_PLAYLISTS_KEY,
        JSON.stringify(customPlaylists),
      );
    } catch {}
  };

  const getUid = (s) => s?.id || `${s?.title || ""}_${s?.artist || ""}`;

  // Resolve DOM elements safely even if variable names differ
  const qInput =
    typeof queueSearchInput !== "undefined" && queueSearchInput
      ? queueSearchInput
      : document.querySelector(
          '#queueSearchInput, input[placeholder*="Search" i]',
        );

  const qList =
    typeof queueList !== "undefined" && queueList
      ? queueList
      : document.querySelector("#queueList, #songList, ul");

  const ctxMenu =
    typeof contextMenu !== "undefined" && contextMenu
      ? contextMenu
      : document.getElementById("contextMenu");

  // --- 7.1: Custom Playlists ---
  function addSongToPlaylist(name) {
    const song = typeof songs !== "undefined" ? songs[currentIdx] : null;
    if (!song || !name) return;
    if (!customPlaylists[name]) customPlaylists[name] = [];
    const uid = getUid(song);
    if (!customPlaylists[name].includes(uid)) {
      customPlaylists[name].push(uid);
      savePlaylists();
      renderPlaylistBar();
      if (typeof showToast === "function") showToast(`Added to "${name}"`);
    } else if (typeof showToast === "function") {
      showToast(`Already in "${name}"`);
    }
  }

  function applyPlaylistFilter() {
    if (!qList || typeof songs === "undefined") return;
    const allowed = activePlaylistFilter
      ? new Set(customPlaylists[activePlaylistFilter] || [])
      : null;

    Array.from(qList.children).forEach((el, idx) => {
      const sIdx =
        el.dataset.index !== undefined ? Number(el.dataset.index) : idx;
      const song = songs[sIdx];
      el.style.display =
        !allowed || !song || allowed.has(getUid(song)) ? "" : "none";
    });
  }

  // Clean orphaned song IDs that were deleted from queue
  function syncPlaylistCountsWithQueue() {
    if (typeof songs === "undefined") return;
    const validIds = new Set(songs.map((s) => getUid(s)));
    let changed = false;

    Object.keys(customPlaylists).forEach((name) => {
      const before = customPlaylists[name].length;
      customPlaylists[name] = customPlaylists[name].filter((uid) =>
        validIds.has(uid),
      );
      if (customPlaylists[name].length !== before) changed = true;
    });

    if (changed) savePlaylists();
  }

  function renderPlaylistBar() {
    const bar = document.getElementById("customPlaylistsBar");
    if (!bar) return;
    syncPlaylistCountsWithQueue();
    bar.innerHTML = "";

    const newBtn = document.createElement("button");
    newBtn.type = "button";
    newBtn.className =
      "px-2.5 py-1 rounded-full bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/30 text-[11px] font-semibold text-rose-300 whitespace-nowrap shrink-0 transition";
    newBtn.innerHTML = `<i class="ri-add-line"></i> Playlist`;
    newBtn.onclick = () => {
      const name = prompt("Playlist ka naam likho (e.g. Gym, Coding):");
      if (!name || !name.trim()) return;
      const clean = name.trim().slice(0, 22);
      if (!customPlaylists[clean]) customPlaylists[clean] = [];
      savePlaylists();
      addSongToPlaylist(clean);
    };
    bar.appendChild(newBtn);

    if (activePlaylistFilter) {
      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className =
        "px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] text-white/80 whitespace-nowrap shrink-0 transition";
      allBtn.textContent = "All ✕";
      allBtn.onclick = () => {
        activePlaylistFilter = null;
        applyPlaylistFilter();
        renderPlaylistBar();
      };
      bar.appendChild(allBtn);
    }

    Object.keys(customPlaylists).forEach((name) => {
      const active = activePlaylistFilter === name;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = active
        ? "px-2.5 py-1 rounded-full bg-white text-zinc-950 font-semibold text-[11px] whitespace-nowrap shrink-0 transition"
        : "px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/10 text-[11px] text-white/80 whitespace-nowrap shrink-0 transition";
      btn.textContent = `${name} (${customPlaylists[name].length})`;
      btn.title = "Click: Filter • Double-click: Add/Remove current song";
      btn.onclick = () => {
        activePlaylistFilter = active ? null : name;
        applyPlaylistFilter();
        renderPlaylistBar();
      };
      btn.ondblclick = (e) => {
        e.stopPropagation();
        const song = typeof songs !== "undefined" ? songs[currentIdx] : null;
        if (!song) return;
        const uid = getUid(song);
        const idxInPl = customPlaylists[name].indexOf(uid);
        if (idxInPl !== -1) {
          customPlaylists[name].splice(idxInPl, 1);
          savePlaylists();
          renderPlaylistBar();
          if (activePlaylistFilter === name) applyPlaylistFilter();
          if (typeof showToast === "function")
            showToast(`Removed from "${name}"`);
        } else {
          addSongToPlaylist(name);
        }
      };
      bar.appendChild(btn);
    });
  }

  const anchor =
    document.getElementById("moodChipsContainer") ||
    qInput?.parentElement ||
    qList?.parentElement;

  if (anchor && !document.getElementById("customPlaylistsBar")) {
    const bar = document.createElement("div");
    bar.id = "customPlaylistsBar";
    bar.className = "flex items-center gap-1.5 overflow-x-auto py-1.5 mb-1";
    bar.style.scrollbarWidth = "none";
    if (anchor === qList?.parentElement) {
      qList.insertAdjacentElement("beforebegin", bar);
    } else {
      anchor.insertAdjacentElement("afterend", bar);
    }
    renderPlaylistBar();
  }

  // Legacy ctxSavePlaylistBtn removed — modern Add to Playlist modal is added by amEngine

  // --- 7.2: Drag & Drop Queue Reorder ---
  if (qList && typeof songs !== "undefined") {
    let dragFrom = null;
    const bindDrag = () => {
      Array.from(qList.children).forEach((item, idx) => {
        if (item.dataset.dragBound) return;
        item.dataset.dragBound = "1";
        item.draggable = true;

        item.addEventListener("dragstart", () => {
          dragFrom = idx;
          item.style.opacity = "0.45";
        });
        item.addEventListener("dragend", () => {
          item.style.opacity = "1";
          Array.from(qList.children).forEach((el) => (el.style.borderTop = ""));
        });
        item.addEventListener("dragover", (e) => {
          e.preventDefault();
          item.style.borderTop = "2px solid #f43f5e";
        });
        item.addEventListener("dragleave", () => {
          item.style.borderTop = "";
        });
        item.addEventListener("drop", (e) => {
          e.preventDefault();
          item.style.borderTop = "";
          if (queueFilterMode !== "all" || (qInput?.value || "").trim() !== "" || activePlaylistFilter) {
            dragFrom = null;
            return;
          }
          if (dragFrom === null || dragFrom === idx) return;
          const activeSong = songs[currentIdx];
          const [moved] = songs.splice(dragFrom, 1);
          songs.splice(idx, 0, moved);
          const newIdx = songs.indexOf(activeSong);
          if (newIdx !== -1) currentIdx = newIdx;
          persistOnlineTracks();
          savePlayerState();

          // Reorder DOM directly if renderQueue isn't globally named
          if (typeof renderQueue === "function") {
            renderQueue();
          } else {
            const nodes = Array.from(qList.children);
            const movedNode = nodes[dragFrom];
            if (movedNode) {
              qList.insertBefore(
                movedNode,
                idx > dragFrom ? nodes[idx].nextSibling : nodes[idx],
              );
            }
          }
          if (typeof showToast === "function") showToast("Queue reordered");
          dragFrom = null;
        });
      });
    };
    bindDrag();
    new MutationObserver(() => {
      bindDrag();
      renderPlaylistBar();
      if (activePlaylistFilter) applyPlaylistFilter();
    }).observe(qList, { childList: true });
  }

  // --- 7.3: Floating Mini-Player Pill ('P' Key) ---
  if (!document.getElementById("compactMiniPill")) {
    const pill = document.createElement("div");
    pill.id = "compactMiniPill";
    pill.className =
      "fixed bottom-5 right-5 z-[9999] hidden items-center gap-3 px-3.5 py-2 rounded-full bg-zinc-900/95 backdrop-blur-xl border border-white/20 shadow-2xl text-white";
    pill.innerHTML = `
      <img id="miniPillCover" src="./Apple_music_logo.webp" class="w-9 h-9 rounded-full object-cover shrink-0 border border-white/15" />
      <div class="max-w-[130px] overflow-hidden">
        <p id="miniPillTitle" class="text-xs font-semibold truncate">Not Playing</p>
        <p id="miniPillArtist" class="text-[10px] text-white/60 truncate">Apple Music</p>
      </div>
      <button id="miniPillPlayBtn" type="button" class="w-8 h-8 rounded-full bg-white text-zinc-950 flex items-center justify-center shrink-0">
        <i id="miniPillPlayIcon" class="ri-play-fill text-base"></i>
      </button>
      <button id="miniPillNextBtn" type="button" class="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0">
        <i class="ri-skip-forward-fill text-sm"></i>
      </button>
      <button id="miniPillExpandBtn" type="button" class="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0" title="Expand">
        <i class="ri-fullscreen-line text-xs"></i>
      </button>
    `;
    document.body.appendChild(pill);

    const syncPill = () => {
      const song = typeof songs !== "undefined" ? songs[currentIdx] : null;
      if (song) {
        document.getElementById("miniPillCover").src =
          song.cover || "./Apple_music_logo.webp";
        document.getElementById("miniPillTitle").textContent = song.title;
        document.getElementById("miniPillArtist").textContent = song.artist;
      }
      document.getElementById("miniPillPlayIcon").className =
        typeof isPlaying !== "undefined" && isPlaying
          ? "ri-pause-fill text-base"
          : "ri-play-fill text-base";
    };

    const toggleMini = (show) => {
      syncPill();
      pill.classList.toggle("hidden", !show);
      pill.classList.toggle("flex", show);
      if (show && typeof showToast === "function") {
        showToast("Mini-Player active (Press P to close)");
      }
    };

    document.getElementById("miniPillPlayBtn").onclick = () => {
      document.getElementById("playPauseBtn")?.click();
      setTimeout(syncPill, 60);
    };
    document.getElementById("miniPillNextBtn").onclick = () => {
      document.getElementById("nextBtn")?.click();
      setTimeout(syncPill, 100);
    };
    document.getElementById("miniPillExpandBtn").onclick = () =>
      toggleMini(false);

    if (typeof audio !== "undefined") {
      audio.addEventListener("play", syncPill);
      audio.addEventListener("pause", syncPill);
      audio.addEventListener("loadedmetadata", syncPill);
    }

    // Mini-player pill remains accessible via the 'P' keyboard shortcut

    document.addEventListener("keydown", (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key.toLowerCase() === "p") {
        e.preventDefault();
        toggleMini(pill.classList.contains("hidden"));
      }
    });
  }
})();
// =========================================================
// STEP 8: SPATIAL 8D STEREO PANNER + 3 VISUALIZER MODES ('V')
// =========================================================


// =========================================================
// STEP 8: DOLBY ATMOS / SPATIAL AUDIO SOUNDSTAGE ENGINE
// (Fixed Center Vocals + Wide 3D Stereo Stage + Acoustic Depth)
// =========================================================
// =========================================================

// STEP 8 (WARM & SILKY): DOLBY ATMOS / SPATIAL STAGE ENGINE
// (Punchy Bass + Harshness-Free Treble at 80-100% Volume)
// =========================================================
(function initDolbySpatialEngine() {
  let isSpatialOn = false;
  let desiredSpatialOn = false;
  let graphBuilt = false;

  let preTrimGain = null;
  let splitter = null;
  let merger = null;
  let sideGainL = null;
  let sideGainR = null;
  let mudCut = null;
  let subPunch = null;
  let harshTamer = null;
  let airLift = null;
  let brickwallLimiter = null;

  function buildAtmosGraph() {
    if (graphBuilt) return true;
    if (typeof audioCtx === "undefined" || !audioCtx) return false;
    if (typeof analyserNode === "undefined" || !analyserNode) return false;

    try {
      // 1. Clean Headroom Trim
      preTrimGain = audioCtx.createGain();
      preTrimGain.gain.value = 1.0;

      splitter = audioCtx.createChannelSplitter(2);
      merger = audioCtx.createChannelMerger(2);

      const dryL = audioCtx.createGain();
      const dryR = audioCtx.createGain();
      const invL = audioCtx.createGain();
      const invR = audioCtx.createGain();
      invL.gain.value = -1.0;
      invR.gain.value = -1.0;

      sideGainL = audioCtx.createGain();
      sideGainR = audioCtx.createGain();
      sideGainL.gain.value = 0.0;
      sideGainR.gain.value = 0.0;

      // Remove 230Hz boxiness so bass stays tight & clean
      mudCut = audioCtx.createBiquadFilter();
      mudCut.type = "peaking";
      mudCut.frequency.value = 230;
      mudCut.Q.value = 1.2;
      mudCut.gain.value = 0;

      // Deep, warm sub-bass punch (65Hz)
      subPunch = audioCtx.createBiquadFilter();
      subPunch.type = "lowshelf";
      subPunch.frequency.value = 65;
      subPunch.gain.value = 0;

      // Tame ear-fatiguing 3.6kHz harshness/sibilance at high volumes
      harshTamer = audioCtx.createBiquadFilter();
      harshTamer.type = "peaking";
      harshTamer.frequency.value = 3600;
      harshTamer.Q.value = 1.4;
      harshTamer.gain.value = 0;

      // Gentle, non-fatiguing top-end air (12.5kHz)
      airLift = audioCtx.createBiquadFilter();
      airLift.type = "highshelf";
      airLift.frequency.value = 12500;
      airLift.gain.value = 0;

      // Transparent Brickwall Limiter (zero harmonic distortion)
      brickwallLimiter = audioCtx.createDynamicsCompressor();
      brickwallLimiter.threshold.value = -2.5;
      brickwallLimiter.knee.value = 6.0;
      brickwallLimiter.ratio.value = 16.0;
      brickwallLimiter.attack.value = 0.002;
      brickwallLimiter.release.value = 0.1;

      analyserNode.disconnect();
      analyserNode.connect(preTrimGain);
      preTrimGain.connect(splitter);

      // Direct stereo core
      splitter.connect(dryL, 0);
      splitter.connect(dryR, 1);
      dryL.connect(merger, 0, 0);
      dryR.connect(merger, 0, 1);

      // Balanced stereo width expansion
      splitter.connect(sideGainL, 0);
      splitter.connect(invR, 1);
      invR.connect(sideGainL);
      sideGainL.connect(merger, 0, 0);

      splitter.connect(sideGainR, 1);
      splitter.connect(invL, 0);
      invL.connect(sideGainR);
      sideGainR.connect(merger, 0, 1);

      // Smooth EQ Chain -> Transparent Limiter -> Output
      merger.connect(mudCut);
      mudCut.connect(subPunch);
      subPunch.connect(harshTamer);
      harshTamer.connect(airLift);
      airLift.connect(brickwallLimiter);
      brickwallLimiter.connect(audioCtx.destination);

      graphBuilt = true;
      return true;
    } catch {
      return false;
    }
  }

function toggleSpatialAudio(enable, silent = false) {
    if (window.__amIsIosNativeAudio) {
      isSpatialOn = false;
      desiredSpatialOn = false;
      if (!silent && typeof showToast === "function") {
        showToast("iOS native audio mode active — Spatial Atmos Desktop/Android par work karta hai");
      }
      return;
    }
    desiredSpatialOn = enable;
    const isLocalBlob =
      typeof audio !== "undefined" &&
      String(audio.src || "").startsWith("blob:");

    // Local MP3 par Web Audio init nahi hua ho toh click par hi init kar do
    const canUseDsp =
      typeof audio !== "undefined" &&
      activeEngine === "html5" &&
      Boolean(audio.crossOrigin);

    if (
      canUseDsp &&
      !isWebAudioConnected &&
      typeof initWebAudioAnalyser === "function"
    ) {
      initWebAudioAnalyser();
    }

    if (typeof audioCtx !== "undefined" && audioCtx?.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }

    const ready = canUseDsp && buildAtmosGraph();
    isSpatialOn = enable && ready;


    if (ready) {
      const now = audioCtx.currentTime;
      preTrimGain.gain.setTargetAtTime(isSpatialOn ? 0.74 : 0.96, now, 0.04);
      const width = isSpatialOn ? 0.28 : 0.0;
      sideGainL.gain.setTargetAtTime(width, now, 0.04);
      sideGainR.gain.setTargetAtTime(width, now, 0.04);
      mudCut.gain.setTargetAtTime(isSpatialOn ? -2.0 : 0.0, now, 0.04);
      subPunch.gain.setTargetAtTime(isSpatialOn ? 2.8 : 0.0, now, 0.04);
      harshTamer.gain.setTargetAtTime(isSpatialOn ? -3.8 : 0.0, now, 0.04);
      airLift.gain.setTargetAtTime(0.0, now, 0.04);
    }

    const btn = document.getElementById("ctxSpatialAtmosBtn");
    if (btn) {
      btn.innerHTML = `<i class="ri-surround-sound-line text-sm text-cyan-400"></i><span>Spatial Audio (Atmos): ${desiredSpatialOn ? "On" : "Off"}</span>`;
    }

    const dolbySvg = `<svg viewBox="0 0 24 14" class="inline-block w-3.5 h-2.5 mr-1 fill-current opacity-85" aria-hidden="true"><path d="M0 1h4.8C8.3 1 11 3.7 11 7s-2.7 6-6.2 6H0V1zm3.1 2.4v7.2h1.6c1.9 0 3.2-1.5 3.2-3.6S6.6 3.4 4.7 3.4H3.1zm20.9-2.4h-4.8C15.7 1 13 3.7 13 7s2.7 6 6.2 6H24V1zm-3.1 2.4v7.2h-1.6c-1.9 0-3.2-1.5-3.2-3.6s1.3-3.6 3.2-3.6h1.6z"/></svg>`;

    document.querySelectorAll("span, div, p").forEach((el) => {
      if (el.children.length > 2) return;
      const rawText = el.textContent.trim().toUpperCase();
      if (rawText === "LOSSLESS" || rawText === "DOLBY ATMOS") {
        if (!el.dataset.originalLosslessHtml) {
          el.dataset.originalLosslessHtml = el.innerHTML;
        }
        if (getComputedStyle(el).display === "inline") {
          el.style.display = "inline-flex";
          el.style.alignItems = "center";
          el.style.justifyContent = "center";
        }
        const nextHtml = isSpatialOn
          ? `${dolbySvg}<span class="normal-case tracking-normal font-medium">Dolby Atmos</span>`
          : el.dataset.originalLosslessHtml;

        const outY = isSpatialOn ? "-5px" : "5px";
        const inY = isSpatialOn ? "5px" : "-5px";

        if (el._badgeAnim) el._badgeAnim.cancel();
        el._badgeAnim = el.animate(
          [
            { opacity: 1, transform: "translateY(0px) scale(1)" },
            { opacity: 0, transform: `translateY(${outY}) scale(0.96)` },
          ],
          {
            duration: 150,
            easing: "cubic-bezier(0.4, 0, 1, 1)",
            fill: "forwards",
          },
        );
        el._badgeAnim.onfinish = () => {
          el.innerHTML = nextHtml;
          el._badgeAnim = el.animate(
            [
              { opacity: 0, transform: `translateY(${inY}) scale(0.96)` },
              { opacity: 1, transform: "translateY(0px) scale(1)" },
            ],
            {
              duration: 240,
              easing: "cubic-bezier(0.16, 1, 0.3, 1)",
              fill: "forwards",
            },
          );
        };
      }
    });
  if (!silent && typeof showToast === "function") {
    if (!enable) {
      showToast("Spatial Audio Off (Stereo)");
    } else if (isSpatialOn) {
      showToast("Dolby Atmos Spatial Stage On");
    } else {
      showToast("Spatial Audio: On (Local MP3s par active hoga)");
    }
  }
}

window.__syncSpatialAudio = () => {
  if (desiredSpatialOn) toggleSpatialAudio(true, true);
};


  const ctxMenu =
    typeof contextMenu !== "undefined" && contextMenu
      ? contextMenu
      : document.getElementById("contextMenu");

  if (ctxMenu && !document.getElementById("ctxSpatialAtmosBtn")) {
    const btn = document.createElement("button");
    btn.id = "ctxSpatialAtmosBtn";
    btn.type = "button";
    btn.className =
      "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-white/80 hover:text-white hover:bg-white/10 transition text-left";
    btn.innerHTML = `<i class="ri-surround-sound-line text-sm text-cyan-400"></i><span>Spatial Audio (Atmos): Off</span>`;
btn.onclick = (e) => {
  e.stopPropagation();
  toggleSpatialAudio(!desiredSpatialOn);
};
    ctxMenu.appendChild(btn);
  }
})();

// =========================================================
// STEP 9: IOS LOCK SCREEN & HARDWARE MEDIA SESSION SYNC
// (Lock Screen Artwork + Windows Flyout + Earbuds Controls)
// =========================================================
(function initNativeMediaSession() {
  if (!("mediaSession" in navigator)) return;

  let lastMetaSignature = "";

  // 1. Trigger existing UI buttons cleanly so HTML5 Audio & YouTube both stay in sync
  function triggerControl(btnId, fallbackFn) {
    const btn = document.getElementById(btnId);
    if (btn) {
      btn.click();
    } else if (typeof fallbackFn === "function") {
      fallbackFn();
    }
  }

  // 2. Register hardware / lock screen / headphone action handlers
  const actionHandlers = [
    [
      "play",
      () => {
        navigator.mediaSession.playbackState = "playing";
        triggerControl("playPauseBtn", () => {
          if (typeof audio !== "undefined" && audio && audio.paused) {
            audio.play().catch(() => {});
          }
        });
      },
    ],
    [
      "pause",
      () => {
        navigator.mediaSession.playbackState = "paused";
        triggerControl("playPauseBtn", () => {
          if (typeof audio !== "undefined" && audio && !audio.paused) {
            audio.pause();
          }
        });
      },
    ],
    [
      "previoustrack",
      () => {
        triggerControl(
          "prevBtn",
          typeof playPrev === "function" ? playPrev : null,
        );
      },
    ],
    [
      "nexttrack",
      () => {
        triggerControl(
          "nextBtn",
          typeof playNext === "function" ? playNext : null,
        );
      },
    ],
    [
      "seekto",
      (details) => {
        if (!details || !Number.isFinite(details.seekTime)) return;
        if (
          typeof audio !== "undefined" &&
          audio &&
          audio.src &&
          Number.isFinite(audio.duration)
        ) {
          audio.currentTime = Math.min(
            audio.duration,
            Math.max(0, details.seekTime),
          );
        } else if (
          typeof ytPlayer !== "undefined" &&
          ytPlayer &&
          typeof ytPlayer.seekTo === "function"
        ) {
          try {
            ytPlayer.seekTo(details.seekTime, true);
          } catch {}
        }
      },
    ],
    [
      "seekbackward",
      (details) => {
        const skip = details?.seekOffset || 10;
        if (typeof audio !== "undefined" && audio && audio.src) {
          audio.currentTime = Math.max(0, (audio.currentTime || 0) - skip);
        }
      },
    ],
    [
      "seekforward",
      (details) => {
        const skip = details?.seekOffset || 10;
        if (
          typeof audio !== "undefined" &&
          audio &&
          audio.src &&
          Number.isFinite(audio.duration)
        ) {
          audio.currentTime = Math.min(
            audio.duration,
            (audio.currentTime || 0) + skip,
          );
        }
      },
    ],
  ];

  for (const [action, handler] of actionHandlers) {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {
      // Ignore unsupported actions on older browsers
    }
  }

  // 3. Extract current song title, artist & cover art from DOM automatically
  function syncMediaMetadata() {
    const titleEl =
      document.getElementById("trackTitle") ||
      document.querySelector("[data-song-title]");
    const artistEl =
      document.getElementById("trackArtist") ||
      document.querySelector("[data-song-artist]");
    const coverEl =
      document.getElementById("albumCover") ||
      document.querySelector(
        "img[alt*='Cover'], img[src*='saavn'], img[src*='ytimg']",
      );

    const title = titleEl ? titleEl.textContent.trim() : "Apple Music";
    const artist = artistEl ? artistEl.textContent.trim() : "Unknown Artist";
    const coverSrc = coverEl && coverEl.src ? coverEl.src : "";

    const signature = `${title}|${artist}|${coverSrc}`;
    if (!title || signature === lastMetaSignature) return;
    lastMetaSignature = signature;

    const artwork = coverSrc
      ? [
          { src: coverSrc, sizes: "96x96", type: "image/jpeg" },
          { src: coverSrc, sizes: "256x256", type: "image/jpeg" },
          { src: coverSrc, sizes: "512x512", type: "image/jpeg" },
        ]
      : [];

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist,
        album: "Apple Music",
        artwork,
      });
    } catch {}
  }

  // 4. Sync playback state & lock-screen progress bar cleanly every 1s
  function syncPlaybackAndPosition() {
    if (document.hidden) return;
    syncMediaMetadata();

    let playingNow = false;
    let duration = 0;
    let position = 0;

    if (typeof audio !== "undefined" && audio && audio.src && activeEngine === "html5") {
      playingNow = !audio.paused;
      duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      position = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
    } else if (
      typeof ytPlayer !== "undefined" &&
      ytPlayer &&
      typeof ytPlayer.getPlayerState === "function"
    ) {
      try {
        playingNow = ytPlayer.getPlayerState() === 1;
        duration = ytPlayer.getDuration() || 0;
        position = ytPlayer.getCurrentTime() || 0;
      } catch {}
    }

    navigator.mediaSession.playbackState = playingNow ? "playing" : "paused";

    if (
      playingNow &&
      typeof navigator.mediaSession.setPositionState === "function" &&
      duration > 0 &&
      position >= 0 &&
      position <= duration
    ) {
      try {
        navigator.mediaSession.setPositionState({
          duration,
          playbackRate: activeEngine === "html5" ? audio.playbackRate || 1 : 1,
          position,
        });
      } catch {}
    }
  }

  syncPlaybackAndPosition();
  setInterval(syncPlaybackAndPosition, 1000);
})();

// =========================================================
// STEP 10: APPLE MUSIC MINI-PLAYER (TRUE OS PIP + CORNER FALLBACK)
// =========================================================
(function initAppleMiniPlayer() {
  let pipWindow = null;
  let fallbackDock = null;
  let syncTimer = null;

  function getTrackState() {
    const titleEl =
      document.getElementById("trackTitle") ||
      document.querySelector("[data-song-title]");
    const artistEl =
      document.getElementById("trackArtist") ||
      document.querySelector("[data-song-artist]");
    const coverEl =
      document.getElementById("albumCover") ||
      document.querySelector(
        "img[alt*='Cover'], img[src*='saavn'], img[src*='ytimg']",
      );

    const title = titleEl ? titleEl.textContent.trim() : "Not Playing";
    const artist = artistEl ? artistEl.textContent.trim() : "Apple Music";
    const cover = coverEl && coverEl.src ? coverEl.src : "";

    let isPlaying = false;
    let progressPct = 0;

    if (typeof audio !== "undefined" && audio && audio.src) {
      isPlaying = !audio.paused;
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        progressPct = Math.min(
          100,
          Math.max(0, (audio.currentTime / audio.duration) * 100),
        );
      }
    } else if (
      typeof ytPlayer !== "undefined" &&
      ytPlayer &&
      typeof ytPlayer.getPlayerState === "function"
    ) {
      try {
        isPlaying = ytPlayer.getPlayerState() === 1;
        const dur = ytPlayer.getDuration() || 0;
        const cur = ytPlayer.getCurrentTime() || 0;
        if (dur > 0)
          progressPct = Math.min(100, Math.max(0, (cur / dur) * 100));
      } catch {}
    }

    return { title, artist, cover, isPlaying, progressPct };
  }

  function triggerMainBtn(id, fallbackFn) {
    const el = document.getElementById(id);
    if (el) el.click();
    else if (typeof fallbackFn === "function") fallbackFn();
  }

  function buildMiniCardMarkup() {
    return `
      <div id="amMiniCard" style="
        position: relative;
        width: 100%;
        height: 100%;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 10px 14px;
        background: rgba(24, 24, 28, 0.92);
        backdrop-filter: blur(24px);
        -webkit-backdrop-filter: blur(24px);
        color: #ffffff;
        font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, sans-serif;
        user-select: none;
        overflow: hidden;
      ">
        <img id="amMiniCover" src="" alt="Cover" style="
          width: 48px;
          height: 48px;
          border-radius: 10px;
          object-fit: cover;
          background: rgba(255,255,255,0.08);
          flex-shrink: 0;
          box-shadow: 0 4px 12px rgba(0,0,0,0.4);
        " />
        <div style="flex: 1; min-width: 0;">
          <div id="amMiniTitle" style="
            font-size: 13px;
            font-weight: 600;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            line-height: 1.25;
          ">Not Playing</div>
          <div id="amMiniArtist" style="
            font-size: 11px;
            color: rgba(255,255,255,0.62);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            margin-top: 2px;
          ">Apple Music</div>
        </div>
        <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
          <button id="amMiniPrev" title="Previous" style="
            background: transparent; border: none; color: rgba(255,255,255,0.8);
            width: 28px; height: 28px; border-radius: 999px; cursor: pointer;
            display: flex; align-items: center; justify-content: center; font-size: 14px;
          ">⏮</button>
          <button id="amMiniPlay" title="Play / Pause" style="
            background: rgba(255,255,255,0.14); border: none; color: #ffffff;
            width: 34px; height: 34px; border-radius: 999px; cursor: pointer;
            display: flex; align-items: center; justify-content: center; font-size: 14px;
          ">▶</button>
          <button id="amMiniNext" title="Next" style="
            background: transparent; border: none; color: rgba(255,255,255,0.8);
            width: 28px; height: 28px; border-radius: 999px; cursor: pointer;
            display: flex; align-items: center; justify-content: center; font-size: 14px;
          ">⏭</button>
          <button id="amMiniClose" title="Close Mini Player" style="
            background: transparent; border: none; color: rgba(255,255,255,0.45);
            width: 24px; height: 24px; border-radius: 999px; cursor: pointer;
            display: flex; align-items: center; justify-content: center; font-size: 13px;
            margin-left: 2px;
          ">✕</button>
        </div>
        <div style="
          position: absolute;
          left: 0; right: 0; bottom: 0;
          height: 2.5px;
          background: rgba(255,255,255,0.12);
        ">
          <div id="amMiniProgress" style="
            width: 0%;
            height: 100%;
            background: #fa2d48;
            transition: width 250ms linear;
          "></div>
        </div>
      </div>
    `;
  }

  function wireMiniEvents(rootDoc, onClose) {
    const prev = rootDoc.getElementById("amMiniPrev");
    const play = rootDoc.getElementById("amMiniPlay");
    const next = rootDoc.getElementById("amMiniNext");
    const close = rootDoc.getElementById("amMiniClose");

    if (prev)
      prev.onclick = () =>
        triggerMainBtn(
          "prevBtn",
          typeof playPrev === "function" ? playPrev : null,
        );
    if (play) play.onclick = () => triggerMainBtn("playPauseBtn");
    if (next)
      next.onclick = () =>
        triggerMainBtn(
          "nextBtn",
          typeof playNext === "function" ? playNext : null,
        );
    if (close) close.onclick = onClose;
  }

  function syncMiniUI(rootDoc) {
    if (!rootDoc) return;
    const { title, artist, cover, isPlaying, progressPct } = getTrackState();

    const tEl = rootDoc.getElementById("amMiniTitle");
    const aEl = rootDoc.getElementById("amMiniArtist");
    const cEl = rootDoc.getElementById("amMiniCover");
    const pBtn = rootDoc.getElementById("amMiniPlay");
    const bar = rootDoc.getElementById("amMiniProgress");

    if (tEl && tEl.textContent !== title) tEl.textContent = title;
    if (aEl && aEl.textContent !== artist) aEl.textContent = artist;
    if (cEl && cover && cEl.src !== cover) cEl.src = cover;
    if (pBtn) pBtn.textContent = isPlaying ? "⏸" : "▶";
    if (bar) bar.style.width = `${progressPct.toFixed(1)}%`;
  }

  function closeMiniPlayer() {
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
    if (pipWindow && !pipWindow.closed) {
      try {
        pipWindow.close();
      } catch {}
    }
    pipWindow = null;

    if (fallbackDock) {
      fallbackDock.remove();
      fallbackDock = null;
    }
  }

  async function openMiniPlayer() {
    // Toggle off if already open
    if ((pipWindow && !pipWindow.closed) || fallbackDock) {
      closeMiniPlayer();
      return;
    }

    // 1. Try True Always-On-Top Document Picture-in-Picture (Chrome / Edge Desktop)
    if ("documentPictureInPicture" in window) {
      try {
        pipWindow = await window.documentPictureInPicture.requestWindow({
          width: 340,
          height: 76,
        });
        pipWindow.document.body.style.cssText =
          "margin:0; padding:0; background:#141418; overflow:hidden;";
        pipWindow.document.body.innerHTML = buildMiniCardMarkup();

        wireMiniEvents(pipWindow.document, closeMiniPlayer);
        syncMiniUI(pipWindow.document);

        syncTimer = setInterval(() => {
          if (!pipWindow || pipWindow.closed) {
            closeMiniPlayer();
            return;
          }
          syncMiniUI(pipWindow.document);
        }, 400);

        pipWindow.addEventListener("pagehide", closeMiniPlayer, { once: true });
        return;
      } catch {
        pipWindow = null;
      }
    }

    // 2. Fallback: Sleek Bottom-Right Floating Corner Mini-Player
    fallbackDock = document.createElement("div");
    fallbackDock.id = "amCornerMiniPlayer";
    fallbackDock.style.cssText = `
      position: fixed;
      right: 18px;
      bottom: 18px;
      width: 320px;
      max-width: calc(100vw - 36px);
      height: 68px;
      border-radius: 16px;
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.14);
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.55);
      z-index: 9999;
    `;
    fallbackDock.innerHTML = buildMiniCardMarkup();
    document.body.appendChild(fallbackDock);

    wireMiniEvents(document, closeMiniPlayer);
    syncMiniUI(document);

    syncTimer = setInterval(() => {
      if (!fallbackDock || document.hidden) return;
      syncMiniUI(document);
    }, 400);
  }

  // Expose Mini Player launcher without cluttering 3-dot menu
  window.__amOpenPiPMiniPlayer = openMiniPlayer;
})();
// =========================================================
// STEP 11: IOS LOCK SCREEN, INSTANT PAUSE & VOLUME UI POLISH
// =========================================================
(function initIosAudioGuard() {
  const isIOS =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  // Instant hard-stop for both HTML5 Audio and YouTube fallback on Pause
  const playBtn = document.getElementById("playPauseBtn");
  if (playBtn) {
    playBtn.addEventListener("click", () => {
      setTimeout(() => {
        if (!isPlaying) {
          if (typeof audio !== "undefined" && audio) {
            audio.pause();
          }
          if (
            typeof ytPlayer !== "undefined" &&
            ytPlayer &&
            typeof ytPlayer.pauseVideo === "function"
          ) {
            try {
              ytPlayer.pauseVideo();
            } catch {}
          }
        }
      }, 40);
    });
  }

  // Replace non-functional WebKit volume slider on iOS with clean hardware-volume hint
  if (isIOS) {
    const volSlider =
      typeof volumeSlider !== "undefined" && volumeSlider
        ? volumeSlider
        : document.getElementById("volumeSlider");

    if (volSlider && volSlider.parentElement) {
      volSlider.style.display = "none";
      const hint = document.createElement("span");
      hint.textContent = "Use iPhone Volume Buttons";
      hint.style.cssText =
        "font-size: 11px; color: rgba(255,255,255,0.45); letter-spacing: 0.02em; user-select: none;";
      volSlider.parentElement.insertBefore(hint, volSlider.nextSibling);
    }
  }
})();
// Pinch-to-zoom left unlocked for accessibility

// =========================================================
// STEP 12: MOBILE APPLE MUSIC LYRICS MORPH & KARAOKE SYNC
// (Fixed: Uniform Depth-of-Field Blur Beyond Line 5 & No Bottom Highlight on Tap)
// =========================================================
(function initMobileAppleLyricsMorph() {
  const isMobileViewport = () => window.innerWidth <= 768;

  const oldExtraBtn = document.getElementById("amFixedLyricsCloseBtn");
  if (oldExtraBtn) oldExtraBtn.remove();

  if (!document.getElementById("amMobileLyricsMorphStyles")) {
    const style = document.createElement("style");
    style.id = "amMobileLyricsMorphStyles";
    style.textContent = `
      @media (max-width: 768px) {
/* Full-screen lyrics panel up to the very top of the phone */
#lyricsPanel {
  position: fixed !important;
  inset: 0 !important;
  top: 0 !important;
  left: 0 !important;
  right: 0 !important;
  bottom: 0 !important;
  width: 100vw !important;
  height: 100dvh !important;
  max-height: 100dvh !important;
  margin: 0 !important;
  padding-top: 0 !important;
  border-radius: 0 !important;
  background-color: #141416 !important;
  z-index: 9999 !important;
  overflow-y: auto !important;
  -webkit-overflow-scrolling: touch !important;
}


#amStickyLyricsTop {
  position: sticky;
  top: 0;
  z-index: 40;
  padding-top: max(14px, env(safe-area-inset-top)) !important;
  background: linear-gradient(
    180deg,
    rgba(20, 20, 22, 1) 0%,
    rgba(20, 20, 22, 0.96) 80%,
    rgba(20, 20, 22, 0) 100%
  );
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  padding-bottom: 14px;
  margin-bottom: 6px;
}



        #amMobileLyricsHeader {
          display: flex;
          align-items: center;
          gap: 12px;
          width: 100%;
          padding: 6px 2px 2px 2px;
          animation: amHeaderFadeIn 0.32s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        @keyframes amHeaderFadeIn {
          from { opacity: 0; transform: translateY(-8px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        #amMobileLyricsHeader img {
          width: 44px;
          height: 44px;
          border-radius: 10px;
          object-fit: cover;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
          flex-shrink: 0;
          cursor: pointer;
        }

        /* Default all non-active lyric lines to dimmed + blurred & remove mobile tap highlight */
        .am-lyric-line {
          opacity: 0.24 !important;
          filter: blur(2px) !important;
          transform: scale(0.95) !important;
          -webkit-tap-highlight-color: transparent !important;
          user-select: none !important;
          -webkit-user-select: none !important;
          outline: none !important;
          transition: transform 0.38s cubic-bezier(0.22, 1, 0.36, 1),
                      opacity 0.34s ease,
                      filter 0.34s ease,
                      color 0.22s ease !important;
          transform-origin: left center;
        }
        .am-lyric-line:active,
        .am-lyric-line:focus {
          background: transparent !important;
          outline: none !important;
        }
        .am-lyric-line.is-active {
          opacity: 1 !important;
          filter: blur(0px) !important;
          transform: scale(1) !important;
          color: #ffffff !important;
        }
        .am-lyric-line.is-near {
          opacity: 0.38 !important;
          filter: blur(1px) !important;
          transform: scale(0.97) !important;
        }
        .am-lyric-line.is-far {
          opacity: 0.24 !important;
          filter: blur(2px) !important;
          transform: scale(0.95) !important;
        }

        /* Temporarily unblur while user is actively finger-scrolling */
        .am-lyrics-scrolling .am-lyric-line {
          filter: blur(0px) !important;
          opacity: 0.72 !important;
        }
        .am-lyrics-scrolling .am-lyric-line.is-active {
          opacity: 1 !important;
        }

        .am-lyric-word {
          display: inline-block;
          color: rgba(255, 255, 255, 0.38);
          transition: color 0.14s linear, text-shadow 0.18s ease;
        }
        .am-lyric-word.is-sung {
          color: #ffffff;
          text-shadow: 0 0 16px rgba(255, 255, 255, 0.32);
        }
      }
    `;
    document.head.appendChild(style);
  }

  let scrollClearTimer = null;
  let lastActiveLine = null;

  function getElements() {
    const cover =
      document.getElementById("albumCover") ||
      document.getElementById("coverImg") ||
      document.querySelector(
        "img[alt*='Cover' i], img[src*='saavn'], img[src*='ytimg'], img[src*='mzstatic']",
      );

    const title =
      document.getElementById("trackTitle") ||
      document.querySelector("h1, h2, [data-song-title], .song-title");

    const artist =
      document.getElementById("trackArtist") ||
      (title && title.nextElementSibling) ||
      document.querySelector("[data-song-artist], .song-artist");

    const lyricsBox =
      document.getElementById("lyricsContainer") ||
      document.getElementById("lyricsBox") ||
      document.getElementById("lyricsContent") ||
      document.querySelector("[data-lyrics-container], .lyrics-container");

    const lyricsBtn =
      document.getElementById("lyricsToggleBtn") ||
      document.querySelector("[data-lyrics-toggle], button[title*='Lyrics' i]");

    return { cover, title, artist, lyricsBox, lyricsBtn };
  }

  function isLyricsPanelOpen(lyricsBox) {
    if (!lyricsBox) return false;
    const panel =
      lyricsBox.closest("[id*='lyrics' i], [class*='lyrics' i]") || lyricsBox;
    const style = getComputedStyle(panel);
    return (
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      !panel.classList.contains("hidden") &&
      panel.offsetHeight > 0
    );
  }

  function closeLyricsPanel() {
    const { lyricsBox, lyricsBtn } = getElements();
    const panel =
      lyricsBox?.closest("[id*='lyrics' i], [class*='lyrics' i]") || lyricsBox;
    const nativeClose = panel?.querySelector(
      "[id*='close' i], [class*='close' i], button[aria-label*='Close' i], button",
    );

    if (nativeClose && nativeClose !== lyricsBtn) {
      nativeClose.click();
    } else if (lyricsBtn && isLyricsPanelOpen(lyricsBox)) {
      lyricsBtn.click();
    }

    setTimeout(() => {
      if (typeof toggleLyricsPanel === "function") {
        toggleLyricsPanel(false);
      } else if (panel && isLyricsPanelOpen(lyricsBox)) {
        panel.classList.add("hidden");
        panel.style.display = "none";
      }
      document.body.classList.remove("am-lyrics-open");
    }, 40);
  }

  function ensureStickyMobileLyricsTop() {
    const { cover, title, artist, lyricsBox } = getElements();
    if (!lyricsBox || !lyricsBox.parentElement) return null;

    const container = lyricsBox.parentElement;
    let stickyTop = document.getElementById("amStickyLyricsTop");

    if (!stickyTop) {
      stickyTop = document.createElement("div");
      stickyTop.id = "amStickyLyricsTop";

      const existingTopRow = lyricsBox.previousElementSibling;
      container.insertBefore(stickyTop, lyricsBox);
      if (existingTopRow && existingTopRow !== stickyTop) {
        stickyTop.appendChild(existingTopRow);
      }

      const trackHeader = document.createElement("div");
      trackHeader.id = "amMobileLyricsHeader";
      trackHeader.innerHTML = `
        <img id="amMiniLyricsCover" src="" alt="Cover" title="Close Lyrics" />
        <div style="flex:1; min-width:0;">
          <div id="amMiniLyricsTitle" style="font-size:15px; font-weight:700; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"></div>
          <div id="amMiniLyricsArtist" style="font-size:13px; color:rgba(255,255,255,0.62); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"></div>
        </div>
      `;

      trackHeader
        .querySelector("#amMiniLyricsCover")
        .addEventListener("click", (e) => {
          e.stopPropagation();
          closeLyricsPanel();
        });

      stickyTop.appendChild(trackHeader);
    }

    const miniCover = document.getElementById("amMiniLyricsCover");
    const miniTitle = document.getElementById("amMiniLyricsTitle");
    const miniArtist = document.getElementById("amMiniLyricsArtist");

    const titleText = title?.textContent?.trim();
    const artistText = artist?.textContent?.trim();

    if (miniCover && cover?.src && miniCover.src !== cover.src)
      miniCover.src = cover.src;
    if (miniTitle && titleText) miniTitle.textContent = titleText;
    if (miniArtist && artistText && artistText !== titleText)
      miniArtist.textContent = artistText;

    return stickyTop;
  }

  function splitLineIntoWords(lineEl) {
    if (!lineEl || lineEl.dataset.wordsSplit === "1") return;
    const raw = lineEl.textContent.trim();
    if (!raw) return;
    lineEl.dataset.rawLyric = raw;
    lineEl.dataset.wordsSplit = "1";
    lineEl.innerHTML = raw
      .split(/\s+/)
      .map((w) => `<span class="am-lyric-word">${escapeHtml(w)}</span>`)
      .join(" ");
  }

  function restoreLineText(lineEl) {
    if (!lineEl || lineEl.dataset.wordsSplit !== "1") return;
    lineEl.textContent = lineEl.dataset.rawLyric || lineEl.textContent;
    delete lineEl.dataset.wordsSplit;
  }

  function updateLyricsDepthAndWordGlow() {
    if (!isMobileViewport()) {
      document.body.classList.remove("am-lyrics-open");
      return;
    }

    const { lyricsBox } = getElements();
    if (!lyricsBox || !isLyricsPanelOpen(lyricsBox)) {
      document.body.classList.remove("am-lyrics-open");
      return;
    }

    document.body.classList.add("am-lyrics-open");
    ensureStickyMobileLyricsTop();

    const lines = Array.from(lyricsBox.children).filter(
      (el) => el.id !== "amStickyLyricsTop" && el.textContent.trim().length > 0,
    );
    if (!lines.length) return;

    let activeIdx = lines.findIndex(
      (el) =>
        el.classList.contains("active") ||
        el.classList.contains("text-white") ||
        el.getAttribute("aria-current") === "true",
    );

    if (activeIdx === -1) activeIdx = 0;
    const activeEl = lines[activeIdx];

    if (lastActiveLine && lastActiveLine !== activeEl) {
      restoreLineText(lastActiveLine);
    }
    lastActiveLine = activeEl;

    lines.forEach((el, idx) => {
      const dist = Math.abs(idx - activeIdx);
      el.classList.add("am-lyric-line");
      el.classList.remove("is-active", "is-near", "is-far");

      if (dist === 0) {
        el.classList.add("is-active");
        splitLineIntoWords(el);
      } else if (dist === 1) {
        el.classList.add("is-near");
      } else {
        // Apply consistent blur & dimming to ALL remaining lines (dist >= 2)
        el.classList.add("is-far");
      }
    });

    const words = activeEl.querySelectorAll(".am-lyric-word");
    if (words.length > 0) {
      const now = performance.now();
      if (!activeEl.dataset.lineStartMs) {
        activeEl.dataset.lineStartMs = String(now);
      }
      const elapsed = (now - Number(activeEl.dataset.lineStartMs)) / 1000;
      const ratio = Math.min(1, Math.max(0.08, elapsed / 3.2));
      const litCount = Math.ceil(words.length * ratio);

      words.forEach((w, i) => {
        w.classList.toggle("is-sung", i < litCount);
      });
    }
  }

  const { lyricsBox } = getElements();
  if (lyricsBox) {
    // Only unblur on actual drag/scroll movement, NOT on a simple tap
    lyricsBox.addEventListener(
      "touchmove",
      () => {
        lyricsBox.classList.add("am-lyrics-scrolling");
        clearTimeout(scrollClearTimer);
        scrollClearTimer = setTimeout(() => {
          lyricsBox.classList.remove("am-lyrics-scrolling");

          // Scroll khatam hone ke 1.4s baad wapas active line par snap back
          const activeLine = lyricsBox.querySelector(".am-lyric-line.is-active");
          if (activeLine) {
            activeLine.scrollIntoView({
              behavior: "smooth",
              block: "center",
            });
          }
        }, 1400);
      },
      { passive: true },
    );

    // Refresh active line immediately when user taps a lyric line to seek
    lyricsBox.addEventListener("click", () => {
      lyricsBox.classList.remove("am-lyrics-scrolling");
      setTimeout(updateLyricsDepthAndWordGlow, 30);
    });
  }

  setInterval(() => {
    if (document.hidden || !isLyricsOpen) return;
    updateLyricsDepthAndWordGlow();
  }, 150);
})();

// =========================================================
// STEP 13: LOCKED QUEUE DRAWER HEIGHT (NO BOTTOM SHRINK) & INSTANT LIVE RECOMMENDATIONS
// 1. Locks drawer with static px height (zero dvh/vh dependency) so keyboard never shrinks it from bottom
// 2. Renders live song recommendations immediately while typing in Online tab (no Done/Enter needed)
// =========================================================
(function initMobilePlaylistGuard() {
  const isMobile = () => window.innerWidth <= 768;

  const oldDock = document.getElementById("amFloatingSearchDock");
  if (oldDock) oldDock.remove();

  document.body.classList.remove("am-kb-open", "am-online-scroll-lock");
  document.documentElement.classList.remove("am-online-scroll-lock");

  if (!document.getElementById("amPermanentMobileGuardStyles")) {
    const style = document.createElement("style");
    style.id = "amPermanentMobileGuardStyles";
    style.textContent = `
      /* Pure static px height so opening keyboard NEVER shrinks the drawer from the bottom */
      .am-fixed-drawer {
        height: 390px !important;
        min-height: 390px !important;
        max-height: 390px !important;
        display: flex !important;
        flex-direction: column !important;
        overflow: hidden !important;
        box-sizing: border-box !important;
      }

      .am-fixed-drawer > * {
        flex-shrink: 0 !important;
      }

.am-fixed-drawer > [class*="overflow-y"],
      .am-fixed-drawer > #playlistList,
      .am-fixed-drawer > #songList,
      .am-fixed-drawer [class*="overflow-y"] {
        flex: 1 1 auto !important;
        min-height: 0 !important;
        max-height: none !important;
        overflow-y: auto !important;
        scrollbar-gutter: stable !important;
        overscroll-behavior: contain !important;
        -webkit-overflow-scrolling: touch !important;
      }

      /* Scrollbar width hamesha reserved rahe (jump/change band) */
#queueList {
  overflow-y: scroll !important;
  scrollbar-gutter: stable !important;
}

/* Uniform dark sleek scrollbar across all tabs */
#queueList::-webkit-scrollbar {
  width: 5px !important;
}
#queueList::-webkit-scrollbar-track {
  background: transparent !important;
}
#queueList::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.22) !important;
  border-radius: 999px !important;
}

/* Song row mein thumbnail, title aur artist ka gap lock karo */
#queueList > div {
  gap: 8px !important;
}
#queueList > div > button:first-child {
  gap: 12px !important;
  align-items: center !important;
}
#queueList img {
  width: 40px !important;
  height: 40px !important;
  flex-shrink: 0 !important;
  display: block !important;
}

      @media (max-width: 768px) {
        /* Static 370px height (no vh/dvh) + bottom:auto prevents bottom clipping when iOS keyboard opens */
        .am-fixed-drawer {
          position: fixed !important;
          top: calc(var(--am-vv-top, 0px) + max(16px, env(safe-area-inset-top))) !important;
          left: 10px !important;
          right: 10px !important;
          bottom: auto !important;
          height: 370px !important;
          min-height: 370px !important;
          max-height: 370px !important;
          margin: 0 !important;
          transform: none !important;
          z-index: 99999 !important;
        }
      }

      .am-live-rec-item {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 8px 10px;
        border-radius: 12px;
        cursor: pointer;
        transition: background 0.15s ease;
      }
      .am-live-rec-item:hover,
      .am-live-rec-item:active {
        background: rgba(255, 255, 255, 0.12);
      }

@keyframes amTabFade {
        from { opacity: 0.85; }
        to   { opacity: 1; }
      }
    `;
    document.head.appendChild(style);
  }

  let activeTab = "all";
  let userTappedInput = false;
  let blockAutoFocusUntil = 0;
  let liveSearchTimer = null;
  let activeAbortCtrl = null;
  let isDispatchingLiveSearch = false;

  function getSearchInput() {
    return document.querySelector(
      "input[placeholder*='Search' i], input[type='search']",
    );
  }

  function getSongListContainer() {
    const drawer = findDrawerCard();
    if (drawer) {
      return (
        drawer.querySelector("#playlistList") ||
        drawer.querySelector("#songList") ||
        drawer.querySelector('[class*="overflow-y"]')
      );
    }
    return (
      document.getElementById("playlistList") ||
      document.getElementById("songList") ||
      document.querySelector('[class*="overflow-y"]')
    );
  }

  function findTabButton(name) {
    const els = Array.from(document.querySelectorAll("button, span, div"));
    return els.find(
      (el) =>
        el.children.length === 0 &&
        el.textContent.trim().toLowerCase() === name,
    );
  }

  function isOnlineModeActive() {
    if (activeTab === "online") return true;
    const input = getSearchInput();
    if (input && (input.placeholder || "").toLowerCase().includes("youtube")) {
      activeTab = "online";
      return true;
    }
    const onlineBtn = findTabButton("online");
    const target = onlineBtn?.closest("button") || onlineBtn;
    if (target) {
      const cls = (target.className || "").toLowerCase();
      if (
        cls.includes("bg-white") ||
        cls.includes("active") ||
        target.getAttribute("aria-selected") === "true"
      ) {
        activeTab = "online";
        return true;
      }
    }
    return false;
  }

  function findDrawerCard() {
    const input = getSearchInput();
    if (!input) return null;

    const explicit =
      input.closest("#playlistDrawer") ||
      input.closest("#playlistModal") ||
      input.closest("#queueDrawer") ||
      input.closest("[data-playlist-drawer]");
    if (explicit) return explicit;

    // Pick the outermost card inside the modal overlay (so inner wrapper doesn't shrink separately)
    let node = input.parentElement;
    let outerDrawer = null;
    while (node && node !== document.body) {
      const rect = node.getBoundingClientRect();
      const isFullScreenBackdrop =
        Math.abs(rect.width - window.innerWidth) <= 2 &&
        Math.abs(rect.height - window.innerHeight) <= 2;

      if (isFullScreenBackdrop) break;

      const text = node.textContent.toLowerCase();
      const hasTabs = text.includes("online") && text.includes("all");
      const hasScrollableList = Boolean(
        node.querySelector('[class*="overflow-y"], #playlistList, #songList'),
      );

      if (hasTabs && hasScrollableList) {
        outerDrawer = node;
      }
      node = node.parentElement;
    }

    return outerDrawer;
  }

  function lockDrawerSize() {
    const drawer = findDrawerCard();
    if (drawer) {
      document.querySelectorAll(".am-fixed-drawer").forEach((el) => {
        if (el !== drawer) el.classList.remove("am-fixed-drawer");
      });
      if (!drawer.classList.contains("am-fixed-drawer")) {
        drawer.classList.add("am-fixed-drawer");
      }
    }
    return drawer;
  }

  function syncVisualViewportTop() {
    if (!isMobile()) return;
    const vv = window.visualViewport;
    const topOffset = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
    document.documentElement.style.setProperty("--am-vv-top", `${topOffset}px`);
    lockDrawerSize();
  }

  function clearSearchSilently() {
    const input = getSearchInput();
    if (!input || input.value === "") return;
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set;
    if (setter) setter.call(input, "");
    else input.value = "";
  }

  // Uses global escapeHtml() defined at top of file

  // Directly fetch & render live song recommendations on every keystroke (no Done/Enter required)
  async function fetchAndRenderLiveRecommendations(input) {
    if (!isOnlineModeActive() || !input) return;
    const query = input.value.trim();
    if (query.length < 2) return;

    if (activeAbortCtrl) activeAbortCtrl.abort();
    activeAbortCtrl = new AbortController();
    const signal = activeAbortCtrl.signal;

    const list = getSongListContainer();
    if (!list) return;

    // Show subtle loading state immediately while typing
    if (!list.querySelector(".am-live-rec-item")) {
      list.innerHTML = `<div style="padding:18px 12px;text-align:center;font-size:13px;color:rgba(255,255,255,0.55);">Searching "${escapeHtml(query)}"...</div>`;
    }

    try {
      const res = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=12`,
        { signal },
      );
      const data = await res.json();
      if (
        signal.aborted ||
        !isOnlineModeActive() ||
        input.value.trim() !== query
      )
        return;

      const results = Array.isArray(data?.results) ? data.results : [];
      if (!results.length) {
        list.innerHTML = `<div style="padding:18px 12px;text-align:center;font-size:13px;color:rgba(255,255,255,0.55);">No songs found for "${escapeHtml(query)}"</div>`;
        return;
      }

      list.innerHTML = results
        .map((item, idx) => {
          const title = escapeHtml(item.trackName || "Unknown");
          const artist = escapeHtml(item.artistName || "Artist");
          const thumb = escapeHtml(
            (item.artworkUrl100 || "").replace("100x100", "200x200"),
          );
          const preview = escapeHtml(item.previewUrl || "");
          return `
            <div class="am-live-rec-item" data-rec-idx="${idx}" data-rec-title="${title}" data-rec-artist="${artist}" data-rec-thumb="${thumb}" data-rec-url="${preview}">
              <img src="${thumb}" alt="" style="width:42px;height:42px;border-radius:8px;object-fit:cover;flex-shrink:0;" />
              <div style="flex:1;min-width:0;">
                <div style="font-size:14px;font-weight:600;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${title}</div>
                <div style="font-size:12px;color:rgba(255,255,255,0.6);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${artist}</div>
              </div>
              <span style="font-size:11px;color:rgba(255,255,255,0.65);padding:4px 10px;border-radius:999px;background:rgba(255,255,255,0.1);flex-shrink:0;">Play</span>
            </div>
          `;
        })
        .join("");

      list.scrollTop = 0;

      // Tap any recommendation -> trigger native YouTube/Online search & playback for that exact track
      list.querySelectorAll(".am-live-rec-item").forEach((row) => {
        row.addEventListener("click", () => {
          const chosenTitle = row.getAttribute("data-rec-title") || "";
          const chosenArtist = row.getAttribute("data-rec-artist") || "";
          const chosenThumb = row.getAttribute("data-rec-thumb") || "";
          const chosenUrl = row.getAttribute("data-rec-url") || "";
          const fullQuery = `${chosenTitle} ${chosenArtist}`.trim();

          isDispatchingLiveSearch = true;
          const setter = Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
          )?.set;
          if (setter) setter.call(input, fullQuery);
          else input.value = fullQuery;

          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
          input.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Enter",
              code: "Enter",
              keyCode: 13,
              which: 13,
              bubbles: true,
            }),
          );
          input.dispatchEvent(
            new KeyboardEvent("keyup", {
              key: "Enter",
              code: "Enter",
              keyCode: 13,
              which: 13,
              bubbles: true,
            }),
          );

          const form = input.closest("form");
          if (form) {
            form.dispatchEvent(
              new Event("submit", { bubbles: true, cancelable: true }),
            );
          }

          const btn = Array.from(
            (input.parentElement?.parentElement || document).querySelectorAll(
              "button",
            ),
          ).find((b) => {
            const lbl = (
              (b.id || "") +
              " " +
              (b.className || "") +
              " " +
              b.textContent
            ).toLowerCase();
            return lbl.includes("search") && !lbl.includes("clear");
          });
          if (btn) btn.click();

          setTimeout(() => {
            isDispatchingLiveSearch = false;
          }, 50);

          // Direct audio fallback if native YouTube/Online stream doesn't start within 700ms
          setTimeout(() => {
            if (typeof audio !== "undefined" && audio && chosenUrl && (audio.paused || !audio.src)) {
              stopFadeIn();
              activeEngine = "html5";
              const loadToken = ++audioLoadToken;
              audio.dataset.loadToken = String(loadToken);
              audio.dataset.rawSrc = chosenUrl;
              delete audio.dataset.retriedFallback;
              audio.removeAttribute("crossOrigin");
              audio.src = chosenUrl;
              audio.play().catch(() => {});
              const titleEl = document.getElementById("trackTitle");
              const artistEl = document.getElementById("trackArtist");
              const coverEl = document.getElementById("albumCover");
              if (titleEl) titleEl.textContent = chosenTitle;
              if (artistEl) artistEl.textContent = chosenArtist;
              if (coverEl && chosenThumb) coverEl.src = chosenThumb;
            }
          }, 700);
        });
      });
    } catch {}
  }

  document.addEventListener("input", (e) => {
    if (isDispatchingLiveSearch) return;
    const target = e.target;
    if (
      target &&
      target.tagName === "INPUT" &&
      (target.type === "search" ||
        target.type === "text" ||
        (target.placeholder &&
          target.placeholder.toLowerCase().includes("search")))
    ) {
      lockDrawerSize();
      if (isOnlineModeActive()) {
        clearTimeout(liveSearchTimer);
        liveSearchTimer = setTimeout(() => {
          fetchAndRenderLiveRecommendations(target);
        }, 250);
      }
    }
  });

  document.addEventListener(
    "pointerdown",
    (e) => {
      lockDrawerSize();

      const queueBtn = e.target?.closest(
        "#playlistBtn, #queueBtn, [aria-label*='Playlist' i], [aria-label*='Queue' i], [title*='Playlist' i], [title*='Queue' i]",
      );
      if (queueBtn) {
        userTappedInput = false;
        blockAutoFocusUntil = Date.now() + 600;
        clearSearchSilently();
        setTimeout(() => {
          lockDrawerSize();
          const allBtn = findTabButton("all");
          if (allBtn && activeTab !== "all") {
            activeTab = "all";
            allBtn.click();
          } else {
            activeTab = "all";
          }
          const input = getSearchInput();
          if (input && document.activeElement === input) {
            input.blur();
          }
        }, 25);
        return;
      }

      if (
        e.target &&
        e.target.closest("input[placeholder*='Search' i], input[type='search']")
      ) {
        userTappedInput = true;
        blockAutoFocusUntil = 0;
        lockDrawerSize();
        return;
      }

      userTappedInput = false;
      const target = e.target?.closest("button, span, div");
      const txt = (target?.textContent || e.target?.textContent || "")
        .trim()
        .toLowerCase();

      if (txt === "online" || txt === "all" || txt.includes("favorite")) {
        const next =
          txt === "online" ? "online" : txt === "all" ? "all" : "favorites";
        blockAutoFocusUntil = Date.now() + 500;

        if (activeTab !== next) {
          clearSearchSilently();
          const list = getSongListContainer();
          if (list) {
            list.classList.remove("am-tab-fade");
            void list.offsetWidth;
            list.classList.add("am-tab-fade");
          }
        }
        activeTab = next;
        setTimeout(lockDrawerSize, 20);
        return;
      }

      const isOnlineChip =
        txt.includes("trending hindi") ||
        txt.includes("punjabi hits") ||
        txt.includes("lo-fi") ||
        txt.includes("90s bolly");

      if (isOnlineChip && activeTab !== "online") {
        blockAutoFocusUntil = Date.now() + 500;
        const onlineBtn = findTabButton("online");
        if (onlineBtn) {
          activeTab = "online";
          onlineBtn.click();
        }
      }

      const drawer = findDrawerCard();
      const tappedSongRow =
        drawer &&
        !e.target?.closest(".am-live-rec-item") &&
        e.target?.closest(
          '[class*="overflow-y"] > div, #playlistList > div, #songList > div',
        );
      if (tappedSongRow && isOnlineModeActive()) {
        setTimeout(() => {
          const allBtn = findTabButton("all");
          const allTarget = allBtn?.closest("button") || allBtn;
          const allCls = (allTarget?.className || "").toLowerCase();
          if (allCls.includes("bg-white") || allCls.includes("active")) {
            activeTab = "all";
            clearSearchSilently();
            allTarget.click();
          }
        }, 120);
      }
    },
    true,
  );

  document.addEventListener(
    "focusin",
    (e) => {
      const target = e.target;
      if (target && target.tagName === "INPUT") {
        if (!userTappedInput && Date.now() < blockAutoFocusUntil) {
          target.blur();
          return;
        }
        userTappedInput = false;
        lockDrawerSize();
        syncVisualViewportTop();
      }
    },
    true,
  );

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", syncVisualViewportTop);
    window.visualViewport.addEventListener("scroll", syncVisualViewportTop);
  }

  lockDrawerSize();
  document.addEventListener(
    "click",
    () => setTimeout(lockDrawerSize, 30),
    true,
  );
})();

// =========================================================
// STEP 14: APPLE MUSIC ALBUM ART PAUSE SCALE (BULLETPROOF)
// =========================================================
(function initAlbumArtPauseScale() {
  if (!document.getElementById("amAlbumArtPauseScaleStyles")) {
    const style = document.createElement("style");
    style.id = "amAlbumArtPauseScaleStyles";
    style.textContent = `
      .am-art-scalable,
      .am-art-scalable * {
        -webkit-tap-highlight-color: transparent !important;
        outline: none !important;
      }

      .am-art-scalable {
        transition: transform 0.45s cubic-bezier(0.22, 1, 0.36, 1) !important;
        transform-origin: center center !important;
        will-change: transform;
        animation: none !important;
      }

      .am-art-scalable.am-is-paused {
        transform: scale(0.74) !important;
      }

      .am-art-scalable.am-is-playing {
        transform: scale(1) !important;
      }
    `;
    document.head.appendChild(style);
  }

  function getArtworkCard() {
    const cover = document.getElementById("albumCover");
    if (!cover) return null;
    const parent = cover.parentElement;
    if (parent && parent !== document.body) {
      // Stale classes/inline transform agar <img> par lag gaye hon to clean karo
      cover.classList.remove("am-art-scalable", "am-is-paused", "am-is-playing");
      cover.style.transform = "";
      return parent;
    }
    return cover;
  }

  function syncAlbumArtScale(forcedState) {
    const card = getArtworkCard();
    if (!card) return;

    card.classList.add("am-art-scalable");

    const playing =
      typeof forcedState === "boolean"
        ? forcedState
        : typeof isPlaying === "boolean"
          ? isPlaying
          : typeof audio !== "undefined" &&
            audio &&
            !audio.paused &&
            !audio.ended;

    card.classList.toggle("am-is-playing", playing);
    card.classList.toggle("am-is-paused", !playing);
  }

  window.__syncAlbumArtScale = syncAlbumArtScale;

  if (typeof audio !== "undefined" && audio) {
    audio.addEventListener("play", () => syncAlbumArtScale(true));
    audio.addEventListener("pause", () => syncAlbumArtScale(false));
    audio.addEventListener("ended", () => syncAlbumArtScale(false));
  }

  document.addEventListener(
    "click",
    () => setTimeout(() => syncAlbumArtScale(), 30),
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (e.code === "Space") setTimeout(() => syncAlbumArtScale(), 30);
  });

  syncAlbumArtScale();
})();
// Top header (#playerTopHeader) is explicitly hidden in index.html — geometric DOM scanner removed.

// =========================================================
// STEP 14: CLAMPED 3-DOT MENU HEIGHT (Clean CSS, Zero Capture Hacks)
// =========================================================
(function initClampedContextMenu() {
  if (!document.getElementById("amThreeDotMenuFixStyles")) {
    const style = document.createElement("style");
    style.id = "amThreeDotMenuFixStyles";
    style.textContent = `
      .am-clamped-options-menu {
        max-height: calc(100vh - 32px) !important;
        overflow-y: auto !important;
        overscroll-behavior: contain !important;
        -webkit-overflow-scrolling: touch !important;
        z-index: 100000 !important;
      }
    `;
    document.head.appendChild(style);
  }
  const menu = document.getElementById("contextMenu");
  if (menu) menu.classList.add("am-clamped-options-menu");
})();
// =========================================================
// STEP 15: BUTTER-SMOOTH APPLE MUSIC iOS LYRICS MORPH (ZERO JERK / ZERO SNAP)
// - Removes translateY from #lyricsPanel so #amMiniLyricsCover never shifts during morph
// - Uses double-rAF + GPU transform for silky spring motion
// - Supports fast re-taps & tapping thumbnail/header to close
// =========================================================
(function initMobileLyricsMorph() {
  const isMobile = () => window.innerWidth <= 768;

  if (!document.getElementById("amLyricsMorphStyles")) {
    const style = document.createElement("style");
    style.id = "amLyricsMorphStyles";
    style.textContent = `
      @media (max-width: 768px) {
        .am-morph-art-clone {
          position: fixed !important;
          z-index: 100001 !important;
          pointer-events: none !important;
          will-change: transform, opacity !important;
          box-shadow: 0 10px 26px rgba(0, 0, 0, 0.36) !important;
          object-fit: cover !important;
          transform-origin: 0 0 !important;
          backface-visibility: hidden !important;
          -webkit-backface-visibility: hidden !important;
        }

        .am-lyrics-closing {
  opacity: 0 !important;
  transition: opacity 0.22s ease-out !important;
  pointer-events: auto !important;
}


        .am-art-hidden-for-morph {
          opacity: 0 !important;
        }

        /* Pure opacity fade ONLY (no translateY) so mini-cover coordinates never shift */
        .am-lyrics-reveal {
          animation: amLyricsFadeOnly 0.28s cubic-bezier(0.25, 0.46, 0.45, 0.94) both !important;
        }

        @keyframes amLyricsFadeOnly {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
      }
    `;
    document.head.appendChild(style);
  }

  let activeClone = null;
  let activeTimer = null;
  let activeToken = 0;
  let lastArtRect = null;

  function getAlbumArtEl() {
    return (
      document.getElementById("albumCover") ||
      document.getElementById("coverImg") ||
      document.getElementById("albumArt") ||
      Array.from(document.querySelectorAll("img")).find((img) => {
        if (img.id === "amMiniLyricsCover") return false;
        const r = img.getBoundingClientRect();
        return (
          r.width >= 160 && r.height >= 160 && r.top < window.innerHeight * 0.65
        );
      })
    );
  }

  function cancelActiveMorph() {
    activeToken++;
    if (activeTimer) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
    if (activeClone) {
      activeClone.remove();
      activeClone = null;
    }
    const artEl = getAlbumArtEl();
    if (artEl) artEl.classList.remove("am-art-hidden-for-morph");
    const miniCover = document.getElementById("amMiniLyricsCover");
    if (miniCover) miniCover.style.visibility = "";
  }

  function waitForRect(finder, token, maxFrames = 14) {
    return new Promise((resolve) => {
      let count = 0;
      function check() {
        if (token !== activeToken) {
          resolve(null);
          return;
        }
        const el = finder();
        if (el) {
          const r = el.getBoundingClientRect();
          if (r.width > 10 && r.height > 10) {
            resolve({ el, rect: r });
            return;
          }
        }
        count++;
        if (count >= maxFrames) {
          resolve(null);
          return;
        }
        requestAnimationFrame(check);
      }
      requestAnimationFrame(check);
    });
  }

  function runFlipMorph(
    src,
    fromRect,
    toRect,
    fromRadius,
    toRadius,
    token,
    onDone,
  ) {
    const clone = document.createElement("img");
    clone.src = src;
    clone.className = "am-morph-art-clone";
    clone.style.left = `${fromRect.left}px`;
    clone.style.top = `${fromRect.top}px`;
    clone.style.width = `${fromRect.width}px`;
    clone.style.height = `${fromRect.height}px`;
    clone.style.borderRadius = `${fromRadius}px`;
    clone.style.transform = "translate3d(0, 0, 0) scale(1, 1)";
    clone.style.transition = "none";

    document.body.appendChild(clone);
    activeClone = clone;

    const dx = toRect.left - fromRect.left;
    const dy = toRect.top - fromRect.top;
    const sx = toRect.width / Math.max(fromRect.width, 1);
    const sy = toRect.height / Math.max(fromRect.height, 1);

    // Double rAF guarantees the browser paints frame 0 before starting the spring curve
    requestAnimationFrame(() => {
      if (token !== activeToken) return;
      requestAnimationFrame(() => {
        if (token !== activeToken) return;
        clone.style.transition =
          "transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), border-radius 0.42s cubic-bezier(0.22, 1, 0.36, 1)";
        clone.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`;
        clone.style.borderRadius = `${Math.round(toRadius / Math.max(sx, 0.1))}px`;
      });
    });

    activeTimer = setTimeout(() => {
      if (token !== activeToken) return;
      if (onDone) onDone();
      // Remove clone 1 frame after native thumbnail/art becomes visible to avoid 1-frame flicker
      requestAnimationFrame(() => {
        if (clone.parentNode) clone.remove();
        if (activeClone === clone) activeClone = null;
        activeTimer = null;
      });
    }, 430);
  }

  async function openMorph() {
    cancelActiveMorph();
    const token = activeToken;

    const artEl = getAlbumArtEl();
    if (!artEl) return;

    const fromRect = artEl.getBoundingClientRect();
    if (fromRect.width < 120) return;

    lastArtRect = fromRect;
    const src = artEl.currentSrc || artEl.src;

    const panel = document.getElementById("lyricsPanel");
    if (panel) {
      panel.classList.remove("am-lyrics-reveal");
      void panel.offsetWidth;
      panel.classList.add("am-lyrics-reveal");
    }

    const found = await waitForRect(
      () => document.getElementById("amMiniLyricsCover"),
      token,
    );
    if (!found || token !== activeToken) {
      cancelActiveMorph();
      return;
    }

    const { el: miniCover, rect: toRect } = found;
    artEl.classList.add("am-art-hidden-for-morph");
    miniCover.style.visibility = "hidden";

    runFlipMorph(src, fromRect, toRect, 18, 10, token, () => {
      miniCover.style.visibility = "";
      artEl.classList.remove("am-art-hidden-for-morph");
    });
  }

  async function closeMorph() {
    cancelActiveMorph();
    window.__amBlockSeekUntil = Date.now() + 700;

    const token = activeToken;

    const miniCover = document.getElementById("amMiniLyricsCover");
    if (!miniCover) return;

    const fromRect = miniCover.getBoundingClientRect();
    if (fromRect.width < 10) return;

    const src = miniCover.currentSrc || miniCover.src;

    // 1. Static thumbnail hide karo taaki clone ke peeche na dikhe
    miniCover.style.visibility = "hidden";

    // 2. Lyrics panel ko smoothly fade-out karo
    const panel = document.getElementById("lyricsPanel");
    if (panel) {
      panel.classList.remove("am-lyrics-reveal");
      panel.classList.add("am-lyrics-closing");
    }

    const found = await waitForRect(getAlbumArtEl, token);
    if (token !== activeToken) return;

    const toRect = found ? found.rect : lastArtRect;
    if (!toRect) {
      cancelActiveMorph();
      return;
    }

    const targetArt = found ? found.el : getAlbumArtEl();
    if (targetArt) targetArt.classList.add("am-art-hidden-for-morph");

    runFlipMorph(src, fromRect, toRect, 10, 18, token, () => {
      if (panel) {
        panel.classList.add("hidden");
        panel.classList.remove("am-lyrics-closing");
      }
      if (typeof toggleLyricsPanel === "function") {
        toggleLyricsPanel(false);
      }
      document.body.classList.remove("am-lyrics-open");
      miniCover.style.visibility = "";
      if (targetArt) targetArt.classList.remove("am-art-hidden-for-morph");
    });

  }


  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!isMobile()) return;

      // 1. Close via X button OR tapping the mini thumbnail/header
      if (
        e.target.closest(
          "#closeLyricsMobileBtn, #amMiniLyricsCover, #amMobileLyricsHeader",
        )
      ) {
        window.__amBlockSeekUntil = Date.now() + 700;
        e.preventDefault();
        e.stopPropagation();
        closeMorph();
        return;
      }

      // 2. Toggle via bottom-left lyrics button
      if (e.target.closest("#lyricsToggleBtn")) {
        window.__amBlockSeekUntil = Date.now() + 700;
        const panel = document.getElementById("lyricsPanel");
        const isOpen =
          panel &&
          !panel.classList.contains("hidden") &&
          getComputedStyle(panel).display !== "none" &&
          panel.getBoundingClientRect().height > 50;

        if (!isOpen) {
          openMorph();
        } else {
          window.__amSuppressLyricsClickUntil = Date.now() + 250;
          closeMorph();
        }
      }
    },
    true,
  );

})();

// Unused 3-dot items removed at source; destructive cleanupThreeDotMenu .remove() hack deleted.

// =========================================================
// FINAL GUARD: BLOCK ACCIDENTAL SEEK ON OPEN / CLOSE
// =========================================================
window.__amBlockSeekUntil = window.__amBlockSeekUntil || 0;

if (typeof window.seekToLyric === "function") {
  const _origSeekToLyric = window.seekToLyric;
  window.seekToLyric = function (timeSec) {
    if (Date.now() < window.__amBlockSeekUntil) return;
    return _origSeekToLyric(timeSec);
  };
}

document.addEventListener(
  "pointerdown",
  (e) => {
    if (
      e.target.closest(
        "#lyricsToggleBtn, #closeLyricsMobileBtn, #amMiniLyricsCover, #amMobileLyricsHeader",
      )
    ) {
      window.__amBlockSeekUntil = Date.now() + 800;
    }
  },
  true,
);
// =========================================================
// FIX: KEEP ACTIVE LYRIC LINE AT A FIXED HEIGHT ON MOBILE
// =========================================================
(function lockActiveLyricAtFixedHeight() {
  const FIXED_OFFSET_PX = 250; // Sticky header ke neeche kitne px par active line rakhni hai
  let userScrolling = false;
  let scrollResumeTimer = null;
  let lastScrolledLine = null;

  function getScrollContainer() {
    const panel = document.getElementById("lyricsPanel");
    if (!panel) return null;
    if (panel.scrollHeight > panel.clientHeight) return panel;
    const inner = panel.querySelector("#lyricsContainer, [class*='overflow-y']");
    return inner && inner.scrollHeight > inner.clientHeight ? inner : panel;
  }

  function scrollToFixedSpot(activeLine, instant = false) {
    const scroller = getScrollContainer();
    if (!scroller || !activeLine) return;

    const scrollerRect = scroller.getBoundingClientRect();
    const lineRect = activeLine.getBoundingClientRect();
    const targetTop =
      scroller.scrollTop + (lineRect.top - scrollerRect.top) - FIXED_OFFSET_PX;

    scroller.scrollTo({
      top: Math.max(0, targetTop),
      behavior: instant ? "auto" : "smooth",
    });
  }

  // User jab khud scroll kare toh 1.5s ke liye pause karo, phir wapas fixed height par lao
  ["touchmove", "wheel"].forEach((evt) => {
    document.addEventListener(
      evt,
      (e) => {
        if (!e.target?.closest?.("#lyricsPanel")) return;
        userScrolling = true;
        clearTimeout(scrollResumeTimer);
        scrollResumeTimer = setTimeout(() => {
          userScrolling = false;
          const activeLine =
            document.querySelector(".am-lyric-line.is-active") ||
            document.querySelector(".lyric-line.text-white");
          if (activeLine) scrollToFixedSpot(activeLine);
        }, 1500);
      },
      { passive: true, capture: true },
    );
  });

  // Har 200ms check karo: agar active line change hui toh use exact fixed spot par le jao
  setInterval(() => {
    if (document.hidden || !isLyricsOpen || userScrolling) return;
    const panel = document.getElementById("lyricsPanel");
    if (!panel || panel.classList.contains("hidden")) {
      lastScrolledLine = null;
      return;
    }

    const activeLine =
      document.querySelector(".am-lyric-line.is-active") ||
      document.querySelector(".lyric-line.text-white");

    if (activeLine && activeLine !== lastScrolledLine) {
      lastScrolledLine = activeLine;
      scrollToFixedSpot(activeLine);
    }
  }, 200);
})();

// =========================================================
// SMART AUTOPLAY (Real Song Graph + Cached & Lightweight)
// =========================================================
const amAutoplay = {
  enabled: true,
  playedKeys: new Set(),
  isFetching: false,
};



function canonicalTitle(title = "") {
  return String(title)
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/\b(remix|extended|version|edit|rework|slowed|reverb|lofi)\b/gi, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalPrimaryArtist(artist = "") {
  return String(artist)
    .toLowerCase()
    .split(/,|&|feat\.|ft\.|—|-/i)[0]
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeSongKey(title, artist) {
  return `${canonicalTitle(title)}__${canonicalPrimaryArtist(artist)}`;
}

function extractArtistsFromSong(song) {
  if (!song) return [];
  const raw =
    Array.isArray(song.allArtists) && song.allArtists.length > 0
      ? song.allArtists
      : String(song.artist || "").split(/,|&|feat\.|ft\.|—/i);

  return Array.from(
    new Set(
      raw
        .map((a) => canonicalPrimaryArtist(a))
        .filter(
          (a) =>
            a &&
            a.length >= 2 &&
            !["unknown", "local audio file", "youtube full stream", "jiosaavn stream"].includes(a),
        ),
    ),
  );
}

function trackCreditsArtist(track, targetArtistNorm) {
  if (!targetArtistNorm) return false;
  const trackArtists = extractArtistsFromSong(track);
  return trackArtists.some(
    (a) => a === targetArtistNorm || a.includes(targetArtistNorm) || targetArtistNorm.includes(a),
  );
}

function scoreNativeCandidate(track, seed) {
  let score = 0;

  // 1. Real popularity (log scale taaki mega-hits aur spam ka difference clean rahe)
  const plays = Number(track.playCount) || 0;
  if (plays > 0) {
    score += Math.log10(plays + 1) * 8;
  }

  // 2. Era match (same release period ke tracks prefer honge)
  if (seed.year && track.year) {
    const diff = Math.abs(track.year - seed.year);
    if (diff <= 3) score += 8;
    else if (diff <= 6) score += 3;
    else if (diff > 12) score -= 8;
  }

  // 3. Same Record Label bonus (mainstream scene continuity)
  if (
    seed.label &&
    track.label &&
    track.label.toLowerCase() === seed.label.toLowerCase()
  ) {
    score += 6;
  }

  // 4. Co-artist overlap bonus
  const trackArtists = extractArtistsFromSong(track);
  if (seed.artist && trackArtists.includes(seed.artist)) {
    score += 5;
  }

  return score + (window.amEngine?.scoreTrack(track, { forDiscovery: true }) || 0) * 0.55;
}

function cleanLabelName(label = "") {
  return String(label)
    .replace(/©|\(c\)|\(p\)|℗/gi, " ")
    .replace(/\b(19|20)\d{2}\b/g, " ")
    .replace(/\b(pvt\.?|ltd\.?|private|limited|llp|inc\.?|records?)\b/gi, " ")
    .replace(/[^a-z0-9\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildPivotQueries(seed) {
  const lang = seed.lang || "hindi";
  const baseYear = seed.year || new Date().getFullYear();
  const cleanLabel = cleanLabelName(seed.label);
  const list = [];

  if (cleanLabel && cleanLabel.length >= 3) {
    list.push(`${cleanLabel} ${lang}`.trim());
  }
  list.push(`${baseYear} ${lang}`);
  list.push(`${baseYear - 1} ${lang}`);
  list.push(`${baseYear - 2} ${lang}`);
  list.push(`top ${lang} songs`);
  list.push(`latest ${lang} songs`);
  list.push(`best ${lang} hits`);
  list.push(`${baseYear - 3} ${lang}`);

  return Array.from(new Set(list));
}

function resetStationIfArtistChanged(song) {
  if (!song) return;
  const artists = extractArtistsFromSong(song);
  amAutoplay.seed = {
    artist: artists[0] || "",
    lang: String(song.language || "").toLowerCase().trim(),
    year: Number(song.year) || 0,
    label: String(song.label || "").trim(),
    album:
      song.album && song.album.toLowerCase() !== "single"
        ? song.album.trim()
        : "",
  };
  amAutoplay.artistQueue = [...artists];
  amAutoplay.visitedArtists = new Set();
  amAutoplay.albumChecked = false;
  amAutoplay.pivotQueries = buildPivotQueries(amAutoplay.seed);
  amAutoplay.pivotIdx = 0;
  amAutoplay.pivotPage = 1;
}

async function queueSimilarTracksForAutoplay(currentSong) {
  if (!amAutoplay.enabled || !currentSong) return 0;
  if (amAutoplay.isFetching) {
    showToast("Loading next tracks...");
    return 0;
  }
  amAutoplay.isFetching = true;

  try {
    songs.forEach((s) => {
      amAutoplay.playedKeys.add(normalizeSongKey(s.title, s.artist));
    });

    if (!amAutoplay.seed || !amAutoplay.artistQueue) {
      resetStationIfArtistChanged(currentSong);
    }

    const seed = amAutoplay.seed;
    const existingKeys = new Set(
      songs.map((s) => normalizeSongKey(s.title, s.artist)),
    );
    const existingTitles = new Set(
      songs.map((s) => canonicalTitle(s.title)).filter(Boolean),
    );

    const candidatePool = [];

    const addValidCandidates = (results, requiredArtist = "") => {
      let addedHere = 0;
      for (const track of results) {
           if (window.amEngine?.isDisliked(track)) continue;
        const trackLang = String(track.language || "").toLowerCase().trim();
        if (seed.lang && trackLang && trackLang !== seed.lang) continue;

        if (requiredArtist && !trackCreditsArtist(track, requiredArtist)) {
          continue;
        }

        const key = normalizeSongKey(track.title, track.artist);
        const titleOnly = canonicalTitle(track.title);
        if (!key || amAutoplay.playedKeys.has(key) || existingKeys.has(key)) {
          continue;
        }
        if (titleOnly && existingTitles.has(titleOnly)) continue;

        existingKeys.add(key);
        if (titleOnly) existingTitles.add(titleOnly);
        candidatePool.push(track);
        addedHere++;
      }
      return addedHere;
    };

    // Tier 1: Same Album / Soundtrack (ek baar)
    if (seed.album && !amAutoplay.albumChecked) {
      amAutoplay.albumChecked = true;
      const albumTracks = await fetchJioSaavnSongs(seed.album, 1);
      addValidCandidates(albumTracks);
    }

    // Tier 2: Co-Artist Graph Traversal (max 2 hops per batch)
    let hops = 0;
    while (
      candidatePool.length < 10 &&
      amAutoplay.artistQueue.length > 0 &&
      hops < 2
    ) {
      const nextArtist = amAutoplay.artistQueue.shift();
      if (!nextArtist || amAutoplay.visitedArtists.has(nextArtist)) continue;
      amAutoplay.visitedArtists.add(nextArtist);
      hops++;

      const results = await fetchJioSaavnSongs(nextArtist, 1);
      addValidCandidates(results, nextArtist);
    }

    // Tier 3: Rotating Era / Label / Same-Language Popularity Pivot (max 3 attempts so kabhi 0 na aaye)
    if (!Array.isArray(amAutoplay.pivotQueries) || amAutoplay.pivotQueries.length === 0) {
      amAutoplay.pivotQueries = buildPivotQueries(seed);
      amAutoplay.pivotIdx = 0;
      amAutoplay.pivotPage = 1;
    }

    let pivotTries = 0;
    while (candidatePool.length < 4 && pivotTries < 3) {
      const q =
        amAutoplay.pivotQueries[
          amAutoplay.pivotIdx % amAutoplay.pivotQueries.length
        ];
      const page = amAutoplay.pivotPage || 1;
      pivotTries++;

      const pivotResults = await fetchJioSaavnSongs(q, page);
      const added = addValidCandidates(pivotResults);

      // Agar is page se kam fresh tracks mile toh agle pivot query par shift ho jao
      if (added < 3 || page >= 4) {
        amAutoplay.pivotIdx++;
        if (amAutoplay.pivotIdx >= amAutoplay.pivotQueries.length) {
          amAutoplay.pivotIdx = 0;
          amAutoplay.pivotPage = (amAutoplay.pivotPage || 1) + 1;
          if (amAutoplay.pivotPage > 8) amAutoplay.pivotPage = 1;
        } else {
          amAutoplay.pivotPage = 1;
        }
      } else {
        amAutoplay.pivotPage = page + 1;
      }
    }

    if (candidatePool.length === 0) return 0;

    // Soft popularity preference: high-playcount tracks top par, low-quality uploads neeche
    const picks = candidatePool
      .sort(
        (a, b) =>
          scoreNativeCandidate(b, seed) - scoreNativeCandidate(a, seed),
      )
      .slice(0, 6);

    picks.forEach((track) => {
      extractArtistsFromSong(track).forEach((coArtist) => {
        if (
          !amAutoplay.visitedArtists.has(coArtist) &&
          !amAutoplay.artistQueue.includes(coArtist) &&
          amAutoplay.artistQueue.length < 30
        ) {
          amAutoplay.artistQueue.push(coArtist);
        }
      });

      amAutoplay.playedKeys.add(normalizeSongKey(track.title, track.artist));
      songs.push({ ...track, isSavedOnline: true });
    });

    persistOnlineTracks();
    if (isQueueOpen && queueFilterMode !== "online") {
      renderQueue(queueSearchInput?.value || "");
    }
    showToast(`Autoplay: +${picks.length} tracks`);
    return picks.length;
  } catch (err) {
    console.warn("Autoplay failed:", err);
    return 0;
  } finally {
    amAutoplay.isFetching = false;
  }
}





// 3-dot menu mein Autoplay (∞) On/Off toggle button
(function initAutoplayToggleBtn() {
  if (!contextMenu || document.getElementById("ctxAutoplayBtn")) return;
  const btn = document.createElement("button");
  btn.id = "ctxAutoplayBtn";
  btn.type = "button";
  btn.className =
    "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-white/80 hover:text-white hover:bg-white/10 transition text-left";
  btn.innerHTML = `<i class="ri-infinity-line text-sm text-rose-400"></i><span>Autoplay (∞): On</span>`;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    amAutoplay.enabled = !amAutoplay.enabled;
    btn.innerHTML = `<i class="ri-infinity-line text-sm text-rose-400"></i><span>Autoplay (∞): ${amAutoplay.enabled ? "On" : "Off"}</span>`;
    showToast(`Smart Autoplay: ${amAutoplay.enabled ? "On" : "Off"}`);
  });
  contextMenu.appendChild(btn);
})();
// =========================================================
// APPLE MUSIC STYLE CONTINUE PLAYING PANEL (10+ UPCOMING)
// =========================================================
(function initContinuePlayingPanel() {
  const panel = document.getElementById("continuePlayingPanel");
  const openBtn = document.getElementById("continuePlayingBtn");
  const closeBtn = document.getElementById("closeContinuePlayingBtn");
  const listEl = document.getElementById("continuePlayingList");
  const subEl = document.getElementById("continuePlayingSub");
  const autoplayPill = document.getElementById("autoplayPillBtn");

  if (!panel || !openBtn || !listEl) return;

  let isContinueOpen = false;

  function syncAutoplayPillUI() {
    if (!autoplayPill) return;
    const on = Boolean(amAutoplay.enabled);
    autoplayPill.classList.toggle("bg-white/85", on);
    autoplayPill.classList.toggle("text-black", on);
    autoplayPill.classList.toggle("bg-white/10", !on);
    autoplayPill.classList.toggle("text-white/60", !on);
    autoplayPill.title = `Autoplay: ${on ? "On" : "Off"}`;
    if (subEl) {
      subEl.textContent = on
        ? "AutoPlaying similar music"
        : "Playing from your queue";
    }

    // 3-dot menu button bhi sync rakho
    const menuBtn = document.getElementById("ctxAutoplayBtn");
    if (menuBtn) {
      menuBtn.innerHTML = `<i class="ri-infinity-line text-sm text-rose-400"></i><span>Autoplay (∞): ${on ? "On" : "Off"}</span>`;
    }
  }

  function renderContinuePlayingList() {
if (playbackContext === "favorites" || (playbackContext === "collection" && !window.__amActiveCollection?.allowAutoplay)) {
  const scopeIndices =
    playbackContext === "favorites"
      ? getFavoriteSongIndices()
      : window.amEngine?.getActiveCollectionIndices() || [];
  const pos = scopeIndices.indexOf(currentIdx);
  const upcoming = pos === -1 ? scopeIndices : [...scopeIndices.slice(pos + 1), ...scopeIndices.slice(0, pos)];
  if (subEl) {
    subEl.textContent =
      playbackContext === "favorites"
        ? "Playing from Favourite Songs"
        : `Playing from ${escapeHtml(window.__amActiveCollection?.name || "Playlist")}`;
  }
  listEl.innerHTML = upcoming.length
    ? upcoming
        .map(
          (idx) => `
        <div onclick="playFromQueue(${idx}, true)" class="flex items-center gap-3 p-1.5 rounded-xl hover:bg-white/[0.08] cursor-pointer transition">
          <img src="${escapeAttrUrl(songs[idx].cover)}" alt="${escapeHtml(songs[idx].title)}" class="w-11 h-11 rounded-lg object-cover shrink-0 ring-1 ring-white/10" />
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-white truncate">${escapeHtml(songs[idx].title)}</p>
            <p class="text-xs text-white/55 truncate">${escapeHtml(songs[idx].artist)}</p>
          </div>
          <i class="ri-equal-line text-lg text-white/35 shrink-0"></i>
        </div>`,
        )
        .join("")
    : `<p class="text-xs text-white/40 text-center py-6">No more tracks in this playlist</p>`;
  return;
}


    if (!Array.isArray(songs) || songs.length === 0) {
      listEl.innerHTML = `<p class="text-xs text-white/40 text-center py-6">No upcoming tracks</p>`;
      return;
    }

    const upcoming = [];
    for (let i = currentIdx + 1; i < songs.length && upcoming.length < 15; i++) {
      upcoming.push({ song: songs[i], idx: i });
    }

    if (upcoming.length === 0) {
      listEl.innerHTML = `<p class="text-xs text-white/40 text-center py-6">${
        amAutoplay.enabled ? "Loading similar songs..." : "Queue is empty"
      }</p>`;
      return;
    }

    listEl.innerHTML = upcoming
      .map(
        ({ song, idx }) => `
        <div
          onclick="playFromQueue(${idx})"
          class="flex items-center gap-3 p-1.5 rounded-xl hover:bg-white/[0.08] cursor-pointer transition"
        >
          <img
            src="${escapeAttrUrl(song.cover)}"
            alt="${escapeHtml(song.title)}"
            class="w-11 h-11 rounded-lg object-cover shrink-0 ring-1 ring-white/10"
          />
          <div class="min-w-0 flex-1">
            <p class="text-sm font-semibold text-white truncate">${escapeHtml(song.title)}</p>
            <p class="text-xs text-white/55 truncate">${escapeHtml(song.artist)}</p>
          </div>
          <i class="ri-equal-line text-lg text-white/35 shrink-0"></i>
        </div>
      `,
      )
      .join("");
  }

  async function ensureAtLeastTenUpcoming() {
if (playbackContext === "favorites" || (playbackContext === "collection" && !window.__amActiveCollection?.allowAutoplay)) return;
    if (!amAutoplay.enabled || !songs[currentIdx]) return;
    let remaining = Math.max(0, songs.length - 1 - currentIdx);
    let tries = 0;

    if (remaining < 10) {
      renderContinuePlayingList();
    }

    while (remaining < 10 && tries < 3 && amAutoplay.enabled) {
      tries++;
      const added = await queueSimilarTracksForAutoplay(songs[currentIdx]);
      if (!added) break;
      remaining = Math.max(0, songs.length - 1 - currentIdx);
    }

    renderContinuePlayingList();
  }

  function toggleContinuePanel(forceState) {
    isContinueOpen =
      typeof forceState === "boolean" ? forceState : !isContinueOpen;

    if (isContinueOpen && typeof toggleLyricsPanel === "function") {
      toggleLyricsPanel(false);
    }

    panel.classList.toggle("hidden", !isContinueOpen);
    openBtn.classList.toggle("bg-white/20", isContinueOpen);
    openBtn.classList.toggle("text-white", isContinueOpen);
    openBtn.classList.toggle("text-white/60", !isContinueOpen);

    if (isContinueOpen) {
      syncAutoplayPillUI();
      renderContinuePlayingList();
      ensureAtLeastTenUpcoming();
    }
  }

  openBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleContinuePanel();
  });

  closeBtn?.addEventListener("click", () => toggleContinuePanel(false));

  // Lyrics open hone par Continue Playing close karo
  lyricsToggleBtn?.addEventListener("click", () => {
    if (isContinueOpen) toggleContinuePanel(false);
  });

  autoplayPill?.addEventListener("click", () => {
    amAutoplay.enabled = !amAutoplay.enabled;
    syncAutoplayPillUI();
    showToast(`Autoplay: ${amAutoplay.enabled ? "On" : "Off"}`);
    if (amAutoplay.enabled) {
      ensureAtLeastTenUpcoming();
    } else {
      renderContinuePlayingList();
    }
  });

  // Track change hone par Continue Playing list auto-refresh ho
  const _origRenderQueue = window.renderQueue;
  if (typeof renderQueue === "function") {
    const _baseRender = renderQueue;
    window.renderQueue = function (...args) {
      _baseRender(...args);
      if (isContinueOpen) renderContinuePlayingList();
    };
  }

  syncAutoplayPillUI();
})();
// =========================================================
// IOS 26 APPLE MUSIC HOME + LIQUID GLASS MORPH + SWIPE SHEET
// =========================================================
(function initIos26AppleMusicHome() {
  const HOME_RECENT_KEY = "apple_music_recent_history_v1";

  if (!document.getElementById("amIos26HomeStyles")) {
    const style = document.createElement("style");
    style.id = "amIos26HomeStyles";
    style.textContent = `
      .am-no-scrollbar {
        scrollbar-width: none;
        -ms-overflow-style: none;
      }
      .am-no-scrollbar::-webkit-scrollbar {
        display: none;
      }
              /* Har horizontal row mein left/right 20px proper spacing & clean snap */
      #homeSectionView .am-no-scrollbar {
        padding-left: 20px !important;
        padding-right: 20px !important;
        padding-top: 2px !important;
        padding-bottom: 6px !important;
        scroll-padding-left: 20px !important;
        scroll-padding-right: 20px !important;
        scroll-snap-type: x proximity !important;
      }

      /* Prevent Step 15 top-corner cleaner from hiding Home & Favourites buttons */
      #homeSectionView .am-removed-top-ui,
      #homeFavoritesView .am-removed-top-ui {
        display: flex !important;
        visibility: visible !important;
        pointer-events: auto !important;
      }

      /* Apple Music Favourite Songs Sub-View */
      #homeFavoritesView {
        transform: translate3d(100%, 0, 0);
        transition: transform 0.34s cubic-bezier(0.22, 1, 0.36, 1);
        will-change: transform;
      }
      #homeFavoritesView.is-open {
        transform: translate3d(0, 0, 0);
      }


      /* iOS 26 Liquid Glass Material */
      .am-liquid-glass {
        background: rgba(248, 248, 250, 0.78);
        backdrop-filter: blur(26px) saturate(180%);
        -webkit-backdrop-filter: blur(26px) saturate(180%);
        border: 1px solid rgba(255, 255, 255, 0.75);
        box-shadow:
          0 10px 30px rgba(0, 0, 0, 0.14),
          0 2px 6px rgba(0, 0, 0, 0.06),
          inset 0 1px 0 rgba(255, 255, 255, 0.9);
      }

      /* Scrolled Compact 1-Row Liquid Glass Morph */
      #iosLiquidDock.is-compact #iosDockInner {
        flex-direction: row !important;
        align-items: center !important;
        gap: 10px !important;
      }
      #iosLiquidDock.is-compact .am-dock-compact-home {
        display: flex !important;
      }
      #iosLiquidDock.is-compact .am-dock-tabs {
        display: none !important;
      }
      #iosLiquidDock.is-compact .am-dock-nav-row {
        width: auto !important;
        flex: 0 0 auto !important;
      }
      #iosLiquidDock.is-compact #iosDockSearchBtn {
        width: 50px !important;
        height: 50px !important;
      }
      #iosLiquidDock.is-compact .am-dock-mini {
        height: 50px !important;
      }
      #iosLiquidDock.is-compact .am-dock-next-btn {
        display: none !important;
      }

      /* Smooth spring transition for Player Sheet */
      #playerSheetLayer {
        transform-origin: center top;
        will-change: transform, border-radius, opacity;
      }
      #playerSheetLayer.am-sheet-animating {
        transition:
          transform 0.42s cubic-bezier(0.22, 1, 0.36, 1),
          border-radius 0.42s cubic-bezier(0.22, 1, 0.36, 1),
          opacity 0.32s ease;
      }
      #playerSheetLayer.am-sheet-collapsed {
        transform: translate3d(0, 105%, 0) scale(0.92);
        border-radius: 36px;
        opacity: 0;
        pointer-events: none;
      }

      @media (max-width: 768px) {
        #playerSheetLayer {
          padding-top: max(12px, env(safe-area-inset-top));
        }
      }
    `;
    document.head.appendChild(style);
  }

  const playerSheet = document.getElementById("playerSheetLayer");
  const homeView = document.getElementById("homeSectionView");
  const liquidDock = document.getElementById("iosLiquidDock");
  const compactHomeBtn = document.getElementById("iosDockCompactHomeBtn");
  const dockSearchBtn = document.getElementById("iosDockSearchBtn");
  const avatarBtn = document.getElementById("homeAvatarBtn");

  const topPicksRow = document.getElementById("homeTopPicksRow");
  const recentRow = document.getElementById("homeRecentlyPlayedRow");
  const newRelRow = document.getElementById("homeNewReleasesRow");
  const rotationRow = document.getElementById("homeRotationRow");
  const stationsRow = document.getElementById("homeStationsRow");
  const moodsRow = document.getElementById("homeMoodsRow");
  const moreLikeSec = document.getElementById("homeSecMoreLike");
  const moreLikeThumb = document.getElementById("homeMoreLikeThumb");
  const moreLikeTitle = document.getElementById("homeMoreLikeTitle");
  const moreLikeRow = document.getElementById("homeMoreLikeRow");
  const artistsRow = document.getElementById("homeArtistsRow");

  const miniBar = document.getElementById("iosMiniPlayerBar");
  const miniExpandBtn = document.getElementById("iosMiniExpandBtn");
  const miniCover = document.getElementById("iosMiniCover");
  const miniTitle = document.getElementById("iosMiniTitle");
  const miniArtist = document.getElementById("iosMiniArtist");
  const miniPlayBtn = document.getElementById("iosMiniPlayBtn");
  const miniPlayIcon = document.getElementById("iosMiniPlayIcon");
  const miniNextBtn = document.getElementById("iosMiniNextBtn");

  if (!homeView || !liquidDock || !playerSheet) return;

  let isHomeOpen = false;
  let lastFetchedSeed = "";

  const TOP_PICKS = [
    {
      title: "Chill",
      kicker: "Made for You",
      desc: "Soft Hindi, Lo-Fi, Pritam & mellow night drives",
      query: "hindi lofi chill",
      bg: "linear-gradient(150deg, #0077b6 0%, #00b4d8 48%, #2ec4b6 100%)",
      bigCenter: true,
    },
    {
      title: "Sangeet Hits",
      kicker: "We Recommend",
      desc: "Chartbusters & party anthems built for full volume",
      query: "latest punjabi party hits",
      bg: "linear-gradient(150deg, #e11d48 0%, #be123c 55%, #4c0519 100%)",
      bigCenter: false,
    },
    {
      title: "Focus",
      kicker: "Mood for You",
      desc: "Limitless instrumental & coding beats to stay in the zone",
      query: "deep focus instrumental beats",
      bg: "linear-gradient(150deg, #fb923c 0%, #f97316 55%, #ea580c 100%)",
      rings: true,
    },
    {
      title: "Ayush's Station",
      kicker: "Made for You",
      desc: "Endless mix inspired by Honey Singh, Shubh & Sidhu",
      query: "yo yo honey singh shubh punjabi hits",
      bg: "linear-gradient(150deg, #fb7185 0%, #f43f5e 52%, #e11d48 100%)",
      chevron: true,
    },
    {
      title: "Heavy Rotation",
      kicker: "Made for You",
      desc: "Punjabi, Haryanvi & Hindi bangers on repeat",
      query: "new haryanvi punjabi hits",
      bg: "linear-gradient(150deg, #f59e0b 0%, #ea580c 55%, #9a3412 100%)",
      bigCenter: true,
    },
  ];

  const MOOD_CARDS = [
    {
      title: "Focus",
      sub: "Radio Station",
      query: "study focus chill music",
      bg: "linear-gradient(135deg, #fb923c, #ea580c)",
      svg: `<circle cx="50" cy="50" r="14" stroke="rgba(255,255,255,0.65)" stroke-width="2" fill="none"/><circle cx="50" cy="50" r="26" stroke="rgba(255,255,255,0.45)" stroke-width="2" fill="none"/><circle cx="50" cy="50" r="38" stroke="rgba(255,255,255,0.28)" stroke-width="2" fill="none"/>`,
    },
    {
      title: "Relax",
      sub: "Radio Station",
      query: "relaxing acoustic hindi songs",
      bg: "linear-gradient(135deg, #38bdf8, #0284c7)",
      svg: `<ellipse cx="50" cy="30" rx="22" ry="9" stroke="rgba(255,255,255,0.6)" stroke-width="2" fill="none"/><ellipse cx="50" cy="50" rx="30" ry="11" stroke="rgba(255,255,255,0.5)" stroke-width="2" fill="none"/><ellipse cx="50" cy="70" rx="36" ry="12" stroke="rgba(255,255,255,0.4)" stroke-width="2" fill="none"/>`,
    },
    {
      title: "Feel Good",
      sub: "Radio Station",
      query: "feel good bollywood upbeat songs",
      bg: "linear-gradient(135deg, #facc15, #f59e0b)",
      svg: `<path d="M50 12 Q54 46 88 50 Q54 54 50 88 Q46 54 12 50 Q46 46 50 12 Z" stroke="rgba(255,255,255,0.75)" stroke-width="2" fill="none"/>`,
    },
    {
      title: "Feeling Blue",
      sub: "Radio Station",
      query: "hindi sad soulful songs",
      bg: "linear-gradient(135deg, #3b82f6, #1d4ed8)",
      svg: `<path d="M22 25 C65 20, 75 35, 30 42 C72 45, 78 60, 28 66 C68 70, 72 82, 42 86" stroke="rgba(255,255,255,0.65)" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
    },
    {
      title: "Energy",
      sub: "Radio Station",
      query: "gym workout punjabi bass hits",
      bg: "linear-gradient(135deg, #22c55e, #15803d)",
      svg: `<polyline points="15,60 35,30 50,55 68,22 85,58" stroke="rgba(255,255,255,0.7)" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
    },
  ];

  function getRecentHistory() {
    try {
      const raw = localStorage.getItem(HOME_RECENT_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function recordRecentlyPlayed(song) {
    if (!song || !song.title) return;
    try {
      const key = normalizeSongKey(song.title, song.artist);
      const history = getRecentHistory().filter(
        (item) => normalizeSongKey(item.title, item.artist) !== key,
      );
      history.unshift({
        id: song.id || "",
        title: song.title,
        artist: song.artist || "",
        album: song.album || "",
        label: song.label || "",
        year: song.year || 0,
        language: song.language || "",
        cover: song.cover || "./Apple_music_logo.webp",
        audio: song.audio || "",
        ytVideoId: song.ytVideoId || "",
        duration: song.duration || 210,
        isFullStream: Boolean(song.isFullStream),
      });
      localStorage.setItem(HOME_RECENT_KEY, JSON.stringify(history.slice(0, 25)));
    } catch {
      // Ignore storage quota errors
    }
  }

  function syncMiniBar() {
    const song = songs[currentIdx];
    if (song) {
      miniCover.src = song.cover || "./Apple_music_logo.webp";
      miniTitle.textContent = song.title;
      miniArtist.textContent = song.artist;
    }
    miniPlayIcon.className = isPlaying
      ? "ri-pause-fill text-[22px]"
      : "ri-play-fill text-[22px]";
  }

   function playTrackFromHome(trackObj, fromFavorites = false) {
    if (!trackObj) return;
    playbackContext = fromFavorites ? "favorites" : "all";

    if (fromFavorites) {
      getFavouriteTracksList().forEach((fav) => {
        const favKey = normalizeSongKey(fav.title, fav.artist);
        const exists = songs.some(
          (s) => normalizeSongKey(s.title, s.artist) === favKey,
        );
        if (!exists) {
          songs.push({ ...fav, isSavedOnline: true });
        }
      });
      persistOnlineTracks();
    }

    const key = normalizeSongKey(trackObj.title, trackObj.artist);
    let idx = songs.findIndex(
      (s) => normalizeSongKey(s.title, s.artist) === key,
    );

    if (idx === -1) {
      songs.push({ ...trackObj, isSavedOnline: true });
      idx = songs.length - 1;
      persistOnlineTracks();
    }

    if (!fromFavorites) {
      resetStationIfArtistChanged(trackObj);
    }
    loadSong(idx, true);
    setHomeOpen(false);
  }


  async function playQueryStation(query, label) {
    showToast(`Loading ${label}...`);
    const results = await fetchJioSaavnSongs(query, 1);
    if (results.length > 0) {
      playTrackFromHome(results[0]);
    } else {
      showToast("Tracks load nahi hue, dobara try karo");
    }
  }

  function renderSquareCardsRow(container, list) {
    if (!container) return;
    container.innerHTML = list
      .map(
        (song, i) => `
          <button
            type="button"
            data-card-idx="${i}"
            class="snap-start shrink-0 w-[152px] text-left active:scale-95 transition"
          >
            <img
              src="${escapeAttrUrl(song.cover)}"
              alt="${escapeHtml(song.title)}"
              loading="lazy"
              class="w-[152px] h-[152px] rounded-xl object-cover shadow-sm ring-1 ring-black/10 mb-1.5 bg-zinc-100"
            />
            <p class="text-[13.5px] font-medium text-black truncate leading-snug">${escapeHtml(song.title)}</p>
            <p class="text-[12.5px] text-black/55 truncate leading-snug">${escapeHtml(song.artist || "")}</p>
          </button>
        `,
      )
      .join("");

    container.querySelectorAll("button[data-card-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        playTrackFromHome(list[Number(btn.dataset.cardIdx)]);
      });
    });
  }

  function renderTopPicks() {
    if (!topPicksRow) return;
      const picks = window.amEngine ? window.amEngine.getHomeTopPicks() : TOP_PICKS;
    topPicksRow.innerHTML = picks.map(
      (pl, i) => `
        <button
          type="button"
          data-pick-idx="${i}"
          style="background: ${pl.bg};"
          class="relative overflow-hidden snap-start shrink-0 w-[238px] h-[310px] rounded-2xl p-4 text-left flex flex-col justify-between text-white shadow-md active:scale-[0.97] transition"
        >
          ${
            pl.rings
              ? `<svg viewBox="0 0 100 100" class="absolute inset-0 w-full h-full opacity-35 pointer-events-none"><circle cx="50" cy="46" r="16" stroke="#fff" stroke-width="1.5" fill="none"/><circle cx="50" cy="46" r="28" stroke="#fff" stroke-width="1.5" fill="none"/><circle cx="50" cy="46" r="40" stroke="#fff" stroke-width="1.5" fill="none"/></svg>`
              : ""
          }
          ${
            pl.chevron
              ? `<svg viewBox="0 0 100 100" class="absolute inset-0 w-full h-full opacity-25 pointer-events-none"><polygon points="0,10 60,50 0,90" fill="#fff"/><polygon points="28,10 88,50 28,90" fill="#fff"/></svg>`
              : ""
          }
          <div class="relative z-10 flex items-center justify-end">
            <span class="text-[12px] font-semibold tracking-tight text-white/90">music</span>
          </div>
          ${
            pl.bigCenter
              ? `<div class="relative z-10 my-auto text-center">
                  <h3 class="text-[36px] font-bold tracking-tight leading-none">${escapeHtml(pl.title)}</h3>
                </div>`
              : `<div class="relative z-10 my-auto"></div>`
          }
          <div class="relative z-10">
            <p class="text-[11.5px] font-medium text-white/80">${escapeHtml(pl.kicker)}</p>
            ${
              pl.bigCenter
                ? ""
                : `<h3 class="text-[18px] font-bold leading-snug text-white">${escapeHtml(pl.title)}</h3>`
            }
            <p class="text-[12px] text-white/85 line-clamp-2 mt-0.5 leading-snug">${escapeHtml(pl.desc)}</p>
          </div>
        </button>
      `,
    ).join("");

    topPicksRow.querySelectorAll("button[data-pick-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pl = picks[Number(btn.dataset.pickIdx)];
        if (pl && window.amEngine?.playTopPickMix) {
          window.amEngine.playTopPickMix(pl);
        } else if (pl) {
          playQueryStation(pl.query, pl.title);
        }
      });
    });
  }

    let favViewEl = null;
  let isFavPageOpen = false;

  function getFavouriteTracksList() {
    const map = new Map();
    songs.forEach((s) => {
      if (s && favoriteTitles.has(s.title)) {
        const key = normalizeSongKey(s.title, s.artist);
        if (!map.has(key)) map.set(key, s);
      }
    });
    getRecentHistory().forEach((s) => {
      if (s && favoriteTitles.has(s.title)) {
        const key = normalizeSongKey(s.title, s.artist);
        if (!map.has(key)) map.set(key, s);
      }
    });
    return Array.from(map.values());
  }

  function ensureFavoritesView() {
    if (favViewEl) return favViewEl;

    favViewEl = document.createElement("section");
    favViewEl.id = "homeFavoritesView";
    favViewEl.className =
      "fixed inset-0 z-[45] hidden flex-col bg-white text-black overflow-y-auto pb-40";
    favViewEl.style.cssText =
      "padding-top: max(12px, env(safe-area-inset-top)); -webkit-overflow-scrolling: touch;";

    favViewEl.innerHTML = `
      <div class="sticky top-0 z-20 bg-white/85 backdrop-blur-xl px-4 py-2.5 flex items-center justify-between border-b border-black/[0.06]">
        <button
          id="favPageBackBtn"
          type="button"
          class="inline-flex items-center gap-0.5 text-[#fa2d48] text-[16px] font-medium active:opacity-60 transition"
        >
          <i class="ri-arrow-left-s-line text-2xl -ml-1.5"></i>
          <span>Home</span>
        </button>
        <span class="text-[15px] font-semibold text-black/80">Favourite Songs</span>
        <span class="w-14"></span>
      </div>

      <div class="w-full max-w-2xl mx-auto px-5 pt-5">
        <!-- Playlist Cover + Meta -->
        <div class="flex flex-col items-center text-center mb-6">
          <div class="w-48 h-48 rounded-2xl bg-zinc-100 ring-1 ring-black/10 shadow-md flex items-center justify-center mb-4">
            <i class="ri-star-fill text-[84px] text-[#fa2d48]"></i>
          </div>
          <h2 class="text-[24px] font-bold tracking-tight text-black leading-tight">
            Favourite Songs
          </h2>
          <p id="favPageCount" class="text-[13px] text-black/55 mt-1">0 songs</p>

          <!-- Play & Shuffle Pills -->
          <div class="grid grid-cols-2 gap-3 w-full max-w-sm mt-5">
            <button
              id="favPagePlayBtn"
              type="button"
              class="h-11 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 text-[#fa2d48] font-semibold text-[15px] flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
            >
              <i class="ri-play-fill text-lg"></i>
              <span>Play</span>
            </button>
            <button
              id="favPageShuffleBtn"
              type="button"
              class="h-11 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 text-[#fa2d48] font-semibold text-[15px] flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
            >
              <i class="ri-shuffle-line text-lg"></i>
              <span>Shuffle</span>
            </button>
          </div>
        </div>

        <!-- Favourite Songs List -->
        <div id="favPageTrackList" class="divide-y divide-black/[0.06]"></div>
      </div>
    `;

    document.body.appendChild(favViewEl);

    favViewEl.querySelector("#favPageBackBtn")?.addEventListener("click", () => {
      closeFavoritesPage();
    });

    favViewEl.querySelector("#favPagePlayBtn")?.addEventListener("click", () => {
      const list = getFavouriteTracksList();
      if (!list.length) return;
      playTrackFromHome(list[0], true);
    });

    favViewEl.querySelector("#favPageShuffleBtn")?.addEventListener("click", () => {
      const list = getFavouriteTracksList();
      if (!list.length) return;
      const randomTrack = list[Math.floor(Math.random() * list.length)];
      if (!isShuffle) shuffleBtn?.click();
      playTrackFromHome(randomTrack, true);
    });

    // Scroll par Liquid Glass Dock compact morph sync rakho
    favViewEl.addEventListener(
      "scroll",
      () => {
        if (!isFavPageOpen) return;
        liquidDock.classList.toggle("is-compact", favViewEl.scrollTop > 42);
      },
      { passive: true },
    );

    return favViewEl;
  }

  function renderFavoritesPage() {
    const view = ensureFavoritesView();
    const listEl = view.querySelector("#favPageTrackList");
    const countEl = view.querySelector("#favPageCount");
    const favTracks = getFavouriteTracksList();

    if (countEl) {
      countEl.textContent = `${favTracks.length} ${favTracks.length === 1 ? "song" : "songs"}`;
    }

    if (!listEl) return;
    if (favTracks.length === 0) {
      listEl.innerHTML = `<p class="text-sm text-black/45 text-center py-10">Abhi koi favourite song nahi hai — player par ★ tap karke add karo</p>`;
      return;
    }

    const activeKey = songs[currentIdx]
      ? normalizeSongKey(songs[currentIdx].title, songs[currentIdx].artist)
      : "";

    listEl.innerHTML = favTracks
      .map((song, i) => {
        const isCurrent = normalizeSongKey(song.title, song.artist) === activeKey;
        return `
          <div class="flex items-center gap-3 py-2.5">
            <button
              type="button"
              data-fav-play="${i}"
              class="flex items-center gap-3 min-w-0 flex-1 text-left active:opacity-70 transition"
            >
              <img
                src="${escapeAttrUrl(song.cover)}"
                alt=""
                class="w-12 h-12 rounded-lg object-cover shrink-0 shadow-sm ring-1 ring-black/10 bg-zinc-100"
              />
              <div class="min-w-0 flex-1">
                <p class="text-[15px] font-medium truncate ${isCurrent ? "text-[#fa2d48]" : "text-black"}">
                  ${escapeHtml(song.title)}
                </p>
                <p class="text-[13px] text-black/55 truncate">${escapeHtml(song.artist || "")}</p>
              </div>
              <span class="text-[12px] text-black/40 tabular-nums shrink-0">
                ${formatTime(song.duration || 0)}
              </span>
            </button>
            <button
              type="button"
              data-fav-remove="${i}"
              class="w-8 h-8 rounded-full hover:bg-black/5 text-[#fa2d48] flex items-center justify-center shrink-0 active:scale-90 transition"
              title="Remove from Favourites"
            >
              <i class="ri-star-fill text-lg"></i>
            </button>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll("button[data-fav-play]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = favTracks[Number(btn.dataset.favPlay)];
        if (chosen) playTrackFromHome(chosen, true);
      });
    });

    listEl.querySelectorAll("button[data-fav-remove]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const chosen = favTracks[Number(btn.dataset.favRemove)];
        if (!chosen) return;
        favoriteTitles.delete(chosen.title);
        savePlayerState();
        updateFavoriteUI();
        renderFavoritesPage();
        renderRecentlyPlayed();
        showToast(`Removed "${chosen.title}" from Favourites`);
      });
    });
  }

  function openFavoritesPage() {
    const view = ensureFavoritesView();
    isFavPageOpen = true;
    renderFavoritesPage();
    view.classList.remove("hidden");
    view.classList.add("flex");
    view.scrollTop = 0;
    liquidDock.classList.remove("is-compact");
    requestAnimationFrame(() => {
      view.classList.add("is-open");
    });
  }

  function closeFavoritesPage(instant = false) {
    if (!favViewEl || !isFavPageOpen) return;
    isFavPageOpen = false;
    favViewEl.classList.remove("is-open");
    liquidDock.classList.toggle("is-compact", homeView.scrollTop > 42);

    if (instant) {
      favViewEl.classList.add("hidden");
      favViewEl.classList.remove("flex");
      return;
    }

    setTimeout(() => {
      if (!isFavPageOpen && favViewEl) {
        favViewEl.classList.add("hidden");
        favViewEl.classList.remove("flex");
      }
    }, 340);
  }

  function renderRecentlyPlayed() {
    if (!recentRow) return;
    const history = getRecentHistory();
    const list = history.length > 0 ? history : songs.slice(0, 12);

    let html = "";
    // Favourite Songs card (exact Apple Music white card + red star)
    if (favoriteTitles.size > 0) {
      html += `
        <button
          id="homeFavSongsCard"
          type="button"
          class="snap-start shrink-0 w-[152px] text-left active:scale-95 transition"
        >
          <div class="w-[152px] h-[152px] rounded-xl bg-zinc-100 ring-1 ring-black/10 shadow-sm flex items-center justify-center mb-1.5">
            <i class="ri-star-fill text-[68px] text-[#fa2d48]"></i>
          </div>
          <p class="text-[13.5px] font-medium text-black truncate">Favourite Songs</p>
          <p class="text-[12.5px] text-black/55 truncate">${favoriteTitles.size} tracks</p>
        </button>
      `;
    }

    html += list
      .map(
        (song, i) => `
          <button
            type="button"
            data-recent-idx="${i}"
            class="snap-start shrink-0 w-[152px] text-left active:scale-95 transition"
          >
            <img
              src="${escapeAttrUrl(song.cover)}"
              alt="${escapeHtml(song.title)}"
              class="w-[152px] h-[152px] rounded-xl object-cover shadow-sm ring-1 ring-black/10 mb-1.5 bg-zinc-100"
            />
            <p class="text-[13.5px] font-medium text-black truncate leading-snug">${escapeHtml(song.title)}</p>
            <p class="text-[12.5px] text-black/55 truncate leading-snug">${escapeHtml(song.artist || "")}</p>
          </button>
        `,
      )
      .join("");

    recentRow.innerHTML = html;

    document.getElementById("homeFavSongsCard")?.addEventListener("click", () => {
      openFavoritesPage();
    });


    recentRow.querySelectorAll("button[data-recent-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        playTrackFromHome(list[Number(btn.dataset.recentIdx)]);
      });
    });
  }

  function renderBackInRotation() {
    if (!rotationRow) return;
const engineRot = window.amEngine?.getBackInRotationTracks?.() || [];
const saved = engineRot.length >= 4 ? engineRot : songs.slice().reverse().slice(0, 12);
    if (saved.length === 0) {
      rotationRow.innerHTML = `<p class="text-xs text-black/45 py-3">Play songs to build your rotation</p>`;
      return;
    }
    renderSquareCardsRow(rotationRow, saved);
  }

  function renderStationsAndMoods() {
    const history = getRecentHistory();
    const uniqueArtists = Array.from(
      new Set(
        history
          .map((s) => (s.artist || "").split(",")[0].trim())
          .filter((a) => a && a.length > 2 && !a.toLowerCase().includes("local")),
      ),
    ).slice(0, 4);

    if (stationsRow) {
      const stationCards = [
        {
          title: "Ayush's Station",
          sub: "Radio Station",
          query: uniqueArtists[0] ? `${uniqueArtists[0]} hits` : "trending hindi punjabi",
          bg: "linear-gradient(135deg, #f43f5e, #fb7185)",
        },
        {
          title: "Discovery Station",
          sub: "Radio Station",
          query: "latest indian indie pop hits",
          bg: "linear-gradient(135deg, #2563eb, #7c3aed)",
        },
        ...uniqueArtists.map((artist, idx) => ({
          title: `${artist} & Similar`,
          sub: "Radio Station",
          query: artist,
          bg:
            idx % 2 === 0
              ? "linear-gradient(135deg, #78716c, #44403c)"
              : "linear-gradient(135deg, #0f766e, #115e59)",
        })),
      ];

      stationsRow.innerHTML = stationCards
        .map(
          (st, i) => `
            <button
              type="button"
              data-st-idx="${i}"
              class="snap-start shrink-0 w-[152px] text-left active:scale-95 transition"
            >
              <div
                style="background: ${st.bg};"
                class="w-[152px] h-[152px] rounded-xl p-3 flex flex-col justify-between text-white shadow-sm mb-1.5"
              >
                <span class="text-[10px] font-semibold text-white/85 self-end">music</span>
                <p class="text-[15px] font-bold leading-tight line-clamp-2">${escapeHtml(st.title)}</p>
              </div>
              <p class="text-[13.5px] font-medium text-black truncate">${escapeHtml(st.title)}</p>
              <p class="text-[12px] text-black/55 truncate">${escapeHtml(st.sub)}</p>
            </button>
          `,
        )
        .join("");

      stationsRow.querySelectorAll("button[data-st-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const st = stationCards[Number(btn.dataset.stIdx)];
          if (st) playQueryStation(st.query, st.title);
        });
      });
    }

    if (moodsRow) {
      moodsRow.innerHTML = MOOD_CARDS.map(
        (m, i) => `
          <button
            type="button"
            data-mood-idx="${i}"
            class="snap-start shrink-0 w-[152px] text-left active:scale-95 transition"
          >
            <div
              style="background: ${m.bg};"
              class="relative overflow-hidden w-[152px] h-[152px] rounded-xl p-3 flex flex-col justify-between text-white shadow-sm mb-1.5"
            >
              <svg viewBox="0 0 100 100" class="absolute inset-0 w-full h-full pointer-events-none">${m.svg}</svg>
              <span class="relative z-10 text-[10px] font-semibold text-white/90 self-end">music</span>
            </div>
            <p class="text-[13.5px] font-medium text-black truncate">${escapeHtml(m.title)}</p>
            <p class="text-[12px] text-black/55 truncate">${escapeHtml(m.sub)}</p>
          </button>
        `,
      ).join("");

      moodsRow.querySelectorAll("button[data-mood-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const m = MOOD_CARDS[Number(btn.dataset.moodIdx)];
          if (m) playQueryStation(m.query, m.title);
        });
      });
    }

    if (artistsRow) {
      const artistCards =
        uniqueArtists.length > 0
          ? uniqueArtists
          : ["Yo Yo Honey Singh", "Shubh", "Sidhu Moosewala", "Pritam"];

      artistsRow.innerHTML = artistCards
        .map((artist, i) => {
          const sample = history.find((s) =>
            (s.artist || "").toLowerCase().includes(artist.toLowerCase()),
          );
          const bgColors = ["#b45309", "#0284c7", "#be123c", "#4f46e5"];
          return `
            <button
              type="button"
              data-art-idx="${i}"
              class="snap-start shrink-0 w-[152px] text-left active:scale-95 transition"
            >
              <div
                style="background: ${bgColors[i % bgColors.length]};"
                class="w-[152px] h-[152px] rounded-xl p-3 flex flex-col items-center justify-center relative overflow-hidden shadow-sm mb-1.5"
              >
                <span class="absolute top-2.5 right-3 text-[10px] font-semibold text-white/85">music</span>
                ${
                  sample?.cover
                    ? `<img src="${escapeAttrUrl(sample.cover)}" alt="${escapeHtml(artist)}" class="w-24 h-24 rounded-full object-cover shadow-lg ring-2 ring-white/25" />`
                    : `<div class="w-24 h-24 rounded-full bg-white/20 flex items-center justify-center text-white text-2xl font-bold">${escapeHtml(artist.slice(0, 2).toUpperCase())}</div>`
                }
              </div>
              <p class="text-[13.5px] font-medium text-black truncate">${escapeHtml(artist)}</p>
              <p class="text-[12px] text-black/55 truncate">Radio Station</p>
            </button>
          `;
        })
        .join("");

      artistsRow.querySelectorAll("button[data-art-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const name = artistCards[Number(btn.dataset.artIdx)];
          if (name) playQueryStation(name, name);
        });
      });
    }
  }

  function dedupeHomeTracks(list, excludeTitles = new Set()) {
    const seen = new Set(excludeTitles);
    const out = [];
    for (const track of list || []) {
      const titleKey = canonicalTitle(track?.title || "");
      if (!titleKey || seen.has(titleKey)) continue;
      seen.add(titleKey);
      out.push(track);
    }
    return out;
  }

  async function renderPersonalizedRows() {
    const history = getRecentHistory();
    const seedTrack = history[0] || songs[currentIdx];
    const seedArtist =
      (seedTrack && canonicalPrimaryArtist(seedTrack.artist)) || "punjabi";
    const seedLang = (seedTrack && seedTrack.language) || "hindi";
    const seedSig = `${seedArtist}__${seedTrack?.title || ""}`;

    if (lastFetchedSeed === seedSig && newRelRow?.children.length > 0) return;
    lastFetchedSeed = seedSig;

    if (newRelRow) {
      newRelRow.innerHTML = `<p class="text-xs text-black/45 py-4 animate-pulse">Loading new releases for you...</p>`;
    }

    const [newTracks, moreLikeTracks, langFreshTracks] = await Promise.all([
      fetchJioSaavnSongs(`${seedArtist} ${new Date().getFullYear()}`, 1),
      seedTrack
        ? fetchJioSaavnSongs(`${seedArtist} ${seedLang}`.trim(), 2)
        : Promise.resolve([]),
      fetchJioSaavnSongs(`latest ${seedLang} songs`, 1),
    ]);

    const recentTitleSet = new Set(
      history.map((s) => canonicalTitle(s.title)).filter(Boolean),
    );

    if (newRelRow) {
      const merged = [...newTracks, ...langFreshTracks];
      const freshOnly = merged.filter(
        (t) => !recentTitleSet.has(canonicalTitle(t?.title || "")),
      );
      const sourceList = freshOnly.length >= 6 ? freshOnly : merged;
      const list = window.amEngine
        ? window.amEngine.pickDiverse(sourceList, 12, 2, {
            forDiscovery: true,
            preferFreshYear: true,
          })
        : dedupeHomeTracks(sourceList).slice(0, 12);
      renderSquareCardsRow(newRelRow, list);
    }


    if (moreLikeSec && moreLikeRow && seedTrack) {
      const excludeSeed = new Set([canonicalTitle(seedTrack.title)]);
      const uniqueMore = dedupeHomeTracks(
        [...moreLikeTracks, ...newTracks],
        excludeSeed,
      ).slice(0, 12);

      if (uniqueMore.length > 0) {
        moreLikeSec.classList.remove("hidden");
        if (moreLikeThumb) {
          moreLikeThumb.src = seedTrack.cover || "./Apple_music_logo.webp";
        }
        if (moreLikeTitle) moreLikeTitle.textContent = seedTrack.title;
        renderSquareCardsRow(moreLikeRow, uniqueMore);
      }
    }
  }


  function setHomeOpen(show) {
    isHomeOpen = Boolean(show);

    if (isHomeOpen) {
      homeView.classList.remove("hidden");
      homeView.classList.add("flex");
      liquidDock.classList.remove("hidden");

      syncMiniBar();
      renderTopPicks();
      renderRecentlyPlayed();
      renderBackInRotation();
      renderStationsAndMoods();
      renderPersonalizedRows();

      // Animate player sheet smoothly downward
      playerSheet.classList.add("am-sheet-animating");
      playerSheet.style.transform = "";
      playerSheet.style.borderRadius = "";
      playerSheet.style.opacity = "";
      requestAnimationFrame(() => {
        playerSheet.classList.add("am-sheet-collapsed");
      });
    } else {
      // Animate player sheet smoothly back up
      playerSheet.classList.add("am-sheet-animating");
      playerSheet.classList.remove("am-sheet-collapsed");
      playerSheet.style.transform = "";
      playerSheet.style.borderRadius = "";
      playerSheet.style.opacity = "";
      liquidDock.classList.add("hidden");
      closeFavoritesPage(true);
window.amEngine?.closePlaylistView?.(true);
window.amEngine?.closeLibraryView?.(true);
      setTimeout(() => {
        if (!isHomeOpen) {
          playerSheet.classList.remove("am-sheet-animating");
          // Keep transform strictly empty so mobile fixed lyricsPanel works cleanly
          playerSheet.style.transform = "";
          homeView.classList.add("hidden");
          homeView.classList.remove("flex");
        }
      }, 430);
    }
  }

    window.__amSetHomeOpen = setHomeOpen;
  window.__amOpenFavoritesPage = openFavoritesPage;
  window.__amCloseFavoritesPage = closeFavoritesPage;
  // Liquid Glass Scroll Morph (2-tier at top -> 1-row compact while scrolling)
  homeView.addEventListener(
    "scroll",
    () => {
      if (!isHomeOpen) return;
      const shouldCompact = homeView.scrollTop > 42;
      liquidDock.classList.toggle("is-compact", shouldCompact);
    },
    { passive: true },
  );

compactHomeBtn?.addEventListener("click", () => {
  closeFavoritesPage();
  window.amEngine?.closePlaylistView?.();
  window.amEngine?.closeLibraryView?.();
  homeView.scrollTo({ top: 0, behavior: "smooth" });
});

document.querySelectorAll("[data-home-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.homeTab;
    closeFavoritesPage();
    window.amEngine?.closePlaylistView?.();
    if (tab === "library") {
      window.amEngine?.openLibraryView?.();
      return;
    }
    window.amEngine?.closeLibraryView?.();
    if (tab === "home") homeView.scrollTo({ top: 0, behavior: "smooth" });
    else if (tab === "new") document.getElementById("homeSecNew")?.scrollIntoView({ behavior: "smooth" });
    else if (tab === "radio") document.getElementById("homeSecStations")?.scrollIntoView({ behavior: "smooth" });
  });
});


  dockSearchBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    queueDrawer?.classList.remove("hidden");
    if (typeof setQueueFilter === "function") setQueueFilter("online");
    if (typeof toggleQueueDrawer === "function") toggleQueueDrawer(true);
  });


  // Mini-Player Controls + Swipe-Up to Reopen Fullscreen Player
  miniExpandBtn?.addEventListener("click", () => setHomeOpen(false));
  avatarBtn?.addEventListener("click", () => setHomeOpen(false));

  miniPlayBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    playPauseBtn?.click();
    setTimeout(syncMiniBar, 80);
  });

  miniNextBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    nextBtn?.click();
    setTimeout(syncMiniBar, 140);
  });

  if (miniBar) {
    let miniStartY = 0;
    miniBar.addEventListener(
      "touchstart",
      (e) => {
        miniStartY = e.touches[0].clientY;
      },
      { passive: true },
    );
    miniBar.addEventListener(
      "touchend",
      (e) => {
        if (!miniStartY) return;
        const dy = e.changedTouches[0].clientY - miniStartY;
        miniStartY = 0;
        if (dy < -30) setHomeOpen(false);
      },
      { passive: true },
    );
  }

  // Interactive Finger-Tracking Swipe-Down on Fullscreen Player Sheet
  let dragStartY = 0;
  let dragStartX = 0;
  let isDraggingSheet = false;
  let dragDeltaY = 0;

  playerSheet.addEventListener(
    "touchstart",
    (e) => {
      if (isHomeOpen || e.touches.length !== 1) return;
      if (
        e.target.closest(
          "#lyricsPanel, #continuePlayingPanel, #queueDrawer, #contextMenu, input, button",
        )
      ) {
        dragStartY = 0;
        return;
      }
      dragStartY = e.touches[0].clientY;
      dragStartX = e.touches[0].clientX;
      isDraggingSheet = false;
      dragDeltaY = 0;
    },
    { passive: true },
  );

  playerSheet.addEventListener(
    "touchmove",
    (e) => {
      if (!dragStartY || isHomeOpen) return;
      const dy = e.touches[0].clientY - dragStartY;
      const dx = Math.abs(e.touches[0].clientX - dragStartX);

      if (!isDraggingSheet) {
        if (dy > 14 && dy > dx * 1.35) {
          isDraggingSheet = true;
          // Show Home behind the sheet as user starts dragging down
          homeView.classList.remove("hidden");
          homeView.classList.add("flex");
          renderTopPicks();
          renderRecentlyPlayed();
          renderBackInRotation();
          renderStationsAndMoods();
          playerSheet.classList.remove("am-sheet-animating");
        } else {
          return;
        }
      }

      dragDeltaY = Math.max(0, dy);
      const progress = Math.min(1, dragDeltaY / window.innerHeight);
      const scale = (1 - progress * 0.05).toFixed(3);
      const radius = Math.min(36, Math.round(dragDeltaY * 0.25));

      playerSheet.style.transform = `translate3d(0, ${dragDeltaY}px, 0) scale(${scale})`;
      playerSheet.style.borderRadius = `${radius}px`;
    },
    { passive: true },
  );

  playerSheet.addEventListener(
    "touchend",
    () => {
      if (!isDraggingSheet) {
        dragStartY = 0;
        return;
      }
      isDraggingSheet = false;
      dragStartY = 0;

      if (dragDeltaY > 110) {
        setHomeOpen(true);
      } else {
        // Spring back cleanly to fullscreen
        playerSheet.classList.add("am-sheet-animating");
        playerSheet.style.transform = "translate3d(0, 0, 0) scale(1)";
        playerSheet.style.borderRadius = "0px";
        setTimeout(() => {
          if (!isHomeOpen) {
            playerSheet.classList.remove("am-sheet-animating");
            playerSheet.style.transform = "";
            playerSheet.style.borderRadius = "";
            homeView.classList.add("hidden");
            homeView.classList.remove("flex");
          }
        }, 420);
      }
      dragDeltaY = 0;
    },
    { passive: true },
  );

  // Sync history & mini-player whenever playback changes
  audio.addEventListener("play", () => {
    recordRecentlyPlayed(songs[currentIdx]);
    syncMiniBar();
  });
  audio.addEventListener("pause", syncMiniBar);

  // Laptop shortcut: Press 'H' to toggle Home <-> Player
  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (e.key.toLowerCase() === "h") {
      setHomeOpen(!isHomeOpen);
    }
  });
})();

// =========================================================
// AUTOMATIC SYSTEM DAY / NIGHT MODE (prefers-color-scheme)
// Live syncs Player, Home, Favourites, Liquid Glass Dock, Lyrics & Drawers
// =========================================================
(function initSystemDayNightTheme() {
  if (!document.getElementById("amSystemDayNightStyles")) {
    const style = document.createElement("style");
    style.id = "amSystemDayNightStyles";
    style.textContent = `
      /* Smooth transition when OS theme switches */
      #playerSheetLayer,
      #homeSectionView,
      #homeFavoritesView,
      #iosLiquidDock .am-liquid-glass,
      #queueDrawer,
      #contextMenu,
      #lyricsPanel,
      #continuePlayingPanel {
        transition:
          background-color 0.3s ease,
          color 0.25s ease,
          border-color 0.25s ease;
      }

      /* =====================================================
         1. NIGHT MODE (System Dark): Flip Home & Liquid Glass
         (Player UI already dark by default)
         ===================================================== */
      html.am-theme-dark {
        background-color: #0b0b0e !important;
        color-scheme: dark;
      }

      html.am-theme-dark #homeSectionView,
      html.am-theme-dark #homeFavoritesView {
        background-color: #0b0b0e !important;
        color: #ffffff !important;
      }

      html.am-theme-dark #homeFavoritesView > div:first-child {
        background-color: rgba(11, 11, 14, 0.86) !important;
        border-color: rgba(255, 255, 255, 0.08) !important;
      }

      html.am-theme-dark #homeSectionView .text-black,
      html.am-theme-dark #homeFavoritesView .text-black {
        color: #ffffff !important;
      }

      html.am-theme-dark #homeSectionView .text-black\\/80,
      html.am-theme-dark #homeFavoritesView .text-black\\/80 {
        color: rgba(255, 255, 255, 0.88) !important;
      }

      html.am-theme-dark #homeSectionView .text-black\\/55,
      html.am-theme-dark #homeFavoritesView .text-black\\/55 {
        color: rgba(255, 255, 255, 0.58) !important;
      }

      html.am-theme-dark #homeSectionView .text-black\\/45,
      html.am-theme-dark #homeSectionView .text-black\\/40,
      html.am-theme-dark #homeFavoritesView .text-black\\/45,
      html.am-theme-dark #homeFavoritesView .text-black\\/40 {
        color: rgba(255, 255, 255, 0.42) !important;
      }

      html.am-theme-dark #homeSectionView .bg-zinc-100,
      html.am-theme-dark #homeFavoritesView .bg-zinc-100 {
        background-color: #1c1c20 !important;
      }

      html.am-theme-dark #homeFavoritesView #favPagePlayBtn:hover,
      html.am-theme-dark #homeFavoritesView #favPageShuffleBtn:hover {
        background-color: #27272c !important;
      }

      html.am-theme-dark #homeSectionView .ring-black\\/10,
      html.am-theme-dark #homeFavoritesView .ring-black\\/10 {
        --tw-ring-color: rgba(255, 255, 255, 0.12) !important;
      }

      html.am-theme-dark #favPageTrackList > div {
        border-color: rgba(255, 255, 255, 0.08) !important;
      }

      /* Dark iOS 26 Liquid Glass Dock */
      html.am-theme-dark .am-liquid-glass {
        background: rgba(28, 28, 32, 0.78) !important;
        border: 1px solid rgba(255, 255, 255, 0.14) !important;
        box-shadow:
          0 12px 32px rgba(0, 0, 0, 0.55),
          0 2px 8px rgba(0, 0, 0, 0.35),
          inset 0 1px 0 rgba(255, 255, 255, 0.15) !important;
      }

      html.am-theme-dark #iosLiquidDock .text-black {
        color: #ffffff !important;
      }

      html.am-theme-dark #iosLiquidDock .text-black\\/70 {
        color: rgba(255, 255, 255, 0.72) !important;
      }

      html.am-theme-dark #iosLiquidDock .text-black\\/60 {
        color: rgba(255, 255, 255, 0.6) !important;
      }

      html.am-theme-dark #iosLiquidDock .ring-black\\/10 {
        --tw-ring-color: rgba(255, 255, 255, 0.16) !important;
      }

      html.am-theme-dark #iosLiquidDock button:hover {
        background-color: rgba(255, 255, 255, 0.08);
      }

      /* =====================================================
         2. DAY MODE (System Light): Flip Player, Panels & Drawers
         (Home & Liquid Glass Dock already light by default)
         ===================================================== */
      html.am-theme-light {
        background-color: #f4f4f7 !important;
        color-scheme: light;
      }

      html.am-theme-light #playerSheetLayer,
      html.am-theme-light #playerSheetLayer > div:first-child {
        background-color: #f4f4f7 !important;
        color: #111114 !important;
      }

      /* Soft frosted light wash over ambient album waves */
      html.am-theme-light #playerSheetLayer > div:first-child > div:last-child {
        background: linear-gradient(
          to bottom,
          rgba(255, 255, 255, 0.48),
          rgba(248, 248, 252, 0.72),
          rgba(244, 244, 247, 0.86)
        ) !important;
      }

      html.am-theme-light #trackTitle,
      html.am-theme-light #prevBtn,
      html.am-theme-light #playPauseBtn,
      html.am-theme-light #nextBtn {
        color: #111114 !important;
      }

      html.am-theme-light #playPauseBtn:hover {
        background-color: rgba(0, 0, 0, 0.06) !important;
      }

      html.am-theme-light #trackArtist,
      html.am-theme-light #elapsedTime,
      html.am-theme-light #remainingTime,
      html.am-theme-light #audioBadge,
      html.am-theme-light #volumeBtn,
      html.am-theme-light #playerSheetLayer .ri-volume-up-fill {
        color: rgba(17, 17, 20, 0.56) !important;
      }

      html.am-theme-light #favoriteBtn,
      html.am-theme-light #moreBtn,
      html.am-theme-light #fullscreenBtn {
        background-color: rgba(0, 0, 0, 0.07) !important;
        color: #111114 !important;
      }

      html.am-theme-light #favoriteBtn:hover,
      html.am-theme-light #moreBtn:hover,
      html.am-theme-light #fullscreenBtn:hover {
        background-color: rgba(0, 0, 0, 0.13) !important;
      }

      html.am-theme-light #favoriteIcon.ri-star-line {
        color: rgba(17, 17, 20, 0.78) !important;
      }

      html.am-theme-light #favoriteIcon.ri-star-fill {
        color: #fa2d48 !important;
      }

      /* Scrubber & Volume Track */
      html.am-theme-light #scrubberWrapper > div:first-child,
      html.am-theme-light #volumeSlider {
        color: #111114;
      }

      html.am-theme-light #playerSheetLayer .bg-white\\/20 {
        background-color: rgba(0, 0, 0, 0.14) !important;
      }

      html.am-theme-light #progressFill,
      html.am-theme-light #volumeFill {
        background-color: rgba(17, 17, 20, 0.78) !important;
      }

      html.am-theme-light #progressThumb {
        background-color: #111114 !important;
      }

      /* Album Artwork Ring & Spectrum Bars */
      html.am-theme-light #albumCover {
        background-color: #e4e4e7;
      }

      html.am-theme-light #liveSpectrumBarContainer span {
        background-image: linear-gradient(
          to top,
          rgba(250, 45, 72, 0.88),
          rgba(244, 63, 94, 0.42)
        ) !important;
      }

      /* Bottom Utility Icons */
      html.am-theme-light #lyricsToggleBtn,
      html.am-theme-light #queueToggleBtn,
      html.am-theme-light #continuePlayingBtn {
        color: rgba(17, 17, 20, 0.58) !important;
      }

      html.am-theme-light #lyricsToggleBtn:hover,
      html.am-theme-light #queueToggleBtn:hover,
      html.am-theme-light #continuePlayingBtn:hover {
        color: #111114 !important;
      }

      html.am-theme-light #lyricsToggleBtn.bg-white\\/20,
      html.am-theme-light #queueToggleBtn.bg-white\\/15,
      html.am-theme-light #continuePlayingBtn.bg-white\\/20 {
        background-color: rgba(0, 0, 0, 0.1) !important;
        color: #111114 !important;
      }

      /* Lyrics Panel (Day Mode) */
      @media (max-width: 1023px) {
        html.am-theme-light #lyricsPanel,
        html.am-theme-light #continuePlayingPanel {
          background-color: rgba(246, 246, 249, 0.97) !important;
        }
      }

      html.am-theme-light #amStickyLyricsTop {
        background: linear-gradient(
          180deg,
          rgba(246, 246, 249, 1) 0%,
          rgba(246, 246, 249, 0.96) 80%,
          rgba(246, 246, 249, 0) 100%
        ) !important;
      }

      html.am-theme-light #amMiniLyricsTitle {
        color: #111114 !important;
      }

      html.am-theme-light #amMiniLyricsArtist,
      html.am-theme-light #writtenByText,
      html.am-theme-light #lyricsPanel span {
        color: rgba(17, 17, 20, 0.55) !important;
      }

      html.am-theme-light #closeLyricsMobileBtn,
      html.am-theme-light #closeContinuePlayingBtn {
        background-color: rgba(0, 0, 0, 0.08) !important;
        color: #111114 !important;
      }

      html.am-theme-light .lyric-line,
      html.am-theme-light .am-lyric-word {
        color: rgba(17, 17, 20, 0.34) !important;
      }

      html.am-theme-light .lyric-line.text-white,
      html.am-theme-light .am-lyric-line.is-active,
      html.am-theme-light .am-lyric-word.is-sung {
        color: #111114 !important;
        text-shadow: none !important;
      }

      /* Continue Playing Panel (Day Mode) */
      html.am-theme-light #continuePlayingPanel h2,
      html.am-theme-light #continuePlayingList p.text-white {
        color: #111114 !important;
      }

      html.am-theme-light #continuePlayingSub,
      html.am-theme-light #continuePlayingList p.text-white\\/55,
      html.am-theme-light #continuePlayingList i {
        color: rgba(17, 17, 20, 0.52) !important;
      }

      html.am-theme-light #continuePlayingList > div:hover {
        background-color: rgba(0, 0, 0, 0.06) !important;
      }

      html.am-theme-light #shuffleBtn,
      html.am-theme-light #repeatBtn {
        background-color: rgba(0, 0, 0, 0.08) !important;
        color: rgba(17, 17, 20, 0.58) !important;
      }

      html.am-theme-light #shuffleBtn.text-rose-400,
      html.am-theme-light #repeatBtn.text-rose-400 {
        background-color: rgba(250, 45, 72, 0.14) !important;
        color: #fa2d48 !important;
      }

      html.am-theme-light #autoplayPillBtn.bg-white\\/85 {
        background-color: #111114 !important;
        color: #ffffff !important;
      }

      html.am-theme-light #autoplayPillBtn.bg-white\\/10 {
        background-color: rgba(0, 0, 0, 0.08) !important;
        color: rgba(17, 17, 20, 0.55) !important;
      }

      /* 3-Dot Context Menu (Day Mode) */
      html.am-theme-light #contextMenu {
        background-color: rgba(252, 252, 254, 0.96) !important;
        border-color: rgba(0, 0, 0, 0.1) !important;
        color: #111114 !important;
        box-shadow: 0 18px 44px rgba(0, 0, 0, 0.16) !important;
      }

      html.am-theme-light #contextMenu button {
        color: rgba(17, 17, 20, 0.86) !important;
      }

      html.am-theme-light #contextMenu button:hover {
        background-color: rgba(0, 0, 0, 0.06) !important;
        color: #111114 !important;
      }

      html.am-theme-light #contextMenu .h-px,
      html.am-theme-light #contextMenu .border-white\\/10 {
        background-color: rgba(0, 0, 0, 0.08) !important;
        border-color: rgba(0, 0, 0, 0.08) !important;
      }

      /* Queue & Online Search Drawer (Day Mode) */
      html.am-theme-light #queueDrawer {
        background-color: rgba(252, 252, 254, 0.96) !important;
        border-color: rgba(0, 0, 0, 0.1) !important;
        color: #111114 !important;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.18) !important;
      }

      html.am-theme-light #queueDrawer > div:first-child > div:first-child {
        background-color: rgba(0, 0, 0, 0.05) !important;
        border-color: rgba(0, 0, 0, 0.08) !important;
      }

      html.am-theme-light #queueFilterAll,
      html.am-theme-light #queueFilterFav,
      html.am-theme-light #queueFilterOnline,
      html.am-theme-light #closeQueueBtn {
        color: rgba(17, 17, 20, 0.62) !important;
      }

      html.am-theme-light #queueFilterAll.bg-white\\/15,
      html.am-theme-light #queueFilterFav.bg-white\\/15,
      html.am-theme-light #queueFilterOnline.bg-white\\/15 {
        background-color: #ffffff !important;
        color: #111114 !important;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);
      }

      html.am-theme-light #queueFilterFav i {
        color: #fa2d48 !important;
      }

      html.am-theme-light #queueSearchInput {
        background-color: rgba(0, 0, 0, 0.06) !important;
        border-color: rgba(0, 0, 0, 0.1) !important;
        color: #111114 !important;
      }

      html.am-theme-light #queueSearchInput::placeholder {
        color: rgba(17, 17, 20, 0.45) !important;
      }

      html.am-theme-light #moodChipsContainer button,
      html.am-theme-light #customPlaylistsBar button {
        background-color: rgba(0, 0, 0, 0.06) !important;
        border-color: rgba(0, 0, 0, 0.08) !important;
        color: rgba(17, 17, 20, 0.8) !important;
      }

      html.am-theme-light #queueList {
        color: #111114 !important;
      }

      html.am-theme-light #queueList::-webkit-scrollbar-thumb {
        background: rgba(0, 0, 0, 0.2) !important;
      }

      html.am-theme-light #queueList > div:hover,
      html.am-theme-light .am-live-rec-item:hover {
        background-color: rgba(0, 0, 0, 0.06) !important;
      }

      html.am-theme-light #queueList .bg-white\\/15 {
        background-color: rgba(250, 45, 72, 0.1) !important;
        --tw-ring-color: rgba(250, 45, 72, 0.22) !important;
      }

      html.am-theme-light #queueList .text-white,
      html.am-theme-light #queueList .text-white\\/75,
      html.am-theme-light #queueList .text-white\\/80,
      html.am-theme-light .am-live-rec-item div {
        color: #111114 !important;
      }

      html.am-theme-light #queueList .text-white\\/50,
      html.am-theme-light #queueList .text-white\\/40,
      html.am-theme-light .am-live-rec-item div > div:last-child {
        color: rgba(17, 17, 20, 0.55) !important;
      }

      html.am-theme-light #queueList .bg-white\\/10,
      html.am-theme-light .am-live-rec-item span {
        background-color: rgba(0, 0, 0, 0.08) !important;
        color: #111114 !important;
      }

      html.am-theme-light #queueList .text-rose-300 {
        color: #e11d48 !important;
      }

      /* Keyboard Shortcuts Modal (Day Mode) */
      html.am-theme-light #shortcutsModal > div {
        background-color: rgba(252, 252, 254, 0.98) !important;
        border-color: rgba(0, 0, 0, 0.1) !important;
        color: #111114 !important;
      }

      html.am-theme-light #shortcutsModal .text-white\\/65 {
        color: rgba(17, 17, 20, 0.65) !important;
      }

      html.am-theme-light #shortcutsModal kbd {
        background-color: rgba(0, 0, 0, 0.08) !important;
        color: #111114 !important;
      }
    `;
    document.head.appendChild(style);
  }

  const darkMedia = window.matchMedia("(prefers-color-scheme: dark)");

  function applySystemTheme(isDark) {
    const root = document.documentElement;
    root.classList.toggle("am-theme-dark", isDark);
    root.classList.toggle("am-theme-light", !isDark);

    // Sync browser / PWA status bar color dynamically
    const meta = document.querySelector('meta[name="theme-color"]:not([media])');
    if (meta) {
      meta.setAttribute("content", isDark ? "#0b0b0e" : "#f4f4f7");
    }
  }

  applySystemTheme(darkMedia.matches);

  if (typeof darkMedia.addEventListener === "function") {
    darkMedia.addEventListener("change", (e) => applySystemTheme(e.matches));
  } else if (typeof darkMedia.addListener === "function") {
    darkMedia.addListener((e) => applySystemTheme(e.matches));
  }
})();

// =========================================================
// APPLE MUSIC STYLE PLAYLIST & RECOMMENDATION ENGINE
// Taste Profile + Time-Decay Scoring + Smart/Custom Playlists + Library Hub
// =========================================================
(function initPlaylistAndRecommendationEngine() {
  const TASTE_KEY = "am_taste_profile_v1";
  const PLAYLISTS_KEY = "am_playlists_v2";
  const LEGACY_PL_KEY = "apple_music_custom_playlists_v1";
  const MIX_CACHE_KEY = "am_mix_cache_v1";
  const MIX_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
  const MAX_TASTE_TRACKS = 250;

  window.__amActiveCollection = window.__amActiveCollection || null;

  // ---------- Utility Helpers ----------
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeKey(song) {
    if (!song) return "";
    if (typeof normalizeSongKey === "function") {
      return normalizeSongKey(song.title || "", song.artist || "");
    }
    return `${String(song.title || "").toLowerCase().trim()}__${String(song.artist || "").toLowerCase().trim()}`;
  }

  function safeTitle(title) {
    if (typeof canonicalTitle === "function") return canonicalTitle(title || "");
    return String(title || "").toLowerCase().trim();
  }

  function safeArtists(song) {
    if (!song) return [];
    if (typeof extractArtistsFromSong === "function") {
      return extractArtistsFromSong(song);
    }
    return String(song.artist || "")
      .toLowerCase()
      .split(/,|&|feat\.|ft\./i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
  }

  function safeCleanLabel(label) {
    if (typeof cleanLabelName === "function") return cleanLabelName(label || "").toLowerCase();
    return String(label || "").toLowerCase().trim();
  }

  function getDecade(year) {
    const y = Number(year);
    if (!y || y < 1950 || y > 2035) return "";
    return `${Math.floor(y / 10) * 10}s`;
  }

  function getTimeBucket() {
    const h = new Date().getHours();
    if (h >= 5 && h <= 11) return "morning";
    if (h >= 12 && h <= 16) return "afternoon";
    if (h >= 17 && h <= 20) return "evening";
    return "night";
  }

  function getTimeBucketConfig() {
    const bucket = getTimeBucket();
    const map = {
      morning: {
        title: "Morning Boost",
        kicker: "Fresh Start",
        desc: "Upbeat morning tracks matched to your taste",
        suffix: "morning upbeat hits",
        bg: "linear-gradient(150deg, #f59e0b 0%, #fb7185 60%, #e11d48 100%)",
      },
      afternoon: {
        title: "Afternoon Focus",
        kicker: "Stay in Zone",
        desc: "Smooth flow & steady beats for study or coding",
        suffix: "chill instrumental focus",
        bg: "linear-gradient(150deg, #0ea5e9 0%, #2563eb 55%, #1e1b4b 100%)",
      },
      evening: {
        title: "Evening Drive",
        kicker: "Golden Hour",
        desc: "Feel-good anthems tuned to your top artists",
        suffix: "trending drive hits",
        bg: "linear-gradient(150deg, #f97316 0%, #e11d48 58%, #4c0519 100%)",
      },
      night: {
        title: "Late Night Vibes",
        kicker: "After Hours",
        desc: "Mellow late-night tracks from your preferred languages",
        suffix: "lofi slow night vibes",
        bg: "linear-gradient(150deg, #312e81 0%, #4c1d95 55%, #09090b 100%)",
      },
    };
    return { bucket, ...map[bucket] };
  }

  function decayFactor(ts, halfLifeDays = 21) {
    if (!ts) return 0.35;
    const days = Math.max(0, (Date.now() - ts) / 86400000);
    return Math.pow(0.5, days / halfLifeDays);
  }

  function isLocalBlobTrack(song) {
    return Boolean(song && String(song.audio || "").startsWith("blob:"));
  }

  function snapshotTrack(song) {
    if (!song || !song.title) return null;
    return {
      id: song.id || "",
      title: song.title,
      artist: song.artist || "",
      allArtists: Array.isArray(song.allArtists) ? song.allArtists.slice(0, 6) : [],
      album: song.album || "",
      label: song.label || "",
      year: Number(song.year) || 0,
      playCount: Number(song.playCount) || 0,
      language: String(song.language || "").toLowerCase().trim(),
      writtenBy: song.writtenBy || "",
      duration: Number(song.duration) || 210,
      cover: song.cover || "./Apple_music_logo.webp",
      fallbackColors: Array.isArray(song.fallbackColors)
        ? song.fallbackColors
        : ["rgba(244, 63, 94, 0.45)", "rgba(56, 189, 248, 0.4)"],
      audio: isLocalBlobTrack(song) ? "" : song.audio || "",
      ytVideoId: song.ytVideoId || "",
      isFullStream: Boolean(song.isFullStream),
    };
  }

  // ---------- Storage Load / Save ----------
  function defaultTaste() {
    return {
      tracks: {},
      artists: {},
      languages: {},
      labels: {},
      eras: {},
      timeBuckets: { morning: {}, afternoon: {}, evening: {}, night: {} },
      disliked: {},
      dislikedArtists: {},
    };
  }

  let taste = defaultTaste();
  try {
    const parsed = JSON.parse(localStorage.getItem(TASTE_KEY) || "null");
    if (parsed && typeof parsed === "object") {
      taste = { ...defaultTaste(), ...parsed };
      taste.timeBuckets = {
        morning: {},
        afternoon: {},
        evening: {},
        night: {},
        ...(parsed.timeBuckets || {}),
      };
    }
  } catch {
    taste = defaultTaste();
  }

  let playlists = [];
  try {
    const parsedPl = JSON.parse(localStorage.getItem(PLAYLISTS_KEY) || "null");
    if (Array.isArray(parsedPl)) playlists = parsedPl;
  } catch {
    playlists = [];
  }

  let mixCache = {};
  try {
    mixCache = JSON.parse(localStorage.getItem(MIX_CACHE_KEY) || "{}") || {};
  } catch {
    mixCache = {};
  }

  let saveTasteTimer = null;
  function saveTaste(immediate = false) {
    const write = () => {
      try {
        // Prune oldest non-favourite, non-disliked entries above MAX_TASTE_TRACKS
        const entries = Object.entries(taste.tracks);
        if (entries.length > MAX_TASTE_TRACKS) {
          entries.sort((a, b) => {
            const aKeep = a[1].disliked || favoriteTitles.has(a[1].meta?.title);
            const bKeep = b[1].disliked || favoriteTitles.has(b[1].meta?.title);
            if (aKeep !== bKeep) return bKeep ? 1 : -1;
            const aScore = (a[1].completeCount * 3 + a[1].playCount) * decayFactor(a[1].lastPlayedAt);
            const bScore = (b[1].completeCount * 3 + b[1].playCount) * decayFactor(b[1].lastPlayedAt);
            return bScore - aScore;
          });
          taste.tracks = Object.fromEntries(entries.slice(0, MAX_TASTE_TRACKS));
        }
        localStorage.setItem(TASTE_KEY, JSON.stringify(taste));
      } catch {
        // Ignore quota errors
      }
    };
    if (immediate) {
      clearTimeout(saveTasteTimer);
      write();
    } else {
      clearTimeout(saveTasteTimer);
      saveTasteTimer = setTimeout(write, 400);
    }
  }

  function savePlaylists() {
    try {
      localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(playlists));
    } catch {
      // Ignore quota errors
    }
  }

  function saveMixCache() {
    try {
      localStorage.setItem(MIX_CACHE_KEY, JSON.stringify(mixCache));
    } catch {
      // Ignore quota errors
    }
  }

  // One-time migration from legacy apple_music_custom_playlists_v1
  function migrateLegacyPlaylists() {
    try {
      const legacyRaw = localStorage.getItem(LEGACY_PL_KEY);
      if (!legacyRaw) return;
      const legacy = JSON.parse(legacyRaw);
      if (!legacy || typeof legacy !== "object") return;

      let changed = false;
      Object.entries(legacy).forEach(([name, uids]) => {
        if (!Array.isArray(uids) || !name.trim()) return;
        const already = playlists.some(
          (p) => !p.isSmart && p.name.toLowerCase() === name.trim().toLowerCase(),
        );
        if (already) return;

        const tracks = [];
        const seen = new Set();
        uids.forEach((uid) => {
          const match = (songs || []).find(
            (s) => (s.id || `${s.title}_${s.artist}`) === uid && !isLocalBlobTrack(s),
          );
          if (match) {
            const k = safeKey(match);
            if (!seen.has(k)) {
              seen.add(k);
              tracks.push(snapshotTrack(match));
            }
          }
        });

        playlists.push({
          id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: name.trim().slice(0, 28),
          description: "Migrated from your saved queue playlists",
          isSmart: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          tracks,
        });
        changed = true;
      });
      if (changed) savePlaylists();
    } catch {
      // Ignore migration errors
    }
  }
  migrateLegacyPlaylists();

  // Seed taste profile from existing home history on first run
  function seedFromExistingHistory() {
    if (Object.keys(taste.tracks).length > 0) return;
    try {
      const hist = JSON.parse(localStorage.getItem("apple_music_recent_history_v1") || "[]");
      if (Array.isArray(hist)) {
        hist.slice(0, 20).forEach((s, i) => {
          if (s && s.title && !isLocalBlobTrack(s)) {
            recordSignal(s, "start", 0, Date.now() - i * 3600000, true);
          }
        });
        saveTaste(true);
      }
    } catch {
      // Ignore
    }
  }

  // ---------- Signal Tracking Engine ----------
  function bumpMap(mapObj, key, delta, ts, field = "score") {
    if (!key) return;
    const prev = mapObj[key] || { score: 0, plays: 0, completes: 0, skips: 0, lastAt: 0 };
    const decayed = prev[field] * decayFactor(prev.lastAt, 28);
    prev[field] = Math.max(-12, Math.min(80, Number((decayed + delta).toFixed(2))));
    prev.lastAt = ts;
    mapObj[key] = prev;
  }

  function recordSignal(song, type, extraSec = 0, customTs = 0, skipSave = false) {
    if (!song || !song.title) return;
    const key = safeKey(song);
    if (!key) return;
    const ts = customTs || Date.now();
    const isBlob = isLocalBlobTrack(song);

    if (!taste.tracks[key]) {
      taste.tracks[key] = {
        playCount: 0,
        completeCount: 0,
        skipCount: 0,
        listenSec: 0,
        firstPlayedAt: ts,
        lastPlayedAt: ts,
        disliked: Boolean(taste.disliked[key]),
        meta: isBlob ? null : snapshotTrack(song),
      };
    } else if (!isBlob) {
      taste.tracks[key].meta = { ...(taste.tracks[key].meta || {}), ...snapshotTrack(song) };
    }

    const rec = taste.tracks[key];
    rec.listenSec = Math.round((rec.listenSec || 0) + Math.max(0, extraSec));
    const artists = safeArtists(song);
    const lang = String(song.language || "").toLowerCase().trim();
    const label = safeCleanLabel(song.label);
    const decade = getDecade(song.year);

    if (type === "start") {
      rec.playCount++;
      rec.lastPlayedAt = ts;
      artists.forEach((a, idx) => {
        const w = idx === 0 ? 1.2 : 0.7;
        bumpMap(taste.artists, a, w, ts);
        taste.artists[a].plays = (taste.artists[a].plays || 0) + 1;
      });
      if (lang) {
        bumpMap(taste.languages, lang, 0.9, ts);
        const bucket = getTimeBucket();
        taste.timeBuckets[bucket][lang] = (taste.timeBuckets[bucket][lang] || 0) + 1;
      }
      if (label.length >= 3) bumpMap(taste.labels, label, 0.45, ts);
      if (decade) bumpMap(taste.eras, decade, 0.35, ts);
    } else if (type === "complete") {
      rec.completeCount++;
      rec.lastPlayedAt = ts;
      artists.forEach((a, idx) => {
        const w = idx === 0 ? 2.6 : 1.5;
        bumpMap(taste.artists, a, w, ts);
        taste.artists[a].completes = (taste.artists[a].completes || 0) + 1;
      });
      if (lang) bumpMap(taste.languages, lang, 1.3, ts);
      if (label.length >= 3) bumpMap(taste.labels, label, 0.75, ts);
      if (decade) bumpMap(taste.eras, decade, 0.65, ts);
    } else if (type === "skip") {
      rec.skipCount++;
      artists.forEach((a, idx) => {
        const w = idx === 0 ? -1.0 : -0.5;
        bumpMap(taste.artists, a, w, ts);
        taste.artists[a].skips = (taste.artists[a].skips || 0) + 1;
      });
      if (lang) bumpMap(taste.languages, lang, -0.25, ts);
    } else if (type === "fav") {
      rec.disliked = false;
      delete taste.disliked[key];
      artists.forEach((a, idx) => bumpMap(taste.artists, a, idx === 0 ? 4.5 : 2.5, ts));
      if (lang) bumpMap(taste.languages, lang, 1.6, ts);
      if (label.length >= 3) bumpMap(taste.labels, label, 1.0, ts);
      if (decade) bumpMap(taste.eras, decade, 0.85, ts);
    } else if (type === "unfav") {
      artists.forEach((a, idx) => bumpMap(taste.artists, a, idx === 0 ? -2.0 : -1.0, ts));
    } else if (type === "dislike") {
      rec.disliked = true;
      taste.disliked[key] = true;
      artists.forEach((a, idx) => {
        bumpMap(taste.artists, a, idx === 0 ? -4.5 : -2.0, ts);
        taste.dislikedArtists[a] = (taste.dislikedArtists[a] || 0) + 1;
      });
    } else if (type === "undislike") {
      rec.disliked = false;
      delete taste.disliked[key];
      artists.forEach((a) => {
        if (taste.dislikedArtists[a] > 0) taste.dislikedArtists[a]--;
      });
    }

    if (!skipSave) saveTaste();
  }

  seedFromExistingHistory();

  // Live playback session tracker (works for HTML5 Audio + YouTube IFrame)
  let session = null;
  function flushOutgoingSession() {
    if (!session || !session.song) return;
    const dur = Math.max(30, Number(session.song.duration) || 180);
    if (!session.completed && !session.skipped) {
      if (session.listenedSec >= Math.min(dur * 0.75, Math.max(30, dur - 10))) {
        recordSignal(session.song, "complete", 0);
        session.completed = true;
      } else if (session.listenedSec >= 3 && session.listenedSec < Math.min(30, dur * 0.35)) {
        recordSignal(session.song, "skip", 0);
        session.skipped = true;
      }
    }
    saveTaste(true);
  }

  function onTrackStart(song) {
    if (!song || !song.title) return;
    const nextKey = safeKey(song);
    if (session && session.key === nextKey) return;
    flushOutgoingSession();
    session = {
      key: nextKey,
      song,
      listenedSec: 0,
      completed: false,
      skipped: false,
    };
    recordSignal(song, "start", 0);
    syncSuggestLessMenuUI();
  }

  // Tick every 2 seconds while playing
  setInterval(() => {
    if (!session || typeof isPlaying === "undefined" || !isPlaying) return;
    session.listenedSec += 2;
    const rec = taste.tracks[session.key];
    if (rec) rec.listenSec = (rec.listenSec || 0) + 2;

    const dur = Math.max(
      30,
      typeof getCurrentDurationSec === "function"
        ? getCurrentDurationSec()
        : session.song.duration || 180,
    );
    if (!session.completed && session.listenedSec >= Math.min(dur * 0.75, Math.max(30, dur - 10))) {
      session.completed = true;
      recordSignal(session.song, "complete", 0);
    }
  }, 2000);

  if (typeof audio !== "undefined" && audio) {
    audio.addEventListener("ended", () => {
      if (session && !session.completed) {
        session.completed = true;
        recordSignal(session.song, "complete", 0);
      }
    });
  }

  // ---------- Scoring & Ranking Engine ----------
  function isDisliked(track) {
    if (!track) return false;
    return Boolean(taste.disliked[safeKey(track)]);
  }

  function scoreTrack(track, opts = {}) {
    if (!track || !track.title) return -9999;
    if (isDisliked(track)) return -9999;

    const key = safeKey(track);
    const rec = taste.tracks[key];
    let score = 0;

    // 1. Global Popularity baseline
    const plays = Number(track.playCount) || 0;
    if (plays > 0) score += Math.log10(plays + 1) * 3.2;

    // 2. Artist Affinity (primary + featured co-artists)
    const artists = safeArtists(track);
    if (artists.length > 0) {
      const aScores = artists
        .map((a) => {
          const obj = taste.artists[a];
          if (!obj) return 0;
          return obj.score * decayFactor(obj.lastAt, 28);
        })
        .sort((x, y) => y - x);
      score += (aScores[0] || 0) * 1.15 + (aScores[1] || 0) * 0.4;
    }

    // 3. Language Affinity
    const lang = String(track.language || "").toLowerCase().trim();
    if (lang && taste.languages[lang]) {
      score += Math.min(12, taste.languages[lang].score * decayFactor(taste.languages[lang].lastAt, 35) * 0.85);
    }

    // 4. Label & Era Affinity
    const label = safeCleanLabel(track.label);
    if (label && taste.labels[label]) {
      score += Math.min(5, taste.labels[label].score * decayFactor(taste.labels[label].lastAt, 45) * 0.6);
    }
    const decade = getDecade(track.year);
    if (decade && taste.eras[decade]) {
      score += Math.min(4, taste.eras[decade].score * decayFactor(taste.eras[decade].lastAt, 60) * 0.5);
    }

    // 5. Fresh Year Bonus (New Music Mix)
    if (opts.preferFreshYear && track.year) {
      const curYear = new Date().getFullYear();
      if (track.year >= curYear) score += 10;
      else if (track.year === curYear - 1) score += 6;
      else if (track.year < curYear - 4) score -= 5;
    }

    // 6. Track-level Explicit & Implicit Signals
    if (typeof favoriteTitles !== "undefined" && favoriteTitles.has(track.title)) {
      score += opts.forDiscovery ? -20 : 18;
    }
    if (rec) {
      if (opts.forDiscovery) {
        score -= 28; // Strongly push unheard tracks for Discovery
      } else if (rec.playCount > 0) {
        const compRate = rec.completeCount / rec.playCount;
        const skipRate = rec.skipCount / rec.playCount;
        score += compRate * 11;
        if (rec.playCount >= 2) score -= skipRate * 9;
      }
    }

    // Penalize repeatedly disliked artists
    if (artists.some((a) => (taste.dislikedArtists[a] || 0) >= 3)) {
      score -= 18;
    }

    return Number(score.toFixed(2));
  }

  function pickDiverse(list, limit = 15, maxPerArtist = 2, opts = {}) {
    const seenTitles = new Set();
    const artistCounts = new Map();
    const scored = (list || [])
      .filter((t) => t && t.title && !isDisliked(t))
      .map((t) => ({ track: t, score: scoreTrack(t, opts) }))
      .sort((a, b) => b.score - a.score);

    const primary = [];
    const overflow = [];

    for (const item of scored) {
      const tk = safeTitle(item.track.title);
      if (!tk || seenTitles.has(tk)) continue;
      seenTitles.add(tk);

      const mainArtist = safeArtists(item.track)[0] || "unknown";
      const cnt = artistCounts.get(mainArtist) || 0;
      if (cnt < maxPerArtist) {
        artistCounts.set(mainArtist, cnt + 1);
        primary.push(item.track);
      } else {
        overflow.push(item.track);
      }
      if (primary.length >= limit) break;
    }

    for (const extra of overflow) {
      if (primary.length >= limit) break;
      primary.push(extra);
    }
    return primary;
  }

  function getTopArtists(limit = 5) {
    const arr = Object.entries(taste.artists)
      .filter(([name]) => (taste.dislikedArtists[name] || 0) < 3)
      .map(([name, obj]) => ({
        name,
        val: obj.score * decayFactor(obj.lastAt, 28),
      }))
      .filter((x) => x.val > 0.5)
      .sort((a, b) => b.val - a.val)
      .map((x) => x.name);

    return arr.length > 0
      ? arr.slice(0, limit)
      : ["yo yo honey singh", "sidhu moosewala", "shubh", "pritam"].slice(0, limit);
  }

  function getTopLanguages(limit = 2) {
    const arr = Object.entries(taste.languages)
      .map(([lang, obj]) => ({ lang, val: obj.score * decayFactor(obj.lastAt, 35) }))
      .filter((x) => x.val > 0.2)
      .sort((a, b) => b.val - a.val)
      .map((x) => x.lang);
    return arr.length > 0 ? arr.slice(0, limit) : ["punjabi", "hindi"];
  }

  function getKnownTracksPool() {
    const map = new Map();
    Object.entries(taste.tracks).forEach(([key, rec]) => {
      if (rec.meta && rec.meta.title && (rec.meta.audio || rec.meta.ytVideoId) && !rec.disliked) {
        map.set(key, { ...rec.meta, _rec: rec });
      }
    });
    (songs || []).forEach((s) => {
      if (!s || !s.title || isDisliked(s)) return;
      const k = safeKey(s);
      if (!map.has(k)) {
        map.set(k, { ...s, _rec: taste.tracks[k] || null });
      }
    });
    return Array.from(map.values());
  }

  // ---------- Smart Playlists Evaluator ----------
  const BUILTIN_SMART_IDS = ["smart_heavy", "smart_most_played", "smart_recent", "smart_no_skip"];

  function evaluateSmartPlaylist(pl) {
    const pool = getKnownTracksPool();

    if (pl.id === "smart_heavy") {
      return pool
        .filter((t) => t._rec && t._rec.playCount > 0)
        .sort((a, b) => {
          const sa = (a._rec.playCount * 1.4 + a._rec.completeCount * 2.6) * decayFactor(a._rec.lastPlayedAt, 14);
          const sb = (b._rec.playCount * 1.4 + b._rec.completeCount * 2.6) * decayFactor(b._rec.lastPlayedAt, 14);
          return sb - sa;
        })
        .slice(0, 20);
    }

    if (pl.id === "smart_most_played") {
      return pool
        .filter((t) => t._rec && (t._rec.playCount > 0 || t._rec.completeCount > 0))
        .sort((a, b) => (b._rec.completeCount * 2 + b._rec.playCount) - (a._rec.completeCount * 2 + a._rec.playCount))
        .slice(0, 25);
    }

    if (pl.id === "smart_recent") {
      return pool
        .filter((t) => t._rec)
        .sort((a, b) => (b._rec.firstPlayedAt || b._rec.lastPlayedAt || 0) - (a._rec.firstPlayedAt || a._rec.lastPlayedAt || 0))
        .slice(0, 25);
    }

    if (pl.id === "smart_no_skip") {
      return pool
        .filter((t) => t._rec && t._rec.completeCount >= 1 && t._rec.skipCount === 0)
        .sort((a, b) => b._rec.completeCount - a._rec.completeCount)
        .slice(0, 25);
    }

    // User-created rule-based Smart Playlist
    const r = pl.rules || {};
    return pool
      .filter((t) => {
        const rec = t._rec;
        const totalPlays = rec ? rec.playCount : 0;
        if (r.minPlays && totalPlays < Number(r.minPlays)) return false;
        if (r.language && r.language !== "any") {
          const tLang = String(t.language || "").toLowerCase();
          if (tLang && tLang !== r.language.toLowerCase()) return false;
          if (!tLang) return false;
        }
        if (r.minYear && Number(t.year) && Number(t.year) < Number(r.minYear)) return false;
        if (r.favOnly && !favoriteTitles.has(t.title)) return false;
        if (r.excludeSkipped && rec && rec.skipCount > 0) return false;
        return true;
      })
      .sort((a, b) => scoreTrack(b) - scoreTrack(a))
      .slice(0, 30);
  }

  function getSmartPlaylists() {
    const builtins = [
      {
        id: "smart_heavy",
        name: "Heavy Rotation",
        description: "Aapke recent favourites & most replayed tracks",
        isSmart: true,
        builtin: true,
        gradient: "linear-gradient(135deg, #f59e0b, #ea580c, #be123c)",
        icon: "ri-fire-fill",
      },
      {
        id: "smart_most_played",
        name: "Most Played",
        description: "All-time highest play & completion count",
        isSmart: true,
        builtin: true,
        gradient: "linear-gradient(135deg, #6366f1, #8b5cf6, #ec4899)",
        icon: "ri-bar-chart-grouped-fill",
      },
      {
        id: "smart_recent",
        name: "Recently Added",
        description: "Tracks discovered & saved recently",
        isSmart: true,
        builtin: true,
        gradient: "linear-gradient(135deg, #0ea5e9, #0284c7, #0f766e)",
        icon: "ri-time-fill",
      },
      {
        id: "smart_no_skip",
        name: "Never Skipped",
        description: "Zero-skip tracks you always finish",
        isSmart: true,
        builtin: true,
        gradient: "linear-gradient(135deg, #10b981, #059669, #064e3b)",
        icon: "ri-verified-badge-fill",
      },
    ];
    const customSmart = playlists.filter((p) => p.isSmart);
    return [...builtins, ...customSmart].map((pl) => ({
      ...pl,
      tracks: evaluateSmartPlaylist(pl),
    }));
  }

  function getCustomPlaylists() {
    return playlists.filter((p) => !p.isSmart);
  }

  function findPlaylistById(id) {
    if (BUILTIN_SMART_IDS.includes(id)) {
      return getSmartPlaylists().find((p) => p.id === id) || null;
    }
    const found = playlists.find((p) => p.id === id);
    if (!found) return null;
    if (found.isSmart) {
      return { ...found, tracks: evaluateSmartPlaylist(found) };
    }
    return found;
  }

  // ---------- Custom Playlist CRUD ----------
  function createPlaylist(name, description = "", rules = null) {
    const clean = String(name || "").trim().slice(0, 32);
    if (!clean) return null;
    const pl = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: clean,
      description: String(description || "").trim().slice(0, 80),
      isSmart: Boolean(rules),
      rules: rules || undefined,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      tracks: [],
    };
    playlists.unshift(pl);
    savePlaylists();
    return pl;
  }

  function deletePlaylist(id) {
    const idx = playlists.findIndex((p) => p.id === id);
    if (idx === -1) return false;
    playlists.splice(idx, 1);
    savePlaylists();
    return true;
  }

  function renamePlaylist(id, name, description = "") {
    const pl = playlists.find((p) => p.id === id);
    if (!pl || !name.trim()) return false;
    pl.name = name.trim().slice(0, 32);
    pl.description = String(description || "").trim().slice(0, 80);
    pl.updatedAt = Date.now();
    savePlaylists();
    return true;
  }

  function addTrackToPlaylist(id, track) {
    const pl = playlists.find((p) => p.id === id && !p.isSmart);
    if (!pl || !track || !track.title) return false;
    const k = safeKey(track);
    if (pl.tracks.some((t) => safeKey(t) === k)) return false;
    pl.tracks.push(snapshotTrack(track));
    pl.updatedAt = Date.now();
    savePlaylists();
    return true;
  }

  function removeTrackFromPlaylist(id, trackKey) {
    const pl = playlists.find((p) => p.id === id && !p.isSmart);
    if (!pl) return false;
    const before = pl.tracks.length;
    pl.tracks = pl.tracks.filter((t) => safeKey(t) !== trackKey);
    if (pl.tracks.length !== before) {
      pl.updatedAt = Date.now();
      savePlaylists();
      return true;
    }
    return false;
  }

  function moveTrackInPlaylist(id, fromIdx, toIdx) {
    const pl = playlists.find((p) => p.id === id && !p.isSmart);
    if (!pl || toIdx < 0 || toIdx >= pl.tracks.length || fromIdx === toIdx) return false;
    const [moved] = pl.tracks.splice(fromIdx, 1);
    pl.tracks.splice(toIdx, 0, moved);
    pl.updatedAt = Date.now();
    savePlaylists();
    return true;
  }

  // ---------- Cached Personalized Mix Builder ----------
  async function fetchCachedMix(cacheKey, forceRefresh, builderFn) {
    const cached = mixCache[cacheKey];
    if (!forceRefresh && cached && Date.now() - cached.ts < MIX_CACHE_TTL_MS && Array.isArray(cached.tracks) && cached.tracks.length >= 5) {
      return cached.tracks.filter((t) => !isDisliked(t));
    }
    const built = await builderFn();
    const cleaned = (built || []).filter((t) => t && t.title && (t.audio || t.ytVideoId) && !isDisliked(t)).map(snapshotTrack);
    if (cleaned.length > 0) {
      mixCache[cacheKey] = { ts: Date.now(), tracks: cleaned };
      saveMixCache();
    }
    return cleaned;
  }

  async function buildMixTracks(mixType, forceRefresh = false) {
    const topArtists = getTopArtists(3);
    const topLangs = getTopLanguages(2);
    const mainLang = topLangs[0] || "hindi";
    const curYear = new Date().getFullYear();
    const tod = getTimeBucketConfig();
    const cacheKey = `${mixType}_${topArtists[0] || "def"}_${mainLang}_${mixType === "time_of_day" ? tod.bucket : "all"}`;

    return fetchCachedMix(cacheKey, forceRefresh, async () => {
      let queries = [];
      let opts = { forDiscovery: false, preferFreshYear: false };
      let maxPerArtist = 2;

      if (mixType === "chill") {
        queries = [`${mainLang} lofi chill`, `${topLangs[1] || "hindi"} acoustic chill`, `${topArtists[0]} slowed reverb`];
      } else if (mixType === "heavy") {
        const localTop = evaluateSmartPlaylist({ id: "smart_heavy" }).slice(0, 8);
        const fetched = await Promise.all(topArtists.slice(0, 2).map((a) => fetchJioSaavnSongs(a, 1)));
        return pickDiverse([...localTop, ...fetched.flat()], 18, 3);
      } else if (mixType === "new_music") {
        queries = [
          `${topArtists[0]} ${curYear}`,
          `${topArtists[1] || mainLang} ${curYear}`,
          `latest ${mainLang} songs`,
        ];
        opts = { forDiscovery: true, preferFreshYear: true };
      } else if (mixType === "discovery") {
        queries = [
          `${topArtists[1] || topArtists[0]} ${mainLang}`,
          `top ${mainLang} songs`,
          `latest ${topLangs[1] || "punjabi"} hits`,
        ];
        opts = { forDiscovery: true };
        maxPerArtist = 2;
      } else if (mixType === "get_up") {
        queries = [`${mainLang} gym party hits`, `${topArtists[0]} hits`, `latest punjabi party hits`];
      } else if (mixType === "time_of_day") {
        queries = [`${mainLang} ${tod.suffix}`, `${topArtists[0]} ${mainLang}`];
      } else {
        // Ayush's Station / generic mix
        queries = [
          `${topArtists[0]} hits`,
          `${topArtists[1] || "trending"} ${mainLang}`,
          `best ${mainLang} songs`,
        ];
      }

      const batches = await Promise.all(queries.map((q) => fetchJioSaavnSongs(q, 1)));
      const flat = batches.flat();
      return pickDiverse(flat, 18, maxPerArtist, opts);
    });
  }

  // ---------- Collection Playback Scope Lock ----------
  function ensureTracksInSongs(tracks) {
    const keys = [];
    const seen = new Set();
    let addedAny = false;
    (tracks || []).forEach((t) => {
      if (!t || !t.title || (!t.audio && !t.ytVideoId)) return;
      const k = safeKey(t);
      if (seen.has(k)) return;
      seen.add(k);
      keys.push(k);
      const exists = songs.some((s) => safeKey(s) === k);
      if (!exists) {
        songs.push({ ...snapshotTrack(t), isSavedOnline: true });
        addedAny = true;
      }
    });
    if (addedAny && typeof persistOnlineTracks === "function") persistOnlineTracks();
    return keys;
  }

  function getActiveCollectionIndices() {
    const col = window.__amActiveCollection;
    if (!col || !Array.isArray(col.keys)) return [];
    const indices = [];
    const seen = new Set();
    col.keys.forEach((k) => {
      const idx = songs.findIndex((s) => safeKey(s) === k);
      if (idx !== -1 && !seen.has(idx)) {
        seen.add(idx);
        indices.push(idx);
      }
    });
    return indices;
  }

  function syncShuffleBtnUI(val) {
    isShuffle = Boolean(val);
    if (typeof shuffleBtn !== "undefined" && shuffleBtn) {
      shuffleBtn.classList.toggle("text-rose-400", isShuffle);
      shuffleBtn.classList.toggle("bg-white/10", isShuffle);
      shuffleBtn.classList.toggle("text-white/45", !isShuffle);
      shuffleBtn.title = `Shuffle: ${isShuffle ? "On" : "Off"}`;
    }
    if (typeof savePlayerState === "function") savePlayerState();
  }

  function playCollection({ id, name, tracks, allowAutoplay = false }, startIndex = 0, shuffleStart = false) {
    const usable = (tracks || []).filter((t) => t && t.title && (t.audio || t.ytVideoId));
    if (usable.length === 0) {
      showToast("Is playlist mein koi playable song nahi hai");
      return;
    }

    const keys = ensureTracksInSongs(usable);
    if (keys.length === 0) return;

    window.__amActiveCollection = {
      id: id || "custom",
      name: name || "Playlist",
      keys,
      allowAutoplay: Boolean(allowAutoplay),
    };
    playbackContext = "collection";

    syncShuffleBtnUI(shuffleStart);

    const pickPos = shuffleStart
      ? Math.floor(Math.random() * keys.length)
      : Math.max(0, Math.min(keys.length - 1, startIndex));

    const targetIdx = songs.findIndex((s) => safeKey(s) === keys[pickPos]);
    if (targetIdx === -1) return;

    if (allowAutoplay && typeof resetStationIfArtistChanged === "function") {
      resetStationIfArtistChanged(songs[targetIdx]);
    }

    closePlaylistView(true);
    closeLibraryView(true);
    window.__amCloseFavoritesPage?.(true);
    window.__amSetHomeOpen?.(false);

    loadSong(targetIdx, true);
    showToast(`Playing "${name}"`);
  }

  async function playTopPickMix(mixMeta) {
    if (!mixMeta) return;
    showToast(`Building ${mixMeta.title}...`);
    const mixId = mixMeta.mixType || "station";
    const tracks = await buildMixTracks(mixId, false);
    if (tracks.length === 0) {
      showToast("Mix load nahi hui, dobara try karein");
      return;
    }
    playCollection(
      {
        id: `mix_${mixId}`,
        name: mixMeta.title,
        tracks,
        allowAutoplay: true,
      },
      0,
      false,
    );
  }

  // ---------- Dynamic Styles ----------
  if (!document.getElementById("amRecEngineStyles")) {
    const style = document.createElement("style");
    style.id = "amRecEngineStyles";
    style.textContent = `
      #amLibraryView, #amPlaylistView {
        transform: translate3d(100%, 0, 0);
        transition: transform 0.34s cubic-bezier(0.22, 1, 0.36, 1);
        will-change: transform;
      }
      #amLibraryView.is-open, #amPlaylistView.is-open {
        transform: translate3d(0, 0, 0);
      }
      #amEngineModal {
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.22s ease;
      }
      #amEngineModal.is-open {
        opacity: 1;
        pointer-events: auto;
      }
      #amEngineModal .am-modal-sheet {
        transform: translateY(24px) scale(0.98);
        transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1);
      }
      #amEngineModal.is-open .am-modal-sheet {
        transform: translateY(0) scale(1);
      }
      /* Protect headers inside Library, Playlist & Modal from Step 15 cleaner */
      #amLibraryView .am-removed-top-ui,
      #amPlaylistView .am-removed-top-ui,
      #amEngineModal .am-removed-top-ui {
        display: flex !important;
        visibility: visible !important;
        pointer-events: auto !important;
      }
      .am-mosaic {
        display: grid;
        grid-template-columns: 1fr 1fr;
        grid-template-rows: 1fr 1fr;
        overflow: hidden;
      }
      .am-mosaic img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
    `;
    document.head.appendChild(style);
  }

  function renderPlaylistCoverHtml(pl, sizeClass = "w-14 h-14", rounded = "rounded-xl") {
    const tracks = pl.tracks || [];
    if (pl.isSmart && pl.gradient) {
      return `<div class="${sizeClass} ${rounded} flex items-center justify-center text-white shadow-sm shrink-0" style="background:${pl.gradient};"><i class="${pl.icon || "ri-magic-fill"} text-2xl"></i></div>`;
    }
    const covers = tracks.map((t) => t.cover).filter(Boolean);
    if (covers.length >= 4) {
      return `<div class="${sizeClass} ${rounded} am-mosaic ring-1 ring-black/10 shadow-sm shrink-0 bg-zinc-100">${covers
        .slice(0, 4)
        .map((c) => `<img src="${escapeAttrUrl(c)}" alt="" />`)
        .join("")}</div>`;
    }
    if (covers.length > 0) {
      return `<img src="${escapeAttrUrl(covers[0])}" alt="" class="${sizeClass} ${rounded} object-cover ring-1 ring-black/10 shadow-sm shrink-0 bg-zinc-100" />`;
    }
    return `<div class="${sizeClass} ${rounded} bg-zinc-100 ring-1 ring-black/10 flex items-center justify-center text-black/35 shrink-0"><i class="ri-music-2-line text-2xl"></i></div>`;
  }

  // ---------- Library Hub View (#amLibraryView) ----------
  let libraryView = null;
  let isLibraryOpen = false;

  function ensureLibraryView() {
    if (libraryView) return libraryView;
    libraryView = document.createElement("section");
    libraryView.id = "amLibraryView";
    libraryView.className = "fixed inset-0 z-[44] hidden flex-col bg-white text-black overflow-y-auto pb-40";
    libraryView.style.cssText = "padding-top: max(12px, env(safe-area-inset-top)); -webkit-overflow-scrolling: touch;";
    document.body.appendChild(libraryView);

    libraryView.addEventListener(
      "scroll",
      () => {
        if (!isLibraryOpen) return;
        const dock = document.getElementById("iosLiquidDock");
        if (dock) dock.classList.toggle("is-compact", libraryView.scrollTop > 42);
      },
      { passive: true },
    );
    return libraryView;
  }

  function renderLibraryView() {
    const view = ensureLibraryView();
    const smart = getSmartPlaylists();
    const custom = getCustomPlaylists();
    const favCount = typeof favoriteTitles !== "undefined" ? favoriteTitles.size : 0;

    view.innerHTML = `
      <div class="sticky top-0 z-20 bg-white/85 backdrop-blur-xl px-5 py-3 flex items-center justify-between border-b border-black/[0.06]">
        <button id="amLibBackHome" type="button" class="inline-flex items-center gap-0.5 text-[#fa2d48] text-[15px] font-medium">
          <i class="ri-arrow-left-s-line text-2xl -ml-1.5"></i><span>Home</span>
        </button>
        <span class="text-[16px] font-semibold text-black">Library</span>
        <div class="flex items-center gap-1.5">
          <button id="amNewSmartBtn" type="button" class="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200 text-[#fa2d48] flex items-center justify-center" title="New Smart Playlist">
            <i class="ri-flashlight-fill text-base"></i>
          </button>
          <button id="amNewPlaylistBtn" type="button" class="w-8 h-8 rounded-full bg-[#fa2d48] text-white flex items-center justify-center shadow-sm" title="New Playlist">
            <i class="ri-add-line text-lg"></i>
          </button>
        </div>
      </div>

      <div class="w-full max-w-2xl mx-auto px-5 pt-5 space-y-6">
        <!-- Quick Favourite Songs Row -->
        <div class="flex items-center gap-2.5">
          <button id="amLibFavBtn" type="button" class="flex-1 flex items-center gap-3 p-2.5 rounded-2xl bg-zinc-50 hover:bg-zinc-100 ring-1 ring-black/[0.06] text-left transition">
            <div class="w-12 h-12 rounded-xl bg-white ring-1 ring-black/10 flex items-center justify-center shrink-0">
              <i class="ri-star-fill text-2xl text-[#fa2d48]"></i>
            </div>
            <div class="min-w-0 flex-1">
              <p class="text-[15px] font-semibold text-black truncate">Favourite Songs</p>
              <p class="text-[12.5px] text-black/55">${favCount} tracks</p>
            </div>
            <i class="ri-arrow-right-s-line text-xl text-black/35"></i>
          </button>
          <button id="amRefreshMixesBtn" type="button" class="px-3.5 h-[68px] rounded-2xl bg-zinc-50 hover:bg-zinc-100 ring-1 ring-black/[0.06] text-xs font-semibold text-black/75 flex flex-col items-center justify-center gap-1 shrink-0 transition" title="Refresh AI Mixes">
            <i class="ri-refresh-line text-lg text-[#fa2d48]"></i>
            <span>Refresh</span>
          </button>
        </div>

        <!-- Smart Playlists -->
        <div>
          <h3 class="text-[18px] font-bold tracking-tight text-black mb-2.5">Smart Playlists</h3>
          <div class="grid grid-cols-2 gap-3">
            ${smart
              .map(
                (pl) => `
                <button type="button" data-open-pl="${esc(pl.id)}" class="flex flex-col text-left p-3 rounded-2xl bg-zinc-50 hover:bg-zinc-100 ring-1 ring-black/[0.06] active:scale-[0.98] transition">
                  ${renderPlaylistCoverHtml(pl, "w-11 h-11", "rounded-xl")}
                  <p class="text-[14px] font-semibold text-black truncate mt-2.5">${esc(pl.name)}</p>
                  <p class="text-[11.5px] text-black/55 truncate">${pl.tracks.length} tracks • Auto</p>
                </button>
              `,
              )
              .join("")}
          </div>
        </div>

        <!-- Custom Playlists -->
        <div>
          <h3 class="text-[18px] font-bold tracking-tight text-black mb-2.5">Your Playlists</h3>
          ${
            custom.length === 0
              ? `<p class="text-sm text-black/45 py-6 text-center bg-zinc-50 rounded-2xl ring-1 ring-black/[0.05]">Top-right <strong>+</strong> button se apni pehli playlist banayein</p>`
              : `<div class="divide-y divide-black/[0.06]">
                  ${custom
                    .map(
                      (pl) => `
                      <button type="button" data-open-pl="${esc(pl.id)}" class="w-full flex items-center gap-3 py-2.5 text-left active:opacity-70 transition">
                        ${renderPlaylistCoverHtml(pl, "w-14 h-14", "rounded-xl")}
                        <div class="min-w-0 flex-1">
                          <p class="text-[15px] font-semibold text-black truncate">${esc(pl.name)}</p>
                          <p class="text-[12.5px] text-black/55 truncate">${pl.tracks.length} ${pl.tracks.length === 1 ? "song" : "songs"}${pl.description ? ` • ${esc(pl.description)}` : ""}</p>
                        </div>
                        <i class="ri-arrow-right-s-line text-xl text-black/35"></i>
                      </button>
                    `,
                    )
                    .join("")}
                </div>`
          }
        </div>
      </div>
    `;

    view.querySelector("#amLibBackHome")?.addEventListener("click", () => closeLibraryView());
    view.querySelector("#amLibFavBtn")?.addEventListener("click", () => {
      window.__amOpenFavoritesPage?.();
    });
    view.querySelector("#amNewPlaylistBtn")?.addEventListener("click", () => openCreatePlaylistModal());
    view.querySelector("#amNewSmartBtn")?.addEventListener("click", () => openSmartPlaylistModal());
    view.querySelector("#amRefreshMixesBtn")?.addEventListener("click", () => {
      mixCache = {};
      saveMixCache();
      showToast("Mixes refresh ho gayi hain — Home par tap karke play karein");
    });

    view.querySelectorAll("[data-open-pl]").forEach((btn) => {
      btn.addEventListener("click", () => openPlaylistView(btn.dataset.openPl));
    });
  }

  function openLibraryView() {
    window.__amCloseFavoritesPage?.(true);
    closePlaylistView(true);
    const view = ensureLibraryView();
    isLibraryOpen = true;
    renderLibraryView();
    view.classList.remove("hidden");
    view.classList.add("flex");
    view.scrollTop = 0;
    const dock = document.getElementById("iosLiquidDock");
    if (dock) dock.classList.remove("is-compact");
    requestAnimationFrame(() => view.classList.add("is-open"));
  }

  function closeLibraryView(instant = false) {
    if (!libraryView || !isLibraryOpen) return;
    isLibraryOpen = false;
    libraryView.classList.remove("is-open");
    if (instant) {
      libraryView.classList.add("hidden");
      libraryView.classList.remove("flex");
      return;
    }
    setTimeout(() => {
      if (!isLibraryOpen && libraryView) {
        libraryView.classList.add("hidden");
        libraryView.classList.remove("flex");
      }
    }, 340);
  }

  // ---------- Dedicated Playlist Sub-View (#amPlaylistView) ----------
  let playlistView = null;
  let isPlaylistOpen = false;
  let currentPlaylistId = null;

  function ensurePlaylistView() {
    if (playlistView) return playlistView;
    playlistView = document.createElement("section");
    playlistView.id = "amPlaylistView";
    playlistView.className = "fixed inset-0 z-[46] hidden flex-col bg-white text-black overflow-y-auto pb-40";
    playlistView.style.cssText = "padding-top: max(12px, env(safe-area-inset-top)); -webkit-overflow-scrolling: touch;";
    document.body.appendChild(playlistView);

    playlistView.addEventListener(
      "scroll",
      () => {
        if (!isPlaylistOpen) return;
        const dock = document.getElementById("iosLiquidDock");
        if (dock) dock.classList.toggle("is-compact", playlistView.scrollTop > 42);
      },
      { passive: true },
    );
    return playlistView;
  }

  function renderPlaylistView(id) {
    const pl = findPlaylistById(id);
    if (!pl) return closePlaylistView(true);
    currentPlaylistId = id;
    const view = ensurePlaylistView();
    const isEditable = !pl.isSmart;
    const activeKey = songs[currentIdx] ? safeKey(songs[currentIdx]) : "";

    let ruleText = pl.description || "";
    if (pl.isSmart && pl.rules) {
      const bits = [];
      if (pl.rules.minPlays) bits.push(`${pl.rules.minPlays}+ plays`);
      if (pl.rules.language && pl.rules.language !== "any") bits.push(pl.rules.language);
      if (pl.rules.minYear) bits.push(`${pl.rules.minYear}+`);
      if (pl.rules.favOnly) bits.push("Favourites");
      if (pl.rules.excludeSkipped) bits.push("No skips");
      ruleText = bits.length ? `Auto: ${bits.join(" • ")}` : "Smart Playlist";
    }

    view.innerHTML = `
      <div class="sticky top-0 z-20 bg-white/85 backdrop-blur-xl px-4 py-2.5 flex items-center justify-between border-b border-black/[0.06]">
        <button id="amPlBackBtn" type="button" class="inline-flex items-center gap-0.5 text-[#fa2d48] text-[15px] font-medium">
          <i class="ri-arrow-left-s-line text-2xl -ml-1.5"></i><span>Library</span>
        </button>
        <span class="text-[14px] font-semibold text-black/80 truncate max-w-[160px]">${esc(pl.name)}</span>
        <div class="flex items-center gap-1">
          ${
            !pl.builtin
              ? `<button id="amPlDeleteBtn" type="button" class="w-8 h-8 rounded-full hover:bg-black/5 text-rose-500 flex items-center justify-center" title="Delete Playlist">
                  <i class="ri-delete-bin-6-line text-base"></i>
                </button>`
              : `<span class="w-8"></span>`
          }
        </div>
      </div>

      <div class="w-full max-w-2xl mx-auto px-5 pt-5">
        <div class="flex flex-col items-center text-center mb-5">
          ${renderPlaylistCoverHtml(pl, "w-44 h-44", "rounded-2xl")}
          <h2 class="text-[24px] font-bold tracking-tight text-black leading-tight mt-4">${esc(pl.name)}</h2>
          <p class="text-[13px] text-black/55 mt-1">${pl.tracks.length} ${pl.tracks.length === 1 ? "song" : "songs"}${ruleText ? ` • ${esc(ruleText)}` : ""}</p>

          <div class="grid grid-cols-2 gap-3 w-full max-w-sm mt-4">
            <button id="amPlPlayBtn" type="button" class="h-11 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 text-[#fa2d48] font-semibold text-[15px] flex items-center justify-center gap-1.5 active:scale-[0.98] transition">
              <i class="ri-play-fill text-lg"></i><span>Play</span>
            </button>
            <button id="amPlShuffleBtn" type="button" class="h-11 rounded-xl bg-zinc-100 hover:bg-zinc-200/80 text-[#fa2d48] font-semibold text-[15px] flex items-center justify-center gap-1.5 active:scale-[0.98] transition">
              <i class="ri-shuffle-line text-lg"></i><span>Shuffle</span>
            </button>
          </div>

          ${
            isEditable
              ? `<div class="flex items-center gap-2 mt-3">
                  <button id="amPlAddSongsBtn" type="button" class="px-3.5 py-1.5 rounded-full bg-zinc-100 hover:bg-zinc-200 text-xs font-semibold text-black flex items-center gap-1">
                    <i class="ri-add-line text-sm text-[#fa2d48]"></i> Add Songs
                  </button>
                  <button id="amPlRenameBtn" type="button" class="px-3.5 py-1.5 rounded-full bg-zinc-100 hover:bg-zinc-200 text-xs font-semibold text-black/75 flex items-center gap-1">
                    <i class="ri-edit-line text-sm"></i> Edit Info
                  </button>
                </div>`
              : ""
          }
        </div>

        <div id="amPlTrackList" class="divide-y divide-black/[0.06]">
          ${
            pl.tracks.length === 0
              ? `<p class="text-sm text-black/45 text-center py-10">${isEditable ? 'Upar "Add Songs" ya player ke ••• menu se tracks add karein' : "Abhi is smart rule se koi song match nahi hua"}</p>`
              : pl.tracks
                  .map((t, i) => {
                    const isCur = safeKey(t) === activeKey;
                    return `
                      <div class="flex items-center gap-2 py-2.5">
                        <button type="button" data-pl-play="${i}" class="flex items-center gap-3 min-w-0 flex-1 text-left active:opacity-70 transition">
                          <img src="${escapeAttrUrl(t.cover)}" alt="" class="w-12 h-12 rounded-lg object-cover shrink-0 shadow-sm ring-1 ring-black/10 bg-zinc-100" />
                          <div class="min-w-0 flex-1">
                            <p class="text-[14.5px] font-medium truncate ${isCur ? "text-[#fa2d48]" : "text-black"}">${esc(t.title)}</p>
                            <p class="text-[12.5px] text-black/55 truncate">${esc(t.artist || "")}</p>
                          </div>
                          <span class="text-[11.5px] text-black/40 tabular-nums shrink-0">${formatTime(t.duration || 0)}</span>
                        </button>
                        ${
                          isEditable
                            ? `<div class="flex items-center gap-0.5 shrink-0">
                                <button type="button" data-pl-up="${i}" class="w-7 h-7 rounded-full hover:bg-black/5 text-black/45 flex items-center justify-center ${i === 0 ? "opacity-25 pointer-events-none" : ""}" title="Move Up"><i class="ri-arrow-up-s-line"></i></button>
                                <button type="button" data-pl-down="${i}" class="w-7 h-7 rounded-full hover:bg-black/5 text-black/45 flex items-center justify-center ${i === pl.tracks.length - 1 ? "opacity-25 pointer-events-none" : ""}" title="Move Down"><i class="ri-arrow-down-s-line"></i></button>
                                <button type="button" data-pl-del="${esc(safeKey(t))}" class="w-7 h-7 rounded-full hover:bg-rose-50 text-black/35 hover:text-rose-500 flex items-center justify-center" title="Remove"><i class="ri-close-line"></i></button>
                              </div>`
                            : ""
                        }
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </div>
    `;

    view.querySelector("#amPlBackBtn")?.addEventListener("click", () => {
      closePlaylistView();
      if (isLibraryOpen) renderLibraryView();
    });
    view.querySelector("#amPlPlayBtn")?.addEventListener("click", () => playCollection(pl, 0, false));
    view.querySelector("#amPlShuffleBtn")?.addEventListener("click", () => playCollection(pl, 0, true));
    view.querySelector("#amPlAddSongsBtn")?.addEventListener("click", () => openAddSongsSearchModal(pl.id));
    view.querySelector("#amPlRenameBtn")?.addEventListener("click", () => {
      const nextName = prompt("Playlist ka naya naam:", pl.name);
      if (!nextName || !nextName.trim()) return;
      const nextDesc = prompt("Short description (optional):", pl.description || "");
      renamePlaylist(pl.id, nextName, nextDesc ?? pl.description);
      renderPlaylistView(pl.id);
    });
    view.querySelector("#amPlDeleteBtn")?.addEventListener("click", () => {
      if (!confirm(`"${pl.name}" playlist delete karein?`)) return;
      deletePlaylist(pl.id);
      closePlaylistView();
      if (isLibraryOpen) renderLibraryView();
      showToast(`Deleted "${pl.name}"`);
    });

    view.querySelectorAll("[data-pl-play]").forEach((btn) => {
      btn.addEventListener("click", () => playCollection(pl, Number(btn.dataset.plPlay), false));
    });
    view.querySelectorAll("[data-pl-up]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.plUp);
        if (moveTrackInPlaylist(pl.id, i, i - 1)) renderPlaylistView(pl.id);
      });
    });
    view.querySelectorAll("[data-pl-down]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.plDown);
        if (moveTrackInPlaylist(pl.id, i, i + 1)) renderPlaylistView(pl.id);
      });
    });
    view.querySelectorAll("[data-pl-del]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (removeTrackFromPlaylist(pl.id, btn.dataset.plDel)) {
          renderPlaylistView(pl.id);
          showToast("Track removed");
        }
      });
    });
  }

  function openPlaylistView(id) {
    const view = ensurePlaylistView();
    isPlaylistOpen = true;
    renderPlaylistView(id);
    view.classList.remove("hidden");
    view.classList.add("flex");
    view.scrollTop = 0;
    requestAnimationFrame(() => view.classList.add("is-open"));
  }

  function closePlaylistView(instant = false) {
    if (!playlistView || !isPlaylistOpen) return;
    isPlaylistOpen = false;
    playlistView.classList.remove("is-open");
    if (instant) {
      playlistView.classList.add("hidden");
      playlistView.classList.remove("flex");
      return;
    }
    setTimeout(() => {
      if (!isPlaylistOpen && playlistView) {
        playlistView.classList.add("hidden");
        playlistView.classList.remove("flex");
      }
    }, 340);
  }

  // ---------- Unified Modal Shell ----------
  let modalEl = null;
  function ensureModal() {
    if (modalEl) return modalEl;
    modalEl = document.createElement("div");
    modalEl.id = "amEngineModal";
    modalEl.className = "fixed inset-0 z-[105] bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4";
    modalEl.addEventListener("click", (e) => {
      if (e.target === modalEl) closeModal();
    });
    document.body.appendChild(modalEl);
    return modalEl;
  }

  function openModal(html) {
    const el = ensureModal();
    el.innerHTML = `<div class="am-modal-sheet w-full sm:max-w-md bg-white text-black rounded-t-3xl sm:rounded-3xl p-5 max-h-[82vh] flex flex-col shadow-2xl">${html}</div>`;
    el.style.display = "flex";
    requestAnimationFrame(() => el.classList.add("is-open"));
    return el;
  }

  function closeModal() {
    if (!modalEl) return;
    modalEl.classList.remove("is-open");
    setTimeout(() => {
      if (modalEl && !modalEl.classList.contains("is-open")) modalEl.style.display = "none";
    }, 240);
  }

  function openCreatePlaylistModal() {
    const el = openModal(`
      <div class="flex items-center justify-between mb-4">
        <h3 class="text-lg font-bold">New Playlist</h3>
        <button id="amMClose" type="button" class="w-8 h-8 rounded-full bg-zinc-100 flex items-center justify-center"><i class="ri-close-line"></i></button>
      </div>
      <div class="space-y-3">
        <input id="amNewPlName" type="text" maxlength="32" placeholder="Playlist name (e.g. Late Drive)" class="w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 text-sm outline-none focus:ring-2 focus:ring-[#fa2d48]/40" />
        <input id="amNewPlDesc" type="text" maxlength="80" placeholder="Description (optional)" class="w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 text-sm outline-none focus:ring-2 focus:ring-[#fa2d48]/40" />
        <button id="amNewPlCreate" type="button" class="w-full h-11 rounded-xl bg-[#fa2d48] text-white font-semibold text-sm active:scale-[0.98] transition">Create Playlist</button>
      </div>
    `);
    el.querySelector("#amMClose").onclick = closeModal;
    el.querySelector("#amNewPlName").focus();
    el.querySelector("#amNewPlCreate").onclick = () => {
      const name = el.querySelector("#amNewPlName").value.trim();
      const desc = el.querySelector("#amNewPlDesc").value.trim();
      if (!name) return showToast("Playlist naam likhein");
      const pl = createPlaylist(name, desc);
      closeModal();
      if (isLibraryOpen) renderLibraryView();
      if (pl) {
        showToast(`Created "${pl.name}"`);
        openPlaylistView(pl.id);
      }
    };
  }

  function openSmartPlaylistModal() {
    const el = openModal(`
      <div class="flex items-center justify-between mb-4">
        <h3 class="text-lg font-bold flex items-center gap-1.5"><i class="ri-flashlight-fill text-[#fa2d48]"></i>New Smart Playlist</h3>
        <button id="amMClose" type="button" class="w-8 h-8 rounded-full bg-zinc-100 flex items-center justify-center"><i class="ri-close-line"></i></button>
      </div>
      <div class="space-y-3 text-sm">
        <input id="amSpName" type="text" maxlength="32" placeholder="Name (e.g. Top Punjabi 2024+)" class="w-full px-3.5 py-2.5 rounded-xl bg-zinc-100 outline-none focus:ring-2 focus:ring-[#fa2d48]/40" />
        <div class="grid grid-cols-2 gap-2.5">
          <label class="block">
            <span class="text-[11px] font-semibold text-black/55 block mb-1">Language</span>
            <select id="amSpLang" class="w-full px-3 py-2 rounded-xl bg-zinc-100 outline-none">
              <option value="any">Any</option>
              <option value="punjabi">Punjabi</option>
              <option value="hindi">Hindi</option>
              <option value="haryanvi">Haryanvi</option>
              <option value="english">English</option>
            </select>
          </label>
          <label class="block">
            <span class="text-[11px] font-semibold text-black/55 block mb-1">Min Plays</span>
            <input id="amSpPlays" type="number" min="0" max="50" value="1" class="w-full px-3 py-2 rounded-xl bg-zinc-100 outline-none" />
          </label>
        </div>
        <label class="block">
          <span class="text-[11px] font-semibold text-black/55 block mb-1">Min Release Year (optional)</span>
          <input id="amSpYear" type="number" min="1980" max="2030" placeholder="e.g. 2023" class="w-full px-3 py-2 rounded-xl bg-zinc-100 outline-none" />
        </label>
        <div class="flex items-center gap-4 pt-1">
          <label class="flex items-center gap-2 text-xs font-medium"><input id="amSpFav" type="checkbox" class="accent-[#fa2d48]" /> Favourites only</label>
          <label class="flex items-center gap-2 text-xs font-medium"><input id="amSpNoSkip" type="checkbox" class="accent-[#fa2d48]" checked /> Exclude skipped</label>
        </div>
        <button id="amSpCreate" type="button" class="w-full h-11 rounded-xl bg-[#fa2d48] text-white font-semibold mt-1 active:scale-[0.98] transition">Create Smart Playlist</button>
      </div>
    `);
    el.querySelector("#amMClose").onclick = closeModal;
    el.querySelector("#amSpCreate").onclick = () => {
      const name = el.querySelector("#amSpName").value.trim();
      if (!name) return showToast("Smart playlist naam likhein");
      const rules = {
        language: el.querySelector("#amSpLang").value,
        minPlays: Number(el.querySelector("#amSpPlays").value) || 0,
        minYear: Number(el.querySelector("#amSpYear").value) || 0,
        favOnly: el.querySelector("#amSpFav").checked,
        excludeSkipped: el.querySelector("#amSpNoSkip").checked,
      };
      const pl = createPlaylist(name, "", rules);
      closeModal();
      if (isLibraryOpen) renderLibraryView();
      if (pl) {
        showToast(`Created Smart Playlist "${pl.name}"`);
        openPlaylistView(pl.id);
      }
    };
  }

  function openAddToPlaylistModal(track) {
    if (!track || !track.title) return;
    if (isLocalBlobTrack(track)) {
      return showToast("Local temporary files playlist mein persist nahi hote");
    }
    const key = safeKey(track);
    const custom = getCustomPlaylists();

    const el = openModal(`
      <div class="flex items-center justify-between mb-3">
        <div class="min-w-0">
          <h3 class="text-base font-bold">Add to Playlist</h3>
          <p class="text-xs text-black/55 truncate">${esc(track.title)} — ${esc(track.artist || "")}</p>
        </div>
        <button id="amMClose" type="button" class="w-8 h-8 rounded-full bg-zinc-100 flex items-center justify-center shrink-0"><i class="ri-close-line"></i></button>
      </div>

      <div class="flex gap-2 mb-3">
        <input id="amQuickPlInput" type="text" maxlength="32" placeholder="New playlist name..." class="flex-1 px-3 py-2 rounded-xl bg-zinc-100 text-sm outline-none" />
        <button id="amQuickPlAdd" type="button" class="px-4 rounded-xl bg-[#fa2d48] text-white text-xs font-semibold">Create</button>
      </div>

      <div id="amPlPickList" class="overflow-y-auto flex-1 divide-y divide-black/[0.06]">
        ${
          custom.length === 0
            ? `<p class="text-xs text-black/45 text-center py-6">Upar naam likh kar nai playlist banayein</p>`
            : custom
                .map((pl) => {
                  const has = pl.tracks.some((t) => safeKey(t) === key);
                  return `
                    <button type="button" data-pick-pl="${esc(pl.id)}" class="w-full flex items-center gap-3 py-2.5 text-left">
                      ${renderPlaylistCoverHtml(pl, "w-11 h-11", "rounded-lg")}
                      <div class="min-w-0 flex-1">
                        <p class="text-sm font-semibold truncate">${esc(pl.name)}</p>
                        <p class="text-[11.5px] text-black/55">${pl.tracks.length} songs</p>
                      </div>
                      <i class="${has ? "ri-checkbox-circle-fill text-[#fa2d48]" : "ri-add-circle-line text-black/35"} text-2xl shrink-0"></i>
                    </button>
                  `;
                })
                .join("")
        }
      </div>
    `);

    el.querySelector("#amMClose").onclick = closeModal;
    el.querySelector("#amQuickPlAdd").onclick = () => {
      const val = el.querySelector("#amQuickPlInput").value.trim();
      if (!val) return;
      const pl = createPlaylist(val);
      if (pl && addTrackToPlaylist(pl.id, track)) {
        showToast(`Added to "${pl.name}"`);
        closeModal();
        if (isLibraryOpen) renderLibraryView();
      }
    };
    el.querySelectorAll("[data-pick-pl]").forEach((btn) => {
      btn.onclick = () => {
        const plId = btn.dataset.pickPl;
        const pl = findPlaylistById(plId);
        if (!pl) return;
        const has = pl.tracks.some((t) => safeKey(t) === key);
        if (has) {
          removeTrackFromPlaylist(plId, key);
          showToast(`Removed from "${pl.name}"`);
        } else {
          addTrackToPlaylist(plId, track);
          showToast(`Added to "${pl.name}"`);
        }
        if (isLibraryOpen) renderLibraryView();
        if (isPlaylistOpen && currentPlaylistId === plId) renderPlaylistView(plId);
        openAddToPlaylistModal(track);
      };
    });
  }

  function openAddSongsSearchModal(plId) {
    const el = openModal(`
      <div class="flex items-center justify-between mb-3">
        <h3 class="text-base font-bold">Add Songs</h3>
        <button id="amMClose" type="button" class="w-8 h-8 rounded-full bg-zinc-100 flex items-center justify-center"><i class="ri-close-line"></i></button>
      </div>
      <div class="relative mb-3">
        <i class="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-black/40 text-sm"></i>
        <input id="amAddSongQ" type="text" placeholder="Search JioSaavn song or artist..." class="w-full pl-9 pr-3 py-2 rounded-xl bg-zinc-100 text-sm outline-none" />
      </div>
      <div id="amAddSongRes" class="overflow-y-auto flex-1 space-y-1">
        <p class="text-xs text-black/45 text-center py-6">Search karke seedha + dabakar add karein</p>
      </div>
    `);
    el.querySelector("#amMClose").onclick = closeModal;
    const input = el.querySelector("#amAddSongQ");
    const resBox = el.querySelector("#amAddSongRes");
    input.focus();

    let timer = null;
    input.addEventListener("input", () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2) return;
      resBox.innerHTML = `<p class="text-xs text-black/45 text-center py-5 animate-pulse">Searching "${esc(q)}"...</p>`;
      timer = setTimeout(async () => {
        const list = await fetchJioSaavnSongs(q, 1);
        const pl = findPlaylistById(plId);
        if (!pl) return;
        if (!list.length) {
          resBox.innerHTML = `<p class="text-xs text-black/45 text-center py-5">Koi song nahi mila</p>`;
          return;
        }
        resBox.innerHTML = list
          .slice(0, 12)
          .map((t, i) => {
            const added = pl.tracks.some((x) => safeKey(x) === safeKey(t));
            return `
              <div class="flex items-center gap-2.5 p-1.5 rounded-xl hover:bg-zinc-50">
                <img src="${escapeAttrUrl(t.cover)}" alt="" class="w-10 h-10 rounded-lg object-cover shrink-0 bg-zinc-100" />
                <div class="min-w-0 flex-1">
                  <p class="text-xs font-semibold truncate">${esc(t.title)}</p>
                  <p class="text-[11px] text-black/55 truncate">${esc(t.artist)}</p>
                </div>
                <button type="button" data-add-res="${i}" class="px-2.5 py-1 rounded-full text-[11px] font-semibold ${added ? "bg-zinc-200 text-black/55" : "bg-[#fa2d48] text-white"} shrink-0">
                  ${added ? "Added" : "+ Add"}
                </button>
              </div>
            `;
          })
          .join("");
        resBox.querySelectorAll("[data-add-res]").forEach((btn) => {
          btn.onclick = () => {
            const chosen = list[Number(btn.dataset.addRes)];
            if (addTrackToPlaylist(plId, chosen)) {
              btn.textContent = "Added";
              btn.className = "px-2.5 py-1 rounded-full text-[11px] font-semibold bg-zinc-200 text-black/55 shrink-0";
              renderPlaylistView(plId);
              showToast(`Added "${chosen.title}"`);
            }
          };
        });
      }, 380);
    });
  }

  // ---------- 3-Dot Context Menu Actions ----------
  let suggestLessBtn = null;
  function syncSuggestLessMenuUI() {
    if (!suggestLessBtn || !songs[currentIdx]) return;
    const dis = isDisliked(songs[currentIdx]);
    suggestLessBtn.innerHTML = `<i class="${dis ? "ri-thumb-down-fill text-rose-400" : "ri-thumb-down-line text-white/70"} text-sm"></i><span>${dis ? "Undo Suggest Less" : "Suggest Less"}</span>`;
  }

  if (typeof contextMenu !== "undefined" && contextMenu) {
    if (!document.getElementById("ctxAddToPlModalBtn")) {
      const addBtn = document.createElement("button");
      addBtn.id = "ctxAddToPlModalBtn";
      addBtn.type = "button";
      addBtn.className = "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-white/85 hover:text-white hover:bg-white/10 transition text-left";
      addBtn.innerHTML = `<i class="ri-play-list-add-line text-sm text-rose-400"></i><span>Add to Playlist</span>`;
      addBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        contextMenu.classList.add("hidden");
        openAddToPlaylistModal(songs[currentIdx]);
      });
      contextMenu.appendChild(addBtn);
    }

    if (!document.getElementById("ctxSuggestLessBtn")) {
      suggestLessBtn = document.createElement("button");
      suggestLessBtn.id = "ctxSuggestLessBtn";
      suggestLessBtn.type = "button";
      suggestLessBtn.className = "w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-white/85 hover:text-white hover:bg-white/10 transition text-left";
      suggestLessBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        contextMenu.classList.add("hidden");
        const cur = songs[currentIdx];
        if (!cur) return;
        const already = isDisliked(cur);
        recordSignal(cur, already ? "undislike" : "dislike", 0);
        syncSuggestLessMenuUI();
        if (!already) {
          showToast("Got it — aise tracks kam suggest honge");
          if (typeof playNextSong === "function") playNextSong(false);
        } else {
          showToast("Removed from Suggest Less");
        }
      });
      contextMenu.appendChild(suggestLessBtn);
      syncSuggestLessMenuUI();
    }
  }

  // Expose Public API
  window.amEngine = {
    onTrackStart,
    onFavoriteChange: (song, isFav) => recordSignal(song, isFav ? "fav" : "unfav", 0),
    isDisliked,
    scoreTrack,
    pickDiverse,
    getTopArtists,
    getTopLanguages,
    getTimeBucketConfig,
    getSmartPlaylists,
    getCustomPlaylists,
    buildMixTracks,
    playTopPickMix,
    playCollection,
    getActiveCollectionIndices,
    openLibraryView,
    closeLibraryView,
    openPlaylistView,
    closePlaylistView,
    openAddToPlaylistModal,
    getBackInRotationTracks: () => evaluateSmartPlaylist({ id: "smart_heavy" }).slice(0, 12),
    getHomeTopPicks: () => {
      const tod = getTimeBucketConfig();
      const topA = getTopArtists(3).map((a) => a.replace(/\b\w/g, (c) => c.toUpperCase()));
      return [
        {
          mixType: "heavy",
          title: "Heavy Rotation",
          kicker: "Made for You",
          desc: "Aapke most played tracks + similar favourites",
          bg: "linear-gradient(150deg, #f59e0b 0%, #ea580c 55%, #9a3412 100%)",
          bigCenter: true,
        },
        {
          mixType: "new_music",
          title: "New Music Mix",
          kicker: "Made for You",
          desc: `Fresh releases from ${topA.slice(0, 2).join(", ")} & more`,
          bg: "linear-gradient(150deg, #e11d48 0%, #be123c 55%, #4c0519 100%)",
          bigCenter: false,
        },
        {
          mixType: "chill",
          title: "Chill Mix",
          kicker: "Made for You",
          desc: "Soft Lo-Fi, acoustic & mellow evening picks",
          bg: "linear-gradient(150deg, #0077b6 0%, #00b4d8 48%, #2ec4b6 100%)",
          bigCenter: true,
        },
        {
          mixType: "time_of_day",
          title: tod.title,
          kicker: tod.kicker,
          desc: tod.desc,
          bg: tod.bg,
          rings: true,
        },
        {
          mixType: "discovery",
          title: "Discovery Station",
          kicker: "Unheard Picks",
          desc: "Naye artists & tracks based on your taste",
          bg: "linear-gradient(150deg, #4f46e5 0%, #7c3aed 55%, #1e1b4b 100%)",
          chevron: true,
        },
        {
          mixType: "get_up",
          title: "Get Up Mix",
          kicker: "High Energy",
          desc: "Workout & party tracks tuned to your history",
          bg: "linear-gradient(150deg, #10b981 0%, #059669 55%, #064e3b 100%)",
          bigCenter: true,
        },
      ];
    },
  };
})();
