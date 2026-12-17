#!/usr/bin/env bash
# Install the local LLM for the AI features (Assistant + Insights) on the hub.
#
#   scripts/install-local-llm.sh              # Ollama + qwen3:1.7b
#   scripts/install-local-llm.sh qwen3:4b     # ...or another Ollama model
#
# Installs Ollama if it isn't there (Linux: the official installer, which also
# sets it up as a service; macOS: Homebrew), makes sure it is running, then
# downloads the model (about 1.4 GB for qwen3:1.7b). Afterwards pick
# "Local model" in Settings > AI features. Ollama listens on 127.0.0.1:11434,
# so only the hub itself can reach it.
set -euo pipefail

MODEL="${1:-qwen3:1.7b}"
URL="${OLLAMA_HOST_URL:-http://127.0.0.1:11434}"

if ! command -v ollama >/dev/null 2>&1; then
  echo "› Installing Ollama…"
  case "$(uname -s)" in
    Linux) curl -fsSL https://ollama.com/install.sh | sh ;;
    Darwin)
      if command -v brew >/dev/null 2>&1; then
        brew install ollama
      else
        echo "Install Ollama from https://ollama.com/download (or install Homebrew), then run this again." >&2
        exit 1
      fi
      ;;
    *) echo "Unsupported system: $(uname -s). Install Ollama from https://ollama.com/download." >&2; exit 1 ;;
  esac
fi

if ! curl -fsS "$URL/api/tags" >/dev/null 2>&1; then
  echo "› Starting Ollama…"
  if command -v systemctl >/dev/null 2>&1 && systemctl list-unit-files ollama.service >/dev/null 2>&1; then
    sudo systemctl enable --now ollama
  elif [[ "$(uname -s)" == "Darwin" ]] && command -v brew >/dev/null 2>&1; then
    brew services start ollama
  else
    nohup ollama serve >/tmp/ollama.log 2>&1 &
  fi
  for _ in $(seq 1 30); do
    curl -fsS "$URL/api/tags" >/dev/null 2>&1 && break
    sleep 1
  done
  curl -fsS "$URL/api/tags" >/dev/null 2>&1 || { echo "Ollama didn't start. See: ollama serve" >&2; exit 1; }
fi

echo "› Downloading $MODEL…"
ollama pull "$MODEL"

echo "› Checking it answers…"
ollama run "$MODEL" "Reply with just: ready" --think=false 2>/dev/null | head -n 3 || ollama run "$MODEL" "Reply with just: ready" | head -n 3

echo "✓ $MODEL is installed. In the app: Settings > AI features > Local model."
