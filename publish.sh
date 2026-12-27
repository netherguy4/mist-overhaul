#!/bin/bash
# Собрать, проверить, закоммитить, запушить. Архивы в магазины загружаются вручную.
set -e
cd "$(dirname "$0")"

.venv/bin/python build.py
node --test test/*.cjs
git add -A
git diff --cached --quiet && { echo "нечего публиковать"; exit 0; }
git commit -q -m "${1:-обновление расширения}"
git push
echo "архивы для магазинов: $PWD/dist"
