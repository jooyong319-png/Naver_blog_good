export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function errorResponse(error: unknown) {
  return Response.json(
    {
      error:
        error instanceof AppError
          ? error.message
          : "처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
    },
    { status: error instanceof AppError ? error.status : 500 },
  );
}
