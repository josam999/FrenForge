# FrenForge — learn French from zero to C2, explained in Arabic

A complete French course that runs in your browser: 7 levels, 70 units, recorded audio, and an Arabic explanation for every answer. No server, no account, no API key.

**Live:** https://josam999.github.io/FrenForge/

## What it is

FrenForge teaches French to Arabic speakers from the very first letter to C2. Each unit is built around one real situation — the airport, a restaurant, a hotel, the doctor, renting an apartment, a job interview — and the grammar comes in the order you actually need it. The explanation of *why* an answer is right is in plain Arabic, so you are never left guessing from a score.

It is a static site. There is no backend, no login, and nothing is sent anywhere.

## What is inside

- **7 levels:** Starter (absolute zero), then A1, A2, B1, B2, C1, C2. Ten units per level, 70 units in total.
- **Every unit is one situation**, split into four parts:
  - **Vocabulary:** 8 words or phrases with the Arabic meaning and a French example (560 in total).
  - **Grammar:** one rule per unit, explained in Arabic, with a table of French examples.
  - **Practice:** 6 multiple-choice questions, each with the reason the answer is right (420 in total).
  - **Writing:** a short task with a hint, a model answer and its Arabic translation (280 in total).
- **Placement test:** answers tell you which level to start at instead of making you guess.
- **Listening test:** you hear a recorded French sentence and pick what it means.
- **Review queue:** what you got wrong comes back, and you rate it *again / good / easy*.
- **XP and a daily streak**, so progress is visible.
- **Recorded audio, not the phone's text-to-speech.** The French sentences ship as audio files inside the app, so the sound is the same on every device, works offline, and needs no voice installed and no TTS key.
- **Arabic-first interface (RTL)** with the French text in Latin script.
- **Installable as a PWA** and it works offline: a service worker caches the shell and the level files.
- **Progress stays on your device.**

## How to use it

1. Open <https://josam999.github.io/FrenForge/>.
2. Take the placement test, or start at Starter if you are completely new.
3. Work through a unit in order: situation, then vocabulary, then grammar, then practice, then writing.
4. Come back to the review tab for the questions you got wrong.
5. Add it to your home screen to keep it installed and offline.

## Run it locally

```bash
git clone https://github.com/josam999/FrenForge
cd FrenForge
python3 -m http.server 8000
# open http://localhost:8000
```

A server is needed because the app fetches its level files and registers a service worker.

## Files

| Path | What it is |
| --- | --- |
| `index.html` | the shell: top bar, tabs, and the container the app renders into |
| `js/app.js` | the whole app: routing, the unit flow, practice, writing, review, placement, listening, XP and streak |
| `content/*.json` | the course itself: one file per level, plus `placement.json`, `listening.json` and `levels.json` |
| `audio/` | the recorded French audio, and the index that maps a sentence to its file |
| `css/app.css` | styles |
| `sw.js`, `manifest.webmanifest` | offline caching and install |
| `icons/` | the app icon |

## Limits worth knowing

- **It is a strong foundation, not a full CEFR syllabus.** Each level is ten units, not a textbook, and it does not replace a class with a teacher.
- **No speaking practice.** There is no microphone work and nothing checks your pronunciation.
- **Writing is not graded automatically.** You write, then compare your answer with the model answer.
- **The interface is in Arabic.** That is deliberate; the French text is always in Latin script.
- **Progress lives in `localStorage` on the device.** Clearing site data clears your progress, and it does not sync between devices.
- **Audio covers the sentences that have a recording.** A word without one is shown without a play button.

## Keywords

learn French from zero to C2 · French course for Arabic speakers · French vocabulary with Arabic meaning · French grammar in a deliberate order · CEFR levels A1 A2 B1 B2 C1 C2 · French listening practice · placement test · offline French course · free French course in the browser · cours de français pour arabophones · تعلم الفرنسية من الصفر

## More projects by the same developer

Everything here is free, runs in the browser or on your own machine, and is built by [josam999](https://github.com/josam999).

| Project | What it does | Try it |
| --- | --- | --- |
| **FrameForge** | Type a script, get a finished short video. One Go binary, runs on a phone in Termux. | [repo](https://github.com/josam999/frameforge) |
| **CVForge** | Free ATS-friendly CV builder: 24 templates, ATS score, job-ad keyword match, Word and PDF. | [live](https://josam999.github.io/cvforge/) |
| **FileForge** | Converts files inside the browser: PDF, Word, Excel, images, OCR, PDF tools. Nothing is uploaded. | [live](https://josam999.github.io/fileforge/) |
| **EngForge** | English course from zero to C2 for Arabic speakers, offline in the browser. | [live](https://josam999.github.io/EngForge/) |
| **DownloadForge** | Paste a video link, get the file in any quality or audio only, with the real size of every option. | [live](https://josam999.github.io/DownloadForge/) |
