# VI - Architecture Documentation

## Tech Stack

| Layer | Technology |
|-------|------------|
| Desktop Shell | Tauri (Rust) |
| Frontend | React + Vite |
| Styling | Tailwind CSS |
| Backend | Node.js Sidecar |
| AI Bridge | Ollama (Local LLM) |
| Storage | SQLite + Local Files |

## Folder Structure

```
VI/
├── frontend/          # React + Vite + Tauri
├── backend/           # Node.js sidecar services
├── docs/              # Documentation
└── scripts/           # Build & deployment scripts
```

## Design Principles

1. **Local-First**: All processing happens on device
2. **Zero-Cost Toolchain**: No paid services or subscriptions
3. **Privacy-Focused**: No telemetry, no cloud, no auth
4. **Low Resource Usage**: Tauri for minimal RAM footprint

---

*This document will be expanded with detailed architecture diagrams.*
