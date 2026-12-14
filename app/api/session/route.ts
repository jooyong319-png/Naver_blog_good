import { cookies } from "next/headers";
import { createHmac } from "node:crypto";
import {
  authenticated,
  authConfigured,
  checkOrigin,
  COOKIE,
  readJson,
  same,
  sessionToken,
} from "@/lib/auth";
import { databaseReady, rpc } from "@/lib/db";
import { AppError, errorResponse } from "@/lib/errors";
export const runtime = "nodejs";
export async function GET() {
  const missing = [
    !authConfigured() && "입장 비밀번호",
    !databaseReady() && "기록 저장소",
    !process.env.AI_GATEWAY_API_KEY && "AI 연결",
  ].filter(Boolean);
  return Response.json(
    {
      configured: authConfigured(),
      authenticated: await authenticated(),
      ready: !missing.length,
      owner: process.env.OWNER_BLOG_ID || "ddal_ki-",
      missing,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    if (!authConfigured())
      throw new AppError("서버에서 비밀번호와 세션 키를 설정해 주세요.", 503);
    // Shared persistent limiter; never silently fall back to per-instance memory.
    const ip =
      request.headers.get("x-vercel-forwarded-for")?.split(",")[0] || "local";
    const bucket = createHmac("sha256", process.env.SESSION_SECRET!)
      .update(`${ip}:${Math.floor(Date.now() / 900000)}`)
      .digest("hex");
    if (!(await rpc<boolean>("berry_login_attempt", { bucket })))
      throw new AppError(
        "입장 시도가 너무 많아요. 15분 후 다시 시도해 주세요.",
        429,
      );
    const body = await readJson(request);
    if (
      typeof body?.password !== "string" ||
      !same(body.password, process.env.APP_PASSWORD!)
    )
      throw new AppError("비밀번호가 맞지 않아요.", 401);
    (await cookies()).set(COOKIE, sessionToken(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      maxAge: 7 * 86400,
      path: "/",
    });
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function DELETE(request: Request) {
  try {
    checkOrigin(request);
    (await cookies()).delete(COOKIE);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
