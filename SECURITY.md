# Security Policy

## Local-first data model

Cera stores all memory tablets, archives, activity logs, and optional embedding caches locally on your machine (`~/.cera` and `~/.cache/cera/minilm`).

- Keyword search, MCP tool calls, and the local console (`127.0.0.1`) make **no outbound network calls**.
- Only the optional one-time MiniLM installer (`scripts/install-embeddings.py`) downloads pinned, SHA-256-verified model files from Hugging Face.
- Active tablets and new archive rows carry SHA-256 integrity checksums to surface unexpected tampering.
- Treat `~/.cera` and `minilm-v1.sqlite` as private local files.

## Reporting a vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Instead, use GitHub's **Private Vulnerability Reporting** under the **Security** tab of this repository (`https://github.com/lingobuilds/cera/security/advisories/new`) with:

- A clear description of the issue and potential impact
- Reproduction steps or a minimal proof of concept
- Your OS, Node.js version, and Cera version
