# ClashCode Python runner — Debian slim so GNU time can measure peak memory
FROM python:3.12-slim-bookworm

RUN apt-get update \
    && apt-get install -y --no-install-recommends time \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -u 1000 -m sandbox \
    && mkdir -p /workspace && chown sandbox:sandbox /workspace

COPY cc-judge.sh /usr/local/bin/cc-judge
RUN sed -i 's/\r$//' /usr/local/bin/cc-judge && chmod 755 /usr/local/bin/cc-judge

ENV PYTHONDONTWRITEBYTECODE=1
WORKDIR /workspace
USER sandbox
CMD ["cc-judge"]
