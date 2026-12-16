package com.codearena.ai;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.StringUtils;

/** Connection to the Tenora AI service (RAG + generation). All values come from the environment. */
@Configuration
@ConfigurationProperties(prefix = "clashcode.tenora")
@Getter
@Setter
public class TenoraProperties {

    /** e.g. http://tenora:8000 (empty = AI features off). */
    private String baseUrl = "";

    /** Tenora project id, created with `python -m scripts.create_project`. */
    private String projectId = "clashcode";

    /** API key printed by create_project (sent as X-API-Key). */
    private String apiKey = "";

    /** Shared secret Tenora sends as X-Tenora-Secret when it calls the validation endpoints. */
    private String sharedSecret = "";

    /** Give up on a Tenora job after this long. */
    private int jobTimeoutMinutes = 15;

    public boolean isEnabled() {
        return StringUtils.hasText(baseUrl) && StringUtils.hasText(apiKey);
    }
}
