import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { AppError } from "./errors";
export const COOKIE = "berry_session";
export const authConfigured = () =>
  (process.env.APP_PASSWORD?.length || 0) >= 16 &&
  (process.env.SESSION_SECRET?.length || 0) >= 32;
function sign(value: string) {
  return createHmac("sha256", process.env.SESSION_SECRET || "")
    .update(value)
    .digest("hex");
}
export function same(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function sessionToken(expiry = Date.now() + 7 * 86400000) {
  const payload = `${expiry}.${sign(process.env.APP_PASSWORD || "")}`;
  return `${payload}.${sign(payload)}`;
}
export function verifySession(token: string) {
  if (!authConfigured()) return false;
  const [expiry, passwordHash, signature, extra] = token.split(".");
  return (
    !extra &&
    !!signature &&
    Number(expiry) > Date.now() &&
    same(passwordHash, sign(process.env.APP_PASSWORD!)) &&
    same(signature, sign(`${expiry}.${passwordHash}`))
  );
}
export async function authenticated() {
  return verifySession((await cookies()).get(COOKIE)?.value || "");
}
export async function requireAuth() {
  if (!(await authenticated()))
    throw new AppError("먼저 비밀번호로 입장해 주세요.", 401);
}
export function checkOrigin(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    throw new AppError("허용되지 않은 요청이에요.", 403);
}
export async function readJson(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new AppError("JSON 요청만 사용할 수 있어요.");
  const reader = request.body?.getReader();
  if (!reader) throw new AppError("요청이 비어 있어요.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 16384) {
      await reader.cancel();
      throw new AppError("입력 내용이 너무 길어요.", 413);
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new AppError("요청 형식을 확인해 주세요.");
  }
}
