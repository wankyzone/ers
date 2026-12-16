import supabase from "../supabase.js";

const BUCKET = "runner-verification";

export async function generateSignedUrl(path) {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 60 * 5);

  if (error) {
    throw new Error("Unable to generate a document link at this time.");
  }
  return data.signedUrl;
}