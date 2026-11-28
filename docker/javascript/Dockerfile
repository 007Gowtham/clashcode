# ClashCode JavaScript runner — Node LTS on Debian slim + GNU time
FROM node:20-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends time \
    && rm -rf /var/lib/apt/lists/* \
    && useradd -u 1001 -m sandbox \
    && mkdir -p /workspace && chown sandbox:sandbox /workspace

COPY cc-judge.sh /usr/local/bin/cc-judge
RUN sed -i 's/\r$//' /usr/local/bin/cc-judge && chmod 755 /usr/local/bin/cc-judge

WORKDIR /workspace
USER sandbox
CMD ["cc-judge"]
