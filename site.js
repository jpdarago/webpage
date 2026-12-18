const clock = document.querySelector("time");
const localTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Argentina/Buenos_Aires",
  timeStyle: "medium",
});
function updateTime() {
  clock.textContent = localTime.format(new Date()) + " " + clock.dataset.zone;
}
updateTime();
setInterval(updateTime, 1000);

const pause = document.querySelector("#pause");
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let playing;
function setMotion(enabled) {
  playing = enabled;
  pause.setAttribute("aria-pressed", String(!enabled));
  if (enabled && !document.querySelector("#music").paused) meter();
  landscape.play(enabled);
  pause.textContent = enabled ? "Ⅱ" : "▶";
  pause.setAttribute("aria-label", enabled ? pause.dataset.pause : pause.dataset.play);
}
setMotion(!motion.matches);
motion.addEventListener("change", () => setMotion(!motion.matches));
pause.onclick = () => setMotion(!playing);

const sceneLabel = document.querySelector("#scene");
const scenes = JSON.parse(sceneLabel.dataset.scenes);
let currentScene = 0;
function selectScene(delta) {
  currentScene = (currentScene + delta + scenes.length) % scenes.length;
  landscape.change(currentScene);
  sceneLabel.textContent = "0" + (currentScene + 1) + " / " + scenes[currentScene];
}
document.querySelector("#prev").onclick = () => selectScene(-1);
document.querySelector("#next").onclick = () => selectScene(1);

const music = document.querySelector("#music");
const sound = document.querySelector("#sound");
const track = document.querySelector(".track");
music.volume = 0.42;
let context, analyser;
const levels = new Uint8Array(32);
const bars = sound.querySelectorAll("i");

let meterFrame;
function meter() {
  cancelAnimationFrame(meterFrame);
  if (music.paused || !analyser || !playing) return;
  analyser.getByteFrequencyData(levels);
  bars.forEach((bar, i) => {
    bar.style.height = 3 + levels[i * 2] / 19 + "px";
  });
  meterFrame = requestAnimationFrame(meter);
}

function updateSound() {
  const on = !music.paused;
  for (const button of [sound, track]) button.setAttribute("aria-pressed", String(on));
  sound.lastChild.textContent = on ? sound.dataset.on : sound.dataset.off;
  track.textContent = on ? track.dataset.pause : track.dataset.play;
  if (!on) bars.forEach(bar => bar.style.removeProperty("height"));
}
music.onplay = updateSound;
music.onpause = updateSound;
music.onplaying = meter;

sound.onclick = track.onclick = async () => {
  if (!music.paused) return music.pause();
  try {
    // Local files have opaque origins, so keep direct playback for file previews.
    if (!context && window.AudioContext && location.protocol !== "file:") {
      context = new AudioContext();
      analyser = context.createAnalyser();
      analyser.fftSize = 64;
      context.createMediaElementSource(music).connect(analyser).connect(context.destination);
    }
    context?.resume();
    await music.play();
  } catch (error) {
    if (error.name === "AbortError") return;
    sound.lastChild.textContent = track.textContent = sound.dataset.retry;
    console.warn(error);
  }
};
