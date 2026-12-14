# Cueframe v2 research

The supplied Sightline and Interview Scope screenshots show two complementary views of the same workflow. A timeline helps locate changes across a recording. A close-up replay lets the reviewer inspect the specific moment and compare the measurement with a reference. The latest screenshots show pitch relative to a speaker median, low-level audio intervals, and observations beside the replay.

## Evidence and current tools

- The 2025 ACM Multimedia workshop challenge accelerated work on combining audio and visual signals. Its entries use different training and evaluation sets, including trials, acted clips, and game shows. Performance on those benchmarks leaves open how a model will perform on arbitrary interviews. [2025 challenge submission and data details](https://github.com/RH-Lin/MMPDA) · [Cross-domain benchmark](https://arxiv.org/abs/2405.06995)
- A review by Vrij, Hartwig, and Granhag describes the known nonverbal cues to deceit as faint and unreliable. Cueframe highlights observable changes and gives each cluster a replay and a breakdown of the measurements that triggered it. [Review of nonverbal communication and deception](https://doi.org/10.1146/annurev-psych-010418-103135)
- BORIS supports marking both point events and duration events against video and audio. Cueframe uses this model for timestamped observations and ranges. [BORIS](https://github.com/olivierfriard/BORIS)

## Build options

| Option | What it provides | Trade-off |
| --- | --- | --- |
| MediaPipe in the browser | Facial geometry and blendshapes with the existing 478-point tracker. Deploys as a static site. | One tracked face, sampled frames, and quality that depends on the footage. [MediaPipe](https://github.com/google-ai-edge/mediapipe) |
| OpenFace 3.0 | A research-oriented pipeline for action units, head and face features, and gaze estimates. | Adds a Python inference environment, model setup, and licensing review for the intended use. [OpenFace 3.0](https://github.com/CMU-MultiComp-Lab/OpenFace-3.0) |
| Whisper.cpp or WhisperX | Local transcription and timing. WhisperX also offers alignment and speaker diarization. | Adds model downloads and compute. Diarization has separate model access requirements. [Whisper.cpp](https://github.com/ggml-org/whisper.cpp) · [WhisperX](https://github.com/m-bain/whisperX) |
| Voice activity detection | Speech regions that can distinguish quiet audio from likely speech more directly. | Adds a model and requires evaluation with music, crosstalk, and edited clips. [Silero VAD](https://github.com/snakers4/silero-vad) |

V2 uses MediaPipe and the existing Web Audio pipeline. It adds selectable reference ranges, baseline-relative pitch, close-up replay, configurable cluster sensitivity, and local notes. Caption timing and speaker labels come from the imported VTT or SRT. A mixed-speaker pitch median is a whole-range measurement, so a same-speaker selection gives a more interpretable comparison.
