# VI v1.0 Security Model

VI is a local-first AI desktop application. All prompts, responses, personas, artifacts, and settings are stored locally on the user's device. No accounts, telemetry, or automatic cloud sync are used.

---

## Data Storage

- Chat history stored in local SQLite database
- Settings and personas stored as local JSON files
- Artifacts saved to user-selected folders
- No remote database connections

---

## Network Behavior

- Offline-first by default
- Web search only activates when user enables it
- External APIs require user-provided keys
- No hidden background requests

---

## Execution Safety

- Desktop wrapper uses Tauri for sandboxed runtime
- Backend runs as local Node sidecar process
- No arbitrary system file access outside app directories

---

## Secrets Handling

- API keys stored locally only
- Optional local encryption layer supported
- Keys never transmitted except to chosen API provider

---

## Updates

- App updates replace binaries only
- Local data directories are preserved
- No forced auto-update

---

## Principle

> **User owns their data. Nothing leaves device unless explicitly requested.**
