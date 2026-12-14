import { checkOrigin, readJson, requireAuth } from "@/lib/auth";
import { rpc } from "@/lib/db";
import { AppError, errorResponse } from "@/lib/errors";
export async function GET() {
  try {
    await requireAuth();
    return Response.json(await rpc("berry_history", {}), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function PATCH(request: Request) {
  try {
    checkOrigin(request);
    await requireAuth();
    const input = await readJson(request);
    if (
      !input ||
      typeof input.key !== "string" ||
      !/^[a-z0-9_-]{2,50}:\d{5,20}$/.test(input.key) ||
      typeof input.comment !== "string" ||
      input.comment.length > 1000 ||
      typeof input.done !== "boolean"
    )
      throw new AppError("수정 내용을 확인해 주세요.");
    const saved = await rpc("berry_edit", {
      post_key: input.key,
      new_comment: input.comment,
      completed: input.done,
    });
    if (!saved) throw new AppError("저장된 글을 찾지 못했어요.", 404);
    return Response.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
