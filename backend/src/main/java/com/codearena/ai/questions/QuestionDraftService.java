package com.codearena.ai.questions;

import com.codearena.ai.TenoraClient;
import com.codearena.ai.TenoraProperties;
import com.codearena.ai.validation.ValidationRunService;
import com.codearena.problem.domain.ProblemDifficulty;
import com.codearena.problem.domain.ProgrammingLanguage;
import com.codearena.problem.dto.AdminProblemResponse;
import com.codearena.problem.dto.CreateProblemRequest;
import com.codearena.problem.dto.CreateTestCaseRequest;
import com.codearena.problem.dto.StarterCodeDto;
import com.codearena.problem.exception.ProblemNotFoundException;
import com.codearena.problem.exception.ProblemRuleViolationException;
import com.codearena.problem.service.AdminProblemService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Admin question generation: Tenora writes a draft, the admin reviews / edits it, and only an
 * explicit approval inserts it into ClashCode's problems table (and Tenora's RAG index).
 */
@Slf4j
@Service
public class QuestionDraftService {

    public record GenerateRequest(String topic, String difficulty, List<String> tags, String notes) {}

    public record ApproveRequest(Integer points, Integer timeLimitMs, Integer memoryLimitMb) {}

    private static final String[] REQUIRED = {"title", "statement", "input_format", "output_format", "constraints"};

    private final QuestionDraftRepository drafts;
    private final AdminProblemService adminProblems;
    private final TenoraClient tenora;
    private final TenoraProperties props;
    private final ObjectMapper json;
    private final TransactionTemplate tx;
    private final ValidationRunService validator;

    public QuestionDraftService(QuestionDraftRepository drafts, AdminProblemService adminProblems, TenoraClient tenora,
                                TenoraProperties props, ObjectMapper json, TransactionTemplate tx,
                                ValidationRunService validator) {
        this.validator = validator;
        this.drafts = drafts;
        this.adminProblems = adminProblems;
        this.tenora = tenora;
        this.props = props;
        this.json = json;
        this.tx = tx;
    }

    public QuestionDraft generate(GenerateRequest req, UUID adminId) {
        if (!tenora.isEnabled()) {
            throw new ProblemRuleViolationException("AI service is not configured (TENORA_BASE_URL / TENORA_API_KEY)");
        }
        String topic = req.topic() == null ? "" : req.topic().trim();
        if (topic.length() < 3 || topic.length() > 200) {
            throw new ProblemRuleViolationException("Topic must be 3-200 characters");
        }
        String difficulty = req.difficulty() == null ? "" : req.difficulty().trim().toLowerCase(Locale.ROOT);
        if (!Set.of("easy", "medium", "hard").contains(difficulty)) {
            throw new ProblemRuleViolationException("Difficulty must be easy, medium or hard");
        }
        List<String> tags = cleanTags(req.tags());
        String notes = req.notes() == null ? "" : req.notes().trim();
        if (notes.length() > 2000) {
            throw new ProblemRuleViolationException("Notes are limited to 2000 characters");
        }

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("topic", topic);
        body.put("difficulty", difficulty);
        body.put("tags", tags);
        body.put("notes", notes);
        String jobId;
        try {
            jobId = tenora.startQuestionGeneration(body);
        } catch (Exception e) {
            throw new ProblemRuleViolationException("AI service unavailable: " + e.getMessage());
        }

        QuestionDraft d = new QuestionDraft();
        d.setStatus(QuestionDraft.Status.GENERATING.name());
        d.setTopic(topic);
        d.setDifficulty(difficulty);
        d.setTags(String.join(",", tags));
        d.setNotes(notes);
        d.setTenoraJobId(jobId);
        d.setCreatedBy(adminId);
        return tx.execute(s -> drafts.save(d));
    }

    public List<QuestionDraft> list() {
        return drafts.findTop30ByStatusNotOrderByCreatedAtDesc(QuestionDraft.Status.DISCARDED.name());
    }

    public QuestionDraft get(UUID id) {
        return drafts.findById(id).orElseThrow(() -> new ProblemNotFoundException("Draft not found: " + id));
    }

    /** Saves the admin's edits. The draft is no longer the validated one, so `validated` is cleared. */
    public QuestionDraft update(UUID id, JsonNode question) {
        QuestionDraft d = get(id);
        requireStatus(d, QuestionDraft.Status.READY);
        checkShape(question);
        String before = d.getQuestionJson();
        String after = write(question);
        if (!after.equals(before)) {
            d.setQuestionJson(after);
            if (Boolean.TRUE.equals(d.getValidated())) {
                d.setValidated(false);
                d.setValidationMessage("Edited by admin after validation; re-check the tests.");
            }
        }
        return tx.execute(s -> drafts.save(d));
    }

