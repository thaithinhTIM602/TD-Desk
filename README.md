# TD Desk

A fully offline, local-first AI study desk for Apple silicon Macs. No cloud, no API keys, no subscription: the language model, embeddings, speech transcription, and document retrieval all run on the machine.

Built by Thai Thinh (Tim) Dang, an NYU economics undergraduate, as a personal study system for economics, politics, and business coursework. Developed with AI assistance (Astra Max 6.2) and iterated daily through real coursework use.

## What it does

- **Chat over your own course PDFs** with numbered citations to the passages used, using local retrieval (RAG)
- **Quiz generation** with answer keys and spaced review
- **Writing editor** with revision tools that preserve the author's argument and voice
- **Math checking and interactive graphing** for economics coursework
- **Lecture transcription** on device (whisper.cpp)
- **Offline reference shelf**: 219 readings and 156 explanations, plus World Bank World Development Indicators comparisons
- **Economics and news feeds** (28 sources) refreshed on Wi-Fi and cached for offline reading
- Three modes (Sun / Earth / Moon) that change depth and tone of responses

## Stack

- **Engine**: Go (single local server, `engine/`)
- **UI**: vanilla HTML/CSS/JS (`ui/`), no build step
- **Inference**: llama.cpp running Qwen3.5-9B (Q4_K_M GGUF) with a multimodal projector
- **Embeddings**: multilingual-e5-small (GGUF) for retrieval over imported PDFs
- **Speech**: whisper.cpp; **OCR**: Tesseract; **documents**: PDF.js, SheetJS
- **Setup and tests**: zsh, Python, and Node test scripts (`setup/`)

## Running it

1. Download a GGUF model build (the `Download *.command` scripts fetch the open-weight models used, e.g. Qwen from Hugging Face).
2. Double-click `Open TD Desk.command`.
3. See `START-HERE.txt` and `FEATURES.txt` for the full guide.

Model weights and third-party binaries (llama.cpp, FFmpeg, whisper.cpp) are **not** included in this repository; the download scripts fetch them from their original sources. Third-party license notices are kept in `licenses/`.

## License

My own code in this repository is released under the MIT License (see `LICENSE`). Third-party components remain under their own licenses, listed in `licenses/`.
