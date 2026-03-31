import { request } from 'undici';

export const httpRequest = async ({ method = 'GET', url, headers = {}, body, json = false, timeoutMs = 20000 }) => {
  const opts = {
    method,
    headers,
    body,
    headersTimeout: timeoutMs,
    bodyTimeout: timeoutMs,
  };

  if (json) {
    opts.headers = {
      'Content-Type': 'application/json',
      ...headers,
    };
    opts.body = body ? JSON.stringify(body) : '{}';
  }

  try {
    const res = await request(url, opts);
    const text = await res.body.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
    return {
      status: res.statusCode,
      headers: res.headers,
      text,
      json: parsed,
    };
  } catch (error) {
    return {
      status: 599,
      headers: {},
      text: error?.message || String(error),
      json: null,
    };
  }
};

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
