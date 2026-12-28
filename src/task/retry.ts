export const maxRetries = 3;
export type Retry = { attempt: number; at: number };

// 记录下次检查的时间，不启动独立计时器。重试前仍由任务循环核对页面和操作结果。
export function nextRetry(previous?: Retry, now = Date.now()): Retry | undefined {
  const attempts = previous?.attempt ?? 0;
  if (attempts >= maxRetries) return;
  return { attempt: attempts + 1, at: now + 1000 * 2 ** attempts };
}
