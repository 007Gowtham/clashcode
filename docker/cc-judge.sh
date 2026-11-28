#!/bin/sh
# ---------------------------------------------------------------------------
# ClashCode sandbox judge script (runs INSIDE the language runner container).
#
# One container per submission: compile once, then run every test case.
# Each case is measured with GNU time from inside the container, so the
# runtime/memory numbers do NOT include Docker container start-up.
#
# Input (prepared by the backend in /workspace):
#   src/<file>          the player's source file
#   cases/NNN.in        one file per test case (stdin)
# Environment:
#   CC_LANG             JAVA | PYTHON | CPP | JAVASCRIPT
#   CC_SRC              source file name inside src/
#   CC_JAVA_CLASS       main class (Java only)
#   CC_TIMEOUT_S        per-case wall-clock limit in seconds, e.g. "2.200"
#   CC_MEM_MB           memory limit in MB (Java heap cap)
#   CC_STOP_ON_ERROR    1 = stop after the first crash / timeout (SUBMIT mode)
# Output (written to /workspace/out):
#   compile.code, compile.log
#   NNN.out NNN.err NNN.code NNN.time ("<elapsed seconds> <max RSS KB>")
#   done
# ---------------------------------------------------------------------------
set -u

WS=/workspace
OUT="$WS/out"
BUILD="$WS/build"
mkdir -p "$OUT" "$BUILD"

TIMEOUT_S="${CC_TIMEOUT_S:-2.500}"
MEM_MB="${CC_MEM_MB:-256}"
STOP_ON_ERROR="${CC_STOP_ON_ERROR:-0}"

# ---- compile -------------------------------------------------------------
case "$CC_LANG" in
  JAVA)
    javac -J-Xmx384m -encoding UTF-8 -d "$BUILD" "$WS/src/$CC_SRC" > "$OUT/compile.log" 2>&1
    echo $? > "$OUT/compile.code"
    ;;
  CPP)
    g++ -O2 -std=c++17 -pipe -o "$BUILD/solution" "$WS/src/$CC_SRC" > "$OUT/compile.log" 2>&1
    echo $? > "$OUT/compile.code"
    ;;
  *)
    echo 0 > "$OUT/compile.code"
    ;;
esac

if [ "$(cat "$OUT/compile.code")" != "0" ]; then
  touch "$OUT/done"
  exit 0
fi

# ---- run command per language ----------------------------------------------
case "$CC_LANG" in
  JAVA)       set -- java -Xss64m -Xmx"${MEM_MB}"m -XX:+UseSerialGC -XX:TieredStopAtLevel=1 -cp "$BUILD" "${CC_JAVA_CLASS:-Main}" ;;
  PYTHON)     set -- python3 -u "$WS/src/$CC_SRC" ;;
  CPP)        set -- "$BUILD/solution" ;;
  JAVASCRIPT) set -- node --stack-size=65500 "$WS/src/$CC_SRC" ;;
  *)          echo "unknown language $CC_LANG" > "$OUT/compile.log"; echo 1 > "$OUT/compile.code"; touch "$OUT/done"; exit 0 ;;
esac

# Cap output files at ~1 MB (ulimit -f counts 512-byte blocks) so a print loop
# cannot fill the disk.
ulimit -f 2048 2>/dev/null || true

for IN in "$WS"/cases/*.in; do
  [ -e "$IN" ] || break
  N=$(basename "$IN" .in)
  /usr/bin/time -f '%e %M' -o "$OUT/$N.time" \
    timeout -s KILL "$TIMEOUT_S" "$@" < "$IN" > "$OUT/$N.out" 2> "$OUT/$N.err"
  CODE=$?
  echo "$CODE" > "$OUT/$N.code"
  if [ "$STOP_ON_ERROR" = "1" ] && [ "$CODE" -ne 0 ]; then
    break
  fi
done

touch "$OUT/done"
exit 0
