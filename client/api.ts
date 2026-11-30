import type { APIResponse } from '../src/types/api/api.ts';

export class ApiFailure extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export const post = async <T = unknown>(path: string, body: unknown = {}): Promise<T> => {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      body: JSON.stringify(body),
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    });
  } catch {
    throw new ApiFailure('network', 'Нет связи с сервером, попробуйте ещё раз');
  }
  let json: APIResponse<T>;
  try {
    json = (await res.json()) as APIResponse<T>;
  } catch {
    throw new ApiFailure('bad_response', `Ошибка сервера (${res.status})`);
  }
  if (!json.ok) throw new ApiFailure(json.error.code, json.error.message);
  return json.data;
};

export const errorText = (err: unknown): string =>
  err instanceof ApiFailure ? err.message : 'Что-то пошло не так, попробуйте ещё раз';
