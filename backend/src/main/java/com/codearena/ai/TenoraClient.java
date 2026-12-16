package com.codearena.ai;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/** Thin HTTP client for Tenora. Jobs are asynchronous: start one, then poll {@link #getJob}. */
@Component
public class TenoraClient {

    private final TenoraProperties props;
    private final RestClient http;

    public TenoraClient(TenoraProperties props) {
        this.props = props;
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5_000);
        factory.setReadTimeout(60_000);  // ingest embeds the problem synchronously
        this.http = RestClient.builder().requestFactory(factory).build();
    }

    public boolean isEnabled() {
        return props.isEnabled();
    }

    private String url(String path) {
        String base = props.getBaseUrl().replaceAll("/+$", "");
        return base + "/v1/projects/" + props.getProjectId() + path;
    }

    private JsonNode post(String path, Object body) {
        if (!isEnabled()) {
            throw new IllegalStateException("Tenora is not configured (TENORA_BASE_URL / TENORA_API_KEY)");
        }
        return http.post().uri(url(path))
                .header("X-API-Key", props.getApiKey())
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(JsonNode.class);
    }

    /** POST /contests/summary -> job id. */
    public String startContestSummary(Object request) {
        return post("/contests/summary", request).path("job_id").asText();
    }

    /** POST /questions/generate -> job id. */
    public String startQuestionGeneration(Object request) {
        return post("/questions/generate", request).path("job_id").asText();
    }

    /** POST /problems: (re)index a problem for retrieval. */
    public void ingestProblem(Object problem) {
        post("/problems", problem);
    }

    /** GET /jobs/{id}: status is queued | running | succeeded | failed. */
    public JsonNode getJob(String jobId, boolean includeAttempts) {
        return http.get().uri(url("/jobs/" + jobId + "?include_attempts=" + includeAttempts))
                .header("X-API-Key", props.getApiKey())
                .retrieve()
                .body(JsonNode.class);
    }
}
