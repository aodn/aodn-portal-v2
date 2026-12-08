import createDOMPurify from "dompurify";

/**
 * DOMPurify's ESM default is a factory that auto-binds when `window` exists
 * (browser / Vitest jsdom). Under Node (vite-node SEO) there is no window, so
 * the export has no `addHook`/`sanitize` until given a root — guard the hook.
 */
type PurifyApi = {
  sanitize: (dirty: string) => string;
  addHook?: (
    entryPoint: string,
    hookFunction: (currentNode: Element) => void
  ) => void;
};

const DOMPurify = createDOMPurify as unknown as PurifyApi;

/**
 * Every link in the sanitized html opens in a new tab
 */
DOMPurify.addHook?.("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
});

const sanitize = (dirty: string): string => {
  if (typeof DOMPurify.sanitize !== "function") {
    throw new Error("DOMPurify is unavailable: no window");
  }
  return DOMPurify.sanitize(dirty);
};

class InnerHtmlBuilder {
  private html: string = "";
  constructor() {}

  public addTitle(title: string): InnerHtmlBuilder {
    const sanitizedTitle = sanitize(title);
    this.html = `<b>${sanitizedTitle}</b>` + "<br>" + this.html;
    return this;
  }

  public addText(text: string): InnerHtmlBuilder {
    const sanitizedText = sanitize(text) + "<br>";
    this.html += sanitizedText;
    return this;
  }

  /**
   * This will add a line into html like this: Time Range: 2021-01-01 to 2021-12-31
   * @param title
   * @param startValue
   * @param endValue
   */
  public addRange(
    title: string,
    startValue: string,
    endValue: string
  ): InnerHtmlBuilder {
    const sanitizedTitle = sanitize(title);
    const sanitizedStartValue = sanitize(startValue);
    const sanitizedEndValue = sanitize(endValue);
    this.html += `${sanitizedTitle}: ${sanitizedStartValue} to ${sanitizedEndValue}<br>`;
    return this;
  }

  public getHtml(): string {
    return this.html;
  }
}

export { InnerHtmlBuilder };
