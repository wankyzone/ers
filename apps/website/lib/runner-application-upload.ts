type DocumentField = "nin" | "proofOfAddress" | "selfie";
type RunnerDocuments = Partial<Record<DocumentField, File>>;

type UploadDependencies = {
  apiOrigin: string | null;
  getAccessToken: () => Promise<string | null>;
  fetcher?: typeof fetch;
};

export async function uploadRunnerApplicationDocuments(
  documents: RunnerDocuments,
  { apiOrigin, getAccessToken, fetcher = fetch }: UploadDependencies,
) {
  if (!apiOrigin) {
    throw new Error("Runner document service is not configured.");
  }

  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new Error("Your session expired. Sign in again before uploading documents.");
  }

  const formData = new FormData();
  for (const [field, file] of Object.entries(documents)) {
    if (file) formData.append(field, file, file.name);
  }
  if (formData.entries().next().done) {
    throw new Error("Select at least one supporting document.");
  }

  let url: URL;
  try {
    url = new URL("/api/storage/upload", apiOrigin);
  } catch {
    throw new Error("Runner document service is not configured.");
  }

  let response: Response;
  try {
    response = await fetcher(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
      body: formData,
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    throw new Error("Runner document service is unavailable.");
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("Invalid response from Runner document service.");
  }
  if (!response.ok) {
    const record =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const message =
      typeof record.message === "string"
        ? record.message
        : "Unable to upload supporting documents.";
    throw new Error(message);
  }
}
