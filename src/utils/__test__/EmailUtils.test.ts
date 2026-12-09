// @vitest-environment node
import { expect, test } from "vitest";
import {
  buildSesEmailPayload,
  markdownToEmailHtml,
  parseEmailRecipients,
  resolveEmailRecipients,
} from "@/utils/EmailUtils";
import {
  buildSesEmailPayload as lighthousePayload,
  parseEmailRecipients as lighthouseRecipients,
} from "@/lighthouse/releaseEmail";

test("Lighthouse preserves its existing shared utility exports", () => {
  expect(lighthousePayload).toBe(buildSesEmailPayload);
  expect(lighthouseRecipients).toBe(parseEmailRecipients);
});

test("SES accepts workflow email content with explicitly configured recipients", () => {
  const email = {
    recipients: parseEmailRecipients("qa-one@example.org;QA-TWO@example.org"),
    subject: "[AODN Portal] SEO Report: SUCCESS",
    text: "SEO Workflow Report",
    html: "<p>SEO Workflow Report</p>",
  };
  expect(buildSesEmailPayload(email, " sender@example.org ")).toEqual({
    Source: "sender@example.org",
    Destination: {
      ToAddresses: ["qa-one@example.org", "qa-two@example.org"],
    },
    Message: {
      Subject: { Data: email.subject, Charset: "UTF-8" },
      Body: {
        Text: { Data: email.text, Charset: "UTF-8" },
        Html: { Data: email.html, Charset: "UTF-8" },
      },
    },
  });
});

test("qa recipient configuration selects the provided list", () => {
  const qaList = [{ name: "QA", address: "qa@example.org" }];
  expect(resolveEmailRecipients(" qa ", qaList)).toBe(qaList);
  expect(resolveEmailRecipients("One@example.org", qaList)).toEqual([
    { name: "one@example.org", address: "one@example.org" },
  ]);
  expect(() => resolveEmailRecipients("   ", qaList)).toThrow(
    /LH_EMAIL_RECIPIENTS/
  );
});

test("markdown renders as inline-styled HTML for email clients", () => {
  const html = markdownToEmailHtml(
    "# Report\nLine one\nLine two\n\n| A | B |\n| --- | --- |\n| `x` | **PASS** |"
  );
  expect(html).toMatch(/^<div style="font-family:/);
  expect(html).toContain('<h1 style="');
  expect(html).toContain("Line one<br>Line two");
  expect(html).toContain('<table style="border-collapse:collapse');
  expect(html).toContain('<th style="');
  expect(html).toContain('<code style="');
  expect(html).toContain('<strong style="color:#1a7f37">PASS</strong>');
});

test("markdown email HTML shows raw HTML as text and drops unsafe links", () => {
  const html = markdownToEmailHtml(
    '<script>alert("x")</script>\n\n[safe](https://example.org?a=1&b=2) [bad](javascript:alert(1))'
  );
  expect(html).not.toContain("<script>");
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain('<a href="https://example.org?a=1&amp;b=2"');
  expect(html).not.toContain("javascript:");
  expect(html).toContain("bad");
});
