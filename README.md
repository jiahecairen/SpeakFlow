# SpeakFlow (Azure Speech)

## Curated vocabulary practice

Starting a round opens a focused practice view with the setup, statistics, site navigation and backups hidden. The top-left back button restores the vocabulary setup and stops playback or recording. Confirmed learning progress stays saved; unfinished choices are not submitted. Finishing a round returns to setup automatically.

`vocab.html` adds an independent memory-card mode with 52 selected words and technical phrases covering Java, development and lab vocabulary. Basic function words are excluded; meaningful technical terms and useful expressions are included. The curated `vocabulary.txt` uses `[CARD]` blocks with `[TERM]`, `[IPA]`, `[POS]`, `[ZH]`, `[EXAMPLE_EN]`, `[EXAMPLE_ZH]` and `[CATEGORY]` fields. Examples are selected or lightly adapted from the lecture for learning, not presented as verbatim quotations. All 52 bundled cards include broad American IPA, displayed immediately beneath the term before revealing definitions. IPA is stored in the TXT so it does not depend on a live dictionary request; it stays labeled American when a different demonstration voice is selected.

Click the concealed definition area to reveal the meaning and example. Parts of speech appear under the term in English/Chinese. The three remembered/uncertain/forgotten options appear only after revealing the answer and contain no review-date subtitles. Space or Q/W/E first reveals and replays the word; Q/W/E also preselects a rating. A later Space or repeated selection of the same rating confirms and advances. Choosing a different rating changes the selection without saving. Space with no selection asks for a rating. Again cards return within the current session and remain due shortly; uncertain cards are due the following day. Remembered cards receive gradually longer review intervals. Use new-only, due-only or free practice, category filters and 10/20/all-card rounds. Space reveals; Q means remembered, W uncertain, E forgotten, and P pronounces the term. Buttons appear in that same left-to-right order, with shortcut hints only in small grey text at the page edge.

Learning history, due dates and cached deck text stay in browser localStorage and are never sent to GitHub. Export/import JSON backups to transfer progress between devices or between localhost and the hosted site. Deleting browser data removes local progress. Word audio uses Azure when configured in the listening settings, or the device voice otherwise. Hosting still requires a network connection to load the page initially; this is not an installed offline app.

New cards pronounce automatically; the saved checkbox can turn this off. Optional word pronunciation assessment reuses the speaking microphone and Azure scoring pipeline, with manual submission and actual phoneme feedback. R starts/submits recording, Enter submits, Esc cancels; memory grading and demonstration audio are disabled while scoring. Azure credentials come from saved listening/speaking settings. Scores do not change memory ratings.

## Bilingual tagged TXT and display modes

Import regular English TXT or tagged bilingual TXT. Each audio paragraph is represented as:

```text
[EN]
Today we are looking at exceptions.
[/EN]
[ZH]
今天我们来学习异常。
[/ZH]
```

Repeat these pairs for the full article. Tags occupy their own lines. The parser rejects unmatched or nested tags. The library stores and exports the full tagged file; listening and reading extract only EN content for Azure requests. Chinese is never passed to synthesis or pronunciation assessment. The bundled article `Java OOP · Exceptions · 中英双语版` contains 41 aligned paragraph pairs.

Listening supports English only, directly visible bilingual text, and blurred Chinese revealed by clicking each translation. Clicking a translation does not play audio. The display preference and selected article persist in this browser; changing the display mode does not interrupt playback.

## Listening timer, directory queues and repeat

On the listening page, “定时停止” supports 5/15/30/60 minute presets and custom 1–720 minute deadlines. The countdown continues while playback is paused and survives refresh. Expiry stops active audio and invalidates pending synthesis callbacks. It takes priority over repeat modes. Suspended devices can delay browser execution; the wall-clock deadline is rechecked on visibility and page restoration.

Choose single article, repeat article, play list once, or repeat list. “播放目录” uses existing category paths: `Java` includes `Java/Week1` and `Java/Week2`. “目录与播放列表” shows the queue, lets you move articles up/down and play a selected article or start at the first one. Articles reached automatically begin at paragraph one, rather than a previously saved paragraph. The mode, directory and queue order are saved in this browser. The timer and queue only affect listening, not the independent reading page.

## End recording and submit immediately

During reading, click “结束并评分”, press Enter, or press R again to close audio input and ask Azure for the final assessment. Escape cancels instead. Recognizing the final words with sufficient sentence coverage also closes input automatically after a brief 200 ms tail buffer. This avoids clipping the last sound while removing the silence wait. The microphone stops before the network result arrives; evaluation still needs Azure response time.

Audio is captured as mono PCM, resampled to 16 kHz, and pushed into the Speech SDK. End-of-input closes the push stream while preserving the recognizer until its final callback. Recording shows recognized-word progress; microphone startup and evaluation show indeterminate progress rather than a fabricated percentage. A 28-second recording limit and 20-second result timeout keep the interface bounded.

## Reading shortcuts, phonemes and dictionary

On the reading page: Space plays/pauses the example; Left/Up and Right/Down select the previous/next sentence without autoplay; R starts/cancels microphone assessment; Escape stops. Shortcuts do not intercept typing, composition or modal dialogs. During recording only R/Escape are enabled.

