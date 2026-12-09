/** Shared SES request preparation; this module never sends email. */
import { Marked } from "marked";

export interface SesEmailContent {
  recipients: { name: string; address: string }[];
  subject: string;
  text: string;
  html: string;
}

const validateAddress = (address: string) => {
  if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(address)) {
    throw new Error("Email configuration requires valid plain email addresses");
  }
  return address;
};

/** Delivery requires an explicit override; never silently email the QA list. */
export const parseEmailRecipients = (configuration: string) => {
  const addresses = configuration
    .split(/[,;\n]/)
    .map((value) => value.trim())
    .filter(Boolean);
  if (!addresses.length) throw new Error("LH_EMAIL_RECIPIENTS is required");
  return [
    ...new Set(
      addresses.map((address) => validateAddress(address).toLowerCase())
    ),
  ].map((address) => ({ name: address, address }));
};

/** `qa` selects the saved list; every other value is parsed as plain addresses. */
export const resolveEmailRecipients = (
  configuration: string,
  qaList: SesEmailContent["recipients"]
) =>
  configuration.trim() === "qa" ? qaList : parseEmailRecipients(configuration);

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] as string
  );

// Email clients drop or rewrite <style> blocks, so every element is styled
// inline. Colours follow GitHub's light theme, where the same reports render.
const MONOSPACE = "Consolas,Menlo,Monaco,monospace";
const ELEMENT_STYLES = {
  h1: "font-size:20px;margin:20px 0 12px",
  h2: "font-size:16px;margin:20px 0 8px",
  h3: "font-size:14px;margin:16px 0 8px",
  p: "margin:0 0 12px",
  ul: "margin:0 0 12px;padding-left:20px",
  table: "border-collapse:collapse;margin:0 0 16px;font-size:13px",
  th: "border:1px solid #d0d7de;padding:6px 10px;background:#f6f8fa;text-align:left",
  td: "border:1px solid #d0d7de;padding:6px 10px;vertical-align:top",
  code: `font-family:${MONOSPACE};font-size:12px;background:#f6f8fa;padding:1px 4px;border-radius:3px`,
  pre: `font-family:${MONOSPACE};font-size:12px;background:#f6f8fa;padding:12px;border-radius:6px;white-space:pre-wrap`,
};
const STATUS_COLOURS: Record<string, string> = {
  PASS: "#1a7f37",
  SUCCESS: "#1a7f37",
  FAIL: "#cf222e",
  ERROR: "#cf222e",
  INCOMPLETE: "#9a6700",
};

const emailMarkdown = new Marked({
  gfm: true,
  // Reports use single newlines between lines, as the Actions summary shows.
  breaks: true,
  renderer: {
    // Report values come from logs and artifacts: show raw HTML as text.
    html: ({ text }) => escapeHtml(text),
    link({ href, title, tokens }) {
      const label = this.parser.parseInline(tokens);
      if (!/^(https?:|mailto:)/i.test(href)) return label;
      const titleAttribute = title ? ` title="${escapeHtml(title)}"` : "";
      return `<a href="${escapeHtml(href)}"${titleAttribute} style="color:#0969da">${label}</a>`;
    },
  },
});

/** Render a workflow report written in GitHub markdown as email-safe HTML. */
export const markdownToEmailHtml = (markdown: string) => {
  const body = (emailMarkdown.parse(markdown) as string)
    .replace(
      /<(h1|h2|h3|p|ul|table|th|td|code|pre)\b/g,
      (tag, name: keyof typeof ELEMENT_STYLES) =>
        `${tag} style="${ELEMENT_STYLES[name]}"`
    )
    .replace(
      /<strong>(PASS|SUCCESS|FAIL|ERROR|INCOMPLETE)<\/strong>/g,
      (_, status: string) =>
        `<strong style="color:${STATUS_COLOURS[status]}">${status}</strong>`
    );
  return `<div style="font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:14px;line-height:1.5;color:#1f2328">${body}</div>`;
};

/** AWS CLI SES SendEmail input. Generating this payload never sends an email. */
export const buildSesEmailPayload = (
  email: SesEmailContent,
  sender: string
) => {
  const Source = validateAddress(sender.trim());
  if (!email.recipients.length)
    throw new Error("At least one email recipient is required");
  return {
    Source,
    Destination: {
      ToAddresses: email.recipients.map(({ address }) =>
        validateAddress(address)
      ),
    },
    Message: {
      Subject: { Data: email.subject, Charset: "UTF-8" },
      Body: {
        Text: { Data: email.text, Charset: "UTF-8" },
        Html: { Data: email.html, Charset: "UTF-8" },
      },
    },
  };
};
