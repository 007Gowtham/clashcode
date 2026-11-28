#!/bin/sh
# Builds all ClashCode language runner images.
# Build context is the docker/ folder so every image can COPY cc-judge.sh.
# In docker-compose this runs inside the private judge-dind daemon.
set -e
cd "$(dirname "$0")"

for lang in java python cpp javascript; do
  echo "Building clashcode/$lang:runner ..."
  docker build -t "clashcode/$lang:runner" -f "$lang/Dockerfile" .
done

echo "All ClashCode runner images built successfully!"
