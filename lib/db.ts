import { AppError } from "./errors";
export function databaseReady() {
  return !!(process.env.SUPABASE_URL && process.env.SUPABASE_SECRET_KEY);
}
export async function rpc<T>(
  name: string,
  body: Record<string, unknown>,
): Promise<T> {
  if (!databaseReady())
    throw new AppError("서버의 저장소 설정이 필요해요.", 503);
  const key = process.env.SUPABASE_SECRET_KEY!;
  let response: Response;
  try {
    response = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: "POST",
      headers: {
        apikey: key,
        ...(key.startsWith("eyJ") ? { Authorization: `Bearer ${key}` } : {}),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new AppError("저장소에 연결하지 못했어요. 생성은 중단했어요.", 503);
  }
  if (!response.ok)
    throw new AppError("저장소 설정을 확인해 주세요. 생성은 중단했어요.", 503);
  return response.json();
}
export function generationLimit(name: string, fallback: number) {
  const value = Number(process.env[name] || fallback);
  return Number.isSafeInteger(value) && value >= 0
    ? Math.min(value, 10000)
    : fallback;
}
