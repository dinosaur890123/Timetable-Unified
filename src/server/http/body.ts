import "server-only";
import { ApiError } from "./errors";

const tooLarge = () => new ApiError("too_large", "That's too big to send.");

/** Reads a request's body, giving up as soon as it goes over the limit, whatever its Content-Length claimed. */
export const readBytes = async (request: Request, limit: number): Promise<Uint8Array<ArrayBuffer>> => {
  if (Number(request.headers.get("content-length")) > limit) throw tooLarge();
  if (!request.body) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
};

/** Postgres refuses null characters and broken surrogate pairs, so they're taken out before they can become a server error. */
export const cleanText = (text: string) => text.replaceAll("\0", "").toWellFormed();

export const readJson = async (request: Request, limit: number): Promise<unknown> => {
  const bytes = await readBytes(request, limit);
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes), (_key, value) =>
      typeof value === "string" ? cleanText(value) : value,
    );
  } catch {
    throw new ApiError("bad_request", "That request didn't make sense.");
  }
};
