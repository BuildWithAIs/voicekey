# audio/

Main-process audio pipeline for mutually exclusive classic and streaming local transcription.

## Files

- `index.ts` - Re-exports the audio module surface.
- `session-manager.ts` - Owns the active recording session, selects classic or streaming mode from configuration, checks both models before capture, prevents overlapping recording/processing sessions, forwards live partial text to the HUD, and owns capture acknowledgement, cancellation, a main-process five-minute recording limit, and final-marker/processing watchdogs. Logs session IDs, modes, stop sources and durations without audio or transcript contents.
- `processor.ts` - Classic mode converts one complete recording to 16k mono WAV for the configured offline model (`Qwen3-ASR-0.6B` or legacy `SenseVoiceSmall`); streaming mode forwards PCM to X-ASR Zipformer2 Transducer for live draft text and automatically runs a Qwen3-ASR second pass on captured PCM when `Qwen3-ASR-0.6B` is installed. Both paths share one finalizer, which calls the cloud editor once when either dictation refinement or translation is enabled, then writes history, briefly hides the HUD so Wayland returns keyboard focus to the destination, injects text, and briefly previews the inserted text in the click-through success HUD. A history write failure is reported without preventing text injection.
- `processor.test.ts` - Covers empty speech, cancellation and failures during editing, translation, history writes and injection. Failed translation leaves the target untouched and saves the original when possible. Failed cleanup inserts the original with an explicit warning.
- `converter.ts` - Runs the bundled FFmpeg via `execFile` without a shell and converts captured audio to 16k mono WAV, with abort/timeout support and optional peak-limited gain. Conversion failures use the session error handler and its HUD timer.

## Current Flow

1. The main process starts a session and sends `sessionId`, microphone selection, gain mode, and ASR mode to the hidden recorder.
2. Capture starts on the hotkey press edge. Classic mode keeps one MediaRecorder running; streaming mode sends roughly 100 ms Float32 PCM frames from an AudioWorklet. A quick release waits for capture setup, and normal release retains 250 ms of real microphone tail audio before stopping/flushing. Cancellation bypasses this tail.
3. Classic finalization accepts one final file (index zero). Streaming finalization flushes PCM, appends tail silence at the captured stream's original sample rate, and finishes the active X-ASR online recognizer; punctuation and English casing come directly from X-ASR, and it never calls SenseVoice.
4. The loading hint clears when the streaming model is ready. Live partials update the HUD while recording. The punctuated final replaces the HUD transcript before optional refinement, and no partial is sent to the refinement API.
5. Non-empty final text is sent to the cloud editor once when refinement or dictation translation is enabled, regardless of transcript length, then recorded and injected. Translation first cleans the transcript, even when standalone refinement is off.
6. Any failure or cancellation stops capture, aborts conversion, terminates the matching worker, and discards late results. The next session waits for teardown. A mode changed during capture releases the previous model after completion.

- `session-manager.test.ts` covers processing ownership, missing models, microphone failure cleanup, capture/processing deadlines, mode changes and cancellation barriers.

- `converter.test.ts` runs FFmpeg against synthetic PCM to verify peak protection and cancellation before process startup.
