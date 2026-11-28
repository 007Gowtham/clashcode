package com.codearena.auth.service;

import jakarta.mail.internet.MimeMessage;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;

/**
 * Sends account emails (verification code, reset code, password-changed notice).
 * Uses SMTP when spring.mail.host is set (Mailpit in local Docker, a real provider in production).
 * Without SMTP the email is skipped; in non-production the code can be logged for local testing.
 */
@Slf4j
@Service
public class MailService {

    private final ObjectProvider<JavaMailSender> senderProvider;
    private final String from;
    private final String appUrl;
    private final boolean logCodes;
    private final boolean configured;

    public MailService(ObjectProvider<JavaMailSender> senderProvider,
                       @Value("${app.mail.from:ClashCode <no-reply@clashcode.local>}") String from,
                       @Value("${app.public-url:http://localhost:3000}") String appUrl,
                       @Value("${app.mail.log-codes:false}") boolean logCodes,
                       @Value("${spring.mail.host:}") String mailHost) {
        this.senderProvider = senderProvider;
        this.from = from;
        this.appUrl = appUrl;
        this.logCodes = logCodes;
        this.configured = mailHost != null && !mailHost.isBlank();
    }

    public void sendVerificationCode(String to, String username, String code) {
        String subject = code + " is your ClashCode verification code";
        String intro = "Welcome to ClashCode! Enter this code to verify your email address:";
        send(to, subject, username, intro, code, "The code expires in 15 minutes. If you didn't create an account, you can ignore this email.");
    }

    public void sendPasswordResetCode(String to, String username, String code) {
        String subject = code + " is your ClashCode password reset code";
        String intro = "We received a request to reset your password. Enter this code to choose a new one:";
        send(to, subject, username, intro, code, "The code expires in 15 minutes. If you didn't ask for this, you can ignore this email — your password stays the same.");
    }

    public void sendPasswordChanged(String to, String username) {
        String intro = "Your ClashCode password was just changed and your other sessions were signed out.";
        send(to, "Your ClashCode password was changed", username, intro, null,
                "If this wasn't you, reset your password right away at " + appUrl + "/forgot-password.");
    }

    private void send(String to, String subject, String username, String intro, String code, String footer) {
        JavaMailSender sender = configured ? senderProvider.getIfAvailable() : null;
        if (sender == null) {
            if (logCodes && code != null) {
                log.warn("[dev] Mail is not configured. Code for {}: {}", to, code);
            } else {
                log.warn("Mail is not configured (spring.mail.host); skipped email '{}'", subject.replaceAll("\\d{6}", "******"));
            }
            return;
        }
        try {
            MimeMessage message = sender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            helper.setFrom(from);
            helper.setTo(to);
            helper.setSubject(subject);
            String text = "Hi " + username + ",\n\n" + intro + "\n\n" + (code != null ? code + "\n\n" : "") + footer + "\n\n— ClashCode";
            helper.setText(text, html(username, intro, code, footer));
            sender.send(message);
            log.info("Sent account email '{}'", subject.replaceAll("\\d{6}", "******"));
        } catch (Exception e) {
            log.error("Could not send account email: {}", e.getMessage());
        }
    }

    private String html(String username, String intro, String code, String footer) {
        String codeBlock = code == null ? "" :
                "<div style=\"margin:24px 0;padding:18px 0;border-radius:12px;background:#F3F7FF;text-align:center;"
                        + "font:700 34px/1 'SFMono-Regular',Consolas,monospace;letter-spacing:10px;color:#0866FF\">" + code + "</div>";
        return "<div style=\"background:#F7F8FA;padding:32px 16px;font-family:Inter,Segoe UI,Arial,sans-serif\">"
                + "<div style=\"max-width:460px;margin:0 auto;background:#fff;border:1px solid #E6EAF0;border-radius:16px;padding:32px\">"
                + "<div style=\"font-weight:700;font-size:18px;color:#10131F;margin-bottom:20px\">"
                + "<span style=\"display:inline-block;width:28px;height:28px;border-radius:8px;background:#0866FF;color:#fff;text-align:center;line-height:28px;margin-right:8px\">&lt;/&gt;</span>ClashCode</div>"
                + "<p style=\"font-size:15px;color:#10131F;margin:0 0 8px\">Hi " + HtmlUtils.htmlEscape(username) + ",</p>"
                + "<p style=\"font-size:15px;line-height:1.55;color:#3F4452;margin:0\">" + HtmlUtils.htmlEscape(intro) + "</p>"
                + codeBlock
                + "<p style=\"font-size:13px;line-height:1.55;color:#8A909E;margin:16px 0 0\">" + HtmlUtils.htmlEscape(footer) + "</p>"
                + "</div></div>";
    }
}