Assessment requests IPA phoneme details, displays individual phoneme accuracy on a 0–100 scale and averages the observed vowels in the sentence. These percentages are accuracy scores rather than statistical probabilities. Missing phoneme results are explicitly reported rather than inferred from word scores.

Click a sentence word to hear it and view English/Chinese meanings. Programming terms have built-in definitions. Other lookups send only the clicked word to Free Dictionary API and MyMemory; Chinese results are machine translation. Azure is used for word pronunciation when configured; otherwise the device's English voice is used. Services may be unavailable or rate-limited.

## Separate listening and reading pages

- `index.html`: full-text listening, word seeking and desktop playback shortcuts.
- `read.html`: an independent speaking-practice controller and audio player. It loads neither the listening controller nor its playback module. It synthesizes exactly the selected sentence, so there is no timed paragraph truncation and no next-sentence audio leakage. It never advances automatically after an example finishes.
- Both pages share browser settings and the reading library, but maintain independent practice positions.
- Line-aware segmentation preserves title/Topic boundaries; the reading page excludes those metadata lines from its sentence list. Azure word timing drives example highlighting; HTTPS fallback highlights the whole sentence and explicitly reports that word timing is unavailable. Live recognition highlighting is approximate; final assessment marks weak words.

These page-specific instructions supersede the earlier combined-player instructions below.

## Desktop practice controls

Space toggles playback, Up/Down play the previous/next paragraph, and Left/Right move between sentences (crossing paragraph boundaries). Shortcuts do not intercept text inputs, open dialogs, or microphone recording. Settings are available through the gear button; the article button opens the text library.

The reading feedback area offers a sentence selector, example listening and Azure microphone assessment. Read the selected sentence, then pause for automatic scoring. Cancel recording with the same button. Recognition times out after 30 seconds; each assessment uses US English and returns overall, accuracy, fluency, completeness, and per-word feedback. Hover a word result for phoneme scores when available. Prosody is not enabled. Microphone and paid-service results require the user's Azure connection and permission; local UI checks cannot validate real pronunciation quality.

## Click a word to listen

Click any word (or focus it and press Enter/Space) to start playback there. The first request synthesizes the full paragraph and obtains Azure word timestamps; subsequent clicks seek the cached audio. Up to twelve paragraph recordings are cached in memory. Changing voice, speed, or region generates separate audio. Cache is cleared on page reload; neither audio nor credentials are published to GitHub. Timing is available for words returned by Azure; if a word has no timing, choose a neighbouring word.

## Text library and online access

Import TXT files to save them in this device's browser storage. Rename materials, assign categories, filter the library, and download UTF-8 TXT backups. Browser storage is device-specific and can be cleared by browser settings.

The public library is listed in `library.json`, with files in `texts/`. GitHub Pages publishes the app and these materials after each push to main. Use “发布这篇到 GitHub” to publish a selected document from the app. Supply a fine-grained GitHub token with Contents read/write permission to this repository; the token is kept in the current page only and never saved. Uploaded documents in a public repository are public.

Azure settings remain in browser localStorage and are never included in the repository or published text catalog. Configure the Azure connection separately on mobile. Microphone recording needs HTTPS (GitHub Pages) or localhost. Phone layouts support touch controls and single-column settings.

Updated usage: see 使用说明.md. Azure key, region, voice and speed can now be saved in the Settings panel to browser localStorage. The key is stored locally in plain text until cleared. Pronunciation assessment now uses the first sentence of the selected paragraph; the optional prosody add-on is disabled. Start with start.command on macOS, using the fixed address http://localhost:8765 . These notes supersede the older instructions below.

This is a local, browser-based player for the accompanying `lecture.txt` file. It reads text with Azure Speech, highlights the current word, lets you choose an English accent, changes speed, and resumes from a chosen paragraph. It also scores your reading of the current paragraph.

## Use it

1. Create an Azure AI Speech resource and copy its **key** and **region**.
2. In this folder, start a local web server, then open its local address in a browser. For example:

   ```sh
   python3 -m http.server 8000
   ```

3. Open `http://localhost:8000` in a browser.
4. Paste the Speech key and region, select an accent and speed, then choose **Play**.

The key is kept only in the current browser tab; it is not stored in the text file or source code. To practise another text, use **Choose a TXT file**.

## Pronunciation assessment

Select a short paragraph, then choose **Record & score** and allow your browser to use the microphone. Read the paragraph and pause when finished; Azure returns the result automatically. The player shows overall pronunciation, accuracy, fluency, completeness, and prosody scores on a 0–100 scale. Words marked pink are the ones Azure assessed as needing practice.

The assessment is intentionally paragraph-by-paragraph. This keeps each recording short and makes the feedback actionable. Azure evaluates the microphone audio for this feature; no recording is saved by the player.

## Notes

- The player needs an internet connection to load Azure Speech and the Azure Speech browser library.
- The default voice list includes US, British, and Australian English. You can replace or extend the options in `index.html` with voices enabled for your Azure resource.
- The app is designed to be run via a local server rather than double-clicking `index.html`, so the starter transcript can load reliably.
