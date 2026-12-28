import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { parsePoJson, PO_JSON_SHAPE, type PoData } from "./po-schema";

/** Accepted upload types and size (checked here and in the upload dialog). */
export const PO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const PO_MAX_BYTES = 10 * 1024 * 1024;
export const PO_MODEL = "google/gemini-3.8-flash";

export type ExtractPoResult = { ok: true; data: PoData; model: string } | { ok: false; error: string };

const Input = z.object({
  fileName: z.string().max(300),
  mimeType: z.enum(PO_MIME_TYPES),
  dataBase64: z.string().min(16).max(Math.ceil((PO_MAX_BYTES * 4) / 3) + 16),
  supplierName: z.string().max(200),
});

/**
 * Reads one Purchase Order image/PDF with Gemini. Called only when the user clicks
 * "Extract Data" on a new file; saved POs are reused from browser storage without this call.
 */
export const extractPurchaseOrder = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => Input.parse(d))
  .handler(async ({ data }): Promise<ExtractPoResult> => {
    const { generateChatCompletion, GatewayError, PaymentRequiredError, RateLimitError, PermissionDeniedError } = await import(
      "@lovable.dev/ai-gateway"
    );
    const supplier = data.supplierName.trim() || "AIN GENERAL TRADING LLC";
    const dataUrl = `data:${data.mimeType};base64,${data.dataBase64}`;
    const filePart =
      data.mimeType === "application/pdf"
        ? ({ type: "file", file: { filename: data.fileName || "purchase-order.pdf", file_data: dataUrl } } as const)
        : ({ type: "image_url", image_url: { url: dataUrl, detail: "high" } } as const);

    const system = [
      "You extract data from a Purchase Order (PO) document for a trading company's billing system.",
      `Our company, the SUPPLIER/VENDOR receiving this PO, is "${supplier}". Never put our company in "customer".`,
      "The customer is the BUYER that issued the PO.",
      "Read every page, header, footer and table. Extract EVERY line item in order, including rows continued on later pages.",
      "Copy descriptions, codes, numbers and dates exactly as printed. Do not invent, estimate or calculate missing values: use null.",
      "Numbers must be plain JSON numbers without currency or thousands separators. Percentages are numbers (5 for 5%).",
      "Dates as yyyy-mm-dd when the date is unambiguous, otherwise as printed.",
      "Return ONLY one JSON object with exactly this shape:",
      JSON.stringify(PO_JSON_SHAPE, null, 1),
    ].join("\n");

    try {
      const res = await generateChatCompletion({
        model: PO_MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: [{ type: "text", text: `Extract the purchase order data from "${data.fileName}".` }, filePart] },
        ],
      });
      const content = res.choices?.[0]?.message?.content;
      const parsed = parsePoJson(typeof content === "string" ? content : null);
      if (!parsed.ok) return { ok: false, error: `${parsed.error} Please try again.` };
      return { ok: true, data: parsed.data, model: PO_MODEL };
    } catch (e) {
      console.error("PO extraction failed", e instanceof GatewayError ? e.toJSON() : e);
      if (e instanceof PaymentRequiredError) return { ok: false, error: "AI credits have run out. Add credits to your workspace, then try again." };
      if (e instanceof RateLimitError) return { ok: false, error: "Too many requests right now. Please wait a minute and try again." };
      if (e instanceof PermissionDeniedError) return { ok: false, error: "AI reading is not allowed for this workspace right now." };
      if (e instanceof GatewayError && e.code === "request_rejected")
        return { ok: false, error: "This file could not be read. Try a clearer image or a different PDF." };
      return { ok: false, error: "Could not analyze the Purchase Order. Please try again." };
    }
  });
