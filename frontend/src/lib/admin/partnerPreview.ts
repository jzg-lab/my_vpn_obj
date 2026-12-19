// Only the documentation build can resolve a payment against fictitious rows.
// Production must not import the demo dataset, even with a preview query string.
export const partnerPreview =
  import.meta.env.MODE === "admin-demo" || import.meta.env.DEV
    ? await import("./previewMock/partnerProgram.js")
    : null;
