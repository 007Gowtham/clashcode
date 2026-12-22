# Stage 1: Build executable JAR
FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder
WORKDIR /build

COPY pom.xml ./
# Cache dependencies (fall back to Docker Desktop host proxy if direct Maven Central access is unreachable)
RUN if ! curl -sfI --max-time 4 https://repo.maven.apache.org/maven2/ >/dev/null; then \
      PROXY_URL="${HTTPS_PROXY:-${https_proxy:-${HTTP_PROXY:-${http_proxy:-http://http.docker.internal:3128}}}}"; \
      if curl -sfI --max-time 5 -x "$PROXY_URL" https://repo.maven.apache.org/maven2/ >/dev/null; then \
        PROXY_HOST=$(echo "$PROXY_URL" | sed -E 's|^https?://([^:/]+).*|\1|'); \
        PROXY_PORT=$(echo "$PROXY_URL" | sed -nE 's|^https?://[^:]+:([0-9]+).*|\1|p'); \
        PROXY_PORT=${PROXY_PORT:-3128}; \
        mkdir -p /root/.m2 && printf '<settings><proxies><proxy><id>docker-http</id><active>true</active><protocol>http</protocol><host>%s</host><port>%s</port></proxy><proxy><id>docker-https</id><active>true</active><protocol>https</protocol><host>%s</host><port>%s</port></proxy></proxies></settings>\n' "$PROXY_HOST" "$PROXY_PORT" "$PROXY_HOST" "$PROXY_PORT" > /root/.m2/settings.xml; \
      fi; \
    fi && \
    mvn dependency:go-offline -B || true

COPY src ./src
RUN mvn clean package -DskipTests -B

# Stage 2: Production JRE 21 Runtime
FROM eclipse-temurin:21-jre-alpine AS runner
WORKDIR /app

# Non-root user for security.
# docker-cli lets the judge start sandbox containers on the private judge-dind daemon (DOCKER_HOST).
RUN if ! wget -q --spider -T 3 https://dl-cdn.alpinelinux.org/ 2>/dev/null; then \
      if http_proxy=http://http.docker.internal:3128 https_proxy=http://http.docker.internal:3128 wget -q --spider -T 4 https://dl-cdn.alpinelinux.org/ 2>/dev/null; then \
        export http_proxy=http://http.docker.internal:3128 https_proxy=http://http.docker.internal:3128 HTTP_PROXY=http://http.docker.internal:3128 HTTPS_PROXY=http://http.docker.internal:3128; \
      fi; \
    fi && \
    apk add --no-cache docker-cli && \
    addgroup --system --gid 1001 clashcode && \
    adduser --system --uid 1001 -G clashcode clashcode && \
    mkdir -p /judge-work && chown clashcode:clashcode /judge-work && chmod 1777 /judge-work

COPY --from=builder /build/target/clashcode-backend-1.0.0.jar ./app.jar
RUN chown -R clashcode:clashcode /app

USER clashcode

EXPOSE 8080

ENV JAVA_OPTS="-XX:+UseG1GC -XX:MaxRAMPercentage=75.0 -Djava.security.egd=file:/dev/./urandom"

ENTRYPOINT ["sh", "-c", "java $JAVA_OPTS -jar app.jar"]