    public QuestionDraft discard(UUID id) {
        QuestionDraft d = get(id);
        if (QuestionDraft.Status.APPROVED.name().equals(d.getStatus())) {
            throw new ProblemRuleViolationException("Already approved");
        }
        d.setStatus(QuestionDraft.Status.DISCARDED.name());
        return tx.execute(s -> drafts.save(d));
    }

    /** The only path from a draft to a real problem. Publishes it and syncs Tenora's index. */
    public Map<String, Object> approve(UUID id, ApproveRequest req, UUID adminId) {
        QuestionDraft d = get(id);
        requireStatus(d, QuestionDraft.Status.READY);
        JsonNode q = readTree(d.getQuestionJson());
        checkShape(q);

        ProblemDifficulty difficulty = ProblemDifficulty.valueOf(
                q.path("difficulty").asText(d.getDifficulty()).toUpperCase(Locale.ROOT));
        Set<String> tags = new LinkedHashSet<>();
        q.path("tags").forEach(t -> tags.add(t.asText()));

        AdminProblemResponse created = tx.execute(s -> {
            AdminProblemResponse p = adminProblems.createProblem(CreateProblemRequest.builder()
                    .title(q.path("title").asText().trim())
                    .statementMarkdown(statementMarkdown(q))
                    .difficulty(difficulty)
                    .tags(new LinkedHashSet<>(cleanTags(new ArrayList<>(tags))))
                    .points(req != null && req.points() != null ? req.points() : defaultPoints(difficulty))
                    .timeLimitMs(req != null && req.timeLimitMs() != null ? req.timeLimitMs() : 2000)
                    .memoryLimitMb(req != null && req.memoryLimitMb() != null ? req.memoryLimitMb() : 256)
                    .build(), adminId);
            int order = 0;
            for (JsonNode t : q.path("sample_tests")) {
                adminProblems.addTestCase(p.getId(), testCase(t, true, order++));
            }
            for (JsonNode t : q.path("hidden_tests")) {
                adminProblems.addTestCase(p.getId(), testCase(t, false, order++));
            }
            for (Map.Entry<ProgrammingLanguage, String> e : STARTERS.entrySet()) {
                adminProblems.upsertStarterCode(p.getId(), StarterCodeDto.builder()
                        .language(e.getKey()).templateCode(e.getValue()).build());
            }
            AdminProblemResponse published = adminProblems.publishProblem(p.getId());
            d.setStatus(QuestionDraft.Status.APPROVED.name());
            d.setProblemId(published.getId());
            drafts.save(d);
            return published;
        });

        // Keep the RAG index in sync (dedupe + few-shot examples for the next generation)
        String indexWarning = null;
        try {
            Map<String, Object> doc = new LinkedHashMap<>();
            doc.put("source_id", created.getId().toString());
            doc.put("title", q.path("title").asText());
            doc.put("statement", q.path("statement").asText());
            doc.put("input_format", q.path("input_format").asText());
            doc.put("output_format", q.path("output_format").asText());
            doc.put("constraints", q.path("constraints").asText());
            doc.put("editorial", q.path("editorial").asText());
            doc.put("difficulty", difficulty.name().toLowerCase(Locale.ROOT));
            doc.put("tags", new ArrayList<>(tags));
            tenora.ingestProblem(doc);
        } catch (Exception e) {
            log.warn("Problem {} approved but Tenora indexing failed: {}", created.getId(), e.getMessage());
            indexWarning = "Published, but the AI index was not updated: " + e.getMessage();
        }

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("draft", view(get(id)));
        out.put("problem", created);
        out.put("indexWarning", indexWarning);
        return out;
    }

