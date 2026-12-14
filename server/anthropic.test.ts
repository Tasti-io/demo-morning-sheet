import { describe, expect, it, vi } from "vitest";
import { extractInvoice, findCall, MODEL, requestBody, SYSTEM, toStored } from "./anthropic.js";

const RAW = {
  supplier: "Pacific Foodservice",
  invoiceNumber: "PF-2231",
  date: "2026-12-10",
  currency: "CAD",
  subtotal: "1,061.00",
  total: "1,114.05",
  lines: [
    { code: "", description: "MOZZ SHRD WHL MLK 5/2.5KG", pack: "5 x 2.5 KG", cases: 4, lineTotal: "472.50" },
    { code: "", description: "CROISSANT BUTTER PREPROOF", pack: "48 ct", cases: 2, lineTotal: "91.20" },
    { code: "", description: "FUEL SURCHARGE NOTE", pack: "", cases: 1, lineTotal: "" },
  ],
};

describe("finding the transcription", () => {
  it("reads a tool call", () => {
    expect(findCall({ content: [{ type: "tool_use", input: RAW }] }).supplier).toBe("Pacific Foodservice");
  });
  it("recovers JSON from prose, fenced or bare", () => {
    expect(
      findCall({ content: [{ type: "text", text: `Here:\n\`\`\`json\n${JSON.stringify(RAW)}\n\`\`\`` }] }).lines,
    ).toHaveLength(3);
    expect(findCall({ content: [{ type: "text", text: `ok ${JSON.stringify(RAW)} done` }] }).lines).toHaveLength(3);
  });
  it.each([
    null,
    {},
    { content: [{ type: "text", text: "I cannot read this." }] },
    { content: [{ type: "tool_use", input: { lines: "x" } }] },
  ])("anything else is an error, not numbers: %j", (body) => {
    expect(() => findCall(body as never)).toThrow("no structured invoice");
  });
});

describe("from printed strings to the stored shape", () => {
  const { invoice, unmatched, noAmount } = toStored(findCall({ content: [{ type: "tool_use", input: RAW }] }));
  it("amounts become integer cents", () => {
    expect(invoice.subtotalCents).toBe(106100);
    expect(invoice.totalCents).toBe(111405);
    expect(invoice.lines[0]?.lineTotalCents).toBe(47250);
  });
  it("matches what the catalog knows and lists what it does not", () => {
    expect(invoice.lines[0]?.itemId).toBe("mozzarella");
    expect(unmatched).toEqual(["CROISSANT BUTTER PREPROOF"]);
  });
  it("a line with no amount is listed, never zeroed", () => {
    expect(noAmount).toEqual(["FUEL SURCHARGE NOTE"]);
    expect(invoice.lines).toHaveLength(2);
  });
});

describe("the request", () => {
  it("one document, one transcribe-only tool, the stated model", () => {
    const body = requestBody({ bytes: new Uint8Array([37, 80, 68, 70]), mediaType: "application/pdf" });
    expect(body.model).toBe(MODEL);
    expect(body.tools.map((t) => t.name)).toEqual(["record_invoice"]);
    expect(body.messages[0]?.content[0]).toMatchObject({
      type: "document",
      source: { media_type: "application/pdf", data: "JVBERg==" },
    });
    expect(SYSTEM).toMatch(/Never calculate/);
  });
  it("a photo goes as an image", () => {
    expect(requestBody({ bytes: new Uint8Array([1]), mediaType: "image/jpeg" }).messages[0]?.content[0]?.type).toBe(
      "image",
    );
  });
  it("no key, no call", async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    await expect(
      extractInvoice({ bytes: new Uint8Array([1]), mediaType: "image/png", apiKey: undefined, fetchImpl }),
    ).rejects.toThrow("ANTHROPIC_API_KEY is not set");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it("a good answer comes back as a stored invoice, through an injected fetch", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ content: [{ type: "tool_use", input: RAW }], usage: { input_tokens: 9, output_tokens: 3 } }),
        ),
    ) as unknown as typeof fetch;
    const out = await extractInvoice({
      bytes: new Uint8Array([1]),
      mediaType: "image/png",
      apiKey: "sk-ant-test",
      fetchImpl,
    });
    expect(out.invoice.id).toBe("PF-2231");
    expect(out.usage).toEqual({ input_tokens: 9, output_tokens: 3 });
  });
  it("an error status does not echo the provider's body", async () => {
    const fetchImpl = vi.fn(async () => new Response("internal detail", { status: 529 })) as unknown as typeof fetch;
    await expect(
      extractInvoice({ bytes: new Uint8Array([1]), mediaType: "image/png", apiKey: "k", fetchImpl }),
    ).rejects.toThrow("Anthropic answered 529");
  });
});