    /**
     * Runs the draft's reference solution against its current tests in the judge (no AI call).
     * Index i counts sample tests first, then hidden ones. All passing marks the draft validated.
     */
    public Map<String, Object> revalidate(UUID id) throws InterruptedException {
        QuestionDraft d = get(id);
        requireStatus(d, QuestionDraft.Status.READY);
        JsonNode q = readTree(d.getQuestionJson());
        checkShape(q);
        List<ValidationRunService.TestIn> tests = new ArrayList<>();
        for (String list : new String[]{"sample_tests", "hidden_tests"}) {
            for (JsonNode t : q.path(list)) {
                tests.add(new ValidationRunService.TestIn(t.path("input").asText(), t.path("expected_output").asText()));
            }
        }
        String runId;
        try {
            runId = validator.start(q.path("reference_solution_language").asText(), q.path("reference_solution").asText(), tests);
        } catch (IllegalArgumentException e) {
            throw new ProblemRuleViolationException(e.getMessage());
        }
        ValidationRunService.Run run = validator.get(runId);
        long deadline = System.currentTimeMillis() + 120_000;
        while (!"DONE".equals(run.toJson().get("status")) && System.currentTimeMillis() < deadline) {
            Thread.sleep(500);
        }
        Map<String, Object> result = run.toJson();
        if ("DONE".equals(result.get("status"))) {
            boolean passed = Boolean.TRUE.equals(result.get("passed"));
            d.setValidated(passed);
            if (passed) d.setError(null);  // the AI's earlier failure no longer applies
            d.setValidationMessage((passed ? "Re-validated in the judge: " : "Judge re-run: ") + result.get("message"));
            tx.executeWithoutResult(s -> drafts.save(d));
        }
        result.put("sampleCount", q.path("sample_tests").size());
        result.put("draft", view(get(id)));
        return result;
    }

    /** Polls Tenora for drafts still being generated. */
    @Scheduled(fixedDelay = 4000, initialDelay = 10000)
    public void pollGenerating() {
        if (!tenora.isEnabled()) return;
        for (QuestionDraft d : drafts.findByStatus(QuestionDraft.Status.GENERATING.name())) {
            try {
                JsonNode job = tenora.getJob(d.getTenoraJobId(), true);
                String status = job.path("status").asText();
                if (!"succeeded".equals(status) && !"failed".equals(status)) {
                    if (d.getCreatedAt().isBefore(Instant.now().minus(Duration.ofMinutes(props.getJobTimeoutMinutes())))) {
                        d.setStatus(QuestionDraft.Status.FAILED.name());
                        d.setError("Generation timed out");
                        tx.executeWithoutResult(s -> drafts.save(d));
                    }
                    continue;
                }
                JsonNode out = job.path("output");
                d.setAttemptsJson(write(job.path("attempts")));
                if (out.hasNonNull("nearest_existing")) d.setNearestJson(write(out.get("nearest_existing")));
                JsonNode question = out.path("question");
                if (!question.isMissingNode() && !question.isNull()) {
                    d.setQuestionJson(write(question));
                }
                if ("succeeded".equals(status)) {
                    d.setStatus(QuestionDraft.Status.READY.name());
                    d.setValidated(out.path("validated").asBoolean(false));
                    d.setValidationMessage(out.path("validation_message").asText(null));
                } else {
                    // Tenora keeps its best failed draft so the admin can fix it by hand
                    d.setStatus(d.getQuestionJson() != null ? QuestionDraft.Status.READY.name() : QuestionDraft.Status.FAILED.name());
                    d.setValidated(false);
                    d.setError(job.path("error").asText("Generation failed"));
                }
                tx.executeWithoutResult(s -> drafts.save(d));
            } catch (Exception e) {
                log.warn("Polling Tenora job {} failed: {}", d.getTenoraJobId(), e.getMessage());
            }
        }
    }

    public Map<String, Object> view(QuestionDraft d) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", d.getId());
        out.put("status", d.getStatus());
        out.put("topic", d.getTopic());
        out.put("difficulty", d.getDifficulty());
        out.put("tags", StringUtils.hasText(d.getTags()) ? List.of(d.getTags().split(",")) : List.of());
        out.put("notes", d.getNotes());
        out.put("question", readTree(d.getQuestionJson()));
        out.put("validated", d.getValidated());
        out.put("validationMessage", d.getValidationMessage());
        out.put("attempts", readTree(d.getAttemptsJson()));
        out.put("nearestExisting", readTree(d.getNearestJson()));
        out.put("error", d.getError());
        out.put("problemId", d.getProblemId());
        out.put("createdAt", d.getCreatedAt());
        out.put("updatedAt", d.getUpdatedAt());
        return out;
    }

    // ---------------------------------------------------------------------

    static String statementMarkdown(JsonNode q) {
        StringBuilder sb = new StringBuilder();
        sb.append("### ").append(q.path("title").asText().trim()).append("\n\n");
        sb.append(q.path("statement").asText().trim()).append("\n\n");
        int i = 1;
        for (JsonNode t : q.path("sample_tests")) {
            sb.append("#### Example ").append(i++).append(":\n\n```\nInput:\n").append(t.path("input").asText().stripTrailing())
                    .append("\n\nOutput:\n").append(t.path("expected_output").asText().stripTrailing()).append("\n```\n\n");
        }
        sb.append("#### Input Format (stdin):\n\n").append(q.path("input_format").asText().trim()).append("\n\n");
        sb.append("#### Output Format:\n\n").append(q.path("output_format").asText().trim()).append("\n\n");
        sb.append("#### Constraints:\n\n").append(q.path("constraints").asText().trim()).append("\n");
        return sb.toString();
    }

    private static CreateTestCaseRequest testCase(JsonNode t, boolean sample, int order) {
        return CreateTestCaseRequest.builder()
                .input(t.path("input").asText())
                .expectedOutput(t.path("expected_output").asText())
                .isSample(sample)
                .orderIndex(order)
                .build();
    }

    private static void checkShape(JsonNode q) {
        if (q == null || !q.isObject()) {
            throw new ProblemRuleViolationException("Draft has no question to save");
        }
        for (String f : REQUIRED) {
            if (!StringUtils.hasText(q.path(f).asText())) {
                throw new ProblemRuleViolationException("Field '" + f + "' is required");
            }
        }
        String diff = q.path("difficulty").asText("").toLowerCase(Locale.ROOT);
        if (!Set.of("easy", "medium", "hard").contains(diff)) {
            throw new ProblemRuleViolationException("difficulty must be easy, medium or hard");
        }
        if (q.path("sample_tests").size() < 1) {
            throw new ProblemRuleViolationException("At least 1 sample test is required");
        }
        if (q.path("sample_tests").size() + q.path("hidden_tests").size() < 3) {
            throw new ProblemRuleViolationException("At least 3 tests in total are required");
        }
        for (String list : new String[]{"sample_tests", "hidden_tests"}) {
            for (JsonNode t : q.path(list)) {
                if (!t.has("input") || !t.has("expected_output")) {
                    throw new ProblemRuleViolationException("Each test needs input and expected_output");
                }
            }
        }
        if (q instanceof ObjectNode o && o.path("title").asText().trim().length() < 3) {
            throw new ProblemRuleViolationException("Title must be at least 3 characters");
        }
    }

    private static void requireStatus(QuestionDraft d, QuestionDraft.Status s) {
        if (!s.name().equals(d.getStatus())) {
            throw new ProblemRuleViolationException("Draft is " + d.getStatus() + ", expected " + s);
        }
    }

    private static List<String> cleanTags(List<String> tags) {
        if (tags == null) return List.of();
        return tags.stream()
                .filter(StringUtils::hasText)
                .map(t -> t.trim().toLowerCase(Locale.ROOT))
                .map(t -> t.length() > 50 ? t.substring(0, 50) : t)
                .distinct()
                .limit(10)
                .toList();
    }

    private static int defaultPoints(ProblemDifficulty d) {
        return switch (d) {
            case EASY -> 100;
            case MEDIUM -> 200;
            default -> 300;
        };
    }

    private String write(Object o) {
        try {
            return json.writeValueAsString(o);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private JsonNode readTree(String s) {
        if (s == null) return null;
        try {
            return json.readTree(s);
        } catch (Exception e) {
            return null;
        }
    }

    private static final Map<ProgrammingLanguage, String> STARTERS = new LinkedHashMap<>();

    static {
        STARTERS.put(ProgrammingLanguage.PYTHON, """
                import sys


                def main():
                    data = sys.stdin.read().split()
                    # Read the input as described above and print the answer


                if __name__ == "__main__":
                    main()
                """);
        STARTERS.put(ProgrammingLanguage.JAVA, """
                import java.io.*;
                import java.util.*;

                public class Main {
                    public static void main(String[] args) throws IOException {
                        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));
                        // Read the input as described above and print the answer
                    }
                }
                """);
        STARTERS.put(ProgrammingLanguage.CPP, """
                #include <bits/stdc++.h>
                using namespace std;

                int main() {
                    ios::sync_with_stdio(false);
                    cin.tie(nullptr);
                    // Read the input as described above and print the answer
                    return 0;
                }
                """);
        STARTERS.put(ProgrammingLanguage.JAVASCRIPT, """
                const data = require('fs').readFileSync(0, 'utf8').trim().split(/\\s+/);
                // Read the input as described above and print the answer
                """);
    }
}
